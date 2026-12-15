import { Claude } from '../claude';
import { PLUGIN_SCOPES } from '../../shared';
import type { GetPluginDetailsResponse, GetPluginMarketplacesResponse, GetPluginsResponse } from '../../shared';

/**
 * The `claude plugin` commands behind Settings > Customize > Plugins.
 *
 * Callers get four operations. How the CLI is started (an argument array, never a shell string), what a
 * plugin name may look like, how a failure is worded and where the token forecast sits in the details text
 * are decided here. What the CLI lists is passed on as it printed it.
 */

/** `claude plugin list --available` reads every marketplace, which on a cold cache is slow. */
const LIST_TIMEOUT_MS = 60_000;
const COMMAND_TIMEOUT_MS = 30_000;
const MAX_NAME_LENGTH = 200;
const MAX_ERROR_LENGTH = 500;

/** Why a name is refused, or null when it is fine. Shell metacharacters are fine: the name travels as one argv element. */
export function pluginNameProblem(name: unknown): string | null {
  if (typeof name !== 'string' || name.trim() === '') return 'name must be a non-empty string';
  if (name.length > MAX_NAME_LENGTH) return `name must be at most ${MAX_NAME_LENGTH} characters`;
  // A leading dash would be read by the CLI as an option, not as the plugin.
  if (name.startsWith('-')) return 'name must not start with "-"';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return 'name must not contain control characters';
  return null;
}

/** Why a scope is refused, or null when it is one the CLI knows. Only the known set is ever passed on. */
export function pluginScopeProblem(scope: unknown): string | null {
  if (typeof scope !== 'string' || !PLUGIN_SCOPES.includes(scope)) return `scope must be one of ${PLUGIN_SCOPES.join(', ')}`;
  return null;
}

/** What went wrong, in the CLI's own words when it said any. */
function describeFailure(err: unknown): string {
  const e = err as { stderr?: string; stdout?: string; message?: string };
  const text = [e?.stderr, e?.stdout, e?.message].find((s) => typeof s === 'string' && s.trim() !== '') ?? String(err);
  return text.trim().slice(0, MAX_ERROR_LENGTH);
}

/** Run `claude plugin <args>`; `shell:false` keeps every argument one argument on Windows too. */
async function runPlugin(args: string[], workingDir: unknown, timeout: number): Promise<string> {
  const cwd = typeof workingDir === 'string' && workingDir !== '' ? workingDir : undefined;
  const { stdout } = await Claude.exec(['plugin', ...args], { timeout, cwd, shell: false });
  return stdout;
}

async function runJson(args: string[], workingDir: unknown, timeout: number): Promise<unknown> {
  const out = await runPlugin(args, workingDir, timeout);
  try {
    return JSON.parse(out);
  } catch {
    throw new Error(`claude plugin ${args[0]} printed something other than JSON`);
  }
}

let scopeSupport: Promise<boolean> | undefined;

/** Forget the detected `--scope` support (tests only). */
export function resetScopeSupportCache(): void {
  scopeSupport = undefined;
}

/**
 * Whether `claude plugin enable` accepts `--scope`, read once per process from its `--help` (nothing is enabled).
 * A failed probe answers false without being remembered, so a transient failure is retried.
 */
export function pluginScopeSupported(): Promise<boolean> {
  scopeSupport ??= runPlugin(['enable', '--help'], undefined, COMMAND_TIMEOUT_MS).then(
    (help) => /(^|\s)--scope\b/m.test(help),
    () => {
      scopeSupport = undefined;
      return false;
    },
  );
  return scopeSupport;
}

/** `claude plugin list --json` (with `--available`: installed plus the marketplaces' plugins), unedited. */
export async function listPlugins(available: unknown, workingDir?: unknown): Promise<GetPluginsResponse> {
  const args = available === true ? ['list', '--available', '--json'] : ['list', '--json'];
  try {
    const plugins = await runJson(args, workingDir, LIST_TIMEOUT_MS);
    return { plugins, scopeSupported: await pluginScopeSupported() };
  } catch (err) {
    return { plugins: [], error: describeFailure(err), scopeSupported: await pluginScopeSupported() };
  }
}

/**
 * Enable or disable one plugin; refuses a bad name or scope before the CLI is started.
 * `scope` (optional) reaches the CLI as `--scope <scope>` only when the CLI supports it; otherwise it is dropped.
 */
export async function setPluginEnabled(
  name: unknown,
  enabled: unknown,
  workingDir?: unknown,
  scope?: unknown,
): Promise<{ status: 'ok' | 'error'; error?: string }> {
  const problem = pluginNameProblem(name);
  if (problem) return { status: 'error', error: problem };
  if (typeof enabled !== 'boolean') return { status: 'error', error: 'enabled must be a boolean' };
  const scopeBad = scope === undefined || scope === null ? null : pluginScopeProblem(scope);
  if (scopeBad) return { status: 'error', error: scopeBad };
  try {
    const args = [enabled ? 'enable' : 'disable', name as string];
    if (typeof scope === 'string' && (await pluginScopeSupported())) args.push('--scope', scope);
    await runPlugin(args, workingDir, COMMAND_TIMEOUT_MS);
    return { status: 'ok' };
  } catch (err) {
    return { status: 'error', error: describeFailure(err) };
  }
}

/** The always-on token cost in details text such as `Always-on:   ~3,048 tok` or `~1.6k tok`; undefined when the line is not there. */
export function parseAlwaysOnTokens(text: string): number | undefined {
  const m = /always-on:\s*~?\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*tok/i.exec(text);
  if (!m) return undefined;
  const value = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(value)) return undefined;
  return Math.round(m[2] ? value * 1000 : value);
}

/** The CLI's `plugin details` text and the token forecast when one parses. Throws with the CLI's message on failure. */
export async function getPluginDetails(name: unknown, workingDir?: unknown): Promise<GetPluginDetailsResponse> {
  const problem = pluginNameProblem(name);
  if (problem) throw new Error(problem);
  let text: string;
  try {
    text = await runPlugin(['details', name as string], workingDir, COMMAND_TIMEOUT_MS);
  } catch (err) {
    throw new Error(describeFailure(err));
  }
  const tokens = parseAlwaysOnTokens(text);
  return tokens === undefined ? { text } : { text, tokens };
}

/** `claude plugin marketplace list --json`, unedited. */
export async function listPluginMarketplaces(workingDir?: unknown): Promise<GetPluginMarketplacesResponse> {
  try {
    return { marketplaces: await runJson(['marketplace', 'list', '--json'], workingDir, COMMAND_TIMEOUT_MS) };
  } catch (err) {
    return { marketplaces: [], error: describeFailure(err) };
  }
}
