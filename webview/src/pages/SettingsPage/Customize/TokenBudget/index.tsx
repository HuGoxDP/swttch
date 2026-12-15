import { useMemo } from 'react';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { useContextReport } from '@/hooks/queries/useContextReport';
import { useTranslation } from '@/i18n';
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
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-xl font-semibold text-text-primary">{t('nav.token-budget')}</h2>
        <button type="button" onClick={refresh} disabled={loading} className="text-sm text-accent-primary disabled:opacity-50">
          {t('customize.tokenBudget.refresh')}
        </button>
      </div>
      {budget && <BudgetBreakdown budget={budget} />}
      <AutoCompactWindowRow />
      <DisableConnectorsRow />
      <SubagentModelRow />
      <AlwaysThinkingRow />
      <ModelEffortRow />
      <ArtifactsLinkRow />
    </div>
  );
}
