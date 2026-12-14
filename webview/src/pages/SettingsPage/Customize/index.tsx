import { useTranslation } from '@/i18n';
import { ContextListTab } from './ContextListTab';

export const SkillsSettings = () => <ContextListTab kind="skills" />;
export const AgentsSettings = () => <ContextListTab kind="agents" />;
export const MemorySettings = () => <ContextListTab kind="memory" />;

/** Placeholder until the MCP tab lands. */
export function McpSettings() {
  const { t } = useTranslation('settings');
  return <h2 className="text-xl font-semibold text-text-primary">{t('nav.mcp')}</h2>;
}
