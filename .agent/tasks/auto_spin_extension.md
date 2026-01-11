# Auto Spin - VS Code 自動回復代理擴展

## 背景與目的

### 目的
創建一個 VS Code 擴展，當 AI 代理（Antigravity/Copilot）停止工作時，自動發送預設的提示詞繼續對話，實現無人值守的多段對話。

### 項目上下文
用戶在使用 Antigravity IDE 或 VS Code + Copilot 時，代理經常在完成一個步驟後停止，需要人工輸入「繼續」來推進任務。這個擴展通過監視聊天狀態變化，自動發送預設的 continuation prompt。

### 相關技術
- VS Code Extension API
- `workbench.action.chat.open` 命令（注入並提交聊天消息）
- `FileSystemWatcher`（監視文件變化）
- Webview API（側邊欄面板）
- `context.globalState`（持久化配置）

### 關鍵 API 發現
```typescript
// 發送消息到聊天（自動提交）
// 來源: https://github.com/microsoft/vscode/issues (chat.open API)
await vscode.commands.executeCommand('workbench.action.chat.open', {
  query: '繼續執行任務',
  isPartialQuery: false  // false = 立即提交
});
```

---

## 技術決策記錄

### 已決定（代理選擇）

- **偵測機制**: 監視 workspaceStorage 聊天歷史文件 + 時間閾值
  - 理由: 無公開 API 監聽 agent 完成事件，這是最可靠的替代方案

- **配置存儲**: `context.globalState` 用於持久配置
  - 理由: VS Code 原生 API，跨會話持久

- **運行時狀態**: 內存（類屬性）
  - 理由: 運行時狀態無需持久化，重啟後重置是預期行為

- **UI 形式**: 獨立 Webview 側邊欄面板
  - 理由: 用戶可以看到實時狀態，配置直觀

### 待確認（需詢問用戶）

- **默認 Idle Threshold**: 10 秒？15 秒？30 秒？
- **默認 Max Iterations**: 10 次？無限制？
- **是否需要聲音/通知提醒**: 當達到限制時？

---

## 項目結構

```
auto_spin/
├── package.json              # 擴展 manifest
├── tsconfig.json             # TypeScript 配置
├── src/
│   ├── extension.ts          # 擴展入口
│   ├── autoSpinController.ts # 核心控制邏輯
│   ├── chatMonitor.ts        # 聊天狀態監視器
│   ├── webview/
│   │   ├── panel.ts          # Webview 面板邏輯
│   │   └── index.html        # 面板 HTML/CSS/JS
│   └── types.ts              # 類型定義
└── resources/
    └── icon.png              # 擴展圖標
```

---

## 實現計劃

### 核心結構體: `AutoSpinConfig`

**目的**: 存儲用戶配置，持久化到 globalState

```typescript
interface AutoSpinConfig {
  /** 自動回復的提示詞 */
  prompt: string;
  
  /** Idle 閾值（毫秒），超過此時間無活動視為 agent 停止 */
  idleThresholdMs: number;
  
  /** 最大發送次數，0 = 無限制 */
  maxIterations: number;
  
  /** 時間限制（毫秒），0 = 無限制 */
  timeLimitMs: number;
  
  /** 是否啟用時間限制 */
  timeLimitEnabled: boolean;
}
```

### 核心結構體: `AutoSpinState`

**目的**: 運行時狀態，存儲在內存中

```typescript
interface AutoSpinState {
  /** 是否正在監視 */
  isActive: boolean;
  
  /** 已發送的回復次數 */
  sentCount: number;
  
  /** 開始時間戳 */
  startTime: number | null;
  
  /** 最後一次聊天活動時間 */
  lastActivityTime: number;
}
```

---

### 類: `ChatMonitor`

**目的**: 監視聊天狀態變化，偵測 agent 是否停止

**接口**:
```typescript
class ChatMonitor {
  constructor(onIdleDetected: () => void);
  start(): void;
  stop(): void;
  resetIdleTimer(): void;
  dispose(): void;
}
```

**執行過程**:

初始化時，找到 workspaceStorage 中的聊天歷史目錄。

使用 `vscode.workspace.createFileSystemWatcher` 監視聊天歷史 JSON 文件的變化。

當文件變化時，重置 idle 計時器。

計時器使用 `setTimeout`，達到閾值後調用 `onIdleDetected` 回調。

停止時清理 watcher 和計時器。

**聊天歷史路徑**:
- Linux: `~/.config/Code/User/workspaceStorage/<hash>/`
- macOS: `~/Library/Application Support/Code/User/workspaceStorage/<hash>/`
- Windows: `%APPDATA%\Code\User\workspaceStorage\<hash>\`

需要動態找到當前 workspace 的 hash。

---

### 類: `AutoSpinController`

**目的**: 核心控制器，協調監視、發送、狀態管理

**接口**:
```typescript
class AutoSpinController {
  constructor(context: vscode.ExtensionContext);
  
  // 配置管理
  getConfig(): AutoSpinConfig;
  updateConfig(config: Partial<AutoSpinConfig>): void;
  
  // 控制
  start(): void;
  stop(): void;
  reset(): void;
  
  // 狀態
  getState(): AutoSpinState;
  
  // 事件
  onStateChange: vscode.Event<AutoSpinState>;
  
