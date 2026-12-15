import { describe, it, expect } from 'vitest';
import { collapseById, filterAvailable, pluginRowKey, readMarketplaces, readPlugins, splitPluginId, toggleScope } from '../pluginsModel';

// Entries copied (paths shortened) from `claude plugin list --available --json` and `marketplace list --json` of the real CLI.
const REAL_INSTALLED = [
  { id: 'claude-code-setup@anthropic-plugin-directory', version: '1.0.1-13c93bde72a6', scope: 'user', enabled: true, installPath: 'C:\\x', projectEnabled: false },
  { id: 'playwright@claude-plugins-official', version: '13c93bde72a6', scope: 'user', enabled: false, mcpServers: { playwright: {} } },
];
const REAL_AVAILABLE = [
  { pluginId: '42crunch-api-security-testing@claude-plugins-official', name: '42crunch-api-security-testing', description: 'Automate API security', marketplaceName: 'claude-plugins-official', source: { source: 'git-subdir' }, installCount: 3592 },
  { pluginId: 'playwright@claude-plugins-official', name: 'playwright', description: 'Browser automation', marketplaceName: 'claude-plugins-official', installCount: 10 },
];

describe('splitPluginId', () => {
  it.each([
    ['a@m', 'a', 'm'],
    ['a@b@m', 'a@b', 'm'],
    ['plain', 'plain', null],
    ['@lead', '@lead', null],
    ['trail@', 'trail', null],
  ])('%s -> name %s, marketplace %s', (id, name, marketplace) => {
    expect(splitPluginId(id)).toEqual({ name, marketplace });
  });
});

describe('readPlugins', () => {
  it('DW_3_1 reads the real `plugin list --json` array into the tab model', () => {
    const { installed, available } = readPlugins(REAL_INSTALLED);
    expect(available).toEqual([]);
    expect(installed).toEqual([
      { id: 'claude-code-setup@anthropic-plugin-directory', name: 'claude-code-setup', marketplace: 'anthropic-plugin-directory', version: '1.0.1-13c93bde72a6', scope: 'user', enabled: true },
      { id: 'playwright@claude-plugins-official', name: 'playwright', marketplace: 'claude-plugins-official', version: '13c93bde72a6', scope: 'user', enabled: false },
    ]);
  });

  it('reads the `{installed, available}` object that `--available` prints', () => {
    const { installed, available } = readPlugins({ installed: REAL_INSTALLED, available: REAL_AVAILABLE });
    expect(installed).toHaveLength(2);
    expect(available[0]).toEqual({
      id: '42crunch-api-security-testing@claude-plugins-official',
      name: '42crunch-api-security-testing',
      description: 'Automate API security',
      marketplace: 'claude-plugins-official',
      installCount: 3592,
    });
  });

  it('treats only enabled === true as enabled', () => {
    expect(readPlugins([{ id: 'a@m', enabled: 'true' }]).installed[0].enabled).toBe(false);
  });

  it('falls back to the id for an available plugin without a name or marketplace', () => {
    expect(readPlugins({ available: [{ pluginId: 'x@y' }] }).available[0]).toEqual({ id: 'x@y', name: 'x', description: null, marketplace: 'y', installCount: null });
  });

  it.each([[null], [undefined], ['text'], [42], [{}]])('reads %j as an empty list', (raw) => {
    expect(readPlugins(raw)).toEqual({ installed: [], available: [] });
  });

  it('skips entries that are not objects or carry no id', () => {
    expect(readPlugins([null, 3, { enabled: true }, { id: '' }, { id: 'ok@m' }]).installed.map((p) => p.id)).toEqual(['ok@m']);
    expect(readPlugins({ installed: 'x', available: [null, { name: 'n' }] })).toEqual({ installed: [], available: [] });
  });
});

describe('filterAvailable', () => {
  const { installed } = readPlugins(REAL_INSTALLED);
  const { available } = readPlugins({ available: REAL_AVAILABLE });

  it('leaves out plugins that are already installed', () => {
    expect(filterAvailable(available, installed, '').map((p) => p.name)).toEqual(['42crunch-api-security-testing']);
  });

  it('matches name, description and marketplace, ignoring case and surrounding spaces', () => {
    expect(filterAvailable(available, [], ' BROWSER ').map((p) => p.name)).toEqual(['playwright']);
    expect(filterAvailable(available, [], 'crunch')).toHaveLength(1);
    expect(filterAvailable(available, [], 'official')).toHaveLength(2);
    expect(filterAvailable(available, [], 'zzz')).toEqual([]);
  });
});

describe('readMarketplaces', () => {
  it('reads the real `marketplace list --json` shapes: github repo and directory path', () => {
    expect(
      readMarketplaces([
        { name: 'claude-plugins-official', source: 'github', repo: 'anthropics/claude-plugins-official', installLocation: 'C:\\x' },
        { name: 'example-market', source: 'directory', path: 'E:\\p' },
        { name: 'u', source: 'url', url: 'https://x' },
        { name: 'bare' },
      ]),
    ).toEqual([
      { name: 'claude-plugins-official', source: 'github', location: 'anthropics/claude-plugins-official' },
      { name: 'example-market', source: 'directory', location: 'E:\\p' },
      { name: 'u', source: 'url', location: 'https://x' },
      { name: 'bare', source: null, location: null },
    ]);
  });

  it.each([[null], [{}], ['x']])('reads %j as none', (raw) => expect(readMarketplaces(raw)).toEqual([]));
  it('skips entries without a name', () => expect(readMarketplaces([{ source: 'x' }, 4])).toEqual([]));
});

describe('scoped rows', () => {
  const plugin = (id: string, scope: string | null) => readPlugins([{ id, scope, enabled: true }]).installed[0];

  it('DW_2_3 the same id in two scopes gets two row keys; no scope still has a key', () => {
    const keys = [plugin('a@m', 'user'), plugin('a@m', 'project'), plugin('a@m', null), plugin('b@m', 'user')].map(pluginRowKey);
    expect(new Set(keys).size).toBe(4);
  });

  it('DW_2_3 collapseById keeps the first listing of each id, in order', () => {
    const rows = [plugin('a@m', 'user'), plugin('b@m', 'user'), plugin('a@m', 'project')];
    expect(collapseById(rows).map(pluginRowKey)).toEqual(['user:a@m', 'user:b@m']);
    expect(collapseById([])).toEqual([]);
  });

  it.each([
    ['user', true, 'user'],
    ['project', true, 'project'],
    ['local', true, 'local'],
    ['project', false, undefined],
    ['managed', true, undefined],
    [null, true, undefined],
  ])('DW_2_3 toggleScope(%s, supported=%s) is %s', (scope, supported, expected) => {
    expect(toggleScope(plugin('a@m', scope), supported)).toBe(expected);
  });
});
