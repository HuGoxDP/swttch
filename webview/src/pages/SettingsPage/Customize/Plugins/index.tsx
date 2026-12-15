import { useState } from 'react';
import toast from 'react-hot-toast';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { usePlugins } from '@/hooks/queries/usePlugins';
import { useTranslation } from '@/i18n';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { SettingRow } from '../../common';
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
  const [openKey, setOpenKey] = useState<string | null>(null);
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

  let body;
  if (error) {
    body = (
      <div role="alert" className="text-sm text-state-error-fg">
        <p className="break-words">{t('customize.plugins.loadFailed', { error })}</p>
        <button type="button" onClick={refresh} className="mt-2 rounded-md border border-border-default px-3 py-1 hover:bg-surface-raised">
          {t('customize.retry')}
        </button>
      </div>
    );
  } else if (!isConnected && plugins === null) {
    body = <p className="text-sm text-text-tertiary">{t('customize.notConnected')}</p>;
  } else if (isLoading || plugins === null) {
    body = <p className="text-sm text-text-tertiary">{t('customize.loading')}</p>;
  } else if (installed.length === 0) {
    body = <p className="text-sm text-text-tertiary">{t('customize.plugins.empty')}</p>;
  } else {
    body = (
      <ul className="divide-y divide-border-subtle rounded-lg border border-border-default bg-surface-raised">
        {installed.map((plugin) => {
          const key = pluginRowKey(plugin);
          return (
            <li key={key}>
              <PluginRow
                plugin={plugin}
                enabled={pending.get(key) ?? plugin.enabled}
                pending={pending.has(key)}
                onToggle={(p, enabled) => void toggle(p, enabled)}
                detailsOpen={openKey === key}
                onToggleDetails={() => setOpenKey(openKey === key ? null : key)}
              />
              {openKey === key && <PluginDetailsCard id={plugin.id} workingDir={workingDirectory} />}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div>
      <h2 className="mb-6 text-xl font-semibold text-text-primary">{t('nav.plugins')}</h2>
      {body}
      <SettingRow label={t('customize.plugins.showAvailable')}>
        <ToggleSwitch checked={showAvailable} onChange={setShowAvailable} ariaLabel={t('customize.plugins.showAvailable')} />
      </SettingRow>
      {showAvailable && !error && plugins !== null && (
        <section className="mt-2">
          <h3 className="mb-2 text-sm font-medium text-text-secondary">{t('customize.plugins.availableTitle')}</h3>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('customize.plugins.search')}
            aria-label={t('customize.plugins.search')}
            className="mb-2 w-full rounded-md border border-border-default bg-surface-base px-3 py-1.5 text-sm"
          />
          {availableRead.error ? (
            <div role="alert" className="text-sm text-state-error-fg">
              <p className="break-words">{t('customize.plugins.availableFailed', { error: availableRead.error })}</p>
              <button type="button" onClick={availableRead.refresh} className="mt-2 rounded-md border border-border-default px-3 py-1 hover:bg-surface-raised">
                {t('customize.retry')}
              </button>
            </div>
          ) : availableRead.isLoading ? (
            <p className="text-sm text-text-tertiary">{t('customize.loading')}</p>
          ) : matches.length === 0 ? (
            <p className="text-sm text-text-tertiary">{t('customize.plugins.availableNone')}</p>
          ) : (
            <>
              <ul className="divide-y divide-border-subtle rounded-lg border border-border-default bg-surface-raised">
                {matches.slice(0, AVAILABLE_SHOWN).map((p) => (
                  <li key={p.id} className="px-4 py-2 text-sm">
                    <span className="text-text-primary" dir="ltr">{p.name}</span>
                    {p.marketplace && <span className="ms-2 text-xs text-text-tertiary" dir="ltr">{p.marketplace}</span>}
                    {p.description && <p className="line-clamp-2 text-xs text-text-tertiary">{p.description}</p>}
                  </li>
                ))}
              </ul>
              {matches.length > AVAILABLE_SHOWN && (
                <p className="mt-1 text-xs text-text-tertiary">
                  {t('customize.plugins.availableMore', { shown: AVAILABLE_SHOWN, total: matches.length })}
                </p>
              )}
            </>
          )}
        </section>
      )}
      <MarketplacesSection workingDir={workingDirectory} />
    </div>
  );
}
