import { SettingRow } from '../../common';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { useTranslation } from '@/i18n';
import type { InstalledPlugin } from './pluginsModel';

interface PluginRowProps {
  plugin: InstalledPlugin;
  /** What the switch shows: the saved state, or the requested one while a save is pending. */
  enabled: boolean;
  /** A save is in flight; the switch is off limits until it settles. */
  pending: boolean;
  /** Saves on change. The parent owns the failure toast and the revert. */
  onToggle: (plugin: InstalledPlugin, enabled: boolean) => void;
  detailsOpen: boolean;
  onToggleDetails: (plugin: InstalledPlugin) => void;
}

/** One installed plugin: an enable switch (applied by the CLI at once) and a details button. */
export function PluginRow({ plugin, enabled, pending, onToggle, detailsOpen, onToggleDetails }: PluginRowProps) {
  const { t } = useTranslation('settings');
  const facts = [plugin.marketplace, plugin.version && t('customize.plugins.version', { version: plugin.version }), plugin.scope]
    .filter(Boolean)
    .join(' · ');
  return (
    <SettingRow
      label={plugin.name}
      description={facts ? <span dir="ltr">{facts}</span> : undefined}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={detailsOpen}
          onClick={() => onToggleDetails(plugin)}
          className="rounded-md border border-border-default px-2 py-0.5 text-xs hover:bg-surface-raised"
        >
          {detailsOpen ? t('customize.plugins.hideDetails') : t('customize.plugins.details')}
        </button>
        <ToggleSwitch
          checked={enabled}
          disabled={pending}
          onChange={(next) => onToggle(plugin, next)}
          ariaLabel={t('customize.plugins.toggleLabel', { name: plugin.name })}
        />
      </div>
    </SettingRow>
  );
}
