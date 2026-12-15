import { useTranslation } from '@/i18n';
import { HOOK_EVENTS, type HookEntry } from '@/shared';
import { isFormEditable, scriptPathOf } from './hooksModel';

interface HookEntryRowProps {
  entry: HookEntry;
  onEdit: (entry: HookEntry) => void;
  onDelete: (entry: HookEntry) => void;
  /** Opens a file in the editor. Never runs it. */
  onOpenScript: (path: string) => void;
}

/** One hook: what it runs, when, and where it comes from. Plugin, managed and unknown-event hooks have no edit or delete. */
export function HookEntryRow({ entry, onEdit, onDelete, onOpenScript }: HookEntryRowProps) {
  const { t } = useTranslation('settings');
  const body = entry.command ?? entry.prompt ?? entry.type;
  const script = scriptPathOf(entry.command);
  const btn = 'rounded-md border border-border-default px-2 py-0.5 text-xs hover:bg-surface-raised';

  return (
    <li className="flex items-start justify-between gap-3 px-4 py-2 text-sm">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-surface-raised px-1.5 text-xs text-text-secondary" data-testid="hook-source">
            {t(`customize.hooks.source.${entry.source}`)}
          </span>
          <span className="text-xs text-text-tertiary" dir="ltr">
            {t('customize.hooks.matcher')}: {entry.matcher || t('customize.hooks.matchAll')}
          </span>
          <span className="text-xs text-text-tertiary">{entry.type}</span>
          {entry.timeout !== undefined && (
            <span className="text-xs text-text-tertiary" dir="ltr">{t('customize.hooks.timeoutSeconds', { seconds: entry.timeout })}</span>
          )}
          {!HOOK_EVENTS.includes(entry.event) && (
            <span className="text-xs text-text-tertiary">{t('customize.hooks.unknownEvent')}</span>
          )}
        </div>
        <p className="mt-1 break-all font-mono text-xs text-text-primary" dir="ltr">{body}</p>
        <p className="mt-0.5 break-all text-xs text-text-tertiary" dir="ltr" title={entry.file}>{entry.file}</p>
      </div>
      <div className="flex shrink-0 gap-1">
        {script && (
          <button type="button" className={btn} onClick={() => onOpenScript(script)}>{t('customize.hooks.openScript')}</button>
        )}
        {!entry.readOnly && isFormEditable(entry) && (
          <button type="button" className={btn} onClick={() => onEdit(entry)}>{t('customize.hooks.edit')}</button>
        )}
        {!entry.readOnly && (
          <button type="button" className={btn} onClick={() => onDelete(entry)}>{t('customize.hooks.delete.button')}</button>
        )}
      </div>
    </li>
  );
}
