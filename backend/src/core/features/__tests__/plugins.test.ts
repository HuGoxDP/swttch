import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

type ExecResult = { stdout: string; stderr: string };
const exec = vi.fn<(args: string[], options?: Record<string, unknown>) => Promise<ExecResult>>();
vi.mock('../../claude', () => ({
  Claude: { exec: (args: string[], options?: Record<string, unknown>) => exec(args, options) },
}));

import {
  getPluginDetails,
  listPluginMarketplaces,
  listPlugins,
  parseAlwaysOnTokens,
  pluginNameProblem,
  pluginScopeProblem,
  pluginScopeSupported,
  resetScopeSupportCache,
  setPluginEnabled,
} from '../plugins';

// Captured from the real CLI with read-only commands (`plugin list --available --json`, `plugin details`, `marketplace list --json`).
const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const LIST_AVAILABLE = fixture('plugin-list-available.json');
const DETAILS = fixture('plugin-details.txt');
const MARKETPLACES = fixture('plugin-marketplaces.json');

/** A CLI whose plugin states change when enabled or disabled, as the real one's `list --json` does. */
function statefulCli() {
  const state = new Map<string, boolean>([['a@m', false]]);
  exec.mockImplementation(async (args) => {
    const [, cmd, name] = args;
    if (cmd === 'enable' || cmd === 'disable') {
      if (!state.has(name)) throw Object.assign(new Error('failed'), { stderr: `Plugin "${name}" not found`, stdout: '' });
      state.set(name, cmd === 'enable');
      return { stdout: 'ok', stderr: '' };
    }
    return { stdout: JSON.stringify([...state].map(([id, enabled]) => ({ id, enabled }))), stderr: '' };
  });
}

beforeEach(() => {
  exec.mockReset();
  resetScopeSupportCache();
});

describe('listPlugins', () => {
  it('asks for `plugin list --json` and returns the CLI output unedited', async () => {
    exec.mockResolvedValue({ stdout: '[{"id":"a@m","enabled":true,"extra":{"x":1}}]', stderr: '' });
    const res = await listPlugins(undefined, '/proj');
    expect(exec).toHaveBeenCalledWith(['plugin', 'list', '--json'], expect.objectContaining({ cwd: '/proj', shell: false }));
    expect(res).toEqual({ plugins: [{ id: 'a@m', enabled: true, extra: { x: 1 } }], scopeSupported: false });
  });

  it('adds --available only for available === true', async () => {
    exec.mockResolvedValue({ stdout: LIST_AVAILABLE, stderr: '' });
    const res = await listPlugins(true);
    expect(exec.mock.calls[0][0]).toEqual(['plugin', 'list', '--available', '--json']);
    expect(res.plugins).toEqual(JSON.parse(LIST_AVAILABLE));
    await listPlugins('yes');
    expect(exec.mock.calls.map((c) => c[0]).filter((a) => a[1] === 'list')[1]).toEqual(['plugin', 'list', '--json']);
  });

  it('returns an empty list, not an error, when nothing is installed', async () => {
    exec.mockResolvedValue({ stdout: '[]', stderr: '' });
    expect(await listPlugins(false)).toEqual({ plugins: [], scopeSupported: false });
  });

  it('DW_3_4 reports the CLI stderr when it exits non-zero', async () => {
    exec.mockRejectedValue(Object.assign(new Error('Command failed'), { stderr: 'boom\n', stdout: '' }));
    expect(await listPlugins(false)).toEqual({ plugins: [], error: 'boom', scopeSupported: false });
  });

  it('DW_3_4 reports a missing CLI by the spawn error message', async () => {
    exec.mockRejectedValue(new Error('spawn claude ENOENT'));
    expect(await listPlugins(false)).toEqual({ plugins: [], error: 'spawn claude ENOENT', scopeSupported: false });
  });

  it('DW_3_4 reports output that is not JSON', async () => {
    exec.mockResolvedValue({ stdout: 'Welcome!', stderr: '' });
    const res = await listPlugins(false);
    expect(res.plugins).toEqual([]);
    expect(res.error).toMatch(/other than JSON/);
  });

  it('bounds a very long failure text', async () => {
    exec.mockRejectedValue(Object.assign(new Error('x'), { stderr: 'e'.repeat(5000) }));
    expect((await listPlugins(false)).error).toHaveLength(500);
  });

  it('ignores a non-string workingDir', async () => {
    exec.mockResolvedValue({ stdout: '[]', stderr: '' });
    await listPlugins(false, 42);
    expect(exec.mock.calls[0][1]).toMatchObject({ cwd: undefined });
  });
});

