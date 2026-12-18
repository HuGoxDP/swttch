# Bug evidence: --mcp-config receives inline JSON instead of a file path

Collected 2026-11-28. Read-only evidence collection; no existing repository file was modified. This report file is the only artifact written.

## 0. One-line conclusion

Plugin 0.38.2 (running in IntelliJ IDEA 2026.2 today) builds --mcp-config with inline JSON, and on win32 the CLI is spawned through cmd.exe, which strips the JSON double-quote characters. Claude CLI therefore receives the JSON as plain text, treats it as a path, and fails with "Invalid MCP configuration: MCP config file not found". The working tree already holds an uncommitted fix (writeWin32McpConfigFile) that is NOT in HEAD (2da4c846, v0.38.2-7-g2da4c846).

## 1. Where this plugin writes logs (from logging.md)

- Backend + WebView combined log: CCG_HOME/logs or, when CCG_HOME is unset, ~/.claude-code-gui/logs.
  - Active file per backend process: server-PID.log; archives server-PID-TIMESTAMP.log.gz.
  - On this machine: C:\Users\HuGox\.claude-code-gui\logs. CCG_HOME was empty (echo printed nothing after CCG_HOME=).
- Backend lifecycle events: C:\Users\HuGox\.claude-code-gui\logs\lifecycle.log (lines "start pid=... mode=JetBrains port=... hostPid=... webviewDir=...").
- IDE log: LOCALAPPDATA\JetBrains\PRODUCT\log\idea*.log. Kotlin copies backend stderr there as "INFO - STDERR - [Node.js] ...".
- Log line format: ISO timestamp, LEVEL, [source][sessionId], message.

## 2. Log paths searched

| Path | Result |
|---|---|
| C:\Users\HuGox\.claude-code-gui\logs\*.log (42 files) | 8 hits "Invalid MCP configuration" in 4 files; 20 hits "mcpServers" in 6 files |
| C:\Users\HuGox\.claude-code-gui\logs\lifecycle.log | no match for mcp / mcpServers / Invalid MCP configuration |
| C:\Users\HuGox\AppData\Local\JetBrains\IntelliJIdea2026.2\log\idea.log | PRIMARY INCIDENT TODAY (16:56:29 local) |
| C:\Users\HuGox\AppData\Local\JetBrains\IntelliJIdea2026.2\log\idea.1.log | match 2026-11-24 12:44:47 |
| C:\Users\HuGox\AppData\Local\JetBrains\IntelliJIdea2026.2\log\idea.2.log | mcpServers hits only, no failure |
| C:\Users\HuGox\AppData\Local\JetBrains\PyCharm2026.3\log\idea.log | match 2026-11-24 12:51:22 |
| C:\Users\HuGox\AppData\Local\JetBrains\WebStorm2026.3\log\idea.log | no match for Invalid MCP configuration (only the working file-path form) |
| C:\Users\HuGox\AppData\Local\JetBrains\WebStorm2026.3\log\idea.1.log | working file-path form |
| C:\Users\HuGox\AppData\Local\JetBrains\WebStorm2026.3\log\idea.2.log | inline-JSON failures 2026-11-24 10:29, 10:36, 10:50 |
| C:\Users\HuGox\AppData\Local\JetBrains\Rider2026.3\log\idea*.log | session-manager-mcp hits only; no failure |
| RustRover2026.3, PyCharm2026.2, Rider2026.2, WebStorm2026.2 | no match |

## 3. Primary incident (today, IntelliJ IDEA 2026.2, plugin 0.38.2)

Backend log: C:\Users\HuGox\.claude-code-gui\logs\server-15016.log (UTC timestamps).
IDE log: C:\Users\HuGox\AppData\Local\JetBrains\IntelliJIdea2026.2\log\idea.log (local time = UTC+1).

