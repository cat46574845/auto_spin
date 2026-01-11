import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {
    console.log('Command Probe extension activated');

    // 創建輸出通道
    const outputChannel = vscode.window.createOutputChannel('Command Probe');

    // 命令 1: 列出所有命令
    context.subscriptions.push(
        vscode.commands.registerCommand('commandProbe.listAll', async () => {
            outputChannel.show();
            outputChannel.appendLine('=== Listing ALL Available Commands ===');
            outputChannel.appendLine(`Timestamp: ${new Date().toISOString()}\n`);

            const commands = await vscode.commands.getCommands(true);
            outputChannel.appendLine(`Total commands: ${commands.length}\n`);

            // 按前綴分組
            const grouped: Record<string, string[]> = {};
            for (const cmd of commands) {
                const prefix = cmd.split('.')[0] || 'other';
                if (!grouped[prefix]) {
                    grouped[prefix] = [];
                }
                grouped[prefix].push(cmd);
            }

            // 輸出分組統計
            outputChannel.appendLine('=== Command Prefixes ===');
            const sortedPrefixes = Object.keys(grouped).sort((a, b) => 
                grouped[b].length - grouped[a].length
            );
            for (const prefix of sortedPrefixes) {
                outputChannel.appendLine(`${prefix}: ${grouped[prefix].length} commands`);
            }

            // 保存完整列表到文件
            const outputPath = path.join(context.extensionPath, 'all_commands.txt');
            fs.writeFileSync(outputPath, commands.sort().join('\n'));
            outputChannel.appendLine(`\nFull list saved to: ${outputPath}`);

            vscode.window.showInformationMessage(
                `Found ${commands.length} commands. Check Output panel.`
            );
        })
    );

    // 命令 2: 列出 Antigravity 相關命令
    context.subscriptions.push(
        vscode.commands.registerCommand('commandProbe.listAntigravity', async () => {
            outputChannel.show();
            outputChannel.appendLine('\n=== Antigravity / Agent Related Commands ===');
            outputChannel.appendLine(`Timestamp: ${new Date().toISOString()}\n`);

            const commands = await vscode.commands.getCommands(true);

            // 過濾關鍵詞
            const keywords = [
                'antigravity',
                'agent',
                'gemini',
                'ai',
                'copilot',
                'chat',
                'inline',
                'accept',
                'approve',
                'execute',
                'run',
                'terminal',
                'playground'
            ];

            const filtered: Record<string, string[]> = {};
            for (const keyword of keywords) {
                filtered[keyword] = commands.filter(cmd => 
                    cmd.toLowerCase().includes(keyword)
                );
            }

            // 輸出結果
            for (const [keyword, cmds] of Object.entries(filtered)) {
                if (cmds.length > 0) {
                    outputChannel.appendLine(`\n--- '${keyword}' (${cmds.length}) ---`);
                    for (const cmd of cmds.sort()) {
                        outputChannel.appendLine(`  ${cmd}`);
                    }
                }
            }

            // 保存到文件
            const outputPath = path.join(context.extensionPath, 'antigravity_commands.txt');
            const content = Object.entries(filtered)
                .filter(([, cmds]) => cmds.length > 0)
                .map(([keyword, cmds]) => 
                    `=== ${keyword} (${cmds.length}) ===\n${cmds.sort().join('\n')}`
                )
                .join('\n\n');
            fs.writeFileSync(outputPath, content);
            outputChannel.appendLine(`\nSaved to: ${outputPath}`);

            const totalFiltered = new Set(Object.values(filtered).flat()).size;
            vscode.window.showInformationMessage(
                `Found ${totalFiltered} related commands. Check Output panel.`
            );
        })
    );

    // 命令 3: 列出 Chat 相關命令
    context.subscriptions.push(
        vscode.commands.registerCommand('commandProbe.listChat', async () => {
            outputChannel.show();
            outputChannel.appendLine('\n=== Chat Specific Commands ===');
            outputChannel.appendLine(`Timestamp: ${new Date().toISOString()}\n`);

            const commands = await vscode.commands.getCommands(true);

            const chatCommands = commands.filter(cmd => 
                cmd.toLowerCase().includes('chat') ||
                cmd.toLowerCase().includes('workbench.action.chat') ||
                cmd.toLowerCase().includes('inlinechat')
            ).sort();

            outputChannel.appendLine(`Found ${chatCommands.length} chat commands:\n`);
            for (const cmd of chatCommands) {
                outputChannel.appendLine(`  ${cmd}`);
            }

            // 特別查找 workbench.action.chat.open
            outputChannel.appendLine('\n=== Key Commands for Auto Spin ===');
            const keyCommands = [
                'workbench.action.chat.open',
                'workbench.action.chat.newChat',
                'workbench.action.chat.submit',
                'workbench.action.chat.sendToNewChat',
                'inlineChat.start',
                'inlineChat.accept',
                'inlineChat.close'
            ];

            for (const key of keyCommands) {
                const exists = commands.includes(key);
                outputChannel.appendLine(`  ${exists ? '✓' : '✗'} ${key}`);
            }

            // 保存到文件
            const outputPath = path.join(context.extensionPath, 'chat_commands.txt');
            fs.writeFileSync(outputPath, chatCommands.join('\n'));
            outputChannel.appendLine(`\nSaved to: ${outputPath}`);
        })
    );

    // 命令 4: 測試發送聊天消息
    context.subscriptions.push(
        vscode.commands.registerCommand('commandProbe.testChatSend', async () => {
            outputChannel.show();
            outputChannel.appendLine('\n=== Testing Chat Send ===');
            outputChannel.appendLine(`Timestamp: ${new Date().toISOString()}\n`);

            const testMessage = 'Hello from Command Probe! This is a test message.';

            try {
                // 方法 1: 使用 workbench.action.chat.open
                outputChannel.appendLine('Attempting: workbench.action.chat.open');
                await vscode.commands.executeCommand('workbench.action.chat.open', {
                    query: testMessage,
                    isPartialQuery: false
                });
                outputChannel.appendLine('  ✓ Command executed successfully');
            } catch (err) {
                outputChannel.appendLine(`  ✗ Error: ${err}`);
            }

            vscode.window.showInformationMessage('Check if the chat received the test message!');
        })
    );

    // 啟動時自動探測
    setTimeout(async () => {
        outputChannel.show();
        outputChannel.appendLine('=== Auto Probe on Startup ===');
        outputChannel.appendLine(`Extension Path: ${context.extensionPath}`);
        outputChannel.appendLine(`Timestamp: ${new Date().toISOString()}\n`);

        const commands = await vscode.commands.getCommands(true);
        
        // 快速統計
        const stats = {
            total: commands.length,
            antigravity: commands.filter(c => c.includes('antigravity')).length,
            agent: commands.filter(c => c.includes('agent')).length,
            chat: commands.filter(c => c.includes('chat')).length,
            gemini: commands.filter(c => c.includes('gemini')).length
        };

        outputChannel.appendLine('Quick Stats:');
        outputChannel.appendLine(`  Total commands: ${stats.total}`);
        outputChannel.appendLine(`  'antigravity': ${stats.antigravity}`);
        outputChannel.appendLine(`  'agent': ${stats.agent}`);
        outputChannel.appendLine(`  'chat': ${stats.chat}`);
        outputChannel.appendLine(`  'gemini': ${stats.gemini}`);
        
        outputChannel.appendLine('\nRun "Command Probe: List Antigravity Commands" for details.');
    }, 2000);
}

export function deactivate() {}
