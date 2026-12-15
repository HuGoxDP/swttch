import { useState } from 'react';
import { Select, type SelectOption } from '@/components/Select';
import { SettingBadge, SettingBadgeVariant } from '@/components';
import { useClaudeSettings } from '@/contexts/ClaudeSettingsContext';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { useTranslation } from '@/i18n';
import { useClaudeDisplaySettings, useIsOverriddenByProject } from '@/utils/settingsScope';
import { SettingRow } from '../../common';
import { DEFAULT_OUTPUT_STYLE, isMissingStyle, savedOutputStyle, type OutputStylesInfo } from './outputStylesModel';

/**
 * Picks the `outputStyle` of the scope tab that is open. A saved style the CLI no longer
 * lists stays in the dropdown, marked as unavailable, so it can be seen and replaced.
 */
export function OutputStyleRow({ styles }: { styles: OutputStylesInfo }) {
  const { t } = useTranslation('settings');
  const { workingDirectory } = useWorkingDir();
  const { scope, updateSetting } = useClaudeSettings();
  const isOverridden = useIsOverriddenByProject();
  const { displaySettings, isInherited, resetFor } = useClaudeDisplaySettings();
  const [error, setError] = useState<string | null>(null);

  const saved = savedOutputStyle(displaySettings.outputStyle);
  const value = saved ?? styles.active ?? DEFAULT_OUTPUT_STYLE;
  const options: SelectOption[] = styles.available.map((name) => ({ value: name, label: name }));
  if (saved !== null && isMissingStyle(saved, styles.available)) {
    options.push({ value: saved, label: t('customize.outputStyles.missing', { name: saved }) });
  }

  const choose = (style: string) => {
    if (scope === 'project' && !workingDirectory) {
      setError(t('customize.outputStyles.noProject'));
      return;
    }
    setError(null);
    void updateSetting('outputStyle', style);
  };

  return (
    <SettingRow
      label={t('customize.outputStyles.label')}
      description={t('customize.outputStyles.description')}
      isOverridden={isOverridden('outputStyle')}
      isInherited={isInherited('outputStyle')}
      onResetToGlobal={resetFor('outputStyle')}
      badge={<SettingBadge variant={SettingBadgeVariant.ClaudeNative} docHref="https://code.claude.com/docs/en/output-styles" />}
    >
      <Select
        value={value}
        options={options}
        ariaLabel={t('customize.outputStyles.label')}
        className="bg-surface-overlay border border-border-default rounded-lg px-3 py-1.5 text-sm text-text-primary"
        onChange={choose}
      />
      {error && (
        <p role="alert" className="mt-1 text-sm text-state-error-fg">
          {error}
        </p>
      )}
    </SettingRow>
  );
}
