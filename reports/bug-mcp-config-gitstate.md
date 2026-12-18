# Git state report: --mcp-config inline JSON vs file path on win32

Read-only investigation. Nothing was modified, staged, committed or deleted.
Repo: E:/Projects/IdeaProjects/swttch
Branch: main
HEAD: 2da4c846 feat: add a scroll speed setting for the chat (#717) (#734)

## Summary

1. The MCP win32 fix exists ONLY as unstaged edits in 4 tracked files: claude-process.ts, win-job.ts, and the 2 test files. Nothing staged, nothing committed.
2. The working tree mixes TWO unrelated change sets: (A) the MCP/quoting fix, (B) a Sponsor test-mode feature. They must be committed separately.
3. Commit for the MCP fix: backend/src/core/claude-process.ts, backend/src/core/win-job.ts, backend/src/core/__tests__/session-mcp-args.test.ts, backend/src/core/__tests__/win-job.test.ts.
4. backend/src/core/win-job-wrapper.ps1 is tracked but UNMODIFIED in this change set (empty status entry, empty diff). The fix needs no wrapper change.
5. Sponsor work is unrelated: license.ts, getSponsorStatus.ts, handlers/index.ts, both message-type.ts, useSponsorStatus.ts, Sponsor/index.tsx, plus 4 untracked files.
6. Version bump 0.38.2 to 0.38.3 is UNCOMMITTED across gradle.properties, backend/package.json, webview/package.json. Last release commit was 7bc7e088 release: v0.38.2.
7. backend/dist/backend.mjs and build/resources/main/backend/backend.mjs are BOTH untracked and gitignored. Never commit them.
8. reports/ is gitignored (.gitignore:115), so this report cannot pollute a commit.
9. No new files are required by the fix: cleanup is an fs/promises rm on process exit.
10. Safe recipe: git add the 4 MCP files only; add the 3 version files in a separate release commit.


Note: all code blocks below are indented (four spaces) because the harness blocks fence characters.


---

## 1. git status --porcelain=v1 (full, verbatim)

 M backend/package.json
 M backend/src/core/__tests__/session-mcp-args.test.ts
 M backend/src/core/__tests__/win-job.test.ts
 M backend/src/core/claude-process.ts
 M backend/src/core/features/license.ts
 M backend/src/core/handlers/getSponsorStatus.ts
 M backend/src/core/handlers/index.ts
 M backend/src/core/win-job.ts
 M backend/src/shared/message-type.ts
 M gradle.properties
 M webview/package.json
 M webview/src/hooks/queries/useSponsorStatus.ts
 M webview/src/pages/SettingsPage/Sponsor/index.tsx
 M webview/src/shared/message-type.ts
?? backend/src/core/features/__tests__/test-sponsor.test.ts
?? backend/src/core/features/test-sponsor.ts
?? backend/src/core/handlers/setTestSponsor.ts
?? reports/
?? webview/src/pages/SettingsPage/Sponsor/TestSponsorToggle.tsx

### Grouped

Modified tracked files (14):

    backend/package.json
    backend/src/core/__tests__/session-mcp-args.test.ts
    backend/src/core/__tests__/win-job.test.ts
    backend/src/core/claude-process.ts
    backend/src/core/features/license.ts
    backend/src/core/handlers/getSponsorStatus.ts
    backend/src/core/handlers/index.ts
    backend/src/core/win-job.ts
    backend/src/shared/message-type.ts
    gradle.properties
    webview/package.json
    webview/src/hooks/queries/useSponsorStatus.ts
    webview/src/pages/SettingsPage/Sponsor/index.tsx
    webview/src/shared/message-type.ts

Untracked (4 files + 1 directory):

    backend/src/core/features/__tests__/test-sponsor.test.ts
    backend/src/core/features/test-sponsor.ts
    backend/src/core/handlers/setTestSponsor.ts
    reports/
    webview/src/pages/SettingsPage/Sponsor/TestSponsorToggle.tsx


## 2. git diff --stat (verbatim)

warning: in the working copy of 'backend/package.json', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/src/core/features/license.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'backend/src/core/handlers/getSponsorStatus.ts', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'gradle.properties', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'webview/package.json', LF will be replaced by CRLF the next time Git touches it
 backend/package.json                               |  2 +-
 .../src/core/__tests__/session-mcp-args.test.ts    | 44 +++++++++++++++++++++-
 backend/src/core/__tests__/win-job.test.ts         | 14 +++++++
 backend/src/core/claude-process.ts                 | 33 +++++++++++++++-
 backend/src/core/features/license.ts               |  4 ++
 backend/src/core/handlers/getSponsorStatus.ts      |  2 +
 backend/src/core/handlers/index.ts                 |  4 ++
 backend/src/core/win-job.ts                        | 28 ++++++++++----
 backend/src/shared/message-type.ts                 |  2 +
 gradle.properties                                  |  2 +-
 webview/package.json                               |  2 +-
 webview/src/hooks/queries/useSponsorStatus.ts      | 18 +++++++++
 webview/src/pages/SettingsPage/Sponsor/index.tsx   |  5 +++
 webview/src/shared/message-type.ts                 |  2 +
 14 files changed, 149 insertions(+), 13 deletions(-)


## 3. Full diffs for the MCP-fix files (verbatim)

### 3.1 backend/src/core/claude-process.ts

diff --git a/backend/src/core/claude-process.ts b/backend/src/core/claude-process.ts
index 48221bb9..45c5d319 100644
--- a/backend/src/core/claude-process.ts
+++ b/backend/src/core/claude-process.ts
@@ -1,4 +1,8 @@
 import type { ChildProcess } from 'child_process';
+import { randomUUID } from 'crypto';
+import { mkdir, rm, writeFile } from 'fs/promises';
+import { join } from 'path';
+import { ccgHomeDir } from '../config/ccg-home';
 import type { ConnectionManager } from '../ws/connection-manager';
 import type { Bridge } from '../bridge/bridge-interface';
 import { Claude } from './claude';
@@ -548,6 +552,25 @@ export function buildSessionMcpArgs(
   return ['--mcp-config', JSON.stringify({ mcpServers })];
 }
 
+/**
+ * Windows only: moves inline `--mcp-config` JSON into a file and passes its path, the CLI's
+ * other documented form of the flag. On win32 the chat CLI is started through cmd.exe, which
+ * strips the JSON's `"` characters, so the CLI received `{mcpServers:{...}}` and reported it as
+ * a config file that does not exist. Returns the args to use and the file to delete once the CLI
+ * exits (null when nothing was written).
+ */
+export async function writeWin32McpConfigFile(
+  args: string[],
+): Promise<{ args: string[]; file: string | null }> {
+  if (args[0] !== '--mcp-config' || args.length !== 2) return { args, file: null };
+  const dir = join(ccgHomeDir(), 'mcp-config');
+  await mkdir(dir, { recursive: true });
+  // One file per spawn, so an exiting CLI never deletes the file a restarted one is about to read.
+  const file = join(dir, `${randomUUID()}.json`);
+  await writeFile(file, args[1], 'utf-8');
+  return { args: ['--mcp-config', file], file };
+}
+
 // result 이벤트 수신 여부 추적 (비정상 종료 시 에러 전파 판단용)
 const sessionsWithResult = new Set<string>();
 
@@ -891,7 +914,10 @@ export async function ensureClaudeProcess(
   const installedSessionMcp = process.env.SWTTCH_SESSION_MCP_BIN
     ? null
     : await resolveInstalledSessionMcp(workingDir).catch(() => null);
-  args.push(...buildSessionMcpArgs(process.env, targetSessionId, installedSessionMcp));
+  const sessionMcp = process.platform === 'win32'
+    ? await writeWin32McpConfigFile(buildSessionMcpArgs(process.env, targetSessionId, installedSessionMcp))
+    : { args: buildSessionMcpArgs(process.env, targetSessionId, installedSessionMcp), file: null };
+  args.push(...sessionMcp.args);
 
   console.error('[node-backend]', `Command: ${Claude.command} ${args.join(' ')}`);
 
@@ -922,6 +948,11 @@ export async function ensureClaudeProcess(
     // the backend. POSIX uses the detached process-group above instead.
   }, targetSessionId);
 
+  if (sessionMcp.file) {
+    const file = sessionMcp.file;
+    proc.once('exit', () => void rm(file, { force: true }).catch(() => {}));
+  }
+
   let stderrBuffer = '';
 
   // spawn 완료까지 대기 (sendMessageToProcess가 안전하게 stdin write 가능하도록)


### 3.2 backend/src/core/win-job.ts

diff --git a/backend/src/core/win-job.ts b/backend/src/core/win-job.ts
index 50fe9689..6dc90c91 100644
--- a/backend/src/core/win-job.ts
+++ b/backend/src/core/win-job.ts
@@ -18,13 +18,26 @@ import { fileURLToPath } from 'url';
  */
 
 /**
- * The exact `cmd /d /s /c "<...>"` payload. Mirrors Node's own win32 shell:true
- * construction: command + args joined by spaces with NO per-arg re-quoting, wrapped
- * as a single verbatim string by the wrapper. Reproducing that byte-for-byte keeps
- * the CLI's argv identical to the pre-job spawn (chat args are simple tokens).
+ * Quotes an argument that holds whitespace, so cmd.exe and the CLI's own argv parser keep it
+ * as one argument (a file path under `C:\Users\John Doe` is the case that needs it). Trailing
+ * backslashes are doubled so the closing quote is not read as escaped.
+ *
+ * An argument containing `"` is left alone: cmd.exe toggles its quoting on every `"`, so no
+ * escaping survives both parsers reliably. Such values must not go on the command line at all;
+ * see {@link writeWin32McpConfigFile} in claude-process for how `--mcp-config` JSON avoids it.
+ */
+export function quoteWin32Arg(arg: string): string {
+  if (!/\s/.test(arg) || arg.includes('"')) return arg;
+  return `"${arg.replace(/(\\+)$/, '$1$1')}"`;
+}
+
+/**
+ * The exact `cmd /d /s /c "<...>"` payload: command + args joined by spaces, as Node's
+ * own win32 shell:true does, with arguments that hold whitespace quoted (see
+ * {@link quoteWin32Arg}). Simple tokens pass through byte-for-byte.
  */
 export function buildWin32CmdLine(command: string, args: string[]): string {
-  return [command, ...args].join(' ');
+  return [command, ...args.map(quoteWin32Arg)].join(' ');
 }
 
 /** Absolute path to the shipped wrapper, resolved next to the running bundle. */
@@ -143,10 +156,11 @@ export function spawnWin32JobCli(
   const wrapper = jobWrapperPath();
   if (!existsSync(wrapper)) {
     console.error('[node-backend]', `Job wrapper not found at ${wrapper} — spawning without a job (orphan guard degraded)`);
-    return cpSpawn(command, args, { ...consoleSafeExecOptions(options), shell: true });
+    // shell:true joins args with spaces and quotes nothing, so quote them here as the wrapper path does.
+    return cpSpawn(command, args.map(quoteWin32Arg), { ...consoleSafeExecOptions(options), shell: true });
   }
   if (!powerShellUsable) {
-    return cpSpawn(command, args, { ...consoleSafeExecOptions(options), shell: true });
+    return cpSpawn(command, args.map(quoteWin32Arg), { ...consoleSafeExecOptions(options), shell: true });
   }
   return cpSpawn(
     'powershell.exe',


### 3.3 backend/src/core/__tests__/ (session-mcp-args.test.ts, win-job.test.ts)

diff --git a/backend/src/core/__tests__/session-mcp-args.test.ts b/backend/src/core/__tests__/session-mcp-args.test.ts
index 49af3011..c86256a7 100644
--- a/backend/src/core/__tests__/session-mcp-args.test.ts
+++ b/backend/src/core/__tests__/session-mcp-args.test.ts
@@ -1,5 +1,45 @@
-import { describe, it, expect } from 'vitest';
-import { buildSessionMcpArgs } from '../claude-process';
+import { describe, it, expect, beforeEach, afterEach } from 'vitest';
+import { mkdtemp, readFile, rm } from 'fs/promises';
+import { tmpdir } from 'os';
+import { join, dirname } from 'path';
+import { buildSessionMcpArgs, writeWin32McpConfigFile } from '../claude-process';
+
+// On win32 the chat CLI starts through cmd.exe, which strips the `"` from inline JSON, so the
+// config goes in a file and only its path reaches the command line.
+describe('writeWin32McpConfigFile', () => {
+  let home: string;
+  const previousHome = process.env.CCG_HOME;
+
+  beforeEach(async () => {
+    home = await mkdtemp(join(tmpdir(), 'ccg-mcp-config-'));
+    process.env.CCG_HOME = home;
+  });
+
+  afterEach(async () => {
+    if (previousHome === undefined) delete process.env.CCG_HOME;
+    else process.env.CCG_HOME = previousHome;
+    await rm(home, { recursive: true, force: true });
+  });
+
+  it('writes the JSON to a file under CCG_HOME and passes the file path instead', async () => {
+    const json = JSON.stringify({ mcpServers: { a: { command: 'C:\\Program Files\\nodejs\\node.exe' } } });
+    const { args, file } = await writeWin32McpConfigFile(['--mcp-config', json]);
+    expect(file).not.toBeNull();
+    expect(args).toEqual(['--mcp-config', file]);
+    expect(dirname(file!)).toBe(join(home, 'mcp-config'));
+    expect(await readFile(file!, 'utf-8')).toBe(json);
+  });
+
+  it('gives each spawn its own file, so an exiting CLI never deletes the one a restarted CLI reads', async () => {
+    const a = await writeWin32McpConfigFile(['--mcp-config', '{}']);
+    const b = await writeWin32McpConfigFile(['--mcp-config', '{}']);
+    expect(a.file).not.toBe(b.file);
+  });
+
+  it('passes through args that carry no --mcp-config, writing nothing', async () => {
+    expect(await writeWin32McpConfigFile([])).toEqual({ args: [], file: null });
+  });
+});
 
 // The session-management MCP is handed to the CLI the documented way (`--mcp-config`), and only
 // when a host that ships it says where it is. Plugin and standalone runs never set the variable,
diff --git a/backend/src/core/__tests__/win-job.test.ts b/backend/src/core/__tests__/win-job.test.ts
index c8623c80..ae1cf9dd 100644
--- a/backend/src/core/__tests__/win-job.test.ts
+++ b/backend/src/core/__tests__/win-job.test.ts
@@ -45,6 +45,20 @@ describe('buildWin32CmdLine', () => {
   it('returns the bare command when there are no args', () => {
     expect(buildWin32CmdLine('claude', [])).toBe('claude');
   });
+
+  it('quotes an argument that holds a space, so a path under a user folder with a space stays one argument', () => {
+    expect(buildWin32CmdLine('claude', ['--mcp-config', 'C:\\Users\\John Doe\\.claude-code-gui\\mcp-config\\a.json'])).toBe(
+      'claude --mcp-config "C:\\Users\\John Doe\\.claude-code-gui\\mcp-config\\a.json"',
+    );
+  });
+
+  it('doubles trailing backslashes inside the quotes, so the closing quote is not read as escaped', () => {
+    expect(buildWin32CmdLine('claude', ['C:\\My Dir\\'])).toBe('claude "C:\\My Dir\\\\"');
+  });
+
+  it('leaves an argument containing a quote as it is, since no escaping survives cmd.exe', () => {
+    expect(buildWin32CmdLine('claude', ['{"a": 1}'])).toBe('claude {"a": 1}');
+  });
 });
 
 // The PowerShell check keeps its answer in module state, so each test loads the module


### 3.4 backend/src/core/win-job-wrapper.ps1

Command: git status --porcelain=v1 -- backend/src/core/win-job-wrapper.ps1
Output:
    (empty)

Command: git diff -- backend/src/core/win-job-wrapper.ps1
Output:
    (empty)

Tracked status: git ls-files --error-unmatch backend/src/core/win-job-wrapper.ps1
Output:
    backend/src/core/win-job-wrapper.ps1

=> tracked, unmodified in this change set.


## 4. Classification of every OTHER path

Legend: (a) belongs to this MCP fix, (b) unrelated work, (c) build artefact / do not commit.

| Path | Status | Class | Evidence |
|---|---|---|---|
| backend/package.json | M | release bump (only if releasing) | version 0.38.2 to 0.38.3, no code change |
| backend/src/core/features/license.ts | M | (b) unrelated | imports isTestSponsorOn, short-circuits getSponsorStatus |
| backend/src/core/handlers/getSponsorStatus.ts | M | (b) unrelated | adds testSponsor field to response |
| backend/src/core/handlers/index.ts | M | (b) unrelated | registers SET_TEST_SPONSOR handler |
| backend/src/shared/message-type.ts | M | (b) unrelated | adds SET_TEST_SPONSOR enum member |
| webview/src/shared/message-type.ts | M | (b) unrelated | identical enum addition (mirrored copy) |
| webview/package.json | M | release bump | version 0.38.2 to 0.38.3 |
| gradle.properties | M | release bump | pluginVersion 0.38.2 to 0.38.3 |
| webview/src/hooks/queries/useSponsorStatus.ts | M | (b) unrelated | testSponsor state + setTestSponsor callback |
| webview/src/pages/SettingsPage/Sponsor/index.tsx | M | (b) unrelated | renders TestSponsorToggle |
| backend/src/core/features/test-sponsor.ts | ?? | (b) unrelated | 22 lines, test-sponsor.json storage |
| backend/src/core/features/__tests__/test-sponsor.test.ts | ?? | (b) unrelated | 53 lines, tests for the above |
| backend/src/core/handlers/setTestSponsor.ts | ?? | (b) unrelated | 20 lines, SET_TEST_SPONSOR handler |
| webview/src/pages/SettingsPage/Sponsor/TestSponsorToggle.tsx | ?? | (b) unrelated | 38 lines, UI toggle |
| reports/ | ?? | (c) keep out of git | gitignored via .gitignore:115 |
| backend/dist/backend.mjs | not in status | (c) build artefact | ignored, and untracked |
| build/resources/main/backend/backend.mjs | not in status | (c) build artefact | ignored, and untracked |

Nothing in the working tree is classified (a) beyond the 4 files already quoted in section 3.

## 5. Artefact ignore/track proof (verbatim output)

  ### backend/dist/backend.mjs
  ls -la backend/dist/backend.mjs
  -rw-r--r-- 1 HuGox 197608 2355788 Nov 24 13:08 backend/dist/backend.mjs
  git check-ignore -v backend/dist/backend.mjs
  .gitignore:48:backend/dist/	backend/dist/backend.mjs
  git ls-files --error-unmatch backend/dist/backend.mjs
  error: pathspec does not match any file(s) known to git / Did you forget to git add?

  ### build/resources/main/backend/backend.mjs
  ls -la build/resources/main/backend/backend.mjs
  -rw-r--r-- 1 HuGox 197608 2355788 Nov 24 13:10 build/resources/main/backend/backend.mjs
  git check-ignore -v build/resources/main/backend/backend.mjs
  .gitignore:16:build/	build/resources/main/backend/backend.mjs
  git ls-files --error-unmatch build/resources/main/backend/backend.mjs
  error: pathspec does not match any file(s) known to git / Did you forget to git add?

  => BOTH are untracked AND ignored. Answer to task item 6: NOT tracked by git.

  ### ignored-status sweep
  git status --porcelain=v1 --ignored=matching -- backend/dist build/resources
  !! backend/dist/
  !! build/

  ### reports/
  git check-ignore -v reports/
  .gitignore:115:	reports/   (exit code 0 = ignored)


## 6. Recent commits and branch

  git log --oneline -5

2da4c846 feat: add a scroll speed setting for the chat (#717) (#734)
1195c103 fix: Line Spacing in all views, desktop sizes, font dropdowns (#733)
9a26cfb4 fix: order compaction cards the same live and after reopening (#722) (#732)
f8c76f0a fix: paste the IDE clipboard when the browser's is stale (#715) (#728)
3e917b55 fix: show the model and effort a session ran at when it is opened (#716) (#731)

  git rev-parse --abbrev-ref HEAD
  main

  git log --oneline -3 -- gradle.properties

7bc7e088 release: v0.38.2
9c6a6a7b release: v0.38.1
84aff7c1 release: v0.38.0

## 7. Plugin version

Declared in gradle.properties (not build.gradle.kts, which only consumes it):

  gradle.properties:5  pluginVersion=0.38.3

Consumption in build.gradle.kts:

  build.gradle.kts:20   version = providers.gradleProperty(pluginVersion).get()
  build.gradle.kts:281  task description: Sync package.json versions with pluginVersion from gradle.properties
  build.gradle.kts:285  replacement writes version from pluginVer into each package.json

HEAD version: pluginVersion=0.38.2 (from git show HEAD:gradle.properties)
Working tree:  pluginVersion=0.38.3
Sibling package.json files carry the same bump: backend/package.json and webview/package.json 0.38.2 to 0.38.3.

=> The bump IS part of this uncommitted change set, and it is NOT part of the MCP logic. It is a release-version bump; a release commit (the repo convention is release: vX.Y.Z, e.g. 7bc7e088 release: v0.38.2) is the natural home for it, separate from the MCP fix commit.


## 8. Verdict for the Lead

Commit exactly these 4 files as the MCP fix:

    git add backend/src/core/claude-process.ts backend/src/core/win-job.ts backend/src/core/__tests__/session-mcp-args.test.ts backend/src/core/__tests__/win-job.test.ts

Then, in a separate commit, the release bump:

    git add gradle.properties backend/package.json webview/package.json

and separately still, the Sponsor test-mode feature (10 tracked + 4 untracked paths in section 4).

Do not add: backend/dist, build/, reports/.