  dispose(): void;
}
```

**執行過程**:

**start()**: 
首先檢查是否已在運行，如果是則返回。
記錄開始時間，重置計數器。
創建 ChatMonitor 並傳入 idle 回調。
啟動監視，發送狀態變更事件。

**onIdleDetected()** (私有方法，ChatMonitor 回調):
首先檢查是否達到限制（次數或時間）。
如果達到限制，調用 stop() 並返回。
否則，使用 `vscode.commands.executeCommand` 發送預設 prompt。
增加計數器，記錄日誌，發送狀態變更事件。
重置 idle 計時器繼續監視。

**stop()**:
停止 ChatMonitor。
更新狀態為非活動。
發送狀態變更事件。

---

### 類: `AutoSpinPanel`

**目的**: Webview 側邊欄面板，提供 UI

**接口**:
```typescript
class AutoSpinPanel implements vscode.WebviewViewProvider {
  constructor(controller: AutoSpinController);
  resolveWebviewView(webviewView: vscode.WebviewView): void;
}
```

**執行過程**:

在 `resolveWebviewView` 中設置 Webview 內容。

Webview HTML 包含:
- 頂部開關（控制 start/stop）
- 提示詞輸入框
- 配置控件（slider, number input, toggle）
- 狀態顯示區
- 活動日誌區

使用 `webview.postMessage` 和 `webview.onDidReceiveMessage` 實現雙向通信：
- Extension → Webview: 狀態更新
- Webview → Extension: 用戶操作（start, stop, 配置變更）

訂閱 controller 的 `onStateChange` 事件，實時更新 UI。

---

### 入口: `extension.ts`

**執行過程**:

在 `activate` 函數中：

首先創建 AutoSpinController。

然後註冊 WebviewViewProvider。

註冊命令:
- `autoSpin.start` → controller.start()
- `autoSpin.stop` → controller.stop()
- `autoSpin.toggle` → 切換狀態

將所有 disposables 添加到 context.subscriptions。

---

### 低級函數

- `findWorkspaceStoragePath(): string | null` — 找到當前 workspace 的 storage 路徑
- `formatElapsedTime(ms: number): string` — 格式化已用時間為 "MM:SS"
- `getDefaultConfig(): AutoSpinConfig` — 返回默認配置

---

## 驗收標準

### 核心功能測試

- [ ] **AC-1** [test] `test_send_message_to_chat` — 使用 `workbench.action.chat.open` 成功發送消息
- [ ] **AC-2** [test] `test_idle_detection_triggers` — 超過閾值後正確觸發 idle 回調
- [ ] **AC-3** [test] `test_max_iterations_limit` — 達到最大次數後停止
- [ ] **AC-4** [test] `test_time_limit` — 達到時間限制後停止
- [ ] **AC-5** [test] `test_config_persistence` — 配置在重啟後保持

### UI 測試

- [ ] **AC-6** [manual] Webview 面板正確顯示所有控件
- [ ] **AC-7** [manual] 開關切換正確控制監視狀態
- [ ] **AC-8** [manual] 配置變更實時生效
- [ ] **AC-9** [manual] 狀態和計數器實時更新

### 整合測試

- [ ] **AC-10** [manual] 在 Antigravity IDE 中，agent 停止後自動發送回復
- [ ] **AC-11** [manual] 在 VS Code + Copilot 中，agent 停止後自動發送回復

### 編譯檢查

- [ ] **AC-12** [build] `npm run compile` 無錯誤
- [ ] **AC-13** [build] `npm run lint` 無錯誤
- [ ] **AC-14** [build] 擴展可以成功安裝到 VS Code

---

## package.json 配置

```json
{
  "name": "auto-spin",
  "displayName": "Auto Spin",
  "description": "Automatically continue AI agent conversations",
  "version": "0.1.0",
  "engines": { "vscode": "^1.85.0" },
  "categories": ["Other"],
  "activationEvents": ["onStartupFinished"],
  "main": "./out/extension.js",
  "contributes": {
    "viewsContainers": {
      "activitybar": [{
        "id": "auto-spin",
        "title": "Auto Spin",
        "icon": "resources/icon.svg"
      }]
    },
    "views": {
      "auto-spin": [{
        "type": "webview",
        "id": "autoSpin.panel",
        "name": "Auto Spin"
      }]
    },
    "commands": [
      { "command": "autoSpin.start", "title": "Auto Spin: Start" },
      { "command": "autoSpin.stop", "title": "Auto Spin: Stop" },
      { "command": "autoSpin.toggle", "title": "Auto Spin: Toggle" }
    ]
  }
}
```

---

## 注意事項

1. **workspaceStorage 路徑不固定** — 需要動態查找，考慮用 `vscode.env` 或遍歷目錄
2. **FileSystemWatcher 性能** — 避免監視過多文件，只監視必要的聊天歷史
3. **Antigravity vs VS Code** — 兩者的聊天歷史路徑可能不同，需要測試
4. **isPartialQuery 行為** — 需要確認 `false` 是否真的立即提交，可能需要模擬 Enter 鍵作為備選
5. **Webview 安全** — 使用 CSP，避免 XSS

---

## 備選方案：輪詢 + 鍵盤模擬

如果 `workbench.action.chat.open` + `isPartialQuery: false` 無法自動提交消息，可以使用備選方案：

1. 使用 `workbench.action.chat.open` 打開聊天並填入文字
2. 使用 `vscode.commands.executeCommand('type', { text: '\n' })` 模擬 Enter 鍵

或者使用 macro 擴展的方式：
- `tshino/vscode-kb-macro` 可以錄製和播放按鍵序列
