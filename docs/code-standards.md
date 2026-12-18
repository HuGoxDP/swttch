<!-- base-commit: 610012c59b4044733bac8024191c782d288938d5 -->
<!-- generated: 2026-12-15 -->

# Code Standards

Project-specific conventions only. Root `CLAUDE.md` (Korean) is authoritative; nested `CLAUDE.md` files add local rules:
`backend/src/core/entities/`, `backend/src/shared/`, `webview/src/shared/`, `webview/src/pages/SettingsPage/`, `cli/`, `docs/`.

## 1. Forbidden Patterns

| Do not | Do instead | Why |
|--------|-----------|-----|
| Run `pnpm`, `./gradlew`, or `cd` into a package | `bash ./scripts/build.sh <cmd>` (`be-build`, `wv-build`, `wv-lint`, `wv-test`, `build`, `dist`) | The script owns paths (`pnpm -C`, `gradlew -p`). `-h` lists commands |
| Plain string message types: `send('GET_ACCOUNT')` | `send(MessageType.GET_ACCOUNT)` | `MessageType` is the single source for the wire `type` |
| Edit `webview/src/shared/` without `backend/src/shared/` (or the reverse) | Change both, keep them identical | Mirrored 1:1 (`shared/CLAUDE.md`) |
| Rename or drop fields of CLI-origin data (JSONL entries, session meta) in the backend | Pass entries through unedited; only paginate or filter by range | Raw-data preservation principle |
| Business logic in Kotlin | Put it in the Node backend; Kotlin only implements Bridge calls | Single backend |
| Depend on the official Claude SDK or undocumented protocols as the only path | Use official CLI commands (`claude mcp list`); hidden protocol only as an optimization with a fallback | CLI-parity principle. Exceptions need a user decision and a doc in `docs/principle-exceptions/` |
| Rename `~/.claude-code-gui`, `ccg`, `CCG_*`, or the `claude-code-gui-standalone-v<ver>.tgz` name | Leave as is; add new names beside them | Installed users depend on them |
| `BrowserBridge` no-op for a feature that is meaningful outside an IDE | Implement it with what the environment can do | Every Bridge implements the full interface |
| Swing UI | JCEF webview (permission dialogs excepted) | Technology constraint |
| Inline `style={{}}`, a Save button, or a new `SettingSection` for one item in Settings | Tailwind classes; save on change or blur; one `SettingRow` | `SettingsPage/CLAUDE.md` |
| `@ApiStatus.Internal` or `impl` package APIs from the IntelliJ SDK | Public API only | Plugin Verifier rejects them |

## 2. Code Examples

Naming: one action uses one word in every layer. Handler, enum member and call site share the token.

```ts
// DO: backend/src/core/handlers/index.ts
case MessageType.APPLY_DIFF:
  await applyDiffHandler(connectionId, message, connections, bridge);
// DON'T: case 'apply_diff' ... / NEW_SESSION for create()
```

Use CRUD or clear verbs (`create`, `load`, `clear`, `open`, `stop`). Avoid `new` and `change`.

Settings row (`webview/src/pages/SettingsPage/General/Basics/ArtifactsRow.tsx`): one file per item, a doc comment that explains why, i18n through `t('general.x.label')`, and absent values defaulting in the component.

```tsx
const { t } = useTranslation('settings');
const enableArtifact = (displaySettings.enableArtifact as boolean | undefined) ?? true;
<SettingRow label={t('general.artifacts.label')} description={t('general.artifacts.description')} ... />
```

Free-text inputs save on blur (`onBlur={() => void commit()}`). `Select` and `ToggleSwitch` save in `onChange`.

Settings that exist in both global and local scope are temporary-value items. The settings page edits the default for new sessions. The current screen edits a per-URL temporary value. Changing the default clears the page's temporary value. Model, effort and permission mode are exceptions: running sessions keep their own state.

## 3. Error Handling

Handlers do not throw to the router. They answer the request with `ACK` and `status: 'ok' | 'error'`, using the request's `requestId`:

```ts
// backend/src/core/handlers/applyDiff.ts
try {
  const result = await bridge.applyDiff({ filePath, newContent, toolUseId });
  connections.sendTo(connectionId, MessageType.ACK, { requestId: message.requestId, status: 'ok', applied: result.applied });
} catch (err) {
  connections.sendTo(connectionId, MessageType.ACK, { requestId: message.requestId, status: 'error',
    error: err instanceof Error ? err.message : String(err) });
}
```

- Hidden or undocumented CLI mechanisms fail soft. The feature is dropped or falls back to the official command, and nothing else breaks (see `docs/principle-exceptions/`).
- Logging goes through the logging channel (`LOG_BATCH`); see `logging.md`.

## 4. Imports & Dependency Direction

