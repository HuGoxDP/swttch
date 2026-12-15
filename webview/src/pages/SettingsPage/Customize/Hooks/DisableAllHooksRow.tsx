import { useState } from 'react';
import toast from 'react-hot-toast';
import { Select, type SelectOption } from '@/components/Select';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { useTranslation } from '@/i18n';
import type { DisableAllHooksSource, HookScope } from '@/shared';
import { SettingRow } from '../../common';

interface DisableAllHooksRowProps {
  disabled: boolean;
  /** The settings layer whose value wins, or null when none sets it. */
  source: DisableAllHooksSource | null;
  /** Project and local settings need an open project. */
  hasProject: boolean;
  /** Saves to `scope` on change; rejects with the reason when the save is refused. */
  onChange: (disabled: boolean, scope: HookScope) => Promise<void>;
}

/**
 * The CLI's `disableAllHooks` switch: turns every hook off without deleting any. It shows the layer that wins,
 * and writes to the scope the user picks (the winning one by default, so the change is visible).
 * Managed settings cannot be overridden, so that case is read-only.
 */
export function DisableAllHooksRow({ disabled, source, hasProject, onChange }: DisableAllHooksRowProps) {
  const { t } = useTranslation('settings');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<HookScope | null>(null);
  const managed = source === 'managed';

  const scopes: HookScope[] = hasProject ? ['user', 'project', 'local'] : ['user'];
  const winning = source !== null && source !== 'managed' && scopes.includes(source) ? source : 'user';
  const scope = picked !== null && scopes.includes(picked) ? picked : winning;
  const options: SelectOption[] = scopes.map((s) => ({ value: s, label: t(`customize.hooks.source.${s}`) }));

  const change = async (checked: boolean) => {
    setBusy(true);
    try {
      await onChange(checked, scope);
    } catch (err) {
      toast.error(t('customize.hooks.saveFailed', { error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingRow label={t('customize.hooks.disableAll.label')} description={t('customize.hooks.disableAll.description')}>
      <div className="flex flex-col items-end gap-1">
        <div className="flex items-center gap-3">
          {!managed && (
            <Select
              value={scope}
              options={options}
              disabled={busy}
              ariaLabel={t('customize.hooks.disableAll.scope')}
              className="bg-surface-overlay border border-border-default rounded-lg px-2 py-1 text-xs text-text-primary"
              onChange={(v) => setPicked(v as HookScope)}
            />
          )}
          <ToggleSwitch
            checked={disabled}
            disabled={busy || managed}
            onChange={(checked) => void change(checked)}
            ariaLabel={t('customize.hooks.disableAll.label')}
          />
        </div>
        {source !== null && (
          <p className="text-xs text-text-tertiary" data-testid="disable-all-source">
            {managed
              ? t('customize.hooks.disableAll.managed')
              : t('customize.hooks.disableAll.source', { source: t(`customize.hooks.source.${source}`) })}
          </p>
        )}
      </div>
    </SettingRow>
  );
}
