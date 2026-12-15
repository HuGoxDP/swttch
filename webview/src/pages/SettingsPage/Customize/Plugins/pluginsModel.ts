import { PLUGIN_SCOPES } from '@/shared';

/** What the Plugins tab shows, read out of the CLI's JSON. The CLI's own fields are kept; anything missing or of the wrong type is skipped, not guessed. */

export interface InstalledPlugin {
  /** The CLI's id (`name@marketplace`), the only thing sent back to the CLI. */
  id: string;
  name: string;
  marketplace: string | null;
  version: string | null;
  scope: string | null;
  enabled: boolean;
}

export interface AvailablePlugin {
  id: string;
  name: string;
  description: string | null;
  marketplace: string | null;
  installCount: number | null;
}

export interface Marketplace {
  name: string;
  /** `github`, `directory`, ... as the CLI reports it. */
  source: string | null;
  /** The repo, path or URL the marketplace comes from. */
  location: string | null;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** What tells rows apart: the same plugin id can be installed once per scope. Scopes carry no `:`, so the pair is unambiguous. */
export const pluginRowKey = (p: InstalledPlugin): string => `${p.scope ?? ''}:${p.id}`;

/**
 * One row per plugin id, for a CLI that cannot toggle a single scope: the first listing of each id is kept,
 * because a switch that cannot name a scope would act on all of them alike.
 */
export function collapseById(installed: InstalledPlugin[]): InstalledPlugin[] {
  const seen = new Set<string>();
  return installed.filter((p) => !seen.has(p.id) && !!seen.add(p.id));
}

/** The scope to send with a toggle: only the CLI's own settable scopes, and only when the CLI takes `--scope`. */
export function toggleScope(plugin: InstalledPlugin, scopeSupported: boolean): string | undefined {
  return scopeSupported && plugin.scope !== null && PLUGIN_SCOPES.includes(plugin.scope) ? plugin.scope : undefined;
}

/** `name@marketplace` split at the last `@`; a plain name has no marketplace. */
export function splitPluginId(id: string): { name: string; marketplace: string | null } {
  const at = id.lastIndexOf('@');
  return at > 0 ? { name: id.slice(0, at), marketplace: id.slice(at + 1) || null } : { name: id, marketplace: null };
}

function installedOf(raw: unknown): InstalledPlugin[] {
  if (!Array.isArray(raw)) return [];
  const out: InstalledPlugin[] = [];
  for (const item of raw) {
    const id = isObject(item) ? str(item.id) : null;
    if (!isObject(item) || !id) continue;
    out.push({ id, ...splitPluginId(id), version: str(item.version), scope: str(item.scope), enabled: item.enabled === true });
  }
  return out;
}

function availableOf(raw: unknown): AvailablePlugin[] {
  if (!Array.isArray(raw)) return [];
  const out: AvailablePlugin[] = [];
  for (const item of raw) {
    const id = isObject(item) ? str(item.pluginId) : null;
    if (!isObject(item) || !id) continue;
    out.push({
      id,
      name: str(item.name) ?? splitPluginId(id).name,
      description: str(item.description),
      marketplace: str(item.marketplaceName) ?? splitPluginId(id).marketplace,
      installCount: typeof item.installCount === 'number' ? item.installCount : null,
    });
  }
  return out;
}

/** `plugin list --json` is an array of installed plugins; with `--available` it is `{installed, available}`. Both are read. */
export function readPlugins(raw: unknown): { installed: InstalledPlugin[]; available: AvailablePlugin[] } {
  if (Array.isArray(raw)) return { installed: installedOf(raw), available: [] };
  if (isObject(raw)) return { installed: installedOf(raw.installed), available: availableOf(raw.available) };
  return { installed: [], available: [] };
}

/** Available plugins that are not installed and match the query by name, description or marketplace (case-insensitive). */
export function filterAvailable(available: AvailablePlugin[], installed: InstalledPlugin[], query: string): AvailablePlugin[] {
  const have = new Set(installed.map((p) => p.id));
  const q = query.trim().toLowerCase();
  return available.filter(
    (p) => !have.has(p.id) && (q === '' || [p.name, p.description ?? '', p.marketplace ?? ''].some((s) => s.toLowerCase().includes(q))),
  );
}

export function readMarketplaces(raw: unknown): Marketplace[] {
  if (!Array.isArray(raw)) return [];
  const out: Marketplace[] = [];
  for (const item of raw) {
    const name = isObject(item) ? str(item.name) : null;
    if (!isObject(item) || !name) continue;
    out.push({ name, source: str(item.source), location: str(item.repo) ?? str(item.url) ?? str(item.path) });
  }
  return out;
}