describe('setPluginEnabled', () => {
  it('DW_3_1 enable then disable is reflected in `plugin list --json`', async () => {
    statefulCli();
    expect((await listPlugins(false)).plugins).toEqual([{ id: 'a@m', enabled: false }]);
    expect(await setPluginEnabled('a@m', true)).toEqual({ status: 'ok' });
    expect(exec).toHaveBeenCalledWith(['plugin', 'enable', 'a@m'], expect.objectContaining({ shell: false }));
    expect((await listPlugins(false)).plugins).toEqual([{ id: 'a@m', enabled: true }]);
    expect(await setPluginEnabled('a@m', false)).toEqual({ status: 'ok' });
    expect(exec).toHaveBeenLastCalledWith(['plugin', 'disable', 'a@m'], expect.anything());
    expect((await listPlugins(false)).plugins).toEqual([{ id: 'a@m', enabled: false }]);
  });

  it('DW_3_4 returns the CLI refusal as an error', async () => {
    statefulCli();
    expect(await setPluginEnabled('nope@m', true)).toEqual({ status: 'error', error: 'Plugin "nope@m" not found' });
  });

  it('DW_3_3 passes a name with spaces and shell metacharacters as one argument, without a shell', async () => {
    exec.mockResolvedValue({ stdout: '', stderr: '' });
    const name = 'a b; rm -rf / & echo "$(whoami)" | `id` %PATH% > x';
    expect(await setPluginEnabled(name, true)).toEqual({ status: 'ok' });
    expect(exec).toHaveBeenCalledWith(['plugin', 'enable', name], expect.objectContaining({ shell: false }));
    expect(exec.mock.calls[0][0]).toHaveLength(3);
  });

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['not a string', 7],
    ['an option', '--scope'],
    ['a control character', 'a\nb'],
    ['too long', 'a'.repeat(201)],
  ])('refuses a name that is %s without starting the CLI', async (_label, name) => {
    const res = await setPluginEnabled(name, true);
    expect(res.status).toBe('error');
    expect(exec).not.toHaveBeenCalled();
  });

  it('refuses a non-boolean enabled without starting the CLI', async () => {
    expect((await setPluginEnabled('a@m', 'true')).status).toBe('error');
    expect(exec).not.toHaveBeenCalled();
  });
});

describe('pluginNameProblem', () => {
  it('accepts a normal id and one full of metacharacters', () => {
    expect(pluginNameProblem('code-foundations@example-market')).toBeNull();
    expect(pluginNameProblem("it's & <ok> $x")).toBeNull();
  });
});

describe('parseAlwaysOnTokens', () => {
  it.each([
    ['Always-on:   ~3,048 tok   added to every session', 3048],
    ['Always-on: 120 tok', 120],
    ['  Always-on:   ~1.6k tok', 1600],
    ['always-on: ~0 tok', 0],
  ])('reads %j as %d', (text, tokens) => expect(parseAlwaysOnTokens(text)).toBe(tokens));

  it('is undefined when the line is absent or reworded', () => {
    expect(parseAlwaysOnTokens('Component inventory\n  Skills (2)')).toBeUndefined();
    expect(parseAlwaysOnTokens('Always-on cost: lots')).toBeUndefined();
    expect(parseAlwaysOnTokens('')).toBeUndefined();
  });
});

describe('getPluginDetails', () => {
  it('DW_3_2 returns the details text and the parsed token forecast', async () => {
    exec.mockResolvedValue({ stdout: DETAILS, stderr: '' });
    const res = await getPluginDetails('code-foundations@example-market', '/p');
    expect(exec).toHaveBeenCalledWith(['plugin', 'details', 'code-foundations@example-market'], expect.objectContaining({ cwd: '/p', shell: false }));
    expect(res.text).toBe(DETAILS);
    expect(res.tokens).toBe(3048);
  });

  it('DW_3_2 returns only the raw text when the format has no forecast', async () => {
    exec.mockResolvedValue({ stdout: 'a brand new layout\n', stderr: '' });
    expect(await getPluginDetails('a@m')).toEqual({ text: 'a brand new layout\n' });
  });

  it('DW_3_3 passes a name with metacharacters as one argument', async () => {
    exec.mockResolvedValue({ stdout: 'x', stderr: '' });
    await getPluginDetails('a;b && c');
    expect(exec.mock.calls[0][0]).toEqual(['plugin', 'details', 'a;b && c']);
  });

  it('DW_3_4 throws the CLI message on failure', async () => {
    exec.mockRejectedValue(Object.assign(new Error('x'), { stderr: 'Plugin not found' }));
    await expect(getPluginDetails('a@m')).rejects.toThrow('Plugin not found');
  });

  it('throws for a bad name without starting the CLI', async () => {
    await expect(getPluginDetails('-x')).rejects.toThrow(/must not start/);
    expect(exec).not.toHaveBeenCalled();
  });
});

describe('listPluginMarketplaces', () => {
  it('returns `marketplace list --json` unedited', async () => {
    exec.mockResolvedValue({ stdout: MARKETPLACES, stderr: '' });
    const res = await listPluginMarketplaces('/p');
    expect(exec).toHaveBeenCalledWith(['plugin', 'marketplace', 'list', '--json'], expect.objectContaining({ cwd: '/p', shell: false }));
    expect(res).toEqual({ marketplaces: JSON.parse(MARKETPLACES) });
  });

  it('DW_3_4 reports a CLI failure with an empty list', async () => {
    exec.mockRejectedValue(new Error('spawn claude ENOENT'));
    expect(await listPluginMarketplaces()).toEqual({ marketplaces: [], error: 'spawn claude ENOENT' });
  });
});

