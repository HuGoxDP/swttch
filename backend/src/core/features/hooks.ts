import { readFile, stat } from 'fs/promises';
import { isAbsolute, join } from 'path';
import { getClaudeConfigDir } from './claudeConfigDir';
import { readJsonForUpdate, refusedWriteMessage } from './atomic-json';
import { saveKeysIntoFile } from './claude-settings';
import {
  HOOK_EVENTS,
  HOOK_SCOPES,
  type GetHooksResponse,
  type HookEntry,
  type DisableAllHooksSource,
  type HookScope,
  type HookSource,
  type UnreadableHooksFile,
} from '../../shared';

/**
 * Hooks across every place the CLI reads them, and a save that touches exactly one settings file.
 *
 * Callers see two operations. Which files exist, where plugins keep theirs, where managed settings live
 * per OS, and what shape a `hooks` object must have are all decided here.
 */

type Json = Record<string, unknown>;

const isPlainObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const KNOWN_EVENTS = new Set(HOOK_EVENTS);

/** Why a `hooks` value cannot be listed or written, or null when it is well formed. */
export function validateHooks(hooks: unknown): string | null {
  if (!isPlainObject(hooks)) return 'hooks must be an object';
  for (const [event, groups] of Object.entries(hooks)) {
    if (UNSAFE_KEYS.has(event)) return `"${event}" is not a valid event name`;
    if (!Array.isArray(groups)) return `hooks.${event} must be an array`;
    for (const group of groups) {
      if (!isPlainObject(group)) return `hooks.${event} holds a group that is not an object`;
      if (group.matcher !== undefined && typeof group.matcher !== 'string') return `hooks.${event} has a non-string matcher`;
      if (!Array.isArray(group.hooks)) return `hooks.${event} has a group without a hooks array`;
      for (const hook of group.hooks) {
        if (!isPlainObject(hook) || typeof hook.type !== 'string') return `hooks.${event} has a hook without a string type`;
      }
    }
  }
  return null;
}

/** One entry per hook. `hooks` must already be valid. */
function flattenHooks(hooks: Json, source: HookSource, file: string, editable: boolean): HookEntry[] {
  const entries: HookEntry[] = [];
  for (const [event, groups] of Object.entries(hooks)) {
    for (const group of groups as Json[]) {
      const { hooks: members, ...groupRest } = group;
      for (const raw of members as Json[]) {
        entries.push({
          event,
          matcher: typeof group.matcher === 'string' ? group.matcher : undefined,
          type: raw.type as string,
          command: typeof raw.command === 'string' ? raw.command : undefined,
          prompt: typeof raw.prompt === 'string' ? raw.prompt : undefined,
          timeout: typeof raw.timeout === 'number' ? raw.timeout : undefined,
          source,
          file,
          // An event this build does not know is shown, not edited: the UI has no form for it.
          readOnly: !editable || !KNOWN_EVENTS.has(event),
          inSaveFile: editable,
          raw,
          group: groupRest,
        });
      }
    }
  }
  return entries;
}

/** A directory the webview named as the open project, or undefined when it is not an existing absolute directory. */
async function projectDirOf(workingDir: unknown): Promise<string | undefined> {
  if (typeof workingDir !== 'string' || workingDir === '' || workingDir.includes('\0') || !isAbsolute(workingDir)) {
    return undefined;
  }
  try {
    return (await stat(workingDir)).isDirectory() ? workingDir : undefined;
  } catch {
    return undefined;
  }
}

function managedSettingsFile(): string {
  if (process.platform === 'win32') {
    return join(process.env.ProgramFiles ?? 'C:\\Program Files', 'ClaudeCode', 'managed-settings.json');
  }
  if (process.platform === 'darwin') return '/Library/Application Support/ClaudeCode/managed-settings.json';
  return '/etc/claude-code/managed-settings.json';
}

/** The one file a scope's save writes. */
function scopeFile(scope: HookScope, projectDir: string | undefined): string | undefined {
  if (scope === 'user') return join(getClaudeConfigDir(), 'settings.json');
  if (!projectDir) return undefined;
  return join(projectDir, '.claude', scope === 'project' ? 'settings.json' : 'settings.local.json');
}

interface Layer {
  source: HookSource;
  file: string;
  editable: boolean;
  /** Precedence when two layers set the same setting: higher wins. Managed > local > project > user-local > user. */
  rank: number;
}

/** A setting value read from one layer. */
export interface LayerSetting<T> {
  source: DisableAllHooksSource;
  rank: number;
  value: T;
}

/** The effective `disableAllHooks` and the layer it comes from: the highest-ranked layer that sets it, `false`/null when none does. */
export function effectiveDisableAllHooks(settings: LayerSetting<boolean>[]): { value: boolean; source: DisableAllHooksSource | null } {
  const winner = settings.reduce<LayerSetting<boolean> | undefined>((best, s) => (!best || s.rank > best.rank ? s : best), undefined);
  return { value: winner?.value ?? false, source: winner?.source ?? null };
}

const scopeOf = (layer: Layer): HookScope | undefined => (layer.editable ? (layer.source as HookScope) : undefined);

