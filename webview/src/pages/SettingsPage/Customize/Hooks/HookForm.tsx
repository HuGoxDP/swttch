import { useState, type FormEvent } from 'react';
import { useTranslation } from '@/i18n';
import { HOOK_EVENTS, HOOK_SCOPES, type HookScope } from '@/shared';
import { draftProblem, type HookDraft } from './hooksModel';

interface HookFormProps {
  initial: HookDraft;
  /** Editing keeps the hook where it is: the scope cannot change. */
  lockScope: boolean;
  /** Scopes that cannot be written now (no project open, or an unreadable file), with the reason shown. */
  unavailable: Partial<Record<HookScope, string>>;
  onSubmit: (draft: HookDraft) => Promise<void>;
  onCancel: () => void;
}

const field = 'w-full rounded-md border border-border-default bg-surface-base px-2 py-1 text-sm';

/** Add or edit one hook. Saving writes the scope's file; the form stays open with the reason when the save is refused. */
export function HookForm({ initial, lockScope, unavailable, onSubmit, onCancel }: HookFormProps) {
  const { t } = useTranslation('settings');
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const set = <K extends keyof HookDraft>(key: K, value: HookDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const problem = draftProblem(draft);
  const blocked = unavailable[draft.scope];
  const events = HOOK_EVENTS.includes(draft.event) ? HOOK_EVENTS : [draft.event, ...HOOK_EVENTS];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (problem || blocked) return;
    setBusy(true);
    setFailure(null);
    try {
      await onSubmit(draft);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="mb-4 space-y-3 rounded-lg border border-border-default p-4" aria-label={t(lockScope ? 'customize.hooks.form.editTitle' : 'customize.hooks.form.addTitle')}>
      <label className="block text-xs text-text-secondary">
        {t('customize.hooks.form.scope')}
        <select className={field} value={draft.scope} disabled={lockScope} onChange={(e) => set('scope', e.target.value as HookScope)}>
          {HOOK_SCOPES.map((s) => (
            <option key={s} value={s} disabled={!!unavailable[s]}>{t(`customize.hooks.source.${s}`)}</option>
          ))}
        </select>
      </label>
      {blocked && <p role="alert" className="text-xs text-state-error-fg">{blocked}</p>}
      <label className="block text-xs text-text-secondary">
        {t('customize.hooks.form.event')}
        <select className={field} value={draft.event} disabled={lockScope} onChange={(e) => set('event', e.target.value)}>
          {events.map((ev) => <option key={ev} value={ev}>{ev}</option>)}
        </select>
      </label>
      <label className="block text-xs text-text-secondary">
        {t('customize.hooks.form.matcher')}
        <input className={field} dir="ltr" value={draft.matcher} placeholder={t('customize.hooks.form.matcherPlaceholder')} onChange={(e) => set('matcher', e.target.value)} />
      </label>
      <label className="block text-xs text-text-secondary">
        {t('customize.hooks.form.type')}
        <select className={field} value={draft.type} onChange={(e) => set('type', e.target.value as HookDraft['type'])}>
          <option value="command">command</option>
          <option value="prompt">prompt</option>
        </select>
      </label>
      {draft.type === 'command' ? (
        <label className="block text-xs text-text-secondary">
          {t('customize.hooks.form.command')}
          <input className={`${field} font-mono`} dir="ltr" value={draft.command} onChange={(e) => set('command', e.target.value)} />
        </label>
      ) : (
        <label className="block text-xs text-text-secondary">
          {t('customize.hooks.form.prompt')}
          <textarea className={field} dir="ltr" rows={3} value={draft.prompt} onChange={(e) => set('prompt', e.target.value)} />
        </label>
      )}
      <label className="block text-xs text-text-secondary">
        {t('customize.hooks.form.timeout')}
        <input className={field} dir="ltr" inputMode="numeric" value={draft.timeout} onChange={(e) => set('timeout', e.target.value)} />
      </label>
      {problem && draftTouched(draft, initial) && (
        <p role="alert" className="text-xs text-state-error-fg">{t(`customize.hooks.form.error.${problem}`)}</p>
      )}
      {failure && <p role="alert" className="text-xs text-state-error-fg">{t('customize.hooks.saveFailed', { error: failure })}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-md border border-border-default px-3 py-1 text-sm">{t('customize.hooks.form.cancel')}</button>
        <button type="submit" disabled={busy || !!problem || !!blocked} className="rounded-md border border-border-default px-3 py-1 text-sm disabled:opacity-50">
          {t('customize.hooks.form.submit')}
        </button>
      </div>
    </form>
  );
}

/** Do not scold an untouched empty form. */
const draftTouched = (draft: HookDraft, initial: HookDraft): boolean => JSON.stringify(draft) !== JSON.stringify(initial);
