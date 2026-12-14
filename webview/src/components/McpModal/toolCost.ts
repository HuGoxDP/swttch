import type { ContextUsage } from '@/utils/parseContextUsage';
import { sumTokenLabels } from '@/pages/SettingsPage/Customize/ContextListTab';
import { formatTokenCount } from '@/utils/contextWindow';

/** Tool count and token sum of one MCP server, from the report's "MCP Tools" table. */
export interface ServerToolCost {
  count: number;
  /** Formatted token sum, "~"-prefixed when any row was an estimate. */
  tokens: string;
}

/** The report names servers as they appear in `mcp__<server>__<tool>`, where the CLI replaces characters outside [A-Za-z0-9_-] with "_". */
export const mcpServerKey = (name: string): string => name.replace(/[^A-Za-z0-9_-]/g, '_');

/** Per-server cost keyed by {@link mcpServerKey}. Servers with no rows in the report are absent. */
export function buildServerToolCost(usage: ContextUsage): Map<string, ServerToolCost> {
  const byServer = new Map<string, string[]>();
  for (const { server, tokensLabel } of usage.mcpTools) {
    const key = mcpServerKey(server);
    byServer.set(key, [...(byServer.get(key) ?? []), tokensLabel]);
  }
  return new Map(
    [...byServer].map(([key, labels]) => {
      const { total, approximate } = sumTokenLabels(labels);
      return [key, { count: labels.length, tokens: `${approximate ? '~' : ''}${formatTokenCount(total)}` }];
    }),
  );
}