server-15016.log lines 100-134, verbatim:

    2026-11-28T15:56:29.965Z ERROR [node-backend] conn-1-1795881176580 unsubscribed from session e0f8305e-25f0-470c-8fde-6c038fa0b707 (subscribers: 0)
    2026-11-28T15:56:29.965Z ERROR [node-backend] Session e0f8305e-25f0-470c-8fde-6c038fa0b707 has no subscribers, scheduling cleanup in 30000ms
    2026-11-28T15:56:29.965Z ERROR [node-backend] conn-1-1795881176580 subscribed to session 43481cad-6f6c-4ce1-9291-ff545e6bf070 (subscribers: 1)
    2026-11-28T15:56:29.969Z ERROR [node-backend] Starting Claude CLI process (-p interactive)...
    2026-11-28T15:56:29.969Z ERROR [node-backend] Working directory: E:/Projects/IdeaProjects/swttch
    2026-11-28T15:56:29.969Z ERROR [node-backend] Session: 43481cad-6f6c-4ce1-9291-ff545e6bf070 (--session-id)
    2026-11-28T15:56:29.971Z ERROR [node-backend] Command: claude -p --output-format stream-json --input-format stream-json --verbose --include-partial-messages --permission-prompt-tool stdio --session-id 43481cad-6f6c-4ce1-9291-ff545e6bf070 --permission-mode acceptEdits --thinking-display summarized --mcp-config {"mcpServers":{"swttch_session_mgmt":{"command":"C:\\Program Files\\nodejs\\node.exe","args":["C:\\Program Files\\nodejs\\node_modules\\@swttch\\session-manager-mcp\\src\\cli.js","--area","session_mgmt"],"env":{"SWTTCH_SESSION_ID":"43481cad-6f6c-4ce1-9291-ff545e6bf070"}},"swttch_session":{"command":"C:\\Program Files\\nodejs\\node.exe","args":["C:\\Program Files\\nodejs\\node_modules\\@swttch\\session-manager-mcp\\src\\cli.js","--area","session"],"env":{"SWTTCH_SESSION_ID":"43481cad-6f6c-4ce1-9291-ff545e6bf070"}}}}
    2026-11-28T15:56:29.976Z ERROR [node-backend] Stripping inherited auth env from CLI: CLAUDE_CODE_OAUTH_TOKEN, CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR
    2026-11-28T15:56:30.002Z ERROR [node-backend] Claude CLI spawned with PID: 14024
    2026-11-28T15:56:30.009Z ERROR [node-backend] Sending to stdin: 225 bytes
    2026-11-28T15:56:30.020Z ERROR [node-backend] Sending control_request "generate_session_title" to stdin (request_id: backend_generate_session_title_1)
    2026-11-28T15:56:30.023Z ERROR [node-backend] Error loading prompt chain: {"errno":-4058,"code":"ENOENT","syscall":"stat","path":"C:\\Users\\HuGox\\.claude\\projects\\E--Projects-IdeaProjects-swttch\\43481cad-6f6c-4ce1-9291-ff545e6bf070.jsonl"}
    2026-11-28T15:56:29.892Z log [webview] [ChatStreamContext] New session created: 43481cad-6f6c-4ce1-9291-ff545e6bf070
    2026-11-28T15:56:29.892Z log [webview] [ChatStreamContext] Stream started: msg-1795881389892-02i3yelfi
    2026-11-28T15:56:30.006Z log [webview] [SessionLoader] Session reaction: {"currentSessionId":"43481cad-6f6c-4ce1-9291-ff545e6bf070","sessionChanged":true,"reconnected":false}
    2026-11-28T15:56:31.304Z ERROR [node-backend] Claude CLI stderr: Error: Invalid MCP configuration:
    MCP config file not found: E:\Projects\IdeaProjects\swttch\{mcpServers:{swttch_session_mgmt:{command:C:\Program Files\nodejs\node.exe,args:[C:\Program Files\nodejs\node_modules\@swttch\session-manager-mcp\src\cli.js,--area,session_mgmt],env:{SWTTCH_SESSION_ID:43481cad-6f6c-4ce1-9291-ff545e6bf070}},swttch_session:{command:C:\Program Files\nodejs\node.exe,args:[C:\Program Files\nodejs\node_modules\@swttch\session-manager-mcp\src\cli.js,--area,session],env:{SWTTCH_SESSION_ID:43481cad-6f6c-4ce1-9291-ff545e6bf070}}}}
    
    2026-11-28T15:56:31.345Z ERROR [node-backend] Claude CLI process exited with code: 1
    2026-11-28T15:56:31.365Z ERROR [node-backend] [DEBUG:bridge.request] method=SHOW_NOTIFICATION, rpcClients.size=1, client=readyState=1
    2026-11-28T15:56:31.366Z ERROR [node-backend] [DEBUG:bridge.request] sending: {"jsonrpc":"2.0","id":"rpc-4","method":"SHOW_NOTIFICATION","params":{"title":"1 создай отдельную ветку с тестовым преумиумом, чт","body":"Ошибка ответа","workingDir":"E:/Projects/IdeaProjects/swttch","panelId":"c24615e6-898a-42b0-bc95-5d96540c31ab"}}
    2026-11-28T15:56:31.347Z error [webview][43481cad-6f6c-4ce1-9291-ff545e6bf070] [ChatStreamContext] Stream error: {}
    2026-11-28T15:56:31.347Z log [webview][43481cad-6f6c-4ce1-9291-ff545e6bf070] [ChatStreamContext] Stream ended: msg-1795881389892-02i3yelfi
    2026-11-28T15:56:40.112Z ERROR [node-backend] [DEBUG:bridge.request] method=SET_PRIMARY_SELECTION, rpcClients.size=1, client=readyState=1
    2026-11-28T15:56:40.112Z ERROR [node-backend] [DEBUG:bridge.request] sending: {"jsonrpc":"2.0","id":"rpc-5","method":"SET_PRIMARY_SELECTION","params":{"text":"<redacted:1 chars>","workingDir":"E:/Projects/IdeaProjects/swttch"}}
    2026-11-28T15:56:42.595Z ERROR [node-backend] [DEBUG:bridge.request] method=SET_PRIMARY_SELECTION, rpcClients.size=1, client=readyState=1
    2026-11-28T15:56:42.596Z ERROR [node-backend] [DEBUG:bridge.request] sending: {"jsonrpc":"2.0","id":"rpc-6","method":"SET_PRIMARY_SELECTION","params":{"text":"<redacted:583 chars>","workingDir":"E:/Projects/IdeaProjects/swttch"}}
    2026-11-28T15:56:43.587Z ERROR [node-backend] [DEBUG:bridge.request] method=SET_CLIPBOARD, rpcClients.size=1, client=readyState=1
    2026-11-28T15:56:43.587Z ERROR [node-backend] [DEBUG:bridge.request] sending: {"jsonrpc":"2.0","id":"rpc-7","method":"SET_CLIPBOARD","params":{"text":"<redacted:583 chars>","html":"Service error: CLI_EXIT_ERROR - Error: Invalid MCP configuration:\nMCP config file not found: E:\\Projects\\IdeaProjects\\swttch\\{mcpServers:{swttch_session_mgmt:{command:C:\\Program Files\\nodejs\\node.exe,args:[C:\\Program Files\\nodejs\\node_modules\\@swttch\\session-manager-mcp\\src\\cli.js,--area,session_mgmt],env:{SWTTCH_SESSION_ID:43481cad-6f6c-4ce1-9291-ff545e6bf070}},swttch_session:{command:C:\\Program Files\\nodejs\\node.exe,args:[C:\\Program Files\\nodejs\\node_modules\\@swttch\\session-manager-mcp\\src\\cli.js,--area,session],env:{SWTTCH_SESSION_ID:43481cad-6f6c-4ce1-9291-ff545e6bf070}}}}","workingDir":"E:/Projects/IdeaProjects/swttch"}}
    2026-11-28T15:56:44.939Z ERROR [node-backend] [DEBUG:bridge.request] method=SET_PRIMARY_SELECTION, rpcClients.size=1, client=readyState=1
    2026-11-28T15:56:44.939Z ERROR [node-backend] [DEBUG:bridge.request] sending: {"jsonrpc":"2.0","id":"rpc-8","method":"SET_PRIMARY_SELECTION","params":{"text":"<redacted:583 chars>","workingDir":"E:/Projects/IdeaProjects/swttch"}}
    2026-11-28T15:56:47.028Z ERROR [node-backend] conn-1-1795881176580 reported its screen hidden
    2026-11-28T15:56:59.977Z ERROR [node-backend] Session e0f8305e-25f0-470c-8fde-6c038fa0b707 cleaned up
    2026-11-28T15:57:00.024Z ERROR [node-backend] generate_session_title unavailable for 43481cad-6f6c-4ce1-9291-ff545e6bf070: control_response timed out after 30000ms (backend_generate_session_title_1)
    2026-11-28T15:58:30.044Z ERROR [node-backend] Gave up waiting for transcript of session 43481cad-6f6c-4ce1-9291-ff545e6bf070 after 120000ms

