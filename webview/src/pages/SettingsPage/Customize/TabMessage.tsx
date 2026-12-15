import type { ReactNode } from 'react';
import { useTranslation } from '@/i18n';
import { SETTING_BUTTON_CLASS, SettingSection } from '../common';

/** A loading, empty or not-connected notice, inside a section card so it lines up with the rows it stands in for. */
export function TabMessage({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <SettingSection title={title}>
      <p className="py-4 text-sm text-text-tertiary">{children}</p>
    </SettingSection>
  );
}

interface TabErrorProps {
  title?: ReactNode;
  /** The already translated failure text. */
  message: string;
  onRetry: () => void;
}

/** A failed load: the reason, and a Retry button. Long reasons (paths, stack lines) wrap. */
export function TabError({ title, message, onRetry }: TabErrorProps) {
  const { t } = useTranslation('settings');
  return (
    <SettingSection title={title}>
      <div role="alert" className="py-4 text-sm text-state-error-fg">
        <p className="break-words">{message}</p>
        <button type="button" onClick={onRetry} className={`mt-2 ${SETTING_BUTTON_CLASS}`}>
          {t('customize.retry')}
        </button>
      </div>
    </SettingSection>
  );
}