/** Plugin hook files of the plugins that are installed and not switched off, best effort. */
async function pluginHookFiles(enabledPlugins: unknown): Promise<string[]> {
  try {
    const installed = JSON.parse(await readFile(join(getClaudeConfigDir(), 'plugins', 'installed_plugins.json'), 'utf-8')) as {
      plugins?: Record<string, Array<{ installPath?: unknown }>>;
    };
    const flags = isPlainObject(enabledPlugins) ? enabledPlugins : {};
    const files: string[] = [];
    for (const [name, installs] of Object.entries(installed.plugins ?? {})) {
      if (flags[name] === false || !Array.isArray(installs)) continue;
      for (const install of installs) {
        if (typeof install?.installPath === 'string') files.push(join(install.installPath, 'hooks', 'hooks.json'));
      }
    }
    return files;
  } catch {
    return []; // no plugin store, or one we cannot parse: plugin hooks are simply not listed
  }
}

/**
 * Every hook from user, project, local, plugin and managed sources, plus the effective `disableAllHooks`.
 * A file that exists but cannot be used is reported in `unreadable`, not hidden and not repaired.
 */
export async function readHooks(workingDir?: unknown): Promise<GetHooksResponse> {
  const projectDir = await projectDirOf(workingDir);
  const configDir = getClaudeConfigDir();
  const layers: Layer[] = [
    { source: 'managed', file: managedSettingsFile(), editable: false, rank: 4 },
    { source: 'user', file: join(configDir, 'settings.json'), editable: true, rank: 0 },
    // The CLI also reads this file; only settings.json is a save target, so its hooks are shown, not edited.
    { source: 'user', file: join(configDir, 'settings.local.json'), editable: false, rank: 1 },
  ];
  if (projectDir) {
    layers.push(
      { source: 'project', file: join(projectDir, '.claude', 'settings.json'), editable: true, rank: 2 },
      { source: 'local', file: join(projectDir, '.claude', 'settings.local.json'), editable: true, rank: 3 },
    );
  }

  const entries: HookEntry[] = [];
  const unreadable: UnreadableHooksFile[] = [];
  const disableSettings: LayerSetting<boolean>[] = [];
  const pluginFlags: Array<{ rank: number; flags: Json }> = [];

  for (const layer of layers) {
    const read = await readJsonForUpdate(layer.file);
    if (read.status === 'unreadable') {
      unreadable.push({ file: layer.file, reason: read.reason, scope: scopeOf(layer) });
      continue;
    }
    if (typeof read.data.disableAllHooks === 'boolean') {
      // only settings layers are iterated here, never 'plugin'
      disableSettings.push({ source: layer.source as DisableAllHooksSource, rank: layer.rank, value: read.data.disableAllHooks });
    }
    if (isPlainObject(read.data.enabledPlugins)) pluginFlags.push({ rank: layer.rank, flags: read.data.enabledPlugins });
    if (read.data.hooks === undefined) continue;
    const problem = validateHooks(read.data.hooks);
    if (problem) {
      unreadable.push({ file: layer.file, reason: problem, scope: scopeOf(layer) });
      continue;
    }
    entries.push(...flattenHooks(read.data.hooks as Json, layer.source, layer.file, layer.editable));
  }

  const { value: disableAllHooks, source: disableAllHooksSource } = effectiveDisableAllHooks(disableSettings);
  const enabledPlugins = pluginFlags.sort((a, b) => a.rank - b.rank).reduce<Json>((acc, p) => ({ ...acc, ...p.flags }), {});

  for (const file of await pluginHookFiles(enabledPlugins)) {
    const read = await readJsonForUpdate(file);
    if (read.status !== 'ok') continue;
    const hooks = read.data.hooks ?? read.data; // a plugin file may wrap the events in `hooks` or be the events itself
    if (validateHooks(hooks) === null) entries.push(...flattenHooks(hooks as Json, 'plugin', file, false));
  }

  return { entries, disableAllHooks, disableAllHooksSource, unreadable };
}

export interface SaveHooksInput {
  scope: unknown;
  hooks?: unknown;
  disableAllHooks?: unknown;
}

/**
 * Write the given keys into the one file that `scope` names; nothing else changes. An empty `hooks` removes the key.
 * Refuses (and leaves the file as found) when the file cannot be read or already holds a malformed `hooks`.
 */
export async function saveHooks(
  input: SaveHooksInput,
  workingDir?: unknown,
): Promise<{ status: 'ok' | 'error'; error?: string }> {
  const { scope, hooks, disableAllHooks } = input;
  if (!HOOK_SCOPES.includes(scope as HookScope)) return { status: 'error', error: 'scope must be user, project or local' };
  if (hooks === undefined && disableAllHooks === undefined) return { status: 'error', error: 'nothing to save' };
  if (disableAllHooks !== undefined && typeof disableAllHooks !== 'boolean') {
    return { status: 'error', error: 'disableAllHooks must be a boolean' };
  }
  if (hooks !== undefined) {
    const problem = validateHooks(hooks);
    if (problem) return { status: 'error', error: problem };
  }

  const file = scopeFile(scope as HookScope, await projectDirOf(workingDir));
  if (!file) return { status: 'error', error: `no project is open, so ${scope} hooks cannot be saved` };

  const current = await readJsonForUpdate(file);
  if (current.status === 'unreadable') return { status: 'error', error: refusedWriteMessage(file, current.reason) };
  if (hooks !== undefined && current.data.hooks !== undefined) {
    const problem = validateHooks(current.data.hooks);
    if (problem) return { status: 'error', error: `refusing to overwrite ${file}: its hooks key is malformed (${problem})` };
  }

  const keys: Json = {};
  if (hooks !== undefined) keys.hooks = Object.keys(hooks as Json).length === 0 ? undefined : hooks;
  if (disableAllHooks !== undefined) keys.disableAllHooks = disableAllHooks;
  return saveKeysIntoFile(file, keys);
}
