import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { getAdapter } from '@/adapters';
import { useConfirmDialog } from '@/components/ConfirmDialog/useConfirmDialog';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { useHooks } from '@/hooks/queries/useHooks';
import { useTranslation } from '@/i18n';
import type { HookEntry, HookScope } from '@/shared';
import { SETTING_BUTTON_CLASS, SettingSection } from '../../common';
import { TabError, TabMessage } from '../TabMessage';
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
    // The path and reason are in the alert above the list; repeating them here would show the message twice.
    if (u.scope) unavailable[u.scope] = t('customize.hooks.form.unreadableScope');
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
    body = <TabError message={t('customize.hooks.loadFailed', { error })} onRetry={refresh} />;
  } else if (!isConnected && !data) {
    body = <TabMessage>{t('customize.notConnected')}</TabMessage>;
  } else if (isLoading || !data) {
    body = <TabMessage>{t('customize.loading')}</TabMessage>;
  } else if (groups.length === 0) {
    body = <TabMessage>{t('customize.hooks.empty')}</TabMessage>;
  } else {
    body = (
      <>
        {groups.map((group) => (
          <SettingSection key={group.event} title={<span dir="ltr">{group.event}</span>}>
            <ul>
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
          </SettingSection>
        ))}
      </>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold text-text-primary">{t('nav.hooks')}</h2>
        <button
          type="button"
          disabled={!data || !!error}
          onClick={() => setForm({ target: null, initial: EMPTY_DRAFT })}
          className={SETTING_BUTTON_CLASS}
        >
          {t('customize.hooks.add')}
        </button>
      </div>
      {(data?.unreadable ?? []).map((u) => (
        <p key={u.file} role="alert" className="mb-3 rounded-lg border border-state-error-border bg-state-error-bg p-3 text-sm text-state-error-fg break-all">
          {t('customize.hooks.unreadable', { file: u.file, reason: u.reason })}
        </p>
      ))}
      {data && (
        <SettingSection>
          <DisableAllHooksRow
            disabled={data.disableAllHooks}
            source={data.disableAllHooksSource}
            hasProject={!!workingDirectory}
            onChange={setDisableAllHooks}
          />
        </SettingSection>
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
