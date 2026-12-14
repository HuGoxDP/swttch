# Settings: Customize Tabs

> Languages: [한국어](./ko.md) · **English**

## What's new

Settings has a new **Customize** group with four tabs — **MCP**, **Skills**, **Agents**, **Memory** — that show what Claude Code loads into every request and what it costs in tokens. In the command palette, **Agents** and **Memory** open their tabs directly.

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

## Implementation notes

- Backend: `GET_CONTEXT_REPORT` handled in `backend/src/core/handlers/getContextReport.ts`; ACK is `{ raw, fetchedAt }` or `{ error, raw? }`.
- Webview: `hooks/queries/useContextReport.ts` is one shared query for all four tabs, so switching tabs does not re-run the CLI.
- `components/McpModal/McpManager.tsx` holds the list/detail/form navigation and all handlers; `McpModal` only adds the dialog chrome (scrim, focus trap, busy lock). The tab passes the per-server cost in as a prop, so the modal never loads the report.
- Servers are matched to report rows by the `mcp__<server>__<tool>` server segment, with characters outside `[A-Za-z0-9_-]` replaced by `_`.
- Strings exist in all 12 locales.
