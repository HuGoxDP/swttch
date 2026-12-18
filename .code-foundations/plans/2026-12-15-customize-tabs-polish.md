# Plan: Polish the Customize tabs and the Sponsor switch (bugs + look), release 0.39.6
**Created:** 2026-12-15
**Status:** complete
**Completed:** 2026-12-15 20:09
**Started:** 2026-12-15 18:40
**Complexity:** medium
**Review cadence:** 3
**Check-ins:** checkpoints
---
## Context
**Problem:** The four new Customize tabs and the Sponsor switch shipped in 0.39.5 have two kinds of problems.

The tabs are Hooks, Plugins, Output styles and Token budget.

- **Behavior bugs:**
  - lists flash or hang on "Loading…";
  - toggles race;
  - hook edits silently miss after a refetch;
  - errors are swallowed;
  - drafts are overwritten.
- **Look:** the tabs do not follow the look of the other settings pages:
  - rows without cards, ad-hoc headings, inputs and buttons;
  - native controls that ignore the theme;
  - layouts that break in a narrow IDE panel, and RTL slips.

The full findings, items B1–B12 and V1–V16, are in `.code-foundations/research/2026-12-15-customize-tabs-audit.md`.

**Success:** Every B and V item is fixed, or explicitly rejected with a reason. The tabs look like the rest of Settings. 0.39.6 ships with release notes.

## Constraints
- **Repository:**
  - Fork `HuGoxDP/swttch`, starting from `main` at 2e5f534d. No PRs upstream.
  - Commits do not mention Claude or AI.
- **Builds and tests:** only through `bash ./scripts/build.sh <cmd>`. Never call `pnpm`, `./gradlew` or `cd` directly.
- **Conventions:** follow `docs/code-standards.md` and `webview/src/pages/SettingsPage/CLAUDE.md`:
  - the shared `SettingSection`, `SettingRow`, `ToggleSwitch`, `Select` and `SettingBadge`;
  - theme tokens only;
  - logical (RTL-safe) spacing classes.
- **Sponsor switch:** it stays always visible. It is a deliberate feature of the fork, so it is not gated behind a dev flag. This is the user's decision.
- **Strings:** every new UI string goes into all 12 locales.
- **No live browser check through the dev backend.** A dev backend started from this session inherits the IDE's environment and touches the user's real Swttch state. Verify through component tests and code review only.

## Chosen Approach
**Fix in place against the audit, reusing the shared settings components.**

Fixes that change contracts or CLI arguments come first, in a security-reviewed phase. Pure webview behavior follows, then the look, then the release.

**Fallback:** if a shared component lacks a needed prop, extend it additively. Do not fork its markup.

## Rejected Approaches
- **Rewrite the four tabs on a new layout:** it churns well-tested code to fix local problems.

---
## Implementation Phases