Event order: subscribe session, spawn CLI (PID 14024) with inline JSON, stdin writes, about 1.3 s later CLI stderr reports the JSON as a missing file, exit code 1, error notification and stream error.

### argv corruption evidence (the discriminating detail)

Log line 106 shows the argv the backend intended: quoted JSON with doubled backslashes. The CLI error on line 116 shows what the CLI actually received: every double quote gone, every doubled backslash collapsed to a single one. That is the signature of a second Windows command-line parse through cmd.exe (Node shell:true / job wrapper). The result is no longer valid JSON, so the CLI falls back to treating the token as a file path. The uncommitted fix states the same cause: on win32 the chat CLI is started through cmd.exe, which strips the JSON double-quote characters.

## 4. Recurrences (same bug, earlier days, other projects)

All show "Command: ... --mcp-config {json}" immediately followed by "MCP config file not found".

| Backend log | Timestamp (UTC) | Working dir in error | Session |
|---|---|---|---|
| C:\Users\HuGox\.claude-code-gui\logs\server-15016.log (106/116) | 2026-11-28T15:56:29 / 15:56:31 | E:\Projects\IdeaProjects\swttch | 43481cad-... |
| C:\Users\HuGox\.claude-code-gui\logs\server-21636.log (85/94) | 2026-11-24T11:51:21 / 11:51:22 | E:\Projects\PycharmProjects\DiplomLatex | 4df27e56-... |
| C:\Users\HuGox\.claude-code-gui\logs\server-22544.log (93/100) | 2026-11-24T11:44:46 / 11:44:47 | E:\Projects\IdeaProjects\swttch | e0f8305e-... |
| C:\Users\HuGox\.claude-code-gui\logs\server-25744.log (244/255 and 299/310 on --resume) | 2026-11-24T09:50:55 / 09:50:59 and 09:51:30 / 09:51:44 | E:\Projects\WebstormProjects\WebEngine | 10f99320-... |

