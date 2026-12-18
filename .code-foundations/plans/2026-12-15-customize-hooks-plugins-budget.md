# Plan: Sponsor switch, Hooks / Plugins / Output styles / Token budget tabs, release 0.39.5
**Created:** 2026-12-15
**Status:** complete
**Completed:** 2026-12-15 18:17
**Started:** 2026-12-15 14:20
**Complexity:** complex
**Review cadence:** 3
**Check-ins:** checkpoints
---
## Context
**Problem:** The current Swttch build lacks three things:
- the local sponsor switch, which exists only on branch `test-sponsor`, commit `651146e4`;
- four Customize panels from `ignore/plan.md`: Hooks, Plugins, Output styles and Token budget;
- release notes for what was added since 0.39.4.

**Success criteria:**
1. With the Sponsor switch on, sponsor-gated features (for example desktop sync) work on this device. With it off, behavior is unchanged.
2. Settings > Customize gains four tabs:
   - **Hooks:** a hook created in the UI fires in a new CLI session.
   - **Plugins:** enable and disable are reflected in `claude plugin list`, and a details card is shown.
   - **Output styles:** lists the styles and lets the user choose a style per scope.
   - **Token budget:** the breakdown matches `/context` within ±5%, and the economy toggles write to the chosen scope's `settings.json`.
3. The version is 0.39.5, and `changeNotes` lists everything added since 0.39.4. `bash ./scripts/build.sh dist` succeeds.

## Constraints
- **Repository:**
  - Fork `HuGoxDP/swttch`, branch `main`. No PRs upstream. AGPL-3.0.
  - Commits carry no Claude/AI mention.
- **Build and tests:**
  - Builds and tests run only through `bash ./scripts/build.sh <cmd>`: `be-build`, `be-test`, `wv-lint`, `wv-test`, `dist`. Never call `pnpm`, `./gradlew` or `cd` directly. `dist` needs `JAVA_HOME` set to a JDK 21, e.g. `~/.jdks/jdk-21.0.12.1+1`.
- **Conventions:** follow `docs/code-standards.md`:
  - `MessageType` stays mirrored 1:1 in `backend/src/shared/` and `webview/src/shared/`.
  - Business logic lives in the backend. Handlers ACK `{requestId, status}`.
  - CLI data passes through unedited.
  - Official CLI commands come first.
  - Settings use one `XxxRow.tsx` per item, save on change, and have no Save button.
- **Locales:** every new UI string goes into all 12 locales: ar de en es fa fr ja ko pt ru zh zh-TW.
- **Settings writes:** writes to `settings.json` preserve unrelated keys and go through the existing atomic write path in `backend/src/core/features/claude-settings.ts`.
- **Sponsor switch:**
  - It is local-only. Its state lives in its own file under the CCG home.
  - It never reads, writes or deletes the real license or key.
- **Hooks:**
  - View and edit in User, Project and Local.
  - Hooks from plugins and managed settings are read-only.
  - No trial run of a hook.

## Chosen Approach
**A. Official CLI first, one backend handler per tab.** It reads:
- official CLI output: `claude plugin … --json`, `/context` via `GET_CONTEXT_REPORT`, and the CLI init's `available_output_styles` / `output_style`;
- the settings files through `claude-settings.ts`.

The webview gets typed messages. This is what the repo's own principles require, and it is the only option that gives hooks an explicit target file, including Local.

**Fallback:** where a CLI command has no `--json`, as with `claude plugin details`, show its raw text and parse only what is reliable.

## Rejected Approaches
- **B. Direct file scan:** reads `installed_plugins.json`, the settings files and the style folders directly. Rejected because it depends on undocumented formats, and each such format needs a `docs/principle-exceptions/` doc.
- **C. Webview-only on existing messages:** rejected because `SAVE_CLAUDE_SETTINGS` writes into the file that already holds the key, so hooks cannot target Local explicitly or show their source file.

---
## Implementation Phases

### Phase 1: Sponsor switch on main
**Model:** sonnet
**Skills:** cc-defensive-programming
**Gate:** Standard
**Security-sensitive:** yes

