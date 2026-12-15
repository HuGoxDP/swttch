import toast from 'react-hot-toast';
import { SettingRow } from '../../common';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { useTranslation } from '@/i18n';

interface DisableAllHooksRowProps {
  disabled: boolean;
  /** Saves on change; rejects with the reason when the save is refused. */
  onChange: (disabled: boolean) => Promise<void>;
}

/** The CLI's `disableAllHooks` switch: turns every hook off without deleting any. Written to the user settings file. */
export function DisableAllHooksRow({ disabled, onChange }: DisableAllHooksRowProps) {
  const { t } = useTranslation('settings');
  return (
    <SettingRow label={t('customize.hooks.disableAll.label')} description={t('customize.hooks.disableAll.description')}>
      <ToggleSwitch
        checked={disabled}
        onChange={(checked) =>
          void onChange(checked).catch((err: Error) => toast.error(t('customize.hooks.saveFailed', { error: err.message })))
        }
        ariaLabel={t('customize.hooks.disableAll.label')}
      />
    </SettingRow>
  );
}
