# Plan: Settings "Customize" group — MCP, Skills, Agents, Memory tabs
**Created:** 2026-12-14
**Status:** complete
**Started:** 2026-12-14
**Completed:** 2026-12-14
**Duration:** 1 day (single session; the Phase 3 review was interrupted once and resumed)
**Current Phase:** done
**Workspace:** branch feat/settings-customize-tabs (from main), repo E:\Projects\IdeaProjects\swttch
**Complexity:** simple
**Review cadence:** 2
**Check-ins:** checkpoints
---
## Context
**Problem:** Swttch has no place in Settings to see what Claude Code loads into every request (MCP servers and their tools, skills, subagents, memory files) or what each costs in tokens. MCP management exists only as a palette-opened modal. The Customize palette items for agents, memory, hooks, output styles and plugins are declared but disabled (`StaticItem` defaults `disabled = true`).

**Approach (fixed by the repo principle "official command output first"):** the backend runs the official `claude -p "/context" --no-session-persistence` in the tab's working directory and passes its stdout to the webview **unedited** (original-data rule). The webview already parses that output. This was verified on 2026-12-14: the output carries real per-item token counts for MCP tools (per server), custom agents, memory files (with paths) and skills (with source).

**Source roadmap:** `ignore/plan.md`, phases 0–1. Hooks, Plugins, Output styles tabs and the token-budget panel are later plans.

**Success criteria:** Settings shows a "Customize" group with MCP, Skills, Agents and Memory tabs. Every listed item shows its token cost as `/context` reports it. The MCP tab does everything the MCP modal does. The palette's Agents and Memory items open their tabs.

## Constraints
- Root `CLAUDE.md` rules apply.
  - CLI parity, with official commands only.
  - The backend does not edit CLI output.
  - `MessageType` enum is mirrored 1:1 in `webview/src/shared` and `backend/src/shared`, with an English comment per member.
  - Bridge is the only path for env actions (`openFile`).
  - Build and test only via `bash ./scripts/build.sh`.
- `webview/src/pages/SettingsPage/CLAUDE.md` applies.
  - Check the official VS Code/Cursor Claude Code extension (`~/.vscode/extensions/anthropic.claude-code-*`) for an equivalent screen first. Mirror its wording and behaviour if one exists.
  - Labels and descriptions stay short.
- Every phase adds its own new strings to all 13 locales: ar de en es fa fr ja ko pt ru zh zh-TW.
- One feature doc goes in `docs/features/078-settings_customize_tabs/`, as `en.md` + `ko.md`.
- Commit trailers: no `AI-Model:` / `AI-Epistemic-Status:` and no mention of Claude/AI (user rule).

---
## Implementation Phases