Verbatim pair from server-21636.log lines 85 and 94-95:

    2026-11-24T11:51:21.154Z ERROR [node-backend] Command: claude -p --output-format stream-json --input-format stream-json --verbose --include-partial-messages --permission-prompt-tool stdio --session-id 4df27e56-4201-4a49-8667-b7f1ea2594a3 --thinking-display summarized --mcp-config {"mcpServers":{"swttch_session_mgmt":{"command":"C:\\Program Files\\nodejs\\node.exe","args":["C:\\Program Files\\nodejs\\node_modules\\@swttch\\session-manager-mcp\\src\\cli.js","--area","session_mgmt"],"env":{"SWTTCH_SESSION_ID":"4df27e56-4201-4a49-8667-b7f1ea2594a3"}},"swttch_session":{"command":"C:\\Program Files\\nodejs\\node.exe","args":["C:\\Program Files\\nodejs\\node_modules\\@swttch\\session-manager-mcp\\src\\cli.js","--area","session"],"env":{"SWTTCH_SESSION_ID":"4df27e56-4201-4a49-8667-b7f1ea2594a3"}}}}
    2026-11-24T11:51:22.980Z ERROR [node-backend] Claude CLI stderr: Error: Invalid MCP configuration:
    MCP config file not found: E:\Projects\PycharmProjects\DiplomLatex\{mcpServers:{swttch_session_mgmt:{command:C:\Program Files\nodejs\node.exe,args:[C:\Program Files\nodejs\node_modules\@swttch\session-manager-mcp\src\cli.js,--area,session_mgmt],env:{SWTTCH_SESSION_ID:4df27e56-4201-4a49-8667-b7f1ea2594a3}},swttch_session:{command:C:\Program Files\nodejs\node.exe,args:[C:\Program Files\nodejs\node_modules\@swttch\session-manager-mcp\src\cli.js,--area,session],env:{SWTTCH_SESSION_ID:4df27e56-4201-4a49-8667-b7f1ea2594a3}}}}

IDE copies of the same failures:

- C:\Users\HuGox\AppData\Local\JetBrains\IntelliJIdea2026.2\log\idea.1.log:50893-50897 - 2026-11-24 12:44:47, working dir E:\Projects\IdeaProjects\swttch, session e0f8305e.
- C:\Users\HuGox\AppData\Local\JetBrains\PyCharm2026.3\log\idea.log:23512-23518 - 2026-11-24 12:51:22, working dir E:\Projects\PycharmProjects\DiplomLatex, session 4df27e56.
- C:\Users\HuGox\AppData\Local\JetBrains\WebStorm2026.3\log\idea.2.log:3681 and following - 2026-11-24 10:29:32, 10:36:53, 10:50:55 inline-JSON invocations.

