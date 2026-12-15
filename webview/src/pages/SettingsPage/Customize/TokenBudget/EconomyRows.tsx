import { useEffect, useState, type ReactNode } from 'react';
import { Select, type SelectOption } from '@/components/Select';
import { ToggleSwitch } from '@/components/ToggleSwitch';
import { SettingBadge, SettingBadgeVariant } from '@/components';
import { useClaudeSettings } from '@/contexts/ClaudeSettingsContext';
import { useCliConfig } from '@/contexts/CliConfigContext';
import { useTranslation } from '@/i18n';
import { Route, useRouter } from '@/router';
import { storedModelEffort } from '@/types/effort';
import { useClaudeDisplaySettings, useIsOverriddenByProject } from '@/utils/settingsScope';
import { SettingRow } from '../../common';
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
const INPUT_CLASS =
  'w-56 bg-surface-overlay border border-border-default rounded-lg px-3 py-1.5 text-sm text-text-primary placeholder-text-tertiary';
const SELECT_CLASS = 'bg-surface-overlay border border-border-default rounded-lg px-3 py-1.5 text-sm text-text-primary';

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

/** `autoCompactWindow`: tokens before Claude Code compacts. Blank clears the key. */
export function AutoCompactWindowRow() {
  const { t } = useTranslation('settings');
  const { displaySettings } = useClaudeDisplaySettings();
  const { save, error, setError } = useScopedSave();
  const chrome = useRowChrome('autoCompactWindow', 'autocompactwindow');
  const raw = displaySettings.autoCompactWindow;
  const stored = typeof raw === 'number' ? String(raw) : '';
  const [draft, setDraft] = useState(stored);
  useEffect(() => setDraft(stored), [stored]);

  const commit = () => {
    if (draft.trim() === stored) return;
    const parsed = parseAutoCompactWindow(draft);
    if (!parsed.ok) {
      setError(t('customize.tokenBudget.autoCompactWindow.invalid', { min: MIN_AUTO_COMPACT_WINDOW }));
      return;
    }
    void save('autoCompactWindow', parsed.value);
  };

  return (
    <SettingRow
      label={t('customize.tokenBudget.autoCompactWindow.label')}
      description={t('customize.tokenBudget.autoCompactWindow.description')}
      {...chrome}
    >
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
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
  const { save, error } = useScopedSave();
  const chrome = useRowChrome('env', 'env');
  const shown = (displaySettings.env as Record<string, unknown> | undefined)?.[SUBAGENT_MODEL];
  const stored = typeof shown === 'string' ? shown : '';
  const [draft, setDraft] = useState(stored);
  useEffect(() => setDraft(stored), [stored]);

  const commit = () => {
    const value = draft.trim();
    if (value === stored) return;
    void save('env', withEnvKey(scopeSettings.env, SUBAGENT_MODEL, value));
  };

  return (
    <SettingRow
      label={t('customize.tokenBudget.subagentModel.label')}
      description={t('customize.tokenBudget.subagentModel.description')}
      {...chrome}
    >
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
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

  return (
    <SettingRow
      label={t('customize.tokenBudget.modelEffort.label')}
      description={t('customize.tokenBudget.modelEffort.description')}
      {...chrome}
    >
      {models.length === 0 ? (
        <p className="text-sm text-text-tertiary">{t('customize.tokenBudget.modelEffort.unavailable')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {models.map(({ model, levels }) => {
            const options: SelectOption[] = [
              { value: AUTO, label: t('customize.tokenBudget.modelEffort.auto') },
              ...levels.map((l) => ({ value: l, label: l })),
            ];
            return (
              <li key={model} className="flex items-center justify-between gap-3 text-sm text-text-primary">
                <span className="break-all">{model}</span>
                <Select
                  value={storedModelEffort(shown, model) ?? AUTO}
                  options={options}
                  ariaLabel={`${t('customize.tokenBudget.modelEffort.label')}: ${model}`}
                  className={SELECT_CLASS}
                  onChange={(level) =>
                    void save('modelSettings', withModelEffort(scopeSettings.modelSettings, model, level === AUTO ? null : level))
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
      <RowError message={error} />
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
