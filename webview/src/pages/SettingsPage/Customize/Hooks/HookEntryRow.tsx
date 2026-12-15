import { useId, useState } from 'react';
import { SettingBadge, SettingBadgeVariant } from '@/components';
import { useTranslation } from '@/i18n';
import { HOOK_EVENTS, type HookEntry } from '@/shared';
import { SETTING_BUTTON_CLASS } from '../../common';
import { isFormEditable, scriptPathOf } from './hooksModel';

interface HookEntryRowProps {
  entry: HookEntry;
  onEdit: (entry: HookEntry) => void;
  onDelete: (entry: HookEntry) => void;
  /** Opens a file in the editor. Never runs it. */
  onOpenScript: (path: string) => void;
}

/**
 * A command is clamped to three lines. CSS clamping cannot be measured from here, so the
 * expand control is offered when the text is long enough to reach the clamp at the narrowest panel
 * (about 45 characters a line) or already has several lines of its own.
 */
const CLAMP_CHARS = 120;
const CLAMP_LINES = 3;
const needsExpand = (body: string): boolean => body.length > CLAMP_CHARS || body.split('\n').length > CLAMP_LINES;

/** One hook: what it runs, when, and where it comes from. Plugin, managed and unknown-event hooks have no edit or delete. */
export function HookEntryRow({ entry, onEdit, onDelete, onOpenScript }: HookEntryRowProps) {
  const { t } = useTranslation('settings');
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const body = entry.command ?? entry.prompt ?? entry.type;
  const script = scriptPathOf(entry.command);

  return (
    <li className="py-4 text-sm border-b border-border-subtle last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* basis-56 lets the text claim the line first; the buttons wrap under it when the panel is narrow. */}
        <div className="min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap items-center gap-2">
            <span data-testid="hook-source">
              <SettingBadge variant={SettingBadgeVariant.Source} label={t(`customize.hooks.source.${entry.source}`)} />
            </span>
            <span className="text-xs text-text-tertiary" dir="ltr">
              {t('customize.hooks.matcher')}: {entry.matcher || t('customize.hooks.matchAll')}
            </span>
            <span className="text-xs text-text-tertiary">{t(`customize.hooks.type.${entry.type}`, { defaultValue: entry.type })}</span>
            {entry.timeout !== undefined && (
              <span className="text-xs text-text-tertiary" dir="ltr">{t('customize.hooks.timeoutSeconds', { seconds: entry.timeout })}</span>
            )}
            {!HOOK_EVENTS.includes(entry.event) && (
              <span className="text-xs text-text-tertiary">{t('customize.hooks.unknownEvent')}</span>
            )}
          </div>
          <p
            id={bodyId}
            title={body}
            className={`mt-1 break-all font-mono text-xs text-text-primary ${expanded ? '' : 'line-clamp-3'}`}
            dir="ltr"
          >
            {body}
          </p>
          {needsExpand(body) && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={bodyId}
              onClick={() => setExpanded((v) => !v)}
              className="mt-0.5 rounded text-xs text-accent-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
            >
              {t(expanded ? 'customize.hooks.showLess' : 'customize.hooks.showMore')}
            </button>
          )}
          <p className="mt-0.5 break-all text-xs text-text-tertiary" dir="ltr" title={entry.file}>{entry.file}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {script && (
            <button type="button" className={SETTING_BUTTON_CLASS} onClick={() => onOpenScript(script)}>{t('customize.hooks.openScript')}</button>
          )}
          {!entry.readOnly && isFormEditable(entry) && (
            <button type="button" className={SETTING_BUTTON_CLASS} onClick={() => onEdit(entry)}>{t('customize.hooks.edit')}</button>
          )}
          {!entry.readOnly && (
            <button type="button" className={SETTING_BUTTON_CLASS} onClick={() => onDelete(entry)}>{t('customize.hooks.delete.button')}</button>
          )}
        </div>
      </div>
    </li>
  );
}
