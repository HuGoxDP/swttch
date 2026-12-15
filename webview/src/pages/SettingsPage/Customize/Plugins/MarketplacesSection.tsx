import { usePluginMarketplaces } from '@/hooks/queries/usePlugins';
import { useTranslation } from '@/i18n';
import { readMarketplaces } from './pluginsModel';

/** The marketplaces the CLI has configured, read-only (adding one is done with `claude plugin marketplace add`). */
export function MarketplacesSection({ workingDir }: { workingDir: string | null | undefined }) {
  const { t } = useTranslation('settings');
  const { marketplaces, isLoading, error } = usePluginMarketplaces(workingDir);
  const rows = readMarketplaces(marketplaces);

  let body;
  if (error) {
    body = <p role="alert" className="text-sm text-state-error-fg break-words">{t('customize.plugins.marketplaces.failed', { error })}</p>;
  } else if (isLoading || marketplaces === null) {
    body = <p className="text-sm text-text-tertiary">{t('customize.loading')}</p>;
  } else if (rows.length === 0) {
    body = <p className="text-sm text-text-tertiary">{t('customize.plugins.marketplaces.empty')}</p>;
  } else {
    body = (
      <ul className="divide-y divide-border-subtle rounded-lg border border-border-default bg-surface-raised">
        {rows.map((m) => (
          <li key={m.name} className="px-4 py-2 text-sm">
            <span className="text-text-primary" dir="ltr">{m.name}</span>
            {(m.source || m.location) && (
              <p className="break-all text-xs text-text-tertiary" dir="ltr">{[m.source, m.location].filter(Boolean).join(' · ')}</p>
            )}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <section className="mt-8">
      <h3 className="mb-2 text-sm font-medium text-text-secondary">{t('customize.plugins.marketplaces.title')}</h3>
      {body}
    </section>
  );
}
