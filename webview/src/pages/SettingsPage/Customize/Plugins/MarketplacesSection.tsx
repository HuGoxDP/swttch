import { usePluginMarketplaces } from '@/hooks/queries/usePlugins';
import { useTranslation } from '@/i18n';
import { SettingSection } from '../../common';
import { readMarketplaces } from './pluginsModel';

/** The marketplaces the CLI has configured, read-only (adding one is done with `claude plugin marketplace add`). */
export function MarketplacesSection({ workingDir }: { workingDir: string | null | undefined }) {
  const { t } = useTranslation('settings');
  const { marketplaces, isLoading, error } = usePluginMarketplaces(workingDir);
  const rows = readMarketplaces(marketplaces);

  let body;
  if (error) {
    body = <p role="alert" className="py-4 text-sm text-state-error-fg break-words">{t('customize.plugins.marketplaces.failed', { error })}</p>;
  } else if (isLoading || marketplaces === null) {
    body = <p className="py-4 text-sm text-text-tertiary">{t('customize.loading')}</p>;
  } else if (rows.length === 0) {
    body = <p className="py-4 text-sm text-text-tertiary">{t('customize.plugins.marketplaces.empty')}</p>;
  } else {
    body = (
      <ul>
        {rows.map((m) => (
          <li key={m.name} className="py-3 text-sm border-b border-border-subtle last:border-b-0">
            <span className="text-text-primary" dir="ltr">{m.name}</span>
            {(m.source || m.location) && (
              <p className="break-all text-xs text-text-tertiary" dir="ltr">{[m.source, m.location].filter(Boolean).join(' · ')}</p>
            )}
          </li>
        ))}
      </ul>
    );
  }
  return <SettingSection title={t('customize.plugins.marketplaces.title')}>{body}</SettingSection>;
}
