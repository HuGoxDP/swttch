import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { getAdapter } from '@/adapters';
import { useWorkingDir } from '@/contexts/WorkingDirContext';
import { useContextReport } from '@/hooks/queries/useContextReport';
import { useTranslation } from '@/i18n';
import { parseTokenValue, type ContextUsage } from '@/utils/parseContextUsage';
import { formatTokenCount } from '@/utils/contextWindow';
import {
  buildAgentGroups,
  buildMemoryGroups,
  buildSkillGroups,
  type TreeGroup,
} from '@/pages/ChatPage/message-renderers/components/ContextUsageCard/treeModel';

export type ContextListKind = 'skills' | 'agents' | 'memory';

interface View {
  groups: TreeGroup[];
  /** Paths the report named; only these may be opened. Memory tab only. */
  openable: ReadonlySet<string>;
}

const NO_PATHS: ReadonlySet<string> = new Set();

function viewOf(kind: ContextListKind, usage: ContextUsage): View {
  switch (kind) {
    case 'skills':
      return { groups: buildSkillGroups(usage.skills), openable: NO_PATHS };
    case 'agents':
      return { groups: buildAgentGroups(usage.customAgents), openable: NO_PATHS };
    case 'memory':
      return {
        groups: buildMemoryGroups(usage.memoryFiles),
        openable: new Set(usage.memoryFiles.map((f) => f.path)),
      };
  }
}

/** Sum of the rows' token labels. The CLI prefixes estimates with "~" ("~120"); unreadable labels count as 0. */
export function sumTokenLabels(labels: string[]): { total: number; approximate: boolean } {
  let total = 0;
  let approximate = false;
  for (const label of labels) {
    const value = parseTokenValue(label.replace(/^\s*~/, ''));
    if (Number.isFinite(value)) total += value;
    approximate ||= label.trim().startsWith('~');
  }
  return { total, approximate };
}

/**
 * Opens a path only when the report listed it. The path text came from CLI output, so it is data,
 * not a command: a path the report did not name never reaches the Bridge.
 */
export function openReportedPath(path: string, openable: ReadonlySet<string>): boolean {
  if (!openable.has(path)) return false;
  getAdapter().openFile(path).catch(() => {});
  return true;
}

function Row({ name, tokensLabel, title, onOpen }: {
  name: string; tokensLabel: string; title?: string; onOpen?: () => void;
}) {
  const { t } = useTranslation('settings');
  const label = (
    <span className="min-w-0 truncate text-text-primary" dir="ltr" title={title ?? name}>{name}</span>
  );
  return (
    <li className="flex items-baseline justify-between gap-3 px-4 py-2 text-sm">
      {onOpen ? (
        <button type="button" onClick={onOpen} className="min-w-0 text-start hover:underline">{label}</button>
      ) : label}
      <span className="shrink-0 text-xs text-text-tertiary" dir="ltr">
        {t('customize.tokens', { tokens: tokensLabel })}
      </span>
    </li>
  );
}

/** Skills, Agents and Memory tabs: read-only lists out of the `/context` report, grouped by source. */
export function ContextListTab({ kind }: { kind: ContextListKind }) {
  const { t } = useTranslation('settings');
  const { workingDirectory } = useWorkingDir();
  const { usage, raw, error, loading, refresh } = useContextReport(workingDirectory);

  const view = usage ? viewOf(kind, usage) : null;
  const labels = view?.groups.flatMap((g) => g.items.map((i) => i.tokensLabel)) ?? [];
  const { total, approximate } = sumTokenLabels(labels);

  let body;
  if (error) {
    body = (
      <div role="alert" className="p-3 bg-state-error-bg border border-state-error-border rounded-lg text-sm text-state-error-fg">
        <p className="whitespace-pre-wrap break-words">{error}</p>
        <button type="button" onClick={refresh} disabled={loading} className="mt-2 underline disabled:opacity-50">
          {t('customize.retry')}
        </button>
      </div>
    );
  } else if (!usage) {
    body = loading ? (
      <p className="text-sm text-text-tertiary">{t('customize.loading')}</p>
    ) : raw ? (
      <pre className="text-xs text-text-secondary whitespace-pre-wrap break-words" data-testid="customize-raw">{raw}</pre>
    ) : null;
  } else if (view!.groups.length === 0) {
    body = <p className="text-sm text-text-tertiary">{t(`customize.${kind}.empty`)}</p>;
  } else {
    body = (
      <div className="space-y-4">
        {view!.groups.map((group, gi) => (
          <section key={group.label ?? `group-${gi}`}>
            {group.label && (
              <h3 className="mb-1 text-xs font-medium text-text-tertiary">{group.label}</h3>
            )}
            <ul className="bg-surface-raised rounded-lg border border-border-default divide-y divide-border-subtle">
              {group.items.map((item, ii) => (
                <Row
                  key={`${item.name}-${ii}`}
                  {...item}
                  onOpen={view!.openable.has(item.name) ? () => openReportedPath(item.name, view!.openable) : undefined}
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
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-semibold text-text-primary">{t(`nav.${kind}`)}</h2>
        <div className="flex items-center gap-2 text-xs text-text-tertiary">
          {view && view.groups.length > 0 && !error && (
            <span data-testid="customize-total" dir="ltr">
              {t('customize.tokens', { tokens: `${approximate ? '~' : ''}${formatTokenCount(total)}` })}
            </span>
          )}
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            aria-label={t('customize.refresh')}
            title={t('customize.refresh')}
            className="p-1 rounded hover:bg-surface-hover transition-colors disabled:opacity-50"
          >
            <ArrowPathIcon className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>
      {body}
    </div>
  );
}
