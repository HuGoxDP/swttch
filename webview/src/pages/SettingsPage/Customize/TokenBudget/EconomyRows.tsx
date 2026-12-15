import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Select, type SelectOption } from '@/components/Select';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { SettingBadge, SettingBadgeVariant } from '@/components';
import { useClaudeSettings } from '@/contexts/ClaudeSettingsContext';
import { useCliConfig } from '@/contexts/CliConfigContext';
import { useTranslation } from '@/i18n';
import { Route, useRouter } from '@/router';
import { storedModelEffort } from '@/types/effort';
import { useClaudeDisplaySettings, useIsOverriddenByProject } from '@/utils/settingsScope';
import { SETTING_INPUT_CLASS, SettingRow } from '../../common';
import { useScopedSave } from './useScopedSave';
import {
  MIN_AUTO_COMPACT_WINDOW,
  effortModels,
  parseAutoCompactWindow,
  withEnvKey,
  withModelEffort,
} from './tokenBudgetModel';

const DOCS = 'https://code.claude.com/docs/en/settings-reference';
const SUBAGENT_MODEL = 'CLAUDE_CODE_SUBAGENT_MODEL';
// Capped, not fixed: a fixed w-56 overflows a panel narrower than the row, and `md:` follows the viewport, not the panel.
const INPUT_CLASS = `w-full max-w-56 ${SETTING_INPUT_CLASS}`;

/** What every economy row shares: override/inherit marks, reset link and the official badge for one key. */
function useRowChrome(key: string, docAnchor: string) {
  const isOverridden = useIsOverriddenByProject();
  const { isInherited, resetFor } = useClaudeDisplaySettings();
  return {
    isOverridden: isOverridden(key),
    isInherited: isInherited(key),
    onResetToGlobal: resetFor(key),
    badge: <SettingBadge variant={SettingBadgeVariant.ClaudeNative} docHref={`${DOCS}#${docAnchor}`} />,
  };
}

function RowError({ message }: { message: string | null }): ReactNode {
  return message ? (
    <p role="alert" className="mt-1 text-sm text-state-error-fg">
      {message}
    </p>
  ) : null;
}

/**
 * The draft of a text field that saves on Enter or blur. A refetch never overwrites what the user is typing,
 * a field the user did not edit saves nothing, and Enter followed by blur saves once. `submit` resolves to
 * whether the value was accepted; a refused one puts the stored value back.
 */
function useDraftField(stored: string, submit: (value: string) => Promise<boolean>, onEdit: () => void) {
  const [draft, setDraft] = useState(stored);
  const focused = useRef(false);
  const dirty = useRef(false);
  const sent = useRef<string | null>(null);
  /** The stored value changed while the field was focused, so the draft may be behind it. */
  const missed = useRef(false);
  useEffect(() => {
    if (focused.current) missed.current = true;
    else setDraft(stored);
  }, [stored]);

  const commit = async () => {
    const value = draft.trim();
    if (!dirty.current) {
      if (missed.current) setDraft(stored);
      missed.current = false;
      return;
    }
    if (value === stored || value === sent.current) {
      if (value === stored) dirty.current = false;
      return;
    }
    sent.current = value;
    const accepted = await submit(value);
    sent.current = null;
    dirty.current = false;
    if (!accepted) setDraft(stored);
  };

  return {
    value: draft,
    onChange: (e: { target: { value: string } }) => {
      dirty.current = true;
      setDraft(e.target.value);
      onEdit();
    },
    onFocus: () => {
      focused.current = true;
    },
    onBlur: () => {
      focused.current = false;
      void commit();
    },
    onKeyDown: (e: { key: string }) => {
      if (e.key === 'Enter') void commit();
    },
  };
}

/** `autoCompactWindow`: tokens before Claude Code compacts. Blank clears the key. */
export function AutoCompactWindowRow() {
  const { t } = useTranslation('settings');
  const { displaySettings } = useClaudeDisplaySettings();
  const { save, error, setError } = useScopedSave();
  const chrome = useRowChrome('autoCompactWindow', 'autocompactwindow');
  const raw = displaySettings.autoCompactWindow;
  const stored = typeof raw === 'number' ? String(raw) : '';
  const field = useDraftField(
    stored,
    async (value) => {
      const parsed = parseAutoCompactWindow(value);
      if (!parsed.ok) {
        setError(t('customize.tokenBudget.autoCompactWindow.invalid', { min: MIN_AUTO_COMPACT_WINDOW }));
        return false;
      }
      return save('autoCompactWindow', parsed.value);
    },
    () => setError(null),
  );

  return (
    <SettingRow
      label={t('customize.tokenBudget.autoCompactWindow.label')}
      description={t('customize.tokenBudget.autoCompactWindow.description')}
      {...chrome}
    >
      <input
        type="text"
        inputMode="numeric"
        {...field}
        placeholder={t('customize.tokenBudget.autoCompactWindow.placeholder')}
        aria-label={t('customize.tokenBudget.autoCompactWindow.label')}
        className={INPUT_CLASS}
      />
      <RowError message={error} />
    </SettingRow>
  );
}

/** `disableClaudeAiConnectors`: `true` turns the claude.ai connectors off. */
export function DisableConnectorsRow() {
  const { t } = useTranslation('settings');
  const { displaySettings } = useClaudeDisplaySettings();
  const { save, error } = useScopedSave();
  const chrome = useRowChrome('disableClaudeAiConnectors', 'disableclaudeaiconnectors');
  return (
    <SettingRow
      label={t('customize.tokenBudget.disableConnectors.label')}
      description={t('customize.tokenBudget.disableConnectors.description')}
      {...chrome}
    >
      <ToggleSwitch
        checked={displaySettings.disableClaudeAiConnectors === true}
        onChange={(checked) => void save('disableClaudeAiConnectors', checked)}
        ariaLabel={t('customize.tokenBudget.disableConnectors.label')}
      />
      <RowError message={error} />
    </SettingRow>
  );
}

