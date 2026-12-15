import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { getAdapter } from '@/adapters';
import { useConfirmDialog } from '@/components/ConfirmDialog/useConfirmDialog';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { useHooks } from '@/hooks/queries/useHooks';
import { useTranslation } from '@/i18n';
import type { HookEntry, HookScope } from '@/shared';
import { DisableAllHooksRow } from './DisableAllHooksRow';
import { HookEntryRow } from './HookEntryRow';
import { HookForm } from './HookForm';
import {
  EMPTY_DRAFT,
  draftOf,
  groupByEvent,
  hooksAfterAdd,
  hooksAfterDelete,
  hooksAfterEdit,
  hookKey,
  type HookDraft,
} from './hooksModel';

type FormState = { target: HookEntry | null; initial: HookDraft } | null;

/** Settings > Customize > Hooks: every hook by event, with add, edit and delete for user, project and local. */
export function HooksSettings() {
  const { t } = useTranslation('settings');
  const { workingDirectory } = useWorkingDir();
  const { data, isLoading, error, isConnected, refresh, saveHooks, setDisableAllHooks } = useHooks(workingDirectory);
  const { confirm, confirmDialog } = useConfirmDialog();
  const [form, setForm] = useState<FormState>(null);

  const entries = data?.entries ?? [];
  // The delete waits for a confirmation, during which a refetch can replace the list; the write must use the latest one.
  const latestEntries = useRef(entries);
  latestEntries.current = entries;
  const unavailable: Partial<Record<HookScope, string>> = {};
  if (!workingDirectory) {
    unavailable.project = t('customize.hooks.form.noProject');
    unavailable.local = t('customize.hooks.form.noProject');
  }
  for (const u of data?.unreadable ?? []) {
    if (u.scope) unavailable[u.scope] = t('customize.hooks.unreadable', { file: u.file, reason: u.reason });
  }

  const submit = async (draft: HookDraft) => {
    const target = form?.target;
    const hooks = target ? hooksAfterEdit(entries, target, draft) : hooksAfterAdd(entries, draft);
    // The hook is gone from the list (it changed on disk since the form opened): send nothing rather than rewrite the file unchanged.
    if (!hooks) throw new Error(t('customize.hooks.notFound'));
    await saveHooks(target ? (target.source as HookScope) : draft.scope, hooks);
    setForm(null);
  };

  const remove = async (target: HookEntry) => {
    const ok = await confirm({
      title: t('customize.hooks.delete.title'),
      message: t('customize.hooks.delete.message', { command: target.command ?? target.prompt ?? target.type, file: target.file }),
      confirmLabel: t('customize.hooks.delete.button'),
      variant: 'danger',
    });
    if (!ok) return;
    try {
      const hooks = hooksAfterDelete(latestEntries.current, target);
      if (!hooks) throw new Error(t('customize.hooks.notFound'));
      await saveHooks(target.source as HookScope, hooks);
    } catch (err) {
      toast.error(t('customize.hooks.saveFailed', { error: err instanceof Error ? err.message : String(err) }));
    }
  };

  const openScript = (path: string) => {
    getAdapter().openFile(path).catch(() => toast.error(t('customize.hooks.openFailed', { path })));
  };

  const groups = groupByEvent(entries);
  let body;
  if (error) {
    body = (
      <div role="alert" className="text-sm text-state-error-fg">
        <p className="break-words">{t('customize.hooks.loadFailed', { error })}</p>
        <button type="button" onClick={refresh} className="mt-2 rounded-md border border-border-default px-3 py-1 hover:bg-surface-raised">
          {t('customize.retry')}
        </button>
      </div>
    );
  } else if (!isConnected && !data) {
    body = <p className="text-sm text-text-tertiary">{t('customize.notConnected')}</p>;
  } else if (isLoading || !data) {
    body = <p className="text-sm text-text-tertiary">{t('customize.loading')}</p>;
  } else if (groups.length === 0) {
    body = <p className="text-sm text-text-tertiary">{t('customize.hooks.empty')}</p>;
  } else {
    body = (
      <div className="space-y-4">
        {groups.map((group) => (
          <section key={group.event}>
            <h3 className="mb-1 text-xs font-medium text-text-tertiary" dir="ltr">{group.event}</h3>
            <ul className="divide-y divide-border-subtle rounded-lg border border-border-default bg-surface-raised">
              {group.entries.map((entry, i) => (
                <HookEntryRow
                  key={`${entry.file}-${entry.event}-${i}`}
                  entry={entry}
                  onEdit={(e) => setForm({ target: e, initial: draftOf(e) })}
                  onDelete={(e) => void remove(e)}
                  onOpenScript={openScript}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-xl font-semibold text-text-primary">{t('nav.hooks')}</h2>
        <button
          type="button"
          disabled={!data || !!error}
          onClick={() => setForm({ target: null, initial: EMPTY_DRAFT })}
          className="rounded-md border border-border-default px-3 py-1 text-sm hover:bg-surface-raised disabled:opacity-50"
        >
          {t('customize.hooks.add')}
        </button>
      </div>
      {(data?.unreadable ?? []).map((u) => (
        <p key={u.file} role="alert" className="mb-3 rounded-lg border border-state-error-border bg-state-error-bg p-3 text-sm text-state-error-fg break-words">
          {t('customize.hooks.unreadable', { file: u.file, reason: u.reason })}
        </p>
      ))}
      {data && (
        <DisableAllHooksRow
          disabled={data.disableAllHooks}
          source={data.disableAllHooksSource}
          hasProject={!!workingDirectory}
          onChange={setDisableAllHooks}
        />
      )}
      {form && (
        <HookForm
          // A new form for each target, so edits never inherit another hook's text.
          key={form.target ? hookKey(form.target) : 'new'}
          initial={form.initial}
          lockScope={form.target !== null}
          unavailable={unavailable}
          onSubmit={submit}
          onCancel={() => setForm(null)}
        />
      )}
      {body}
      {confirmDialog}
    </div>
  );
}
