import { useCliConfig } from '@/contexts/CliConfigContext';
import { useTranslation } from '@/i18n';
import { OutputStyleRow } from './OutputStyleRow';
import { readOutputStyles } from './outputStylesModel';

/** Settings > Customize > Output styles: the styles the CLI offers, the active one marked, and the `outputStyle` of the open scope. */
export function OutputStylesSettings() {
  const { t } = useTranslation('settings');
  const { controlResponse, isLoading } = useCliConfig();
  const styles = readOutputStyles(controlResponse);

  let body;
  if (!styles) {
    body = (
      <p className="text-sm text-text-tertiary">
        {isLoading ? t('customize.loading') : t('customize.outputStyles.unavailable')}
      </p>
    );
  } else if (styles.available.length === 0) {
    body = <p className="text-sm text-text-tertiary">{t('customize.outputStyles.empty')}</p>;
  } else {
    body = (
      <>
        <OutputStyleRow styles={styles} />
        <ul aria-label={t('customize.outputStyles.listLabel')} className="mt-4 divide-y divide-border-subtle rounded-lg border border-border-default bg-surface-raised">
          {styles.available.map((name) => (
            <li key={name} className="flex items-center justify-between px-3 py-2 text-sm text-text-primary">
              <span className="break-all">{name}</span>
              {name === styles.active && (
                <span className="ml-2 shrink-0 rounded-full bg-surface-overlay px-2 py-0.5 text-xs text-text-secondary">
                  {t('customize.outputStyles.active')}
                </span>
              )}
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <div>
      <h2 className="mb-6 text-xl font-semibold text-text-primary">{t('nav.output-styles')}</h2>
      {body}
    </div>
  );
}