/** `env.CLAUDE_CODE_SUBAGENT_MODEL`: written into the open scope's own `env`, whose other keys stay. */
export function SubagentModelRow() {
  const { t } = useTranslation('settings');
  const { scopeSettings } = useClaudeSettings();
  const { displaySettings } = useClaudeDisplaySettings();
  const { save, error, setError } = useScopedSave();
  const chrome = useRowChrome('env', 'env');
  const shown = (displaySettings.env as Record<string, unknown> | undefined)?.[SUBAGENT_MODEL];
  const stored = typeof shown === 'string' ? shown : '';
  const field = useDraftField(stored, (value) => save('env', withEnvKey(scopeSettings.env, SUBAGENT_MODEL, value)), () => setError(null));

  return (
    <SettingRow
      label={t('customize.tokenBudget.subagentModel.label')}
      description={t('customize.tokenBudget.subagentModel.description')}
      {...chrome}
    >
      <input
        type="text"
        {...field}
        placeholder={t('customize.tokenBudget.subagentModel.placeholder')}
        aria-label={t('customize.tokenBudget.subagentModel.label')}
        className={INPUT_CLASS}
      />
      <RowError message={error} />
    </SettingRow>
  );
}

/** `alwaysThinkingEnabled`: `false` turns extended thinking off; absent means on. */
export function AlwaysThinkingRow() {
  const { t } = useTranslation('settings');
  const { displaySettings } = useClaudeDisplaySettings();
  const { save, error } = useScopedSave();
  const chrome = useRowChrome('alwaysThinkingEnabled', 'alwaysthinkingenabled');
  return (
    <SettingRow
      label={t('customize.tokenBudget.alwaysThinking.label')}
      description={t('customize.tokenBudget.alwaysThinking.description')}
      {...chrome}
    >
      <ToggleSwitch
        checked={(displaySettings.alwaysThinkingEnabled as boolean | undefined) ?? true}
        onChange={(checked) => void save('alwaysThinkingEnabled', checked)}
        ariaLabel={t('customize.tokenBudget.alwaysThinking.label')}
      />
      <RowError message={error} />
    </SettingRow>
  );
}

const AUTO = 'auto';

/** `modelSettings.<model>.effortLevel`: one dropdown per model the CLI lists that takes an effort level. */
export function ModelEffortRow() {
  const { t } = useTranslation('settings');
  const { controlResponse } = useCliConfig();
  const { scopeSettings } = useClaudeSettings();
  const { displaySettings } = useClaudeDisplaySettings();
  const { save, error } = useScopedSave();
  const chrome = useRowChrome('modelSettings', 'modelsettings');
  const models = effortModels(controlResponse);
  const shown = displaySettings.modelSettings as Record<string, Record<string, unknown>> | undefined;

  const list =
    models.length === 0 ? (
      <p className="text-sm text-text-tertiary">{t('customize.tokenBudget.modelEffort.unavailable')}</p>
    ) : (
      <ul className="flex flex-col gap-3">
        {models.map(({ model, levels }) => {
          const options: SelectOption[] = [
            { value: AUTO, label: t('customize.tokenBudget.modelEffort.auto') },
            ...levels.map((l) => ({ value: l, label: l })),
          ];
          return (
            <li key={model} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-text-primary">
              <span className="min-w-0 flex-1 basis-40 break-all" dir="ltr">{model}</span>
              <Select
                value={storedModelEffort(shown, model) ?? AUTO}
                options={options}
                ariaLabel={`${t('customize.tokenBudget.modelEffort.label')}: ${model}`}
                className={SETTING_INPUT_CLASS}
                onChange={(level) =>
                  void save('modelSettings', withModelEffort(scopeSettings.modelSettings, model, level === AUTO ? null : level))
                }
              />
            </li>
          );
        })}
      </ul>
    );

  return (
    <SettingRow
      label={t('customize.tokenBudget.modelEffort.label')}
      description={t('customize.tokenBudget.modelEffort.description')}
      {...chrome}
      // The list is the row's `below`, so it spans the card rather than squeezing into the control column.
      // SettingRow only dims its control column, so a project-overridden key is made inert here too.
      below={
        <div
          className={`mt-3 ${chrome.isOverridden ? 'cursor-not-allowed opacity-40 pointer-events-none select-none' : ''}`}
          aria-disabled={chrome.isOverridden || undefined}
          data-testid="model-effort-list"
        >
          {list}
          <RowError message={error} />
        </div>
      }
    >
      {null}
    </SettingRow>
  );
}

/** `enableArtifact` already has a row on the General tab; this points to it instead of duplicating it. */
export function ArtifactsLinkRow() {
  const { t } = useTranslation('settings');
  const { navigate } = useRouter();
  return (
    <SettingRow
      label={t('customize.tokenBudget.artifacts.label')}
      description={t('customize.tokenBudget.artifacts.description')}
      badge={<SettingBadge variant={SettingBadgeVariant.ClaudeNative} docHref={`${DOCS}#enableartifact`} />}
    >
      <button type="button" onClick={() => navigate(Route.SETTINGS_GENERAL)} className="text-sm text-accent-primary underline">
        {t('customize.tokenBudget.artifacts.open')}
      </button>
    </SettingRow>
  );
}
