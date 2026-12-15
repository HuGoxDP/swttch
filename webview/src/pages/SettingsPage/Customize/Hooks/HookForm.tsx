import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Select, type SelectOption } from '@/components/Select';
import { useTranslation } from '@/i18n';
import { HOOK_EVENTS, HOOK_SCOPES, type HookScope } from '@/shared';
import { SETTING_BUTTON_CLASS, SETTING_INPUT_CLASS, SettingSection } from '../../common';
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

const FIELD = `w-full ${SETTING_INPUT_CLASS}`;

/** A caption above one control. Inputs sit inside the label; a Select, a button, carries its own `ariaLabel`. */
function Caption({ children }: { children: ReactNode }) {
  return <span className="mb-1 block text-xs text-text-secondary">{children}</span>;
}

/**
 * Add or edit one hook. Saving writes the scope's file; the form stays open with the reason when the save is refused.
 * Focus moves to the first editable field on open and goes back to whatever opened the form when it closes.
 */
export function HookForm({ initial, lockScope, unavailable, onSubmit, onCancel }: HookFormProps) {
  const { t } = useTranslation('settings');
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // The control that opened the form (the Add or Edit button); read once, while it still has focus.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const problemId = useId();
  const set = <K extends keyof HookDraft>(key: K, value: HookDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled)')?.focus();
  }, []);

  const problem = draftProblem(draft);
  const blocked = unavailable[draft.scope];
  const events = HOOK_EVENTS.includes(draft.event) ? HOOK_EVENTS : [draft.event, ...HOOK_EVENTS];
  const shownProblem = problem && draftTouched(draft, initial) ? problem : null;
  /** The invalid state of the field a problem belongs to, wired to the message that explains it. */
  const invalid = (field: typeof problem) =>
    shownProblem === field ? ({ 'aria-invalid': true, 'aria-describedby': problemId } as const) : {};

  const scopeOptions: SelectOption[] = HOOK_SCOPES.map((s) => ({ value: s, label: t(`customize.hooks.source.${s}`), disabled: !!unavailable[s] }));
  const eventOptions: SelectOption[] = events.map((ev) => ({ value: ev, label: ev }));
  const typeOptions: SelectOption[] = (['command', 'prompt'] as const).map((v) => ({ value: v, label: t(`customize.hooks.type.${v}`) }));

  const restoreFocus = () => {
    if (opener?.isConnected) opener.focus();
  };

  const cancel = () => {
    onCancel();
    restoreFocus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (problem || blocked) return;
    setBusy(true);
    setFailure(null);
    try {
      await onSubmit(draft);
      restoreFocus();
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const title = t(lockScope ? 'customize.hooks.form.editTitle' : 'customize.hooks.form.addTitle');
  return (
    <SettingSection title={title}>
      <form ref={formRef} onSubmit={(e) => void submit(e)} className="space-y-4 py-4" aria-label={title} aria-busy={busy}>
        <div>
          <Caption>{t('customize.hooks.form.scope')}</Caption>
          <Select
            value={draft.scope}
            options={scopeOptions}
            disabled={lockScope}
            ariaLabel={t('customize.hooks.form.scope')}
            className={FIELD}
            onChange={(v) => set('scope', v as HookScope)}
          />
        </div>
        {blocked && <p role="alert" className="break-words text-xs text-state-error-fg">{blocked}</p>}
        <div>
          <Caption>{t('customize.hooks.form.event')}</Caption>
          <Select
            value={draft.event}
            options={eventOptions}
            disabled={lockScope}
            ariaLabel={t('customize.hooks.form.event')}
            className={FIELD}
            onChange={(v) => set('event', v)}
          />
        </div>
        <label className="block">
          <Caption>{t('customize.hooks.form.matcher')}</Caption>
          <input className={FIELD} dir="ltr" value={draft.matcher} placeholder={t('customize.hooks.form.matcherPlaceholder')} onChange={(e) => set('matcher', e.target.value)} />
        </label>
        <div>
          <Caption>{t('customize.hooks.form.type')}</Caption>
          <Select
            value={draft.type}
            options={typeOptions}
            ariaLabel={t('customize.hooks.form.type')}
            className={FIELD}
            onChange={(v) => set('type', v as HookDraft['type'])}
          />
        </div>
        {draft.type === 'command' ? (
          <label className="block">
            <Caption>{t('customize.hooks.form.command')}</Caption>
            <input className={`${FIELD} font-mono`} dir="ltr" value={draft.command} onChange={(e) => set('command', e.target.value)} {...invalid('command')} />
          </label>
        ) : (
          <label className="block">
            <Caption>{t('customize.hooks.form.prompt')}</Caption>
            <textarea className={FIELD} dir="ltr" rows={3} value={draft.prompt} onChange={(e) => set('prompt', e.target.value)} {...invalid('prompt')} />
          </label>
        )}
        <label className="block">
          <Caption>{t('customize.hooks.form.timeout')}</Caption>
          <input className={`${FIELD} max-w-56`} dir="ltr" inputMode="numeric" value={draft.timeout} onChange={(e) => set('timeout', e.target.value)} {...invalid('timeout')} />
        </label>
        {shownProblem && (
          <p id={problemId} role="alert" className="text-xs text-state-error-fg">{t(`customize.hooks.form.error.${shownProblem}`)}</p>
        )}
        {failure && <p role="alert" className="break-words text-xs text-state-error-fg">{t('customize.hooks.saveFailed', { error: failure })}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={cancel} className={SETTING_BUTTON_CLASS}>{t('customize.hooks.form.cancel')}</button>
          <button type="submit" disabled={busy || !!problem || !!blocked} className={SETTING_BUTTON_CLASS}>
            {t(busy ? 'customize.hooks.form.saving' : 'customize.hooks.form.submit')}
          </button>
        </div>
      </form>
    </SettingSection>
  );
}

/** Do not scold an untouched empty form. */
const draftTouched = (draft: HookDraft, initial: HookDraft): boolean => JSON.stringify(draft) !== JSON.stringify(initial);
