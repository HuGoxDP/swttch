import { useState } from 'react';
import { BeakerIcon } from '@heroicons/react/24/outline';
import { useTranslation } from '@/i18n';

interface TestSponsorToggleProps {
  testSponsor: boolean;
  onChange: (on: boolean) => Promise<void>;
}

/** Local test switch: sponsor features without a key. Saved across restarts. */
export function TestSponsorToggle({ testSponsor, onChange }: TestSponsorToggleProps) {
  const { t } = useTranslation('settings');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await onChange(!testSponsor);
    } catch (err) {
      setError(t('sponsor.testSwitch.failed', { error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-5 rounded-lg border border-dashed border-border-default px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-text-secondary">
          <BeakerIcon className="h-4 w-4" />
          <span>{t(testSponsor ? 'sponsor.testSwitch.on' : 'sponsor.testSwitch.off')}</span>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void toggle()}
          className="rounded-md border border-border-default px-3 py-1 text-sm hover:bg-surface-raised disabled:opacity-50"
        >
          {t(testSponsor ? 'sponsor.testSwitch.revoke' : 'sponsor.testSwitch.grant')}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-state-error-fg">
          {error}
        </p>
      )}
    </div>
  );
}
