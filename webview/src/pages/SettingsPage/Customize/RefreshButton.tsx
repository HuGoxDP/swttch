import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { useTranslation } from '@/i18n';

interface RefreshButtonProps {
  onClick: () => void;
  /** A fetch is running: the icon spins and the button is off limits. */
  loading: boolean;
}

/** The icon-only refresh control in a Customize tab's header: spins while fetching. */
export function RefreshButton({ onClick, loading }: RefreshButtonProps) {
  const { t } = useTranslation('settings');
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      aria-label={t('customize.refresh')}
      title={t('customize.refresh')}
      className="p-1 rounded hover:bg-surface-hover transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
    >
      <ArrowPathIcon className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
    </button>
  );
}
