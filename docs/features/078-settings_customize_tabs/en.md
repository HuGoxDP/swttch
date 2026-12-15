# Settings: Customize Tabs

> Languages: [한국어](./ko.md) · **English**

## What's new

Settings has a new **Customize** group with four tabs — **MCP**, **Skills**, **Agents**, **Memory** — that show what Claude Code loads into every request and what it costs in tokens. In the command palette, **Agents** and **Memory** open their tabs directly.

The same group now also holds **Hooks**, **Plugins**, **Output styles** and a **Token budget** panel, and the **Sponsor** tab has a local switch that turns sponsor features on for this device.

## Features

### Where the data comes from

The backend runs the official `claude -p "/context" --no-session-persistence` in the open project's directory and passes stdout through unedited; the webview parses it. Nothing is inferred or recomputed from other sources, so the numbers match what the CLI reports.

- Results are cached for 60 seconds per project directory, and concurrent requests share one run.
- Failures are never cached. The **Refresh** button re-runs the command, bypassing the cache.
- If the CLI fails, the tab shows its message verbatim with **Retry**. If the output is not a recognizable report, the raw text is shown instead.

### Skills, Agents, Memory

Read-only lists grouped by source, each row with its token cost and a total at the top. Totals prefix `~` when any row is an estimate. An empty section shows an empty state. In **Memory**, clicking a file opens it, but only paths named in the report can be opened.

### MCP

The full MCP manager, the same component as the **MCP Servers** modal: add, edit, remove, enable/disable, reconnect, authenticate, and the registry browser. The modal behaves as before.

Each server card also shows its **tool count and token sum** from the report's MCP Tools table (for example `12 tools · 1.8k tokens`). A server that is not in the report (failed, pending, or disabled) shows **—**, not 0. If the report fails, the badges are hidden and the list keeps working.

### Hooks

Lists the hooks that apply to the open project from **user, project, local, plugin and managed** settings, grouped by event (such as `PreToolUse` or `Stop`). Plugin and managed hooks are shown read-only — they belong to a plugin or to an administrator, not to you.

You can add, edit and delete hooks in the **User**, **Project** and **Local** scopes. Each scope saves into its own file, so Local writes to `.claude/settings.local.json` and never to the shared project file. **Open script** opens the hook's script file in the editor. A switch turns `disableAllHooks` on and off.

A settings file that cannot be read is reported and is never overwritten, so a broken file is not replaced by an empty one. Nothing is run from this screen: the tab only edits your settings, and the CLI executes the hooks on its own.

### Plugins

Lists the plugins you have installed. A switch also lists the **available** plugins, which you can search.

**Enable** and **disable** run through `claude plugin enable` and `claude plugin disable`, so the result is the same as in the terminal. Selecting a plugin opens a details card with the output of `claude plugin details` and its **always-on token forecast**, which tells you what the plugin costs in every request before you use it.

The tab also shows your marketplace list. **Install** and **uninstall** are not offered — those change what is on disk, so they stay in the CLI.

### Output styles

Lists the output styles the CLI reports and marks the active one. Choosing a style saves `outputStyle` to **User** or **Project**, whichever scope the tab is on.

A style that was saved and is no longer available is shown as **not available** instead of silently falling back, so you can see why Claude's answers changed shape.

### Token budget

Shows the always-loaded part of the context from `/context` — the system prompt, system tools, custom agents, memory files and skills — so you can see what every request pays before you type anything.

Below the breakdown are the native settings that reduce it, and each one writes to the selected scope:

- `autoCompactWindow` (at least `100000`)
- `disableClaudeAiConnectors`
- the subagent model, `CLAUDE_CODE_SUBAGENT_MODEL`
- `alwaysThinkingEnabled`
- the default effort per model

### Sponsor switch

The **Sponsor** tab has a local switch that turns sponsor features on for this device without a license key. It is a per-device switch, not a purchase: it never touches a real license, so it cannot replace, extend or cancel one.

## Implementation notes

- Backend: `GET_CONTEXT_REPORT` handled in `backend/src/core/handlers/getContextReport.ts`; ACK is `{ raw, fetchedAt }` or `{ error, raw? }`.
- Webview: `hooks/queries/useContextReport.ts` is one shared query for all four tabs, so switching tabs does not re-run the CLI.
- `components/McpModal/McpManager.tsx` holds the list/detail/form navigation and all handlers; `McpModal` only adds the dialog chrome (scrim, focus trap, busy lock). The tab passes the per-server cost in as a prop, so the modal never loads the report.
- Servers are matched to report rows by the `mcp__<server>__<tool>` server segment, with characters outside `[A-Za-z0-9_-]` replaced by `_`.
- Strings exist in all 12 locales.
