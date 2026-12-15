import { useMemo } from 'react';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { useContextReport } from '@/hooks/queries/useContextReport';
import { useTranslation } from '@/i18n';
import { SettingSection } from '../../common';
import { RefreshButton } from '../RefreshButton';
import { BudgetBreakdown } from './BudgetBreakdown';
import {
  AlwaysThinkingRow,
  ArtifactsLinkRow,
  AutoCompactWindowRow,
  DisableConnectorsRow,
  ModelEffortRow,
  SubagentModelRow,
} from './EconomyRows';
import { buildBudget } from './tokenBudgetModel';

/**
 * Settings > Customize > Token budget: what every request carries before the first message (from the
 * `/context` report) and the settings that shrink it. A report that failed or cannot be parsed hides only
 * the breakdown; the settings below it keep working.
 */
export function TokenBudgetSettings() {
  const { t } = useTranslation('settings');
  const { workingDirectory } = useWorkingDir();
  const { usage, loading, refresh } = useContextReport(workingDirectory);
  const budget = useMemo(() => (usage ? buildBudget(usage) : null), [usage]);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold text-text-primary">{t('nav.token-budget')}</h2>
        <RefreshButton onClick={refresh} loading={loading} />
      </div>
      {budget && <BudgetBreakdown budget={budget} />}
      <SettingSection>
        <AutoCompactWindowRow />
        <DisableConnectorsRow />
        <SubagentModelRow />
        <AlwaysThinkingRow />
      </SettingSection>
      <SettingSection>
        <ModelEffortRow />
        <ArtifactsLinkRow />
      </SettingSection>
    </div>
  );
}
