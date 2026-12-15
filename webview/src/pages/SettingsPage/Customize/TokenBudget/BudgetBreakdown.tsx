import { useTranslation } from '@/i18n';
import { formatTokenCount } from '@/utils/contextWindow';
import { SettingSection } from '../../common';
import type { TokenBudget } from './tokenBudgetModel';

/** The persistent prefix of `/context`, one line per category with a bar sized against the largest. */
export function BudgetBreakdown({ budget }: { budget: TokenBudget }) {
  const { t } = useTranslation('settings');
  const max = Math.max(1, ...budget.categories.map((c) => c.tokens));
  return (
    <SettingSection title={t('customize.tokenBudget.breakdown.title')} description={t('customize.tokenBudget.breakdown.description')}>
      <ul>
        {budget.categories.map((c) => {
          const width = Math.min(100, Math.max(0, (c.tokens / max) * 100));
          return (
            <li key={c.name} className="py-3 text-sm text-text-primary border-b border-border-subtle last:border-b-0">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-words">{c.name}</span>
                <span className="shrink-0 text-text-secondary">
                  {c.tokensLabel} ({c.percent}%)
                </span>
              </div>
              {/* A div rather than <progress>: the native bar ignores the theme. Its width carries the value, so it is the one inline style here (as in UsageRow). */}
              <div
                role="progressbar"
                aria-label={c.name}
                aria-valuemin={0}
                aria-valuemax={max}
                aria-valuenow={c.tokens}
                className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-pressed"
              >
                <div className="h-full rounded-full bg-accent-primary" style={{ width: `${width}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="py-3 border-t border-border-subtle">
        <p className="text-sm text-text-primary">
          {t('customize.tokenBudget.breakdown.total', { tokens: formatTokenCount(budget.prefixTokens) })}
        </p>
        <p className="text-xs text-text-tertiary">
          {t('customize.tokenBudget.breakdown.used', { used: budget.usedLabel, window: budget.windowLabel })}
        </p>
      </div>
    </SettingSection>
  );
}
