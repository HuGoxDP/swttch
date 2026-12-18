# Bug: MCP config JSON string handed to the CLI where a file path is required (Node backend)

- Repo: `E:\Projects\IdeaProjects\swttch`
- Task: find, do not fix. Read-only investigation.
- Date: 2026-11-28
- Verbatim symptom:
  `Invalid MCP configuration: MCP config file not found: E:\Projects\IdeaProjects\swttch\{mcpServers:{swttch_session_mgmt:{command:C:\Program Files\nodejs\node.exe,args:[C:\Program Files\nodejs\node_modules\@swttch\session-manager-mcp\src\cli.js,--area,session_mgmt],env:{SWTTCH_SESSION_ID:43481cad-...}},...}}`

## Verdict (short)

There is exactly **ONE** construction site for this MCP config in the whole backend:
`buildSessionMcpArgs` in `backend/src/core/claude-process.ts`. It **JSON.stringify's the object and
returns it as the value of `--mcp-config`** (case **(b)**, inline JSON, no file). In **HEAD** that
inline JSON is pushed straight onto the chat CLI argv (HEAD line 894), and on win32 the chat CLI is
launched through the Job Object wrapper -> `cmd.exe /d /s /c "<cmdline>"`, which strips the JSON's
`"` characters. The CLI then sees `{mcpServers:{...}}` as a path, resolves it relative to the cwd,
and reports exactly the message above with the repo root prefixed.

The **working tree already contains an uncommitted fix** (`writeWin32McpConfigFile`, working-tree
lines 562-572 + call site 917-920) which writes the JSON to `<CCG_HOME>/mcp-config/<uuid>.json` and
passes the path (case **(a)**, file + path). It is **NOT in HEAD** (`git show HEAD:...` has zero
hits for `writeWin32McpConfigFile`), so any build from a clean checkout still ships the bug.

## 1. The construction site (inline JSON)

`E:\Projects\IdeaProjects\swttch\backend\src\core\claude-process.ts`

Working tree lines 522-553 (identical text in HEAD at lines 518-549):

```ts
522: export function buildSessionMcpArgs(
523:   inherited: NodeJS.ProcessEnv,
524:   sessionId: string,
525:   installed?: InstalledSessionMcp | null,
526: ): string[] {
527:   const bin = inherited.SWTTCH_SESSION_MCP_BIN || installed?.entry;
528:   if (!bin) return [];
529:   const nodeCommand = inherited.SWTTCH_SESSION_MCP_BIN
530:     ? inherited.SWTTCH_SESSION_MCP_NODE || 'node'
531:     : process.execPath;
532:   const requested = inherited.SWTTCH_SESSION_MCP_BIN
533:     ? inherited.SWTTCH_SESSION_MCP_AREAS
534:       ? inherited.SWTTCH_SESSION_MCP_AREAS.split(',').map((a) => a.trim())
535:       : [...SESSION_MCP_AREAS]
536:     : installed!.areas;
537:   const areas = requested.filter((a) => /^[a-z][a-z0-9_]*$/.test(a));
538:   if (areas.length === 0) return [];
539:   const env: Record<string, string> = { SWTTCH_SESSION_ID: sessionId };
540:   if (inherited.CCG_HOME) env.CCG_HOME = inherited.CCG_HOME;
541:   if (inherited.CLAUDE_CONFIG_DIR) env.CLAUDE_CONFIG_DIR = inherited.CLAUDE_CONFIG_DIR;
542:   // A host that runs this backend with Electron as node needs the server to run the same way.
543:   if (inherited.ELECTRON_RUN_AS_NODE) env.ELECTRON_RUN_AS_NODE = inherited.ELECTRON_RUN_AS_NODE;
544:   const mcpServers: Record<string, unknown> = {};
545:   for (const area of areas) {
546:     mcpServers[`swttch_${area}`] = {
547:       command: nodeCommand,
548:       args: [bin, '--area', area],
549:       env,
550:     };
551:   }
552:   return ['--mcp-config', JSON.stringify({ mcpServers })];
553: }
```

**Line 552 is the defect surface:** `JSON.stringify({ mcpServers })` as the argv value.

## 2. How the value reaches the process (HEAD vs working tree)

### 2a. HEAD (committed code, the bug)

`git show HEAD:backend/src/core/claude-process.ts` - `ensureClaudeProcess` lines 888-896:

```
888:   const args = buildClaudeArgs(sessionFlag, targetSessionId, inputMode, model, effortLevel, thinkingDisplay);
889:   // An installed-and-enabled session MCP is looked up per spawn: the setting is the user's, and a
890:   // change must apply to the next CLI that starts without restarting this backend.
891:   const installedSessionMcp = process.env.SWTTCH_SESSION_MCP_BIN
892:     ? null
893:     : await resolveInstalledSessionMcp(workingDir).catch(() => null);
894:   args.push(...buildSessionMcpArgs(process.env, targetSessionId, installedSessionMcp));
895:
896:   console.error('[node-backend]', `Command: ${Claude.command} ${args.join(' ')}`);
```