### Phase 1: Backend contracts (audit B4, B7)
**Model:** sonnet
**Skills:** cc-defensive-programming
**Gate:** Standard
**Security-sensitive:** yes
**Depends on:** none
**File scope:** backend/src/core/features/hooks.ts, backend/src/core/features/plugins.ts, backend/src/core/features/__tests__/**, backend/src/core/handlers/**, backend/src/shared/**, webview/src/shared/**

**Goal:** Extend the hooks and plugins contracts so the webview can fix B4 and B7.
- **B4:** report which layer sets `disableAllHooks`.
- **B7:** let a plugin toggle target one scope.

**Scope:**
- IN:
  - `disableAllHooksSource` in `GET_HOOKS`;
  - `SAVE_HOOKS` with `disableAllHooks` written to the requested scope, which it already supports;
  - an optional `scope` on `SET_PLUGIN_ENABLED`, passed to the CLI as `--scope <scope>` when the CLI supports it;
  - mirrored shared types;
  - tests.
- OUT: all webview UI (Phase 2).

**Edge cases:**
- `disableAllHooks` set only by managed settings (source `managed`);
- the plugin CLI has no `--scope` (keep the call without the flag, and report `scopeSupported: false` once per process);
- a scope value outside the CLI's known set (rejected with an error ACK, never passed);
- a scope string that starts with `-` or contains control characters (rejected).

**Produces:**
- `GET_HOOKS` gains `disableAllHooksSource: 'user'|'project'|'local'|'managed'|null`.
- `SET_PLUGIN_ENABLED` takes `{ name, enabled, scope?: string, workingDir? }`.
- `GET_PLUGINS` gains `scopeSupported: boolean`.
- All additive, and mirrored in `backend/src/shared/` and `webview/src/shared/`.

**Done when:**
- [ ] DW-1.1: `GET_HOOKS` reports the winning `disableAllHooksSource` for each layer combination: user only, project overriding user, local overriding project, managed (tested).
- [ ] DW-1.2: `SET_PLUGIN_ENABLED` with a valid `scope` reaches the CLI as two separate argv elements, `--scope <scope>`, when the CLI supports it. An unknown scope, or one that starts with `-`, is rejected with an error ACK (tested with a mocked CLI).
- [ ] DW-1.3: `scopeSupported` reflects whether the installed CLI accepts `--scope`, read from `claude plugin enable --help` without enabling anything. The shared types are identical in both folders (tested).

### Phase 2: Webview behavior fixes (audit B1–B3, B5, B6, B8–B12)
**Model:** sonnet
**Skills:** cc-defensive-programming, cc-control-flow-quality
**Gate:** Standard
**Depends on:** Phase 1
**File scope:** webview/src/hooks/queries/**, webview/src/pages/SettingsPage/Customize/**, webview/src/pages/SettingsPage/Sponsor/**, webview/src/i18n/**

**Goal:** Fix every webview behavior item in the audit, with a regression test for each.

**Scope:**
- IN: B1, B2, B3, B5, B6, B8, B9, B10, B11 and B12, plus the webview side of B4 and B7 using the Phase 1 contracts.
- OUT: visual restyling (Phase 3).

**Edge cases:**
- a toggle failing mid-flight (revert and show the error);
- `scopeSupported: false` (one row per plugin id, record the decision);
- managed `disableAllHooks` (read-only);
- a refetch arriving while a field is focused;
- a disconnected bridge.

**Produces:**
- `setTestSponsor` rejects when the ACK has `status !== 'ok'`.
- Plugin rows are keyed by id + scope.
- No new message types.

**Done when:**
- [ ] DW-2.1: Turning "Show available" on or off keeps the installed list visible, with no full-tab "Loading…". A plugin toggle invalidates only the installed list (tested).
- [ ] DW-2.2: A plugin toggle is disabled while pending and shows the new state optimistically. On failure it reverts and shows an error (tested).
- [ ] DW-2.3: A plugin listed in two scopes renders as two independent rows, each with its own details and a scope-aware toggle. When `scopeSupported` is false, there is one row per id and the decision is recorded (tested).
- [ ] DW-2.4: Hook edit and delete match by a stable key (file + event + raw), and still apply after a refetch with fresh objects. When nothing matches, an error is shown and nothing is sent (tested).
- [ ] DW-2.5: The `disableAllHooks` row shows the winning source, writes to the scope the user picks, is read-only for `managed`, and is disabled while saving (tested).
- [ ] DW-2.6: Save failures of the Sponsor switch and of Output styles show a visible error, with no unhandled rejection. Output styles saves through the shared `useScopedSave` (tested).
- [ ] DW-2.7: Token budget fields:
  - a refetch does not overwrite a focused draft;
  - Enter followed by blur saves once;
  - a rejected value restores the stored one and clears its error;
  - save errors other than "no project" are shown;
  - errors clear when the scope changes (tested).
- [ ] DW-2.8: With the bridge disconnected, Hooks and Plugins show a "not connected" state instead of "Loading…". When the hooks query errors, Add is disabled and an error with a retry is shown (tested).
- [ ] DW-2.9: New strings exist in all 12 locales.

### Phase 3: Look and accessibility (audit V1–V16)
**Model:** sonnet
**Skills:** code-clarity-and-docs, cc-routine-and-class-design
**Gate:** Standard
**Depends on:** Phase 2
**File scope:** webview/src/pages/SettingsPage/Customize/**, webview/src/pages/SettingsPage/Sponsor/**, webview/src/pages/SettingsPage/common/**, webview/src/components/**, webview/src/i18n/**

**Goal:** Make the four tabs and the Sponsor switch look and behave like the reference settings pages, and fix V1–V16.

**Scope:**
- IN: V1–V16 as described in the audit.
- OUT:
  - behavior changes beyond what the restyling needs;
  - other settings pages, apart from additive props on shared components.

**Edge cases:**
- a panel 380–450 px wide;
- RTL locales (ar, fa);
- very long hook commands and Windows paths;
- many models in the effort list;
- light and dark themes.

**Produces:** No contract changes. Shared components gain only additive props, and the build records which.

**Done when:**
- [ ] DW-3.1: Section structure and controls:
  - every row and list in the four tabs sits in a `SettingSection`;
  - section headings, including the Token budget breakdown and the Plugins sections, use the shared section heading;
  - the refresh buttons match `ContextListTab` (ArrowPathIcon, `aria-label`, spin while fetching);
  - Retry, Add and Details share one button style with a `focus-visible` ring;
  - Details carries `aria-controls`;
  - the plugin scope is shown translated.

  Component tests assert this structure.
- [ ] DW-3.2: Hook form and hook rows.

  The hook form:
  - uses card styling, the shared `Select` and the shared input class;
  - autofocuses its first field and returns focus on cancel;
  - shows a saving state;
  - exposes its errors through `aria-invalid` and `aria-describedby`.

  Hook rows:
  - match the card padding and wrap at narrow widths;
  - clamp long commands, with an expand control;
  - show the type translated and the source as a `SettingBadge`.

  The unreadable-file alert breaks long paths (`break-all`), and its message is shown once (tested).
- [ ] DW-3.3: The Sponsor switch is a `SettingRow` with a `ToggleSwitch` that has `role="switch"`, `aria-checked`, a fixed label and an icon marked `aria-hidden`. It is always visible (tested).
- [ ] DW-3.4: Token budget, Output styles and Plugins:
  - Token budget inputs are `w-full max-w-56`;
  - the per-model effort list is full-width;
  - the breakdown bar is a themed div, not `<progress>`;
  - Output styles has no duplicate list outside a card;
  - the Plugins search uses the shared input and has a clear control;
  - available plugins show a note that installation is done through the CLI.
- [ ] DW-3.5: No file in the four tab directories or in `Sponsor/` uses physical left/right classes (`ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, `text-right`). A test greps the whole directories to check this. New strings exist in all 12 locales.

### Phase 4: Release 0.39.6
**Model:** sonnet
**Skills:** none -- version bump and release text only
**Gate:** Minimal
**Depends on:** Phase 3
**Worker:** opencode:omniroute/tier-b-worker
**File scope:** build.gradle.kts, gradle.properties, backend/package.json, webview/package.json

**Goal:** Ship the fixes as 0.39.6 with release notes.

**Scope:**
- IN:
  - set the version to 0.39.6 in three files: `gradle.properties` (`pluginVersion`), `backend/package.json` and `webview/package.json`;
  - in `build.gradle.kts`, add a top `<h3>0.39.6 - …</h3>` block to `changeNotes` that lists the user-visible fixes.
- OUT: the feature doc and the GitHub release.

**Constraints:** The orchestrator runs `dist` at VERIFY, with `JAVA_HOME` set to a JDK 21.

**Done when:**
- [ ] DW-4.1: The version is 0.39.6 in the three version files, and `changeNotes` opens with a 0.39.6 block.
- [ ] DW-4.2: `dist` produces `build/distributions/swttch-0.39.6.zip`.

---
## Test Coverage
**Level:** 100%

## Test Plan
- [ ] **Phase 1** (`be-test`):
  - layer combinations for `disableAllHooksSource`;
  - `--scope` argv;
  - `scopeSupported` detection.
  - Dirty cases: an unknown scope, a scope starting with `-`, a CLI without `--scope`.
  - A type-mirror equality test for the shared hooks and plugins types (DW-1.3).
- [ ] **Phase 2** (`wv-test`), one test per DW item.
  - Dirty cases:
    - a failing toggle reverts;
    - a hook edit with no match;
    - managed `disableAllHooks`;
    - a disconnected bridge;
    - an error on the hooks query;
    - a save error that is not "no project".
  - Boundary: Enter and blur on the same value.
- [ ] **Phase 3** (component tests):
  - the `SettingSection` structure;
  - ARIA on the Sponsor switch, the hook form and Details;
  - focus on open and on cancel;
  - clamp and expand;
  - the refresh button.
  - Dirty case: a very long Windows path in the alert.
  - Static: the RTL class grep.
  - Component tests for the DW-3.4 items: input widths, the full-width effort list, the themed bar, no duplicate Output styles list, the search clear control, the CLI install note.
- [ ] **Phase 4:** a grep check for the version and the `changeNotes` block, and the `dist` zip exists.
- [ ] **Integration:** full `wv-test`, `be-test`, `wv-lint` and `be-lint` on HEAD.
- [ ] **Manual:**
  - install 0.39.6 in Rider;
  - check each tab in a narrow side panel and in a wide window, in dark and light themes;
  - a plugin toggle and a hook edit work.

## Assumptions
| Assumption | Confidence | Verify Before Phase | Fallback If Wrong |
|---|---|---|---|
| `claude plugin enable/disable` accept `--scope` | MEDIUM | 1 | `scopeSupported: false`; one row per id |
| The shared `SettingSection` and `Select` cover the needed layouts | HIGH | 3 | Add additive props to the shared components |

## Decision Log
| Decision | Alternatives Considered | Rationale | Phase |
|---|---|---|---|
| Keep the Sponsor switch always visible | Gate it behind a dev flag, as the audit suggested | It is a feature of the user's fork | 3 |
| Backend contract changes in their own security-reviewed phase | Mix them into the webview fixes | They write executable hook config and pass CLI arguments | 1 |
| No live browser check | Run the dev backend and take screenshots | A dev backend started from this session touches the user's real Swttch state | all |

---
## Notes
- Known baseline test failures:
  - backend: parent-watchdog, project-folder, session-mcp-cleanup, pageServer, project-account-store, resolveOpenFilePath.forms, openFile.target, getContextReport;
  - webview: `theme/changeBoxColors.css.test.ts` (3 tests), and `ReviewDiffSurface.edit.test.tsx`, which is flaky.
---
## Decided During Build
_Filled by /code-foundations:build — one row per decision an agent made or question it raised:_
| # | Phase | Decision or question | Source | Status |
|---|---|---|---|---|
| 1 | 1 | setPluginEnabled(name, enabled, workingDir?, scope?): scope is an allowlist (user/project/local); anything else, a leading -, control chars or a non-string → error ACK, CLI never started | build-agent | assumed |
| 2 | 1 | --scope support is probed once per process from `plugin enable --help` (cached on success, retried on failure); without support the call proceeds without --scope | build-agent | assumed |
| 3 | 1 | Settings precedence is managed > local > project > user-local > user (numeric rank, pure effectiveDisableAllHooks); enabledPlugins merges by the same rank | orchestrator | assumed |
| 4 | 1 | GetPluginsResponse.scopeSupported is required; GetHooksResponse.disableAllHooksSource is required (null when unset) | build-agent | assumed |
| 5 | 2 | scopeSupported false → one row per plugin id (first listing wins); scopes outside user/project/local toggle without --scope; row key `${scope}:${id}` | build-agent | assumed |
| 6 | 2 | hookKey = file + event + group + raw; only the first match is changed | build-agent | assumed |
| 7 | 2 | disableAllHooks default write scope = winning source if user/project/local, else user; project/local offered only with a project open | build-agent | assumed |
| 8 | 2 | A rejected Token budget value restores the stored value; its error stays until the next keystroke or a scope change | build-agent | assumed |
| 9 | 2 | usePlugins returns installed as `plugins` and the --available result under `available` | build-agent | assumed |
| 10 | 3 | Shared components gain additive options only: SettingBadgeVariant.Source + optional label; SelectOption.disabled | build-agent | assumed |
| 11 | 3 | One inline width on the breakdown bar (data-driven; precedent AccountUsageModal/UsageRow) | build-agent | assumed |
| 12 | 3 | Long-command expand shows above 120 chars or 3 lines (jsdom cannot measure clamping) | build-agent | assumed |
| 13 | 3 | Unused strings removed from all 12 locales (outputStyles.listLabel/active, tokenBudget.refresh, sponsor.testSwitch.on/off/revoke/grant) | build-agent | assumed |
---
## Execution Log
_To be filled during /code-foundations:build_

### Phase 1: Backend contracts (Gate: Standard, security-sensitive)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: Verification passed
- [x] Covered by batch review 2026-12-15 (phases 2–4): PASS
- [x] Covered by batch review 2026-12-15 (phases 2–4): PASS
- [x] Covered by batch review 2026-12-15 (phases 2–4): PASS
- [x] Committed
Commit: ee6ac2aa
Summary: GET_HOOKS returns disableAllHooksSource (managed > local > project > user, value and source agree; enabledPlugins merged by the same rank); SET_PLUGIN_ENABLED takes an allowlisted scope passed as --scope when supported; GET_PLUGINS returns scopeSupported; shared types mirrored and tested.

### Phase 2: Webview behavior fixes (Gate: Standard)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: DEFERRED — batch pending (tests green at commit: wv-test on SettingsPage/hooks/i18n/commandPalette 1991/1991, wv-lint clean)
- [x] Committed
Commit: eebd1ed2
Summary: Plugins (split installed/available queries, optimistic pending toggles, id+scope rows), Hooks (stable-key edit/delete, disableAllHooks source + scope + managed read-only), visible save errors (Sponsor, Output styles via useScopedSave, Token budget useDraftField), not-connected/error states.

### Phase 3: Look and accessibility (Gate: Standard)
- [x] BUILD: Discovery + design + implementation (stub → implement → validate) complete
- [x] REVIEW: DEFERRED — batch pending (tests green at commit: wv-test SettingsPage/hooks/i18n/commandPalette/components 2964/2964, wv-lint clean)
- [x] Committed
Commit: 2d6bf62e
Summary: The four tabs and the Sponsor switch use SettingSection/SettingRow/Select/SettingBadge and shared input/button classes, a shared RefreshButton and TabMessage/TabError, narrow-width wrapping, clamped commands, themed usage bar, RTL-safe classes (test-guarded), accessible hook form and a real ToggleSwitch for Sponsor.

### Phase 4: Release 0.39.6 (Gate: Minimal)
- [x] BUILD: implementation complete (external worker)
- [x] REVIEW: DEFERRED — batch pending (DW-4.1 grep check green at commit)
- [x] Committed
Commit: 8ddd4908
Summary: Version 0.39.6 in gradle.properties and both package.json files; changeNotes opens with a 0.39.6 block of nine user-visible fixes.
Worker: opencode:omniroute/tier-b-worker, 18609/1421 tokens in/out

### VERIFY
- Trailing batch review (phases 2–4): PASS — full wv-test and be-test ran on HEAD 8ddd4908; only known base failures plus notify.test.ts and permissions/specs.test.ts, which timed out under parallel load, are untouched by the diff and pass 29/29 alone; wv-lint and be-lint clean (cited, not re-run).
- dist: build/distributions/swttch-0.39.6.zip (plugin.xml 0.39.6 with the 0.39.6 change-notes); the 8 css-syntax warnings are pre-existing (same count in the 0.39.5 build).
- Manual: install 0.39.6 in Rider; check each tab in a narrow side panel and a wide window, dark and light; a plugin toggle and a hook edit work.
