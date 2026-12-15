import { useTranslation } from '@/i18n';
import { formatTokenCount } from '@/utils/contextWindow';
import type { TokenBudget } from './tokenBudgetModel';

/** The persistent prefix of `/context`, one line per category with a bar sized against the largest. */
export function BudgetBreakdown({ budget }: { budget: TokenBudget }) {
  const { t } = useTranslation('settings');
  const max = Math.max(1, ...budget.categories.map((c) => c.tokens));
  return (
    <section aria-label={t('customize.tokenBudget.breakdown.title')} className="mb-6">
      <h3 className="mb-1 text-sm font-medium text-text-primary">{t('customize.tokenBudget.breakdown.title')}</h3>
      <p className="mb-3 text-xs text-text-tertiary">{t('customize.tokenBudget.breakdown.description')}</p>
      <ul className="divide-y divide-border-subtle rounded-lg border border-border-default bg-surface-raised">
        {budget.categories.map((c) => (
          <li key={c.name} className="px-3 py-2 text-sm text-text-primary">
            <div className="flex items-center justify-between gap-2">
              <span>{c.name}</span>
              <span className="shrink-0 text-text-secondary">
                {c.tokensLabel} ({c.percent}%)
              </span>
            </div>
            <progress className="mt-1 h-1 w-full" max={max} value={c.tokens} aria-label={c.name} />
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-text-primary">
        {t('customize.tokenBudget.breakdown.total', { tokens: formatTokenCount(budget.prefixTokens) })}
      </p>
      <p className="text-xs text-text-tertiary">
        {t('customize.tokenBudget.breakdown.used', { used: budget.usedLabel, window: budget.windowLabel })}
      </p>
    </section>
  );
}