No file is written; the JSON string IS the argument. It then goes to `Claude.spawnAuthed`
(HEAD lines ~903-918) with the win32 job session id.

### 2b. Working tree (uncommitted fix present)

`backend/src/core/claude-process.ts` lines 911-920:

```ts
911:   const args = buildClaudeArgs(sessionFlag, targetSessionId, inputMode, model, effortLevel, thinkingDisplay);
912:   // An installed-and-enabled session MCP is looked up per spawn: the setting is the user's, and a
913:   // change must apply to the next CLI that starts without restarting this backend.
914:   const installedSessionMcp = process.env.SWTTCH_SESSION_MCP_BIN
915:     ? null
916:     : await resolveInstalledSessionMcp(workingDir).catch(() => null);
917:   const sessionMcp = process.platform === 'win32'
918:     ? await writeWin32McpConfigFile(buildSessionMcpArgs(process.env, targetSessionId, installedSessionMcp))
919:     : { args: buildSessionMcpArgs(process.env, targetSessionId, installedSessionMcp), file: null };
920:   args.push(...sessionMcp.args);
```

and the helper, working-tree lines 555-572:

```ts
555: /**
556:  * Windows only: moves inline `--mcp-config` JSON into a file and passes its path, the CLI's
557:  * other documented form of the flag. On win32 the chat CLI is started through cmd.exe, which
558:  * strips the JSON's `"` characters, so the CLI received `{mcpServers:{...}}` and reported it as
559:  * a config file that does not exist. Returns the args to use and the file to delete once the CLI
560:  * exits (null when nothing was written).
561:  */
562: export async function writeWin32McpConfigFile(
563:   args: string[],
564: ): Promise<{ args: string[]; file: string | null }> {
565:   if (args[0] !== '--mcp-config' || args.length !== 2) return { args, file: null };
566:   const dir = join(ccgHomeDir(), 'mcp-config');
567:   await mkdir(dir, { recursive: true });
568:   // One file per spawn, so an exiting CLI never deletes the file a restarted one is about to read.
569:   const file = join(dir, `${randomUUID()}.json`);
570:   await writeFile(file, args[1], 'utf-8');
571:   return { args: ['--mcp-config', file], file };
572: }
```

Cleanup of the temp file, working-tree lines 951-954:

```ts
951:   if (sessionMcp.file) {
952:     const file = sessionMcp.file;
953:     proc.once('exit', () => void rm(file, { force: true }).catch(() => {}));
954:   }
```

`git diff --stat` confirms this is uncommitted work:
`backend/src/core/claude-process.ts | 33 +++++++++++++++-`,
`backend/src/core/__tests__/session-mcp-args.test.ts | 44 ++++++++++++++++++++-`,
`backend/src/core/__tests__/win-job.test.ts | 14 +++++++`,
`backend/src/core/win-job.ts | 28 ++++++++++----`.

## 3. The spawn path that destroys the JSON (why the quotes vanish)

1. `backend/src/core/claude.ts` lines 131-143 - `Claude.spawn` routes a chat CLI (it is given a
   `win32JobSessionId`) on win32 to `spawnWin32JobCli`:

```ts
131:   static spawn(args: string[], options?: SpawnOptions, win32JobSessionId?: string): ChildProcess {
132:     const cwd = resolveWslCwd(options?.cwd);
133:     const merged = { ...Claude.env, ...options?.env };
134:     const env = { ...merged, ...utf8BashEnv(merged) };
135:     const proc =
136:       process.platform === 'win32' && win32JobSessionId
137:         ? spawnWin32JobCli(Claude.command, args, win32JobSessionId, { ...options, cwd, env })
138:         : cpSpawn(Claude.command, args, {
139:             ...consoleSafeExecOptions(options),
140:             cwd,
141:             shell: options?.shell ?? (process.platform === 'win32'),
142:             env,
143:           });
```

2. `backend/src/core/win-job.ts` lines 149-169 - the Job Object wrapper receives the joined
   command line in `CCG_JOB_CMDLINE`:

```ts
149: export function spawnWin32JobCli(
150:   command: string,
151:   args: string[],
152:   sessionId: string,
153:   options: SpawnOptions,
154: ): ChildProcess {
155:   const cmdline = buildWin32CmdLine(command, args);
156:   const wrapper = jobWrapperPath();
...
165:   return cpSpawn(
166:     'powershell.exe',
167:     ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', wrapper, sessionId],
168:     { ...consoleSafeExecOptions(options), shell: false, env: { ...options.env, CCG_JOB_CMDLINE: cmdline } },
169:   );
```

3. **HEAD** `backend/src/core/win-job.ts` lines 20-30 - the joining does **no** per-arg quoting
   (verbatim from `git show HEAD:backend/src/core/win-job.ts`):

```
 * The exact `cmd /d /s /c "<...>"` payload. Mirrors Node's own win32 shell:true
 * construction: command + args joined by spaces with NO per-arg re-quoting, wrapped
 * as a single verbatim string by the wrapper. Reproducing that byte-for-byte keeps
 * the CLI's argv identical to the pre-job spawn (chat args are simple tokens).
 */
export function buildWin32CmdLine(command: string, args: string[]): string {
  return [command, ...args].join(' ');
}
```

4. `backend/src/core/win-job-wrapper.ps1` (tail) - the joined line is handed to cmd.exe:

```powershell
$psi = New-Object Diagnostics.ProcessStartInfo
$psi.FileName = 'cmd.exe'
# cmd resolves the claude launcher via PATHEXT exactly as the pre-job spawn did.
$psi.Arguments = '/d /s /c "' + $cmdline + '"'
```

`cmd.exe` consumes every `"` in the JSON as a quoting toggle, so the CLI receives
`{mcpServers:{...}}` as a bare token. The CLI resolves it as a relative path against the cwd
(`E:\Projects\IdeaProjects\swttch`), which is why the reported path starts with the repo root.

5. The current test suite documents exactly this behavior (working tree
   `backend/src/core/__tests__/win-job.test.ts` lines 59-61):

```ts
59:   it('leaves an argument containing a quote as it is, since no escaping survives cmd.exe', () => {
60:     expect(buildWin32CmdLine('claude', ['{"a": 1}'])).toBe('claude {"a": 1}');
61:   });
```

And the same file lines 49-53 asserts the uncommitted file-path form:

```ts
49:   it('quotes an argument that holds a space, so a path under a user folder with a space stays one argument', () => {
50:     expect(buildWin32CmdLine('claude', ['--mcp-config', 'C:\Users\John Doe\.claude-code-gui\mcp-config\a.json'])).toBe(
51:       'claude --mcp-config "C:\Users\John Doe\.claude-code-gui\mcp-config\a.json"',
52:     );
53:   });
```

## 4. Answer to (a) written-to-file / (b) stringify-and-pass

| Build | Behaviour |
|-------|-----------|
| HEAD (committed) | **(b)** `JSON.stringify({mcpServers})` passed inline as the `--mcp-config` argv value; built at `claude-process.ts:548` (HEAD), pushed at HEAD line 894 |
| Working tree (uncommitted) | **(a)** written to `<CCG_HOME>/mcp-config/<uuid>.json`, then the path is passed - win32 only; `claude-process.ts:562-572`, call site 917-920 |

The reported error matches the **HEAD** behaviour. If the running backend still errors, it is a
build that predates / excludes the uncommitted `writeWin32McpConfigFile` change.

## 5. Temp-file helpers already used in this area

- `writeWin32McpConfigFile` (uncommitted): `mkdir(dir, { recursive: true })` +
  `writeFile(file, args[1], 'utf-8')` under `join(ccgHomeDir(), 'mcp-config')`, one
  `<randomUUID>.json` per spawn, removed on CLI `exit`. `claude-process.ts:566-571`, `951-954`.
- `ccgHomeDir()` - `backend/src/config/ccg-home.ts:16-18`:
  `return env.CCG_HOME?.trim() || join(homedir(), '.claude-code-gui');`
- No `os.tmpdir()` is used for this config. `docs/features/050-settings_never_wiped/` explains why
  temp files for replace-by-rename must be siblings (rename is only atomic inside one filesystem).
  Tests do use `mkdtemp(join(tmpdir(), ...))`: `backend/src/core/__tests__/session-mcp-args.test.ts:14`.
- Other temp-file writers in the backend (not MCP): `backend/src/core/features/atomic-json.ts:186`,
  `backend/src/core/features/account-store.ts:83`,
  `backend/src/core/features/account-pool-recovery-store.ts:43`.

## 6. All other `mcpServers` / MCP-config hits (readers - no argv path)

- `backend/src/core/features/mcp-config-files.ts:78-102` - reads `mcpServers` out of
  `~/.claude.json` and project `.mcp.json` (display / docker reclaimer). Read-only.
- `backend/src/core/features/mcp-manager.ts:209-232` - `addMcpServer` builds
  `const args = ['mcp', 'add-json', name, json];` (line 217) and calls
  `Claude.exec(args, { timeout: 15000, cwd, shell: false })` (line 227). Here the JSON is a
  positional arg of `claude mcp add-json`, not a `--mcp-config` value; the comment at 219-226
  states `shell:false` is REQUIRED for exactly this reason and that `%` throws rather than
  corrupting. Correct-handling precedent, not the bug site.
- `backend/src/core/features/mcp-status.ts:72,106` - reads `mcpServers` from CLI status output.
- `backend/src/core/features/settings.ts:205` - only a doc/schema string for the `sessionMcp`
  setting; no file write of `mcpServers`.
- `backend/src/core/features/commit-message.ts:236` and `backend/src/core/features/fable-probe.ts:40-42`
  pass `--strict-mcp-config` only (no `--mcp-config` value).
- `webview/src/utils/parseMcpJson.ts` parses pasted JSON for the MCP add form. Unrelated.
- `backend/src/shared/message-type.ts:345-349`, `webview/src/shared/message-type.ts:345-349` - the
  install/update/remove messages for `@swttch/session-manager-mcp`; no config construction.

No settings.json write anywhere contains `mcpServers` (grep over `backend/**/*.json` is zero hits).

## 7. ignore/plan.md - existing TODO about MCP config

**No such file exists.** `E:\Projects\IdeaProjects\swttch\ignore\plan.md` is absent.

```
$ cd /e/Projects/IdeaProjects/swttch
$ ls -la ignore
drwxr-xr-x ... .
drwxr-xr-x ... ..
drwxr-xr-x ... scratch-test
$ find . -maxdepth 3 -name "plan.md" -not -path "*/node_modules/*"
(no output)
```

So the AGENTS.md instruction to read `ignore/plan.md` before starting work cannot be satisfied;
there is no plan file, and therefore no MCP-config TODO or quote to report.

## 8. Exact grep commands run, including zero-hit checks

Zero hits:

```
$ grep -rn "MCP_CONFIG" backend/
(zero hits)

$ grep -rn "mcpServers" backend/ --include=*.json
(zero hits)

$ grep -rn "mcp-config" backend/ --include=*.json
(only backend/node_modules/.vite/vitest/.../results.json - a build artifact; no source hits)
```

Also zero hits:
- `git show HEAD:backend/src/core/claude-process.ts | grep -n "writeWin32McpConfigFile"` ->
  zero hits (the file+path fix does not exist in HEAD).
- `git show HEAD:backend/src/core/__tests__/win-job.test.ts | grep -n "mcp-config"` -> zero hits.

Non-zero (used to build this report):

```
$ grep -rn "mcpServers" E:\Projects\IdeaProjects\swttch                         # 108 hits
$ grep -rn "mcp-config|mcpConfig|MCP_CONFIG" E:\Projects\IdeaProjects\swttch     # 38 hits
$ grep -rn "session-manager-mcp|SWTTCH_SESSION_ID" E:\Projects\IdeaProjects\swttch  # 56 hits
$ grep -rn "writeWin32McpConfigFile|buildSessionMcpArgs" backend/src             # 21 hits
$ grep -rn "spawnAuthed|buildWin32CmdLine|spawnWin32JobCli" backend/src          # 100 hits
$ grep -rn "mkdtemp|tmpdir|writeFile\(" --include=*.ts                           # 60 hits
```

## 9. Side observations for the Lead (not fixed, not asked)

1. Working-tree `claude-process.ts:917-919` calls `buildSessionMcpArgs` twice (once through
   `writeWin32McpConfigFile`, once in the non-win32 branch). Harmless but redundant.
2. On non-win32 the uncommitted fix still passes inline JSON (by design; POSIX argv is not
   re-tokenized by a shell).
3. On win32, if the spawn happens to take `cpSpawn(..., shell: true)` instead of the job wrapper
   (`claude.ts:141` when no `win32JobSessionId`, or `win-job.ts:160/163` when the wrapper/PowerShell
   is unavailable), inline JSON would break the same way - the file form avoids all of these paths.
4. `backend/src/core/__tests__/session-mcp-args.test.ts:24-31` (uncommitted) already asserts the
   file form end to end (`dirname(file) === join(home, 'mcp-config')`, file content equals the
   JSON), so the intended fix is test-covered; it is simply uncommitted and unbuilt.

## 10. Reproduce / verify pointers

- Grep anchor: `grep -n "JSON.stringify({ mcpServers })" backend/src/core/claude-process.ts`
- The failing spawn is the long-lived chat CLI only (`ensureClaudeProcess` -> `Claude.spawnAuthed`
  -> `Claude.spawn` with `win32JobSessionId`), never `claude mcp add-json`.
- The error text is quoted verbatim in the uncommitted doc comment at
  `backend/src/core/claude-process.ts:556-560`, showing this exact failure was already diagnosed.
