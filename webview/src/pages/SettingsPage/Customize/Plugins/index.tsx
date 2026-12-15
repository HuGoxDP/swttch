import { Fragment, useId, useRef, useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { usePlugins } from '@/hooks/queries/usePlugins';
import { useTranslation } from '@/i18n';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { SETTING_BUTTON_CLASS, SETTING_INPUT_CLASS, SettingRow, SettingSection } from '../../common';
import { TabError, TabMessage } from '../TabMessage';
import { MarketplacesSection } from './MarketplacesSection';
import { PluginDetailsCard } from './PluginDetailsCard';
import { PluginRow } from './PluginRow';
import { collapseById, filterAvailable, pluginRowKey, readPlugins, toggleScope, type InstalledPlugin } from './pluginsModel';

/** The CLI can list thousands of available plugins; showing them all would freeze the tab, so the list is searched and capped. */
export const AVAILABLE_SHOWN = 50;

/** Settings > Customize > Plugins: installed plugins with an enable switch and a details card, the available ones on request, and the marketplaces. */
export function PluginsSettings() {
  const { t } = useTranslation('settings');
  const { workingDirectory } = useWorkingDir();
  const [showAvailable, setShowAvailable] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const detailsIdPrefix = useId();
  /** Rows with a save in flight, by row key, holding the state they were switched to. Dropping an entry reverts the switch to the saved state. */
  const [pending, setPending] = useState<ReadonlyMap<string, boolean>>(new Map());
  const { plugins, isLoading, error, isConnected, scopeSupported, refresh, available: availableRead, setEnabled } = usePlugins(
    workingDirectory,
    showAvailable,
  );

  const { installed: listed } = readPlugins(plugins);
  // A CLI without --scope cannot tell two scopes of one plugin apart, so it gets one row per id.
  const installed = scopeSupported ? listed : collapseById(listed);
  const matches = filterAvailable(readPlugins(availableRead.data).available, installed, query);

  const toggle = async (plugin: InstalledPlugin, enabled: boolean) => {
    const key = pluginRowKey(plugin);
    setPending((m) => new Map(m).set(key, enabled));
    try {
      await setEnabled(plugin.id, enabled, toggleScope(plugin, scopeSupported));
    } catch (err) {
      toast.error(t('customize.plugins.toggleFailed', { name: plugin.name, error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setPending((m) => {
        const next = new Map(m);
        next.delete(key);
        return next;
      });
    }
  };

  const clearSearch = () => {
    setQuery('');
    searchRef.current?.focus();
  };

  let body;
  if (error) {
    body = <TabError message={t('customize.plugins.loadFailed', { error })} onRetry={refresh} />;
  } else if (!isConnected && plugins === null) {
    body = <TabMessage>{t('customize.notConnected')}</TabMessage>;
  } else if (isLoading || plugins === null) {
    body = <TabMessage>{t('customize.loading')}</TabMessage>;
  } else if (installed.length === 0) {
    body = <TabMessage>{t('customize.plugins.empty')}</TabMessage>;
  } else {
    // No <li> around a row: SettingRow draws its own divider and drops it on the last child of its parent.
    body = (
      <SettingSection>
        {installed.map((plugin) => {
          const key = pluginRowKey(plugin);
          const detailsId = `${detailsIdPrefix}-details-${key}`;
          return (
            <Fragment key={key}>
              <PluginRow
                plugin={plugin}
                enabled={pending.get(key) ?? plugin.enabled}
                pending={pending.has(key)}
                onToggle={(p, enabled) => void toggle(p, enabled)}
                detailsOpen={openKey === key}
                detailsId={detailsId}
                onToggleDetails={() => setOpenKey(openKey === key ? null : key)}
              />
              {openKey === key && <PluginDetailsCard id={plugin.id} domId={detailsId} workingDir={workingDirectory} />}
            </Fragment>
          );
        })}
      </SettingSection>
    );
  }

  return (
    <div>
      <h2 className="mb-6 text-xl font-semibold text-text-primary">{t('nav.plugins')}</h2>
      {body}
      <SettingSection title={showAvailable ? t('customize.plugins.availableTitle') : undefined}>
        <SettingRow label={t('customize.plugins.showAvailable')}>
          <ToggleSwitch checked={showAvailable} onChange={setShowAvailable} ariaLabel={t('customize.plugins.showAvailable')} />
        </SettingRow>
        {showAvailable && !error && plugins !== null && (
          <>
            <div className="relative py-4 border-b border-border-subtle">
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('customize.plugins.search')}
                aria-label={t('customize.plugins.search')}
                className={`w-full pe-9 [&::-webkit-search-cancel-button]:hidden ${SETTING_INPUT_CLASS}`}
              />
              {query !== '' && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label={t('customize.plugins.clearSearch')}
                  title={t('customize.plugins.clearSearch')}
                  className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-text-tertiary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
                >
                  <XMarkIcon className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="py-3 text-xs text-text-tertiary" data-testid="plugins-install-note">{t('customize.plugins.installNote')}</p>
            {availableRead.error ? (
              <div role="alert" className="py-3 text-sm text-state-error-fg">
                <p className="break-words">{t('customize.plugins.availableFailed', { error: availableRead.error })}</p>
                <button type="button" onClick={availableRead.refresh} className={`mt-2 ${SETTING_BUTTON_CLASS}`}>
                  {t('customize.retry')}
                </button>
              </div>
            ) : availableRead.isLoading ? (
              <p className="py-3 text-sm text-text-tertiary">{t('customize.loading')}</p>
            ) : matches.length === 0 ? (
              <p className="py-3 text-sm text-text-tertiary">{t('customize.plugins.availableNone')}</p>
            ) : (
              <>
                <ul>
                  {matches.slice(0, AVAILABLE_SHOWN).map((p) => (
                    <li key={p.id} className="py-3 text-sm border-t border-border-subtle first:border-t-0">
                      <span className="break-words text-text-primary" dir="ltr">{p.name}</span>
                      {p.marketplace && <span className="ms-2 text-xs text-text-tertiary" dir="ltr">{p.marketplace}</span>}
                      {p.description && <p className="line-clamp-2 break-words text-xs text-text-tertiary">{p.description}</p>}
                    </li>
                  ))}
                </ul>
                {matches.length > AVAILABLE_SHOWN && (
                  <p className="py-3 text-xs text-text-tertiary border-t border-border-subtle">
                    {t('customize.plugins.availableMore', { shown: AVAILABLE_SHOWN, total: matches.length })}
                  </p>
                )}
              </>
            )}
          </>
        )}
      </SettingSection>
      <MarketplacesSection workingDir={workingDirectory} />
    </div>
  );
}
