import { useCallback, useState } from 'react';
import { useClaudeSettings } from '@/contexts/ClaudeSettingsContext';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { useTranslation } from '@/i18n';

/**
 * Saves one Claude setting to the scope tab that is open, through the existing SAVE_CLAUDE_SETTINGS path.
 * A Project save with no project open is refused here with a message, not sent. A failed save is
 * reported by the settings context's banner; this only keeps the rejection from escaping the handler.
 */
export function useScopedSave() {
  const { t } = useTranslation('settings');
  const { workingDirectory } = useWorkingDir();
  const { scope, updateSetting } = useClaudeSettings();
  const [error, setError] = useState<string | null>(null);

  const save = useCallback(
    async (key: string, value: unknown): Promise<void> => {
      if (scope === 'project' && !workingDirectory) {
        setError(t('customize.tokenBudget.noProject'));
        return;
      }
      setError(null);
      try {
        await updateSetting(key, value as never);
      } catch {
        /* surfaced by ClaudeSettingsContext.saveError */
      }
    },
    [scope, workingDirectory, updateSetting, t],
  );
  return { save, error, setError };
}
