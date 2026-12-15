import { useCallback, useEffect, useState } from 'react';
import { useClaudeSettings } from '@/contexts/ClaudeSettingsContext';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { useTranslation } from '@/i18n';

/**
 * Saves one Claude setting to the scope tab that is open, through the existing SAVE_CLAUDE_SETTINGS path.
 * A Project save with no project open is refused here with a message, not sent. Any other failure is shown
 * as `error` too (the settings context's banner also reports it). The error is cleared by the next save and
 * when the scope tab changes, since it described the other scope. `save` resolves to whether the value was
 * saved; it never rejects.
 */
export function useScopedSave() {
  const { t } = useTranslation('settings');
  const { workingDirectory } = useWorkingDir();
  const { scope, updateSetting } = useClaudeSettings();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setError(null), [scope]);

  const save = useCallback(
    async (key: string, value: unknown): Promise<boolean> => {
      if (scope === 'project' && !workingDirectory) {
        setError(t('customize.tokenBudget.noProject'));
        return false;
      }
      setError(null);
      try {
        await updateSetting(key, value as never);
        return true;
      } catch (err) {
        setError(t('customize.saveFailed', { error: err instanceof Error ? err.message : String(err) }));
        return false;
      }
    },
    [scope, workingDirectory, updateSetting, t],
  );
  return { save, error, setError };
}
