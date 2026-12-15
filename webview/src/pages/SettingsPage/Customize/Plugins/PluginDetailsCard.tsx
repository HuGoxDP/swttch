import { usePluginDetails } from '@/hooks/queries/usePlugins';
import { useTranslation } from '@/i18n';

interface PluginDetailsCardProps {
  /** The CLI's id for the plugin; sent to `claude plugin details` as one argument. */
  id: string;
  /** The DOM id the row's Details button points at with `aria-controls`. */
  domId: string;
  workingDir: string | null | undefined;
}

/** What `claude plugin details` printed, with the always-on token forecast above it when one could be read. The text is always shown, so a changed CLI format loses nothing. */
export function PluginDetailsCard({ id, domId, workingDir }: PluginDetailsCardProps) {
  const { t } = useTranslation('settings');
  const { data, isLoading, error } = usePluginDetails(id, workingDir);

  let body;
  if (error) {
    body = <p role="alert" className="text-sm text-state-error-fg break-words">{t('customize.plugins.detailsFailed', { error })}</p>;
  } else if (isLoading || !data) {
    body = <p className="text-sm text-text-tertiary">{t('customize.loading')}</p>;
  } else {
    body = (
      <>
        {data.tokens !== undefined && (
          <p className="mb-2 text-sm font-medium text-text-primary" data-testid="plugin-tokens">
            {t('customize.plugins.tokens', { tokens: data.tokens.toLocaleString() })}
          </p>
        )}
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-text-secondary" dir="ltr">{data.text}</pre>
      </>
    );
  }
  return <div id={domId} className="py-3 border-b border-border-subtle last:border-b-0">{body}</div>;
}
