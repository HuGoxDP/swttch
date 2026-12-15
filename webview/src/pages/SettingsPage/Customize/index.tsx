import { useMemo } from 'react';
import { McpManager } from '@/components/McpModal/McpManager';
import { buildServerToolCost } from '@/components/McpModal/toolCost';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { useContextReport } from '@/hooks/queries/useContextReport';
import { ContextListTab } from './ContextListTab';

export const SkillsSettings = () => <ContextListTab kind="skills" />;
export const AgentsSettings = () => <ContextListTab kind="agents" />;
export const MemorySettings = () => <ContextListTab kind="memory" />;

/** The MCP manager with per-server token cost. A failed or unparsable report only hides the cost. */
export function McpSettings() {
  const { workingDirectory } = useWorkingDir();
  const { usage } = useContextReport(workingDirectory);
  const toolCost = useMemo(() => (usage ? buildServerToolCost(usage) : null), [usage]);
  return (
    <div className="flex flex-col" style={{ minHeight: '32rem' }}>
      <McpManager toolCost={toolCost} />
    </div>
  );
}

export { HooksSettings } from './Hooks';

export { PluginsSettings } from './Plugins';

export { OutputStylesSettings } from './OutputStyles';

export { TokenBudgetSettings } from './TokenBudget';