**Goal:** Bring the local "test sponsorship" switch from commit `651146e4` (branch `test-sponsor`) onto `main` and adapt it to the code there.

**Scope:**
- IN:
  - backend `features/test-sponsor.ts`;
  - the `getSponsorStatus` override and its handler;
  - message type `SET_TEST_SPONSOR` in both shared files;
  - webview `TestSponsorToggle` on the Sponsor tab;
  - the switch's strings in all 12 locales;
  - tests.
- OUT:
  - the version bump commit `cb632c5c`;
  - any change to how real keys are activated, deactivated or revalidated.

**Approach notes:** The user already built this switch. Port `651146e4` by cherry-pick; do not merge the branch.

**Edge cases:**
- A missing or corrupt `test-sponsor.json` reads as off.
- The switch on while a real license is deactivated still reports a sponsor.
- The switch off falls through to the normal license path unchanged.

**Depends on:** none | **Unlocks:** Phase 6
**File scope:** backend/src/core/features/**, backend/src/core/handlers/**, backend/src/shared/**, webview/src/shared/**, webview/src/hooks/queries/useSponsorStatus.ts, webview/src/pages/SettingsPage/Sponsor/**, webview/src/i18n/**
**Produces:**
- `isTestSponsorOn(): Promise<boolean>`
- `setTestSponsor(on: boolean): Promise<void>`
- `MessageType.SET_TEST_SPONSOR` with payload `{ on: boolean }`, answered by ACK
- `getSponsorStatus()` returns `{ isSponsor: true, tier: 'test' }` while the switch is on (`tier` is typed `string`)

**File hints:** `git show 651146e4`; `backend/src/core/features/license.ts` (getSponsorStatus).

**Done when:**
- [ ] DW-1.1: The Sponsor tab shows the switch. Turning it on makes `GET_SPONSOR_STATUS` report `isSponsor: true`; turning it off restores the previous status.
- [ ] DW-1.2: The real license file is byte-identical before and after toggling (tested).
- [ ] DW-1.3: A corrupt or missing switch file reads as off (tested).
- [ ] DW-1.4: The switch's strings exist in all 12 locales. `be-test`, `wv-lint` and `wv-test` are green, apart from the known baseline failures (Notes).

**Difficulty:** LOW
**Uncertainty:** `main` moved 4 commits past the branch base. A clean merge-tree was observed, but the tests may need adaptation.

### Phase 2: Hooks tab (view + edit)
**Model:** sonnet
**Skills:** cc-defensive-programming, aposd-designing-deep-modules
**Gate:** Standard
**Security-sensitive:** yes

**Goal:** Settings > Customize > Hooks lists hooks from every source, grouped by event. The user can add, change and delete hooks in User, Project and Local.

**Scope:**
- IN:
  - backend read of all sources, and an explicit-file save;
  - a list grouped by event (matcher, type, command, timeout, source);
  - an add/edit form, delete with confirmation, and "open script";
  - the `disableAllHooks` switch;
  - route, sidebar and palette entry.
- OUT: running a hook from the UI, and editing plugin or managed hooks.

**Constraints:**
- A save rewrites only the `hooks` key of the one target file. Every other key and every other file stays untouched.
- "Open script" only opens a file in the editor and never executes it.

**Edge cases:**
- an unreadable or invalid settings file (shown, not overwritten);
- an empty `hooks`;
- an unknown event name (shown read-only);
- a command that is not a path (no open button);
- a project-scope save with no project open (error ACK).

**Depends on:** Phase 1 | **Unlocks:** Phase 6
**File scope:** backend/src/core/features/**, backend/src/core/handlers/**, backend/src/shared/**, webview/src/shared/**, webview/src/router/**, webview/src/pages/SettingsPage/**, webview/src/commandPalette/**, webview/src/i18n/**
**Produces:**
- `GET_HOOKS` returns `{ entries: Array<{ event, matcher?, type, command?, prompt?, timeout?, source: 'user'|'project'|'local'|'plugin'|'managed', file: string, readOnly: boolean }>, disableAllHooks: boolean }`.
- `SAVE_HOOKS` takes `{ scope: 'user'|'project'|'local', hooks?: <settings.json hooks object>, disableAllHooks?: boolean }`. It writes only the given keys into that scope's file and answers with ACK.

**Approach notes:** "Local" means `.claude/settings.local.json` explicitly. Do not rely on the save path's choice of the file that already holds the key.

**File hints:**
- `backend/src/core/features/claude-settings.ts` (layers, atomic write, `saveKeyIntoOwningFile`);
- `webview/src/pages/SettingsPage/Customize/`;
- `webview/src/router/routes.ts`.

**Done when:**
- [ ] DW-2.1: The tab lists hooks from user, project, local and plugin sources with their source and file. Plugin and managed entries cannot be edited.
- [ ] DW-2.2: A hook added in the UI to each of User, Project and Local lands in that exact file. Unrelated keys survive (backend test per scope).
- [ ] DW-2.3: A hook added in the UI under `SessionStart` fires in a new `claude -p` session (integration check).
- [ ] DW-2.4: An invalid settings file is reported in the tab and never overwritten (tested).
- [ ] DW-2.5: The phase's strings exist in all 12 locales.

**Difficulty:** HIGH
**Uncertainty:** Where plugin hooks come from: the CLI init or the plugin cache files. Verify before writing that code.

### Phase 3: Plugins tab
**Model:** sonnet
**Skills:** cc-defensive-programming, aposd-designing-deep-modules
**Gate:** Standard
**Security-sensitive:** yes

**Goal:** Settings > Customize > Plugins lists installed plugins, and can also show available ones. It enables and disables them through the official CLI and shows a details card and the marketplaces.

**Scope:**
- IN:
  - backend wrappers for `claude plugin list --json` (with `--available`), `enable`, `disable`, `details <name>` and `marketplace list`;
  - list, enable/disable control, and a details card with the token forecast;
  - marketplaces section (the user chose it);
  - route, sidebar and palette entry.
- OUT: install, uninstall, adding marketplaces, and editing a plugin's settings.

**Constraints:**
- CLI calls use an argument array, never a shell string.
- Plugin names come from the CLI's own list.

**Edge cases:**
- CLI missing or exiting non-zero (error shown);
- `details` text format changed (raw text fallback);
- an empty list;
- a name with spaces or shell metacharacters (passed safely);
- a slow CLI (loading state).

**Depends on:** Phase 2 | **Unlocks:** Phase 6
**File scope:** backend/src/core/features/**, backend/src/core/handlers/**, backend/src/shared/**, webview/src/shared/**, webview/src/router/**, webview/src/pages/SettingsPage/**, webview/src/commandPalette/**, webview/src/i18n/**
**Produces:**
- `GET_PLUGINS` takes `{ available?: boolean }` and returns `{ plugins: <claude plugin list --json output, unedited>, error? }`.
- `SET_PLUGIN_ENABLED` takes `{ name, enabled }` and answers with ACK.
- `GET_PLUGIN_DETAILS` takes `{ name }` and returns `{ text: string, tokens?: number }`.
- `GET_PLUGIN_MARKETPLACES` returns `{ marketplaces, error? }`.

**Done when:**
- [ ] DW-3.1: Toggling a plugin in the tab changes its state in `claude plugin list --json` (backend test with a mocked CLI, plus a manual check).
- [ ] DW-3.2: The details card shows the CLI's details output. A token forecast is shown when one parses; otherwise the raw text is shown (tested both ways).
- [ ] DW-3.3: A name containing shell metacharacters reaches the CLI as a single argument (tested).
- [ ] DW-3.4: A CLI failure shows an error state instead of a blank tab (tested).
- [ ] DW-3.5: The phase's strings exist in all 12 locales.

**Difficulty:** MEDIUM
**Uncertainty:** The exact `--json` shape. Pass it through unedited and type only the fields the UI reads.

### Phase 4: Output styles tab
**Model:** sonnet
**Skills:** code-clarity-and-docs, cc-defensive-programming
**Gate:** Standard

**Goal:** Settings > Customize > Output styles lists the CLI's available output styles, marks the active one, and saves `outputStyle` to the chosen scope.

**Scope:**
- IN:
  - a list from the CLI init's `available_output_styles` / `output_style`;
  - a select row saving through the existing `SAVE_CLAUDE_SETTINGS` and `ScopeTabs`;
  - route, sidebar and palette entry (the palette item already exists, disabled);
  - strings in 12 locales.
- OUT: creating or editing style files.

**Edge cases:**
- no init data yet (loading or empty state);
- the saved style is no longer available (shown as missing, still selectable to clear);
- a project scope with no project open.

**Depends on:** Phase 3 | **Unlocks:** Phase 6
**File scope:** webview/src/router/**, webview/src/pages/SettingsPage/**, webview/src/commandPalette/**, webview/src/i18n/**, webview/src/hooks/**
**Produces:** Route `settings/output-styles`. No new message types.

**Done when:**
- [ ] DW-4.1: The tab lists every style in `available_output_styles` and marks the active one.
- [ ] DW-4.2: Choosing a style writes `outputStyle` to the selected scope's settings (tested via the save message).
- [ ] DW-4.3: The palette item "Output styles" opens the tab (tested).
- [ ] DW-4.4: The phase's strings exist in all 12 locales.

**Difficulty:** LOW
**Uncertainty:** None

### Phase 5: Token budget panel
**Model:** sonnet
**Skills:** aposd-designing-deep-modules, cc-defensive-programming
**Gate:** Standard

**Goal:** Settings > Customize > Token budget shows the persistent-prefix breakdown from `/context` and native economy settings that write to the chosen scope.

**Economy settings:**
- `autoCompactWindow`
- `disableClaudeAiConnectors`
- `env.CLAUDE_CODE_SUBAGENT_MODEL`
- `alwaysThinkingEnabled`
- default effort per model
- a link to the existing `enableArtifact` row

**Scope:**
- IN:
  - the breakdown by category, from `useContextReport` with its cache;
  - one Row per setting, each with the official description and a `Key: <key>` line;
  - route, sidebar and palette entry;
  - strings in 12 locales.
- OUT: the InputBanner warnings, and Swttch's own model calls (roadmap phase 5 extras).

**Edge cases:**
- the context report fails or cannot be parsed (the breakdown is hidden and the settings still work);
- the `env` object is missing or has other keys (preserved on write);
- a numeric field gets a non-number or a negative value (rejected).

**Depends on:** Phase 4 | **Unlocks:** Phase 6
**File scope:** webview/src/router/**, webview/src/pages/SettingsPage/**, webview/src/commandPalette/**, webview/src/hooks/**, webview/src/i18n/**, webview/src/types/**
**Produces:** Route `settings/token-budget`. Writes reuse `SAVE_CLAUDE_SETTINGS`.

**Approach notes:** Use only setting keys that the official Claude Code settings docs list. A key that is not documented gets no row.

**Done when:**
- [ ] DW-5.1: The breakdown categories and totals equal the parsed `/context` report within ±5% (fixture test).
- [ ] DW-5.2: Each economy row writes its key to the selected scope. Writing `env.CLAUDE_CODE_SUBAGENT_MODEL` keeps the other `env` keys (tested).
- [ ] DW-5.3: A failed report hides only the breakdown (tested).
- [ ] DW-5.4: The phase's strings exist in all 12 locales.

**Difficulty:** MEDIUM
**Uncertainty:** The documented key and shape for default effort per model. Verify against the docs before adding that row.

### Phase 6: Release 0.39.5 and feature doc
**Model:** sonnet
**Skills:** none -- version bump and release text only
**Gate:** Minimal
**Worker:** opencode:omniroute/tier-b-worker

**Goal:** Ship the work as 0.39.5, with `changeNotes` and the feature doc listing everything added since 0.39.4.

**Scope:**
- IN:
  - `pluginVersion` and the `version` in both `package.json` files set to 0.39.5;
  - a new top `<h3>0.39.5 - …</h3>` block in `changeNotes`, in the existing style;
  - feature doc `docs/features/078-settings_customize_tabs/en.md` + `ko.md` extended with phases 1–5.
- OUT: GitHub releases and the Marketplace.

**`changeNotes` content:**
- the Customize tabs Skills, Agents, Memory and MCP (with token cost);
- the Sponsor switch;
- Hooks, Plugins, Output styles and Token budget.

**Constraints:** The worker edits files only. The orchestrator runs `dist` (needs `JAVA_HOME` set to a JDK 21) at VERIFY, and that run is DW-6.2's evidence.
**Depends on:** Phase 5 | **Unlocks:** none
**File scope:** build.gradle.kts, gradle.properties, backend/package.json, webview/package.json, docs/features/078-settings_customize_tabs/**

**Done when:**
- [ ] DW-6.1: The version reads 0.39.5 in `gradle.properties` and both `package.json` files. `changeNotes` opens with a 0.39.5 block naming all nine additions.
- [ ] DW-6.2: `JAVA_HOME=<jdk21> bash ./scripts/build.sh dist` produces `build/distributions/swttch-0.39.5.zip`.

**Difficulty:** LOW
**Uncertainty:** None

---
## Test Coverage
**Level:** 100%

## Test Plan
**Unit / backend (`be-test`):**
- [ ] DW-1.2 / DW-1.3: the license file is unchanged by the switch; a corrupt or missing switch file reads as off.
- [ ] DW-2.2: per-scope hook save into the exact file, with unrelated keys preserved. Dirty: invalid JSON target, so not overwritten (DW-2.4).
- [ ] Dirty: a project/local save without a project path returns an error ACK.
- [ ] DW-3.1 / DW-3.3: enable/disable call the CLI with argument arrays. Dirty: a name with `;`, `&`, quotes or spaces stays one argument.
- [ ] DW-3.2: details parse, with a raw-text fallback when there are no tokens. Dirty: the CLI exits non-zero, so an error payload is returned (DW-3.4).

**Unit / webview (`wv-test`):**
- [ ] DW-1.1: the switch sends `SET_TEST_SPONSOR` and renders the sponsor state.
- [ ] DW-2.1: the hooks list groups by event; plugin and managed entries are read-only.
- [ ] DW-2.4: the tab shows an error banner for an unreadable settings file.
- [ ] DW-4.1 / DW-4.2: the styles list and save. Boundary: no init data (loading state), and a saved style that is no longer available. Dirty: a project-scope save with no project open shows an error.
- [ ] DW-4.3: the palette item "Output styles" navigates to `settings/output-styles`.
- [ ] DW-5.1: the breakdown from a fixture `/context` matches within ±5%. Dirty: a report that cannot be parsed hides only the breakdown (DW-5.3).
- [ ] DW-5.2: the `env` merge write. Dirty: a missing `env` object is created on write; a negative or non-numeric `autoCompactWindow` is rejected.
- [ ] Locale parity: every new key exists in all 12 locale files (DW-1.4, DW-2.5, DW-3.5, DW-4.4, DW-5.4).
- [ ] DW-6.1: a grep check that the version is 0.39.5 in all three files and that the `changeNotes` block names the nine additions.

**Integration:**
- [ ] DW-2.3: a `SessionStart` hook added through `SAVE_HOOKS` fires in a fresh `claude -p` run.
- [ ] DW-6.2: `dist` builds `swttch-0.39.5.zip`.

**Manual:**
- [ ] Install the zip in Rider. Then:
  - the Sponsor switch unlocks desktop sync;
  - the four tabs open from Settings and from the palette;
  - What's New shows 0.39.5.

## Assumptions
| Assumption | Confidence | Verify Before Phase | Fallback If Wrong |
|---|---|---|---|
| `651146e4` cherry-picks cleanly onto main (merge-tree was clean) | HIGH | 1 | Re-apply its 13-file diff by hand |
| Plugin hooks are discoverable from CLI init or plugin `hooks.json` | MEDIUM | 2 | Show user, project and local only, and note that plugin hooks are not shown |
| `claude plugin list --json` and `marketplace list` exist in the installed CLI | HIGH (list --json seen) | 3 | Use `marketplace list` text with a raw fallback |
| A documented per-model effort setting exists | LOW | 5 | Omit that row |

## Decision Log
| Decision | Alternatives Considered | Rationale | Phase |
|---|---|---|---|
| Official CLI first, a handler per tab | Direct file scan; webview-only | Repo principle, and Local needs an explicit target | all |
| Port the existing switch by cherry-pick | Re-implement | The user already built it on `test-sponsor` | 1 |
| Phases strictly serial | Waves | All phases touch the shared message types, routes, sidebar and locales | all |
| Worker on Phase 6 only | Worker on more phases | The other phases need design judgment, or are security-sensitive | 6 |

---
## Notes
- **Known `be-test` baseline failures on clean main (verified 2026-12-15):** parent-watchdog, project-folder, session-mcp-cleanup, pageServer, project-account-store, resolveOpenFilePath.forms, openFile.target, getContextReport (Windows path/process issues).
- **Known `wv-test` baseline failures** that are not caused by this plan: `theme/changeBoxColors.css.test.ts` (3) and `ReviewDiffSurface.edit.test.tsx` (1, flaky).
- **Plugin ID:** the fork shares its plugin ID with upstream. An upstream Marketplace version newer than 0.39.5 would be offered as an update and would replace the fork.
- **Rider must be closed** to swap the installed plugin, or use Install Plugin from Disk.
---
## Decided During Build
_Filled by /code-foundations:build — one row per decision an agent made or question it raised:_
| # | Phase | Decision or question | Source | Status |
|---|---|---|---|---|
| 1 | 1 | i18n keys for the switch live under `sponsor.testSwitch.*` in the `settings` namespace | build-agent | assumed |
| 2 | 1 | `SET_TEST_SPONSOR` with a non-boolean `on` returns an error ACK instead of coercing to off | build-agent | assumed |
| 3 | 2 | Local = <project>/.claude/settings.local.json; user = <configDir>/settings.json; a user-level settings.local.json is shown as source user, read-only | build-agent | assumed |
| 4 | 2 | A file with a malformed `hooks` key is reported in `unreadable`, contributes no entries, and saves to it are refused (file left byte-identical) | build-agent | assumed |
| 5 | 2 | Saving an empty `hooks` object removes the key | build-agent | assumed |
| 6 | 2 | `disableAllHooks` shows the effective merged value; the switch writes to the user file | build-agent | assumed |
| 7 | 2 | "Open script" only when the command starts with an absolute path without shell syntax; it calls adapter.openFile only | build-agent | assumed |
| 8 | 2 | Unknown events and hook types the form cannot edit are read-only or delete-only; HOOK_EVENTS is a static list of 27 names | build-agent | assumed |
| 9 | 2 | GET_HOOKS/SAVE_HOOKS take optional workingDir; GET_HOOKS adds `unreadable[]`, entries add `raw` and `group` (additive to the contract) | build-agent | assumed |
| 10 | 2 | GET_HOOKS entries carry `inSaveFile` (true when the entry lives in the file its scope saves to); saves rebuild hooks only from those entries | build-agent | assumed |
| 11 | 3 | Plugin CLI failures: ACK status error with `error`; GET_PLUGINS / GET_PLUGIN_MARKETPLACES also return an empty list; `plugins` stays unknown (array, or {installed, available} with --available) | build-agent | assumed |
| 12 | 3 | Backend name guard rejects non-string, blank, >200 chars, leading `-`, control chars; shell metacharacters pass as one argv element (Claude.exec shell:false; a `%` on Windows surfaces as an error) | build-agent | assumed |
| 13 | 3 | Available plugins (~3.3 MB, 5.5k) are shown only behind a switch, searchable, capped at 50 rows | build-agent | assumed |
| 14 | 3 | enable/disable use the CLI default scope (no -s flag) | build-agent | assumed |
| 15 | 3 | CLI output fixtures are anonymized (C:\Users\user, no local repo paths) | orchestrator | assumed |
| 16 | 4 | The output-style select shows the displayed scope's saved value, else the CLI's active style, else default | build-agent | assumed |
| 17 | 4 | A saved style missing from available_output_styles is offered as "(not available)" | build-agent | assumed |
| 18 | 4 | Sidebar label keys follow the route path: nav.<route-without-settings/> (e.g. nav.output-styles) | build-agent | assumed |
| 19 | 5 | Per-model effort offers only the documented levels (low, medium, high, xhigh) and only models the CLI marks as effort-capable | build-agent | assumed |
| 20 | 5 | autoCompactWindow accepts whole numbers >= 100000 (official minimum); blank clears the key | build-agent | assumed |
| 21 | 5 | env and modelSettings writes merge from the open scope's own value (backend replaces whole top-level keys) | build-agent | assumed |
---
## Execution Log
_To be filled during /code-foundations:build_

### Phase 1: Sponsor switch on main (Gate: Standard, security-sensitive)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: Verification passed (fail->pass, 1 attempt: missing handler/hook tests added)
- [x] Covered by batch review 2026-12-15 (phases 4–6): PASS
- [x] Covered by batch review 2026-12-15 (phases 4–6): PASS
- [x] Covered by batch review 2026-12-15 (phases 4–6): PASS
- [x] Committed
Commit: 1d8b0ab3
Summary: The local sponsor switch from test-sponsor is on the branch: SET_TEST_SPONSOR (boolean-only, error ACK otherwise) toggles test-sponsor.json, getSponsorStatus reports isSponsor/tier test while on, and the Sponsor tab shows a translated Grant/Revoke switch.

### Phase 2: Hooks tab (view + edit) (Gate: Standard, security-sensitive)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: Verification passed (fail->pass, 1 attempt: user-scope save copied settings.local.json hooks into settings.json)
- [x] Committed
Commit: 5ebfd6d0
Summary: Settings > Customize > Hooks lists hooks from all sources by event and edits User/Project/Local through GET_HOOKS/SAVE_HOOKS (explicit target file, hooks + disableAllHooks keys only, atomic write, invalid files reported not overwritten); a SessionStart hook saved through it fires in a real claude -p session.

### Phase 3: Plugins tab (Gate: Standard, security-sensitive)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: Verification passed
- [x] Committed
Commit: f9dad12b
Summary: Settings > Customize > Plugins lists installed (and, behind a switch, available) plugins via GET_PLUGINS, toggles them with SET_PLUGIN_ENABLED, shows GET_PLUGIN_DETAILS text with a parsed token forecast and GET_PLUGIN_MARKETPLACES; all CLI calls go through Claude.exec with argv arrays and a backend name guard.

### Phase 4: Output styles tab (Gate: Standard)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: DEFERRED — batch pending (tests green at commit)
- [x] Committed
Commit: 2471b26e
Summary: Settings > Customize > Output styles (route settings/output-styles) lists available_output_styles from the CLI init, marks the active style and saves outputStyle per scope via the existing SAVE_CLAUDE_SETTINGS path; the palette item is enabled.

### Phase 5: Token budget panel (Gate: Standard)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: DEFERRED — batch pending (tests green at commit)
- [x] Committed
Commit: 1ab24a6b
Summary: Settings > Customize > Token budget (route settings/token-budget, palette item) shows the /context persistent-prefix breakdown and documented economy settings rows writing per scope via SAVE_CLAUDE_SETTINGS with scope-local env/modelSettings merges.

### Phase 6: Release 0.39.5 and feature doc (Gate: Minimal)
- [x] BUILD: implementation complete (external worker)
- [x] REVIEW: DEFERRED — batch pending (DW-6.1 grep check green at commit)
- [x] Committed
Commit: 2e5f534d
Summary: Version 0.39.5 in gradle.properties and both package.json files; changeNotes opens with a 0.39.5 block listing the nine additions; feature doc 078 (en, ko) covers Hooks, Plugins, Output styles, Token budget and the sponsor switch.
Worker: opencode:omniroute/tier-b-worker, 124974/5581 tokens in/out, 59 s

### VERIFY
- Trailing batch review (phases 4–6): PASS — full wv-test 8680/8683 and be-test ran on HEAD 2e5f534d; only known base failures; wv-lint and be-lint clean (cited, not re-run).
- dist: build/distributions/swttch-0.39.5.zip (plugin.xml version 0.39.5 with the 0.39.5 change-notes).
- Integration DW-2.3 (opt-in claude -p SessionStart hook) passed in the Phase 2 reviews.
- Manual: install the zip in Rider and click through the four tabs and the Sponsor switch.
