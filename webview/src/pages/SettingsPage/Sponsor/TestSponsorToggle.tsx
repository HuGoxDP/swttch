import { useState } from 'react';
import { BeakerIcon } from '@heroicons/react/24/outline';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { useTranslation } from '@/i18n';
import { SettingRow, SettingSection } from '../common';

interface TestSponsorToggleProps {
  testSponsor: boolean;
  onChange: (on: boolean) => Promise<void>;
}

/**
 * Local test switch: sponsor features without a key. Saved across restarts. Always shown (a deliberate
 * feature of this fork). The label is fixed and the switch state carries on/off, so a screen reader hears
 * one control rather than a label that flips.
 */
export function TestSponsorToggle({ testSponsor, onChange }: TestSponsorToggleProps) {
  const { t } = useTranslation('settings');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = async (on: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await onChange(on);
    } catch (err) {
      setError(t('sponsor.testSwitch.failed', { error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingSection>
      <SettingRow
        label={t('sponsor.testSwitch.label')}
        description={t('sponsor.testSwitch.description')}
        labelSuffix={<BeakerIcon className="h-4 w-4 text-text-tertiary" aria-hidden="true" />}
        below={
          error && (
            <p role="alert" className="mt-2 break-words text-sm text-state-error-fg">
              {error}
            </p>
          )
        }
      >
        <ToggleSwitch checked={testSponsor} disabled={busy} onChange={(on) => void toggle(on)} ariaLabel={t('sponsor.testSwitch.label')} />
      </SettingRow>
    </SettingSection>
  );
}