- Webview uses the `@/` alias (`@/components`, `@/contexts/...`, `@/i18n`, `@/shared`). Settings-local helpers use relative imports (`../../common`).
- Backend uses relative imports. Shared types and enums come from `'../shared'` or `'../../shared'` (barrel), not deep files.
- Use `import type` for type-only imports (handlers and bridge files do).
- Direction: `webview -> (WebSocket + MessageType) -> backend handlers -> core/features -> Bridge interface -> {BrowserBridge, JetBrainsBridge -> Kotlin}`. The webview never talks to Kotlin directly. Backend reaches the IDE only through `Bridge` (`backend/src/bridge/bridge-interface.ts`).

## 5. Testing Patterns

- Framework: vitest in both `backend/` and `webview/`. Run through `bash ./scripts/build.sh wv-test` (and the backend equivalent listed by `-h`).
- Tests sit in a sibling `__tests__/` directory (`backend/src/core/features/__tests__/`, `backend/src/bridge/__tests__/`, `webview/src/pages/SettingsPage/__tests__/`). Backend names are kebab-case, for example `browser-bridge-open-file-line.test.ts`.
- Mock every collaborator at module level with `vi.mock('../x', () => ({ fn: vi.fn() }))` so the unit's orchestration is tested in isolation (the account-manager test mocks `live-credentials`, `account-store`, `project-account-store`, `claude`).
- Webview component tests use `.test.tsx`; pure logic uses `.test.ts`.

## 6. Naming Conventions

- Backend files: kebab-case for modules (`account-manager.ts`, `claude-process.ts`); camelCase for handler files (`applyDiff.ts`) exporting `<name>Handler`.
- Handler signature: `(connectionId, message, connections, bridge?)`.
- React components and rows: PascalCase files, named exports, `XxxRow.tsx` for a single setting.
- `MessageType` members are SCREAMING_SNAKE and equal their string value (`GET_ACCOUNT = 'GET_ACCOUNT'`).
- Settings labels keep user or env wording verbatim (`CLAUDE_CONFIG_DIR`, not "Config Directory").
- Use glossary terms for UI: input banner (`InputBanner`) versus top banner (`BannerArea`); see the root `CLAUDE.md` table.
- Kotlin package: `com.github.yhk1038.claudecodegui` (`actions/`, ...).

## 7. File Organization

- `backend/src/core/handlers/` has one handler per message type, routed in `index.ts`. Add a case there.
- `backend/src/core/features/` holds business logic; handlers stay thin.
- `backend/src/core/entities/` is the ORM-like store. Read its `CLAUDE.md` before adding entities or migrations.
- `backend/src/core/migrations/` holds data migrations.
- `webview/src/pages/SettingsPage/<Section>/` has an `index.tsx` that composes `XxxRow.tsx` files. Shared layout lives in `common/`. New settings go to `General` unless clearly elsewhere.
- A component over 100 lines is split into a folder.
- `src/main/kotlin/...` holds IDE glue only. `cli/` is the `ccg`/`swttch` launcher. `docs/features/` and `docs/principle-exceptions/` hold design records.
- Adding an IPC message touches four places: both `message-type.ts` mirrors (with an English comment giving direction: inbound, outbound, Node-Kotlin, or logging), the handler, and the `index.ts` case.

## 8. Technology Decisions

- One backend: Node.js with a WebSocket server. Standalone mode is the default; `JETBRAINS_MODE=true` marks JetBrains mode. Both are real products.
- Webview: React 18, Tailwind 3, react-i18next (locales under `webview/src/i18n/locales/<lang>/*.json`), react-router 7, react-hook-form, vitest.
- Claude-native settings (`ClaudeNative` badge) copy the official docs sentence verbatim in every locale that has an official translation, and end the description with `\nKey: <settingKey>`.
- Backend and webview are separate pnpm workspaces; shared types are mirrored, not imported.
- Before adding a setting, check the Cursor Claude Code extension for the same one and copy its behavior and text.
- Marketplace constraints (40x40 SVG logo, no JetBrains names, no internal APIs) are checked before `dist`.

## 9. Exemplar Files

| Task | File |
|------|------|
| IPC handler | `backend/src/core/handlers/applyDiff.ts`; routing in `handlers/index.ts` |
| Bridge contract | `backend/src/bridge/bridge-interface.ts` (with `browser-bridge.ts`, `jetbrains-bridge.ts`) |
| Message enum with comments | `backend/src/shared/message-type.ts` |
| Feature module (doc comment, store split) | `backend/src/core/features/account-manager.ts` |
| Mock-heavy unit test | `backend/src/core/features/__tests__/` (account manager test) |
| Settings row | `webview/src/pages/SettingsPage/General/Basics/ArtifactsRow.tsx` |
| Settings rules | `webview/src/pages/SettingsPage/CLAUDE.md` |
| Principle exception record | `docs/principle-exceptions/README.md` |