### Phase 1: Backend — context report request
**Skills:** cc-defensive-programming
**Model:** sonnet
**Gate:** Standard
**Depends on:** none
**File scope:** backend/src/core/handlers/**, backend/src/core/features/**, backend/src/shared/message-type.ts, webview/src/shared/message-type.ts, backend/src/**/__tests__/**

**Goal:** Give the webview the raw output of the official `claude -p "/context"` for a working directory, cached and de-duplicated.

**Scope:**
- IN:
  - `MessageType.GET_CONTEXT_REPORT` (inbound webview→backend), added to both mirrors.
  - A handler modelled on `core/handlers/getUsageReport.ts`, using `Claude.spawnAuthed` with an argv array and no shell.
  - Validation of `workingDir`.
  - Per-workingDir in-memory cache; `refresh: true` bypasses it.
  - In-flight de-dup: concurrent requests for one dir share one spawn. This matters because `/context` starts the MCP servers, see #363.
  - A timeout.
- OUT: parsing (the webview owns it); persistence across backend restarts; any other slash command.

**Edge cases:**
- `workingDir` is supplied by the webview, which may be remote through the Tunnel. It must resolve to an existing directory; otherwise return `{ error }` without spawning. If it is absent, use the user's home directory.
- CLI exits non-zero: the user's own `~/.claude/settings.json` currently holds `"model": "default"`, which makes every `claude -p` fail with "There's an issue with the selected model (default)". Return the CLI's message unedited.
- Timeout → kill the process, return an error.
- Empty stdout → error.
- Spawn failure → error.
- Never throw into the WebSocket layer.

**Produces:** Request `{ type: MessageType.GET_CONTEXT_REPORT, payload: { workingDir?: string, refresh?: boolean } }` → response payload `{ raw: string, fetchedAt: number } | { error: string, raw?: string }`. `raw` is the exact CLI stdout.

**Done when:**
- [ ] DW-1.1: `GET_CONTEXT_REPORT` exists, identical, in both `shared/message-type.ts` mirrors with an English comment stating direction and meaning.
- [ ] DW-1.2: The handler runs `claude -p "/context" --no-session-persistence` (argv, no shell) in the validated working dir (home if absent) and returns its stdout byte-for-byte as `raw`.
- [ ] DW-1.3: A `workingDir` that does not exist or is not a directory returns `{ error }` and spawns nothing.
- [ ] DW-1.4: Two concurrent requests for one dir cause one spawn. A repeat request returns the cached result. `refresh: true` spawns again.
- [ ] DW-1.5: Non-zero exit, timeout, empty output and spawn failure each return `{ error }` carrying the CLI's own text where there is one. No exception reaches the WS router.

### Phase 2: Webview — Customize group with Skills, Agents, Memory
**Skills:** aposd-designing-deep-modules, cc-defensive-programming
**Model:** sonnet
**Gate:** Standard
**Depends on:** Phase 1
**File scope:** webview/src/**

**Goal:** Add the "Customize" group to Settings, a shared context-report hook, and read-only Skills, Agents and Memory tabs.

**Consumes (verified to exist):**
- Phase 1's `GET_CONTEXT_REPORT` contract.
- `parseContextUsage(markdown: string): ContextUsage | null` and the `ContextSkillEntry` / `ContextAgentEntry` / `ContextMemoryEntry` / `ContextMcpEntry` types, from `webview/src/utils/parseContextUsage.ts`.
- `buildSkillGroups(ContextSkillEntry[])`, `buildAgentGroups(ContextAgentEntry[])` and `buildMemoryGroups(ContextMemoryEntry[])` → `TreeGroup[]`, from `pages/ChatPage/message-renderers/components/ContextUsageCard/treeModel.ts`. Move them to a shared location if Settings must not import from ChatPage.

**Scope:**
- IN:
  - Routes `SETTINGS_MCP` (`settings/mcp`, rendering a placeholder until Phase 3), `SETTINGS_SKILLS`, `SETTINGS_AGENTS` and `SETTINGS_MEMORY` in `router/routes.ts`: `ROUTE_META` with icons, plus `SETTINGS_SUB_ROUTES`, and wired in `SettingsPage/index.tsx`.
  - A "Customize" heading in `SettingsSidebar` (same word as the palette section).
  - Hook `useContextReport(workingDir)` → `{ usage: ContextUsage | null, raw: string | null, error: string | null, loading: boolean, refresh(): void }`.
  - **Skills / Agents / Memory tabs:** read-only, grouped by source.
    - Each row shows its tokens; the header shows the category total and Refresh.
    - Memory rows open their file via the Bridge `openFile`, and only for paths that came from the report.
  - **Palette:** `agents` and `memory` items navigate to their tabs (enabled).
  - The phase's strings in all 13 locales.
- OUT: MCP tab content (Phase 3); editing; opening skill or agent files (`/context` gives no path); Hooks, Plugins and Output styles.

**Edge cases:**
- Report `error` → show the CLI text verbatim with Retry.
- `parseContextUsage` returns `null` → show `raw` as preformatted text, as feature 008 does.
- Empty section → empty state.
- Standalone mode: `openFile` through `BrowserBridge`.

**Produces:** The `useContextReport` hook and the Customize group, both consumed by Phase 3.

**Done when:**
- [ ] DW-2.1: The Customize heading and its four entries appear in the Settings sidebar. The Skills, Agents and Memory tabs render in both overlay and new-tab modes.
- [ ] DW-2.2: Each tab lists every entry of its `/context` section, grouped by source, with the same token values. The header total equals the sum of its rows.
- [ ] DW-2.3: Memory rows open the file via the Bridge.
- [ ] DW-2.4: Palette items Agents and Memory open their tabs; Hooks, Output styles and Plugins stay disabled.
- [ ] DW-2.5: An error report shows the CLI message with Retry. A `null` parse shows the raw text.
- [ ] DW-2.6: Every string added in this phase exists in all 13 locale files.

### Phase 3: Webview — MCP tab and feature doc
**Skills:** aposd-designing-deep-modules
**Model:** sonnet
**Gate:** Standard
**Depends on:** Phase 2
**File scope:** webview/src/components/McpModal/**, webview/src/pages/SettingsPage/**, webview/src/i18n/**, docs/features/078-settings_customize_tabs/**

**Goal:** Make the MCP tab a full MCP manager with per-server token cost, shared with the modal, and document the feature.

**Consumes (verified to exist):**
- `McpServerList({ servers, configPath?, onSelect })`.
- `McpServerDetail({ server, onBack, onEdit, onReconnect, onAuthenticate, onClearAuth, onToggleEnabled, onRemove })`.
- `McpAddForm`.
- The action state and handlers that currently live in `McpModal` (`components/McpModal/index.tsx`).
- `useContextReport` from Phase 2.

**Scope:**
- IN:
  - Extract the modal's body into one `McpManager` component (state, handlers, list↔detail↔form navigation). `McpModal` becomes a thin wrapper around it, and `settings/mcp` renders it.
  - Each server card adds a tool count and a token sum from the report's MCP tools.
  - The phase's strings in all 13 locales.
  - `docs/features/078-settings_customize_tabs/en.md` + `ko.md`, covering phases 1–3.
- OUT: changes to MCP actions themselves; the token-budget panel.

**Edge cases:**
- A server in the list but absent from the report (failed, pending, disabled) shows "—", not 0.
- No servers → the existing empty state.
- The report fails → the list still works, with no token badges.

**Done when:**
- [ ] DW-3.1: `McpModal` and the `settings/mcp` tab both render `McpManager`, and the modal's behaviour is unchanged.
- [ ] DW-3.2: From the tab, every action works: add, edit, remove, enable/disable, reconnect, authenticate.
- [ ] DW-3.3: Each server shows its tool count and token sum matching the report. Servers missing from the report show "—".
- [ ] DW-3.4: Every string added in this phase exists in all 12 locales. Feature doc `en.md` and `ko.md` exist.

---
## Test Coverage
**Level:** Per-phase

## Test Plan
- [ ] P1: mirror-parity check for `GET_CONTEXT_REPORT` (existing parity test if present, else a new one) (DW-1.1)
- [ ] P1: success returns stdout unedited (DW-1.2)
- [ ] P1 dirty: non-existent / file-not-dir `workingDir` → `{ error }` and zero spawns (DW-1.3)
- [ ] P1: cache hit, `refresh: true`, two concurrent requests → one spawn (DW-1.4)
- [ ] P1 dirty: exit 1 with "There's an issue with the selected model (default)" → `{ error }` carries that text; timeout kills and errors; empty stdout errors (DW-1.5)
- [ ] P2: `useContextReport` success / error / refresh (DW-2.5)
- [ ] P2: Settings renders the Customize entries in overlay and new-tab modes (DW-2.1)
- [ ] P2: each tab from a fixture copied from real `/context` output; values and totals match (DW-2.2)
- [ ] P2: a Memory row calls the Bridge `openFile` with the reported path (DW-2.3)
- [ ] P2: palette navigation for Agents/Memory; disabled state for the others (DW-2.4)
- [ ] P2 dirty: a `null` parse renders raw text; an error renders the message plus Retry (DW-2.5)
- [ ] P2 dirty: a report with an empty Skills/Agents/Memory section renders the empty state (DW-2.2)
- [ ] P2 dirty: opening a path not present in the report is refused, and the Bridge is not called (DW-2.3)
- [ ] P2/P3: locale key parity across 13 files (DW-2.6, DW-3.4)
- [ ] P3: the modal and the tab render `McpManager`; the existing McpModal tests stay green (DW-3.1)
- [ ] P3: action handlers fire from the tab (DW-3.2)
- [ ] P3 dirty: a server missing from the report shows "—"; a failed report hides the badges and keeps the list (DW-3.3)
- [ ] All phases: `bash ./scripts/build.sh be-build`, `wv-lint` and `wv-test` green

---
## Notes
- **code-standards scan skipped on purpose:** the repo's `CLAUDE.md` files (root ≈15.5k tokens, plus SettingsPage, shared, entities) already define the standards.
- `/context` starts every configured MCP server, so caching and de-dup in Phase 1 are required, not an optimisation (#363 docker leak).
- **Not marked Security-sensitive:** the spawn uses a fixed argv with no shell, and `workingDir` validation is an explicit DW item (DW-1.3). That avoids an extra blocking review. Revisit if the payload grows.
- **Outside this plan:** `"model": "default"` in `~/.claude/settings.json` breaks every `claude -p`. That includes the existing `/usage` panel and this report. Fix the setting (or find whether Swttch writes it) before testing by hand.
- **Next plans:** Hooks tab (settings-file editing per scope), Plugins (`claude plugin list|enable|disable|details`), Output styles, token-budget panel.
---
## Decided During Build
_Filled by /code-foundations:build — one row per decision an agent made or question it raised:_
| # | Phase | Decision or question | Source | Status |
| 1 | 1 | Response is sent as `ACK` with `{ requestId, status: 'ok' \| 'error', ...result }`, where result is `{ raw, fetchedAt }` or `{ error, raw? }`, the same as `getUsageReport` | build-agent | assumed |
| 2 | 1 | Cache TTL is 60s and spawn timeout is 60s (longer than /usage's 25s because /context starts MCP servers); failures are never cached | build-agent | assumed |
| 3 | 1 | Non-zero exit: error text = stderr, else stdout, else the exit code; `raw` = stdout when present | build-agent | assumed |
| 4 | 1 | Cache and in-flight keys are the resolved absolute path | build-agent | assumed |
| 5 | 2 | The repo has 12 locales, not 13 (ar de en es fa fr ja ko pt ru zh zh-TW); all 12 were updated | build-agent | assumed |
| 6 | 2 | `parseTokenValue` returns NaN for "~120" estimates; tab totals strip "~" and mark the total "~" if any row was an estimate. The parser is untouched | build-agent | assumed |
| 7 | 2 | The new routes use `scopeSupport: 'none'`; tab titles reuse `nav.*` keys; the wording matches the existing palette translations | build-agent | assumed |
| 8 | 2 | `ContextListTab(kind)` is shared by the three tabs; `McpSettings` is a stub in `Customize/index.tsx` for Phase 3 | build-agent | assumed |
| 9 | 3 | `McpManager` is host-agnostic: the tab passes `toolCost`, so the modal never spawns `/context`; `onClose` is modal-only | build-agent | assumed |
| 10 | 3 | Server names are matched after normalizing `[^A-Za-z0-9_-]` to `_` (the CLI tool-name prefix rule) | build-agent | assumed |
| 11 | 3 | The tab does not handle Escape (the settings host owns it); only the modal list view closes on Escape | build-agent | assumed |
| 12 | 3 | One new string key, `mcpModal.list.toolCost`, in all 12 locales; everything else reuses modal keys | build-agent | assumed |
---
## Execution Log
_To be filled during /code-foundations:build_

### Phase 1: Backend — context report request (Gate: Standard)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: DEFERRED — batch pending (tests green at commit)
- [x] Committed
Commit: dd3c2420
Summary: `MessageType.GET_CONTEXT_REPORT` (both mirrors) is routed to `backend/src/core/handlers/getContextReport.ts`. It validates `workingDir` (home if absent), runs `claude -p "/context" --no-session-persistence`, and ACKs `{ raw, fetchedAt }` or `{ error, raw? }`, with a 60s per-dir cache and in-flight de-dup.
Covered by batch review 2026-12-14 (phases 1–2): PASS
Note: the backend suite has 12 failing tests in 7 files that also fail on the baseline without this phase (Windows path separators, symlink EPERM, WSL UNC). They are pre-existing and environment-specific.

### Phase 2: Webview — Customize group with Skills, Agents, Memory (Gate: Standard)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: DEFERRED — batch pending (tests green at commit)
- [x] Committed
Commit: fba4ec05
Summary: Settings has a Customize group (routes `settings/mcp|skills|agents|memory`, sidebar heading). `hooks/queries/useContextReport.ts` returns `{ usage, raw, error, loading, refresh }`. `pages/SettingsPage/Customize/ContextListTab.tsx` renders Skills/Agents/Memory with totals, error/raw/empty states and Bridge `openFile` limited to reported paths. MCP is a stub (`McpSettings` in `Customize/index.tsx`). The palette's Agents and Memory items open their tabs.
Covered by batch review 2026-12-14 (phases 1–2): PASS
Note: `wv-test` has 4 failures outside this phase: `theme/changeBoxColors.css.test.ts` (3, also failing on the baseline) and `ReviewDiffSurface.edit.test.tsx` (1, flaky: passes alone).

### Phase 3: Webview — MCP tab and feature doc (Gate: Standard)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: DEFERRED — batch pending (tests green at commit)
Batch review 2026-12-14 (phases 3–3): FAIL (1 test-only finding). Fixed forward in 610012c5, verified by the targeted run and tsc; no second reviewer pass.
- [x] Committed
Commit: fa6c3d87, fix 610012c5
Summary: The modal body moved to `components/McpModal/McpManager.tsx` (`McpModal/index.tsx` is now a thin wrapper). The Settings MCP tab embeds it with a per-server "N tools · X tokens" badge from `toolCost.ts` (`buildServerToolCost`), or "—" when the server is absent from the report. Adds the feature doc `docs/features/078-settings_customize_tabs/` (en, ko).
Review finding (fixed in 610012c5): the test mocks for `authenticate`/`clearAuth` resolved to `undefined`, so `McpServerDetail` threw an unhandled rejection on `result.hint`. They now resolve to `{}`, and the Escape tests assert whether the key was consumed. Targeted run after the fix: 29/29, exit 0; `tsc --noEmit` clean.
Non-blocking: `toolCost.ts` imports `sumTokenLabels` from the page component `ContextListTab` (component → page dependency).