## 5. Contrast: the working form (file path) appears in the same logs

C:\Users\HuGox\AppData\Local\JetBrains\WebStorm2026.3\log\idea.log:810 - 2026-11-26 16:19:06:

    2026-11-26 16:19:06,041 [ 288443]   INFO - STDERR - [Node.js] [node-backend] Command: claude -p --output-format stream-json --input-format stream-json --verbose --include-partial-messages --permission-prompt-tool stdio --resume 2d7dfb6e-038d-4ec8-8f34-6a6b4856ab75 --permission-mode auto --model claude-opus-5-5 --thinking-display summarized --mcp-config C:\Users\HuGox\.claude-code-gui\mcp-config\247ad563-18ff-4246-a119-5974ebb47ad6.json

Earlier working invocations, same pattern (a real .json path, no error after it):

- C:\Users\HuGox\AppData\Local\JetBrains\WebStorm2026.3\log\idea.1.log lines 15391, 19361, 33295, 38454, 42640, 43591, 46230
- C:\Users\HuGox\AppData\Local\JetBrains\Rider2026.3\log\idea.6.log lines 54771, 56399

C:\Users\HuGox\.claude-code-gui\mcp-config\ holds 13 one-file-per-spawn configs, 520 bytes each, e.g. 47fe3e23-87e0-4aee-a1f8-09e684b82d1e.json (2026-11-27 12:59):

    {"mcpServers":{"swttch_session_mgmt":{"command":"C:\\Program Files\\nodejs\\node.exe","args":["C:\\Program Files\\nodejs\\node_modules\\@swttch\\session-manager-mcp\\src\\cli.js","--area","session_mgmt"],"env":{"SWTTCH_SESSION_ID":"55b14672-74cf-45ca-a1f5-10b4795f62b5"}},"swttch_session":{"command":"C:\\Program Files\\nodejs\\node.exe","args":["C:\\Program Files\\nodejs\\node_modules\\@swttch\\session-manager-mcp\\src\\cli.js","--area","session"],"env":{"SWTTCH_SESSION_ID":"55b14672-74cf-45ca-a1f5-10b4795f62b5"}}}}

Note: the file-path form starts appearing 2026-11-24 around 15:15, i.e. from a dev build carrying the fix, while released 0.38.2 still emits inline JSON.

## 6. Leftover file whose name contains mcpServers

- find E:/Projects/IdeaProjects/swttch -maxdepth 3 with -name "*mcpServers*" or -name "*mcp*config*" -> NO MATCH.
- git status --porcelain in the repo -> NO untracked file with such a name (only test-sponsor.ts, test-sponsor.test.ts, setTestSponsor.ts, TestSponsorToggle.tsx).
- find C:/Users/HuGox -maxdepth 6 -name "*mcpServers*" -> 7 matches, all unrelated JetBrains settings files: AppData/Roaming/JetBrains/PRODUCT/options/llm.mcpServers.xml for IntelliJ, PyCharm 2026.2 and 2026.3, Rider 2026.2 and 2026.3, WebStorm 2026.2 and 2026.3.
- Conclusion: no file was ever created with the JSON as its filename. On Windows such a name is impossible anyway (backslash and colon are illegal in file names), which is why the CLI reports the whole string as a missing path instead of creating anything.

## 7. Versions and build

"Loaded custom plugins" lines containing "Claude Code with GUI (...)":

| IDE / log line | Timestamp | Plugin version | Outcome in that log |
|---|---|---|---|
| IntelliJ IDEA 2026.2, idea.log:2404 | 2026-11-28 16:52:35 | 0.38.2 | BUG REPRODUCED at 16:56:29 |
| WebStorm 2026.3, idea.log:9948 | 2026-11-28 16:51:59 | 0.38.4 | not reproduced |
| WebStorm 2026.3, idea.log:10382 | 2026-11-28 17:02:41 | 0.38.5 | no CLI spawn after load |
| WebStorm 2026.3, idea.log:2741 | 2026-11-27 10:47:21 | 0.38.3 | not reproduced |

