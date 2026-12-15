import { SETTING_BUTTON_CLASS, SettingRow } from '../../common';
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
  /** The id of the details card this row opens, for `aria-controls`. */
  detailsId: string;
  onToggleDetails: (plugin: InstalledPlugin) => void;
}

/** One installed plugin: an enable switch (applied by the CLI at once) and a details button. */
export function PluginRow({ plugin, enabled, pending, onToggle, detailsOpen, detailsId, onToggleDetails }: PluginRowProps) {
  const { t } = useTranslation('settings');
  const facts = [plugin.marketplace, plugin.version && t('customize.plugins.version', { version: plugin.version }), plugin.scope && t(`customize.hooks.source.${plugin.scope}`, { defaultValue: plugin.scope })]
    .filter(Boolean)
    .join(' · ');
  return (
    <SettingRow
      label={plugin.name}
      description={facts ? <span dir="auto">{facts}</span> : undefined}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-expanded={detailsOpen}
          aria-controls={detailsId}
          onClick={() => onToggleDetails(plugin)}
          className={SETTING_BUTTON_CLASS}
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