const HELP_WITH_SCOPE = 'Usage: claude plugin enable [options] <plugin>\n\nOptions:\n  -h, --help           Display help\n  -s, --scope <scope>  Installation scope: user, project, local';
const HELP_WITHOUT_SCOPE = 'Usage: claude plugin enable [options] <plugin>\n\nOptions:\n  -h, --help  Display help';

/** A CLI whose `enable --help` prints `help` and whose enable/disable succeed. */
function cliWithHelp(help: string) {
  exec.mockImplementation(async (args) => ({ stdout: args.includes('--help') ? help : args[1] === 'list' ? '[]' : 'ok', stderr: '' }));
}
const enableCalls = () => exec.mock.calls.map((c) => c[0]).filter((a) => (a[1] === 'enable' || a[1] === 'disable') && !a.includes('--help'));

describe('pluginScopeSupported', () => {
  it('DW_1_3 is true when the help lists --scope, and reads only the help, enabling nothing', async () => {
    cliWithHelp(HELP_WITH_SCOPE);
    expect(await pluginScopeSupported()).toBe(true);
    expect(exec.mock.calls.map((c) => c[0])).toEqual([['plugin', 'enable', '--help']]);
  });

  it('DW_1_3 is false when the help has no --scope', async () => {
    cliWithHelp(HELP_WITHOUT_SCOPE);
    expect(await pluginScopeSupported()).toBe(false);
  });

  it('is detected once per process', async () => {
    cliWithHelp(HELP_WITH_SCOPE);
    await Promise.all([pluginScopeSupported(), pluginScopeSupported()]);
    await pluginScopeSupported();
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it('is false when the probe fails, and the failure is not remembered', async () => {
    exec.mockRejectedValueOnce(new Error('spawn claude ENOENT'));
    expect(await pluginScopeSupported()).toBe(false);
    cliWithHelp(HELP_WITH_SCOPE);
    expect(await pluginScopeSupported()).toBe(true);
  });

  it('DW_1_3 listPlugins reports scopeSupported, also when the list fails', async () => {
    cliWithHelp(HELP_WITH_SCOPE);
    expect(await listPlugins(false)).toEqual({ plugins: [], scopeSupported: true });
    resetScopeSupportCache();
    exec.mockImplementation(async (args) => {
      if (args.includes('--help')) return { stdout: HELP_WITHOUT_SCOPE, stderr: '' };
      throw Object.assign(new Error('x'), { stderr: 'boom', stdout: '' });
    });
    expect(await listPlugins(false)).toEqual({ plugins: [], error: 'boom', scopeSupported: false });
  });
});

describe('pluginScopeProblem', () => {
  it.each(['user', 'project', 'local'])('accepts %s', (s) => expect(pluginScopeProblem(s)).toBeNull());
  it.each(['managed', '', 'USER', '--help', '-s', 'user\n', 'us\u0000er', 5, null, {}])('refuses %j', (s) => expect(pluginScopeProblem(s)).toMatch(/scope/));
});

describe('setPluginEnabled scope', () => {
  it.each(['user', 'project', 'local'])('DW_1_2 passes --scope %s as separate argv elements when the CLI supports it', async (scope) => {
    cliWithHelp(HELP_WITH_SCOPE);
    expect(await setPluginEnabled('a@m', true, '/p', scope)).toEqual({ status: 'ok' });
    expect(enableCalls()).toEqual([['plugin', 'enable', 'a@m', '--scope', scope]]);
    expect(exec).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ cwd: '/p', shell: false }));
  });

  it('disable takes the scope too', async () => {
    cliWithHelp(HELP_WITH_SCOPE);
    await setPluginEnabled('a@m', false, undefined, 'local');
    expect(enableCalls()).toEqual([['plugin', 'disable', 'a@m', '--scope', 'local']]);
  });

  it.each(['managed', '-s', '--scope', 'user\u0007', '', 3])('DW_1_2 rejects scope %j with an error ACK and never starts the CLI', async (scope) => {
    cliWithHelp(HELP_WITH_SCOPE);
    const res = await setPluginEnabled('a@m', true, undefined, scope);
    expect(res.status).toBe('error');
    expect(res.error).toMatch(/scope/);
    expect(exec).not.toHaveBeenCalled();
  });

  it('keeps the call without --scope when the CLI does not support it', async () => {
    cliWithHelp(HELP_WITHOUT_SCOPE);
    expect(await setPluginEnabled('a@m', true, undefined, 'user')).toEqual({ status: 'ok' });
    expect(enableCalls()).toEqual([['plugin', 'enable', 'a@m']]);
  });

  it('without a scope the CLI is not probed and the argv is unchanged', async () => {
    cliWithHelp(HELP_WITH_SCOPE);
    await setPluginEnabled('a@m', true);
    await setPluginEnabled('a@m', true, undefined, null);
    expect(exec.mock.calls.map((c) => c[0])).toEqual([['plugin', 'enable', 'a@m'], ['plugin', 'enable', 'a@m']]); // no --help probe
  });
});