Backend correlation, C:\Users\HuGox\.claude-code-gui\logs\lifecycle.log:

    2026-11-28T15:52:53.616Z start pid=15016 mode=JetBrains port=60792 hostPid=21132 webviewDir=C:\Users\HuGox\AppData\Local\JetBrains\IntelliJIdea2026.2\plugins\claude-code-gui\0.38.2\webview

So the failing backend PID 15016 was started from the 0.38.2 plugin in IntelliJ; its log file is server-15016.log. Plugin jars referenced elsewhere: AppData/Roaming/JetBrains/WebStorm2026.3/plugins/swttch/lib/swttch-0.38.4.jar.

Environment: Node v24.20.0; Claude CLI 2.1.332 (Claude Code) at C:\Users\HuGox\.local\bin\claude.exe; @swttch/session-manager-mcp 0.5.6 at C:\Program Files\nodejs\node_modules\@swttch\session-manager-mcp; CCG_HOME unset.

## 8. Code correlation (read-only; explains why 0.38.2 fails)

- git rev-parse --short HEAD -> 2da4c846; git describe -> v0.38.2-7-g2da4c846.
- backend/src/core/claude-process.ts:552 at HEAD (upstream, unchanged): returns the pair --mcp-config and JSON.stringify({ mcpServers }) - inline JSON, no win32 file step.
- git show HEAD:backend/src/core/claude-process.ts piped to grep writeWin32McpConfigFile -> NO MATCH; git log -S writeWin32McpConfigFile -> NO COMMITS. The function exists only in the working tree.
- Working tree (uncommitted; git status shows modified claude-process.ts and modified win-job.ts) adds writeWin32McpConfigFile (claude-process.ts:562-572), calls it at line 918 for process.platform == win32, adds quoteWin32Arg in win-job.ts, and deletes the temp file on proc.once exit.
- The fix doc comment states the root cause directly: on win32 the chat CLI is started through cmd.exe, which strips the JSON double-quote characters, so the CLI received the unquoted object text and reported it as a config file that does not exist.

## 9. Pattern hit table (for verification)

C:\Users\HuGox\.claude-code-gui\logs\*.log (42 files):

- "Invalid MCP configuration": 8 hits in server-15016.log, server-21636.log, server-22544.log, server-25744.log.
- "mcpServers": 20 hits in server-10224.log, server-15016.log, server-15916.log, server-21636.log, server-22544.log, server-25744.log.
- "session-manager-mcp": 57 hits across 10 files.
- "SWTTCH_SESSION_ID": 32 hits across 5 files.
- "--mcp-config": 155 hits across 17 files.
- Bare "mcp": appears in many files from unrelated messages, so it was not counted.

All JetBrains idea*.log files:

- "Invalid MCP configuration": 13 hits in IntelliJIdea2026.2 idea.log and idea.1.log, PyCharm2026.3 idea.log, WebStorm2026.3 idea.2.log.
- "mcpServers": 23 hits in the same four plus IntelliJIdea2026.2 idea.2.log.
- "SWTTCH_SESSION_ID": 42 hits across four files.
- "--mcp-config": 32 hits across 10 files.
- NO MATCH for "Invalid MCP configuration" in WebStorm2026.3 idea.log, Rider2026.3 idea*.log, RustRover2026.3, PyCharm2026.2, Rider2026.2, WebStorm2026.2.
- NO MATCH for mcp / mcpServers in lifecycle.log.

## 10. Commands used (read-only)

    grep -n -i -E "Invalid MCP configuration|MCP config file not found|Command: claude" C:/Users/HuGox/.claude-code-gui/logs/server-15016.log
    grep -rn "mcp-config" "C:/Users/HuGox/AppData/Local/JetBrains/"*/log/idea*.log
    grep -l -i "Invalid MCP configuration" C:/Users/HuGox/.claude-code-gui/logs/*.log
    git show HEAD:backend/src/core/claude-process.ts | grep -n "mcp-config"
    git log --oneline -5 -S writeWin32McpConfigFile -- backend/src/core/claude-process.ts
    find "E:/Projects/IdeaProjects/swttch" -maxdepth 3 -name "*mcpServers*" -o -maxdepth 3 -name "*mcp*config*"
    find "C:/Users/HuGox" -maxdepth 6 -name "*mcpServers*"
