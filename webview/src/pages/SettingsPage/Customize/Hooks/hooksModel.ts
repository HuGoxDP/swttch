import { HOOK_EVENTS, type HookEntry, type HookScope } from '@/shared';

/** What the add/edit form holds. `command` hooks use `command`, `prompt` hooks use `prompt`. */
export interface HookDraft {
  scope: HookScope;
  event: string;
  matcher: string;
  type: 'command' | 'prompt';
  command: string;
  prompt: string;
  /** Seconds, as typed. Empty means "not set". */
  timeout: string;
}

export const EMPTY_DRAFT: HookDraft = {
  scope: 'user',
  event: 'PreToolUse',
  matcher: '',
  type: 'command',
  command: '',
  prompt: '',
  timeout: '',
};

/** Entries by event: the events the CLI knows first (in its order), then any other, each keeping file order. */
export function groupByEvent(entries: HookEntry[]): Array<{ event: string; entries: HookEntry[] }> {
  const byEvent = new Map<string, HookEntry[]>();
  for (const e of entries) byEvent.set(e.event, [...(byEvent.get(e.event) ?? []), e]);
  const rank = (event: string) => {
    const i = HOOK_EVENTS.indexOf(event);
    return i === -1 ? HOOK_EVENTS.length : i;
  };
  return [...byEvent.entries()]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([event, list]) => ({ event, entries: list }));
}

/** Whether the form can edit this hook (the UI has a form for `command` and `prompt` only; others can still be deleted). */
export const isFormEditable = (e: HookEntry): boolean => e.type === 'command' || e.type === 'prompt';

/**
 * The `hooks` object for one scope, rebuilt from its entries. Each hook is the CLI's own object and each
 * group keeps every field it had, so only what the user changed differs from the file.
 */
export function buildHooksObject(entries: HookEntry[], scope: HookScope): Record<string, unknown[]> {
  const hooks: Record<string, Array<{ group: Record<string, unknown>; key: string; members: unknown[] }>> = {};
  for (const e of entries) {
    // A read-only copy from another file (user settings.local.json) must not be written into the target file.
    if (e.source !== scope || !e.inSaveFile) continue;
    const key = JSON.stringify(e.group);
    const groups = (hooks[e.event] ??= []);
    const found = groups.find((g) => g.key === key);
    if (found) found.members.push(e.raw);
    else groups.push({ group: e.group, key, members: [e.raw] });
  }
  return Object.fromEntries(
    Object.entries(hooks).map(([event, groups]) => [event, groups.map((g) => ({ ...g.group, hooks: g.members }))]),
  );
}

/** The hook object a draft describes. `base` is the hook being edited, so fields the form does not know survive. */
function rawOf(draft: HookDraft, base: Record<string, unknown> = {}): Record<string, unknown> {
  const { command: _c, prompt: _p, timeout: _t, ...rest } = base;
  const timeout = Number(draft.timeout);
  return {
    ...rest,
    type: draft.type,
    ...(draft.type === 'command' ? { command: draft.command.trim() } : { prompt: draft.prompt.trim() }),
    ...(draft.timeout.trim() !== '' && Number.isFinite(timeout) && timeout > 0 ? { timeout } : {}),
  };
}

function entryOf(draft: HookDraft, file: string, base?: HookEntry): HookEntry {
  const raw = rawOf(draft, base?.raw);
  const matcher = draft.matcher.trim();
  const { matcher: _m, ...groupRest } = base?.group ?? {};
  return {
    event: draft.event,
    matcher: matcher || undefined,
    type: draft.type,
    command: raw.command as string | undefined,
    prompt: raw.prompt as string | undefined,
    timeout: raw.timeout as number | undefined,
    source: draft.scope,
    file,
    readOnly: false,
    inSaveFile: true,
    raw,
    group: { ...groupRest, ...(matcher ? { matcher } : {}) },
  };
}

/** Why a draft cannot be saved, as an i18n key under `customize.hooks.form.error`, or null when it can. */
export function draftProblem(draft: HookDraft): 'event' | 'command' | 'prompt' | 'timeout' | null {
  if (!draft.event.trim()) return 'event';
  if (draft.type === 'command' && !draft.command.trim()) return 'command';
  if (draft.type === 'prompt' && !draft.prompt.trim()) return 'prompt';
  const t = draft.timeout.trim();
  if (t !== '' && !(Number.isFinite(Number(t)) && Number(t) > 0)) return 'timeout';
  return null;
}

/** The scope's `hooks` object after adding a hook. The new hook joins the group with the same matcher, if there is one. */
export function hooksAfterAdd(entries: HookEntry[], draft: HookDraft): Record<string, unknown[]> {
  return buildHooksObject([...entries, entryOf(draft, '')], draft.scope);
}

/**
 * What identifies a hook across refetches: where it lives, which group it sits in and what it says.
 * Each refetch builds fresh objects, so identity (`===`) cannot be used to find one again.
 */
export const hookKey = (e: HookEntry): string => `${e.file}\n${e.event}\n${JSON.stringify(e.group)}\n${JSON.stringify(e.raw)}`;

/** `entries` without the first hook with `target`'s key (an exact duplicate stays), `next` in its place when given; null when none matches. */
function withoutFirstMatch(entries: HookEntry[], target: HookEntry, next?: HookEntry): HookEntry[] | null {
  const key = hookKey(target);
  const at = entries.findIndex((e) => hookKey(e) === key);
  if (at === -1) return null;
  const out = [...entries];
  if (next) out[at] = next;
  else out.splice(at, 1);
  return out;
}

/** The scope's `hooks` object after replacing `target` with the draft, in the same position; null when `target` is no longer in `entries`. */
export function hooksAfterEdit(entries: HookEntry[], target: HookEntry, draft: HookDraft): Record<string, unknown[]> | null {
  const next = entryOf({ ...draft, scope: target.source as HookScope }, target.file, target);
  const after = withoutFirstMatch(entries, target, next);
  return after && buildHooksObject(after, target.source as HookScope);
}

/** The scope's `hooks` object without `target`; null when `target` is no longer in `entries`. */
export function hooksAfterDelete(entries: HookEntry[], target: HookEntry): Record<string, unknown[]> | null {
  const after = withoutFirstMatch(entries, target);
  return after && buildHooksObject(after, target.source as HookScope);
}

/** The form's starting values for an existing hook. */
export function draftOf(e: HookEntry): HookDraft {
  return {
    scope: e.source as HookScope,
    event: e.event,
    matcher: e.matcher ?? '',
    type: e.type === 'prompt' ? 'prompt' : 'command',
    command: e.command ?? '',
    prompt: e.prompt ?? '',
    timeout: e.timeout === undefined ? '' : String(e.timeout),
  };
}

const ABSOLUTE_PATH = /^(?:\/(?!\/)|[A-Za-z]:[\\/]|\\\\)/;
const SHELL_SYNTAX = /[$`|&;<>*?(){}!]/;

/**
 * The script a hook command runs, when its first word is plainly an absolute file path; otherwise null.
 * A command is shell text, not a path, so anything with variables, pipes or substitutions yields null
 * and gets no "open" button. The result is only ever opened in the editor, never run.
 */
export function scriptPathOf(command: string | undefined): string | null {
  const text = command?.trim();
  if (!text) return null;
  const quote = text[0] === '"' || text[0] === "'" ? text[0] : null;
  const first = quote ? text.slice(1).split(quote, 1)[0] : text.split(/\s+/, 1)[0];
  if (!ABSOLUTE_PATH.test(first) || SHELL_SYNTAX.test(first)) return null;
  return first;
}
