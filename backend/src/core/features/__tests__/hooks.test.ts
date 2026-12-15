import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { effectiveDisableAllHooks, readHooks, saveHooks, validateHooks } from '../hooks';

const hook = (command: string, extra: object = {}) => ({ type: 'command', command, ...extra });
const hooksOf = (event: string, command: string, matcher?: string) => ({
  [event]: [{ ...(matcher ? { matcher } : {}), hooks: [hook(command)] }],
});

describe('hooks feature', () => {
  let root: string;
  let configDir: string;
  let project: string;
  const saved = { cfg: process.env.CLAUDE_CONFIG_DIR, pf: process.env.ProgramFiles };

  const write = (file: string, data: unknown) => {
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  };
  const read = (file: string) => JSON.parse(readFileSync(file, 'utf-8'));
  const files = () => ({
    user: join(configDir, 'settings.json'),
    userLocal: join(configDir, 'settings.local.json'),
    project: join(project, '.claude', 'settings.json'),
    local: join(project, '.claude', 'settings.local.json'),
  });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'hooks-test-'));
    configDir = join(root, 'cfg');
    project = join(root, 'proj');
    mkdirSync(configDir, { recursive: true });
    mkdirSync(project, { recursive: true });
    process.env.CLAUDE_CONFIG_DIR = configDir;
    process.env.ProgramFiles = join(root, 'pf'); // keeps the real managed-settings.json out of the run (win32)
  });

  afterEach(() => {
    if (saved.cfg === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = saved.cfg;
    if (saved.pf === undefined) delete process.env.ProgramFiles;
    else process.env.ProgramFiles = saved.pf;
    rmSync(root, { recursive: true, force: true });
  });

  describe('validateHooks', () => {
    it.each([
      ['a string', 'x'],
      ['an array', []],
      ['null', null],
      ['a non-array event', { Stop: {} }],
      ['a non-object group', { Stop: ['x'] }],
      ['a group without hooks', { Stop: [{ matcher: 'a' }] }],
      ['a non-string matcher', { Stop: [{ matcher: 1, hooks: [] }] }],
      ['a hook without type', { Stop: [{ hooks: [{ command: 'x' }] }] }],
      ['a non-object hook', { Stop: [{ hooks: ['x'] }] }],
      ['a __proto__ event', JSON.parse('{"__proto__":[]}')],
    ])('rejects %s', (_n, value) => {
      expect(validateHooks(value)).toEqual(expect.any(String));
    });

    it('accepts empty, and a well-formed object with unknown events and extra group keys', () => {
      expect(validateHooks({})).toBeNull();
      expect(validateHooks({ Whatever: [{ matcher: 'x', extra: 1, hooks: [hook('a'), { type: 'http', url: 'u' }] }] })).toBeNull();
    });
  });

  describe('readHooks', () => {
    it('DW_2_1 lists user, project, local and plugin hooks with their source and file', async () => {
      const f = files();
      write(f.user, { hooks: hooksOf('SessionStart', 'u.sh') });
      write(f.project, { hooks: hooksOf('PreToolUse', 'p.sh', 'Bash') });
      write(f.local, { hooks: hooksOf('Stop', 'l.sh') });
      const pluginRoot = join(root, 'plug');
      write(join(pluginRoot, 'hooks', 'hooks.json'), { hooks: hooksOf('SessionStart', 'plug.sh') });
      write(join(configDir, 'plugins', 'installed_plugins.json'), { plugins: { 'a@m': [{ installPath: pluginRoot }] } });

      const res = await readHooks(project);
      const by = (s: string) => res.entries.filter((e) => e.source === s);
      expect(by('user')).toMatchObject([{ event: 'SessionStart', command: 'u.sh', file: f.user, readOnly: false }]);
      expect(by('project')).toMatchObject([{ event: 'PreToolUse', matcher: 'Bash', command: 'p.sh', file: f.project, readOnly: false }]);
      expect(by('local')).toMatchObject([{ event: 'Stop', command: 'l.sh', file: f.local, readOnly: false }]);
      expect(by('plugin')).toMatchObject([{ command: 'plug.sh', file: join(pluginRoot, 'hooks', 'hooks.json'), readOnly: true }]);
      expect(res.unreadable).toEqual([]);
    });

    it('DW_2_1 passes the hook object and its group through unedited', async () => {
      const h = hook('x', { timeout: 5, statusMessage: 's', async: true });
      write(files().user, { hooks: { Stop: [{ matcher: 'm', note: 'n', hooks: [h] }] } });
      const [e] = (await readHooks()).entries;
      expect(e.raw).toEqual(h);
      expect(e.group).toEqual({ matcher: 'm', note: 'n' });
      expect(e.timeout).toBe(5);
    });

    it('lists a prompt hook with its prompt', async () => {
      write(files().user, { hooks: { Stop: [{ hooks: [{ type: 'prompt', prompt: 'p?' }] }] } });
      expect((await readHooks()).entries[0]).toMatchObject({ type: 'prompt', prompt: 'p?', command: undefined });
    });

    it('DW_2_1 a user settings.local.json hook is shown but not editable, and is not part of the save file', async () => {
      write(files().userLocal, { hooks: hooksOf('Stop', 'x') });
      write(files().user, { hooks: hooksOf('Stop', 'y') });
      const entries = (await readHooks()).entries;
      expect(entries.find((e) => e.file === files().userLocal)).toMatchObject({ source: 'user', readOnly: true, inSaveFile: false });
      expect(entries.find((e) => e.file === files().user)).toMatchObject({ readOnly: false, inSaveFile: true });
    });

    it('DW_2_1 skips hooks of a plugin switched off in settings', async () => {
      const pluginRoot = join(root, 'plug');
      write(join(pluginRoot, 'hooks', 'hooks.json'), { hooks: hooksOf('Stop', 'plug.sh') });
      write(join(configDir, 'plugins', 'installed_plugins.json'), { plugins: { 'a@m': [{ installPath: pluginRoot }] } });
      write(files().user, { enabledPlugins: { 'a@m': false } });
      expect((await readHooks()).entries).toEqual([]);
    });

    it('reads a plugin hooks file that is the events object itself, and ignores a broken one', async () => {
      const good = join(root, 'good');
      const bad = join(root, 'bad');
      write(join(good, 'hooks', 'hooks.json'), hooksOf('Stop', 'g.sh'));
      write(join(bad, 'hooks', 'hooks.json'), '{nope');
      write(join(configDir, 'plugins', 'installed_plugins.json'), {
        plugins: { 'g@m': [{ installPath: good }], 'b@m': [{ installPath: bad }], 'n@m': 'x', 'o@m': [{}] },
      });
      expect((await readHooks()).entries).toMatchObject([{ command: 'g.sh', source: 'plugin' }]);
    });

    it('lists no plugin hooks when the plugin store is missing or unparsable', async () => {
      expect((await readHooks()).entries).toEqual([]);
      write(join(configDir, 'plugins', 'installed_plugins.json'), '{nope');
      expect((await readHooks()).entries).toEqual([]);
    });

    it('an empty or absent hooks key yields no entries', async () => {
      write(files().user, { hooks: {} });
      write(files().project, { other: 1 });
      expect((await readHooks(project)).entries).toEqual([]);
    });

    it('an unknown event is shown read-only', async () => {
      write(files().user, { hooks: hooksOf('FutureEvent', 'x') });
      expect((await readHooks()).entries).toMatchObject([{ event: 'FutureEvent', readOnly: true }]);
    });

    it('omits project and local layers when no project is given or the directory is not usable', async () => {
      write(files().project, { hooks: hooksOf('Stop', 'p') });
      for (const dir of [undefined, '', 'relative/dir', join(root, 'missing'), `${project}\0x`, 5, join(files().user)]) {
        expect((await readHooks(dir)).entries).toEqual([]);
      }
    });

    it('DW_2_4 reports an invalid settings file and a malformed hooks key, listing nothing from them', async () => {
      const f = files();
      write(f.user, '{ broken');
      write(f.project, { hooks: { Stop: 'nope' } });
      write(f.local, { hooks: hooksOf('Stop', 'ok') });
      const res = await readHooks(project);
      expect(res.unreadable.map((u) => u.file).sort()).toEqual([f.project, f.user].sort());
      expect(res.unreadable.map((u) => u.scope).sort()).toEqual(['project', 'user']);
      expect(res.unreadable.every((u) => u.reason.length > 0)).toBe(true);
      expect(res.entries).toMatchObject([{ source: 'local', command: 'ok' }]);
    });

    it('an unreadable file the UI never writes carries no scope', async () => {
      write(files().userLocal, '{nope');
      expect((await readHooks()).unreadable).toEqual([{ file: files().userLocal, reason: expect.any(String), scope: undefined }]);
    });

    it('disableAllHooks is the value of the last layer that sets it', async () => {
      expect((await readHooks(project)).disableAllHooks).toBe(false);
      write(files().user, { disableAllHooks: true });
      expect((await readHooks(project)).disableAllHooks).toBe(true);
      write(files().project, { disableAllHooks: false });
      expect((await readHooks(project)).disableAllHooks).toBe(false);
      write(files().local, { disableAllHooks: 'yes' });
      expect((await readHooks(project)).disableAllHooks).toBe(false);
    });

    it('DW_1_1 disableAllHooksSource names the layer that wins: none, user, project over user, local over project', async () => {
      expect((await readHooks(project)).disableAllHooksSource).toBeNull();
      write(files().user, { disableAllHooks: true });
      expect((await readHooks(project)).disableAllHooksSource).toBe('user');
      write(files().project, { disableAllHooks: false });
      expect(await readHooks(project)).toMatchObject({ disableAllHooks: false, disableAllHooksSource: 'project' });
      write(files().local, { disableAllHooks: true });
      expect(await readHooks(project)).toMatchObject({ disableAllHooks: true, disableAllHooksSource: 'local' });
    });

    it('disableAllHooksSource ignores a non-boolean value and reports the user-local file as user', async () => {
      write(files().user, { disableAllHooks: true });
      write(files().local, { disableAllHooks: 'yes' });
      expect((await readHooks(project)).disableAllHooksSource).toBe('user');
      write(files().userLocal, { disableAllHooks: false });
      expect(await readHooks(project)).toMatchObject({ disableAllHooks: false, disableAllHooksSource: 'user' });
    });

    it.runIf(process.platform === 'win32')('DW_1_1 disableAllHooks set only by managed settings has source managed', async () => {
      write(join(process.env.ProgramFiles!, 'ClaudeCode', 'managed-settings.json'), { disableAllHooks: true });
      expect(await readHooks(project)).toMatchObject({ disableAllHooks: true, disableAllHooksSource: 'managed' });
      write(files().user, { disableAllHooks: false });
      expect(await readHooks(project)).toMatchObject({ disableAllHooks: true, disableAllHooksSource: 'managed' });
    });

    it.runIf(process.platform === 'win32')('a plugin switched off in managed settings stays off whatever user says', async () => {
      write(join(process.env.ProgramFiles!, 'ClaudeCode', 'managed-settings.json'), { enabledPlugins: { 'p@m': false } });
      write(files().user, { enabledPlugins: { 'p@m': true } });
      const install = join(root, 'plug');
      write(join(configDir, 'plugins', 'installed_plugins.json'), { plugins: { 'p@m': [{ installPath: install }] } });
      write(join(install, 'hooks', 'hooks.json'), { hooks: hooksOf('Stop', 'p.sh') });
      expect((await readHooks(project)).entries.filter((e) => e.source === 'plugin')).toEqual([]);
    });

    it.runIf(process.platform === 'win32')('DW_2_1 managed hooks are listed read-only', async () => {
      const managed = join(process.env.ProgramFiles!, 'ClaudeCode', 'managed-settings.json');
      write(managed, { hooks: hooksOf('Stop', 'm.sh') });
      expect((await readHooks()).entries).toMatchObject([{ source: 'managed', file: managed, readOnly: true }]);
    });
  });

  describe('effectiveDisableAllHooks', () => {
    const set = (source: 'user' | 'project' | 'local' | 'managed', rank: number, value: boolean) => ({ source, rank, value });
    const [user, userLocal, project, local, managed] = [0, 1, 2, 3, 4];

    it('is false with no source when no layer sets it', () => {
      expect(effectiveDisableAllHooks([])).toEqual({ value: false, source: null });
    });

    it('DW_1_1 managed true beats user false, whatever the order of the list', () => {
      const all = [set('managed', managed, true), set('user', user, false)];
      expect(effectiveDisableAllHooks(all)).toEqual({ value: true, source: 'managed' });
      expect(effectiveDisableAllHooks([...all].reverse())).toEqual({ value: true, source: 'managed' });
    });

    it('managed false beats a local true', () => {
      expect(effectiveDisableAllHooks([set('local', local, true), set('managed', managed, false)])).toEqual({ value: false, source: 'managed' });
    });

    it('DW_1_1 local overrides project overrides user-local overrides user', () => {
      expect(effectiveDisableAllHooks([set('user', user, true), set('user', userLocal, false)])).toEqual({ value: false, source: 'user' });
      expect(effectiveDisableAllHooks([set('user', userLocal, true), set('project', project, false)])).toEqual({ value: false, source: 'project' });
      expect(effectiveDisableAllHooks([set('project', project, false), set('local', local, true), set('user', user, false)])).toEqual({
        value: true,
        source: 'local',
      });
    });
  });

  describe('saveHooks', () => {
    const scopes = [
      ['user', () => files().user],
      ['project', () => files().project],
      ['local', () => files().local],
    ] as const;

    it.each(scopes)('DW_2_2 a hook saved to %s lands in that exact file, other keys and files survive', async (scope, file) => {
      const f = files();
      const before: Record<string, object> = {
        [f.user]: { model: 'u', permissions: { allow: ['a'] } },
        [f.project]: { model: 'p', env: { A: '1' } },
        [f.local]: { model: 'l', theme: 'dark' },
        [f.userLocal]: { x: 1 },
      };
      for (const [path, data] of Object.entries(before)) write(path, data);
      const snapshot = Object.fromEntries(Object.keys(before).map((p) => [p, readFileSync(p, 'utf-8')]));
      const hooks = hooksOf('SessionStart', 'echo hi');

      expect(await saveHooks({ scope, hooks }, project)).toEqual({ status: 'ok' });

      expect(read(file())).toEqual({ ...before[file()], hooks });
      for (const [path, text] of Object.entries(snapshot)) {
        if (path !== file()) expect(readFileSync(path, 'utf-8')).toBe(text);
      }
    });

    it.each(scopes)('creates the %s file when it does not exist yet', async (scope, file) => {
      expect(existsSync(file())).toBe(false);
      expect(await saveHooks({ scope, hooks: hooksOf('Stop', 'x') }, project)).toEqual({ status: 'ok' });
      expect(read(file())).toEqual({ hooks: hooksOf('Stop', 'x') });
    });

    it('saves hooks and disableAllHooks together, and disableAllHooks alone leaves hooks untouched', async () => {
      const hooks = hooksOf('Stop', 'x');
      write(files().user, { hooks, keep: 1 });
      expect(await saveHooks({ scope: 'user', disableAllHooks: true })).toEqual({ status: 'ok' });
      expect(read(files().user)).toEqual({ hooks, keep: 1, disableAllHooks: true });
      const next = hooksOf('Stop', 'y');
      expect(await saveHooks({ scope: 'user', hooks: next, disableAllHooks: false })).toEqual({ status: 'ok' });
      expect(read(files().user)).toEqual({ hooks: next, keep: 1, disableAllHooks: false });
    });

    it('an empty hooks object removes the hooks key', async () => {
      write(files().user, { hooks: hooksOf('Stop', 'x'), keep: 1 });
      expect(await saveHooks({ scope: 'user', hooks: {} })).toEqual({ status: 'ok' });
      expect(read(files().user)).toEqual({ keep: 1 });
    });

    it.each(['project', 'local'] as const)('a %s save with no project open is an error and writes nothing', async (scope) => {
      const res = await saveHooks({ scope, hooks: hooksOf('Stop', 'x') }, undefined);
      expect(res.status).toBe('error');
      expect(res.error).toMatch(/no project/);
      expect(existsSync(join(project, '.claude'))).toBe(false);
    });

    it.each([
      [{ scope: 'managed', hooks: {} }, /scope/],
      [{ scope: undefined, hooks: {} }, /scope/],
      [{ scope: 'user' }, /nothing to save/],
      [{ scope: 'user', disableAllHooks: 'true' }, /boolean/],
      [{ scope: 'user', hooks: 'x' }, /object/],
      [{ scope: 'user', hooks: { Stop: [{ hooks: [{}] }] } }, /type/],
    ])('rejects %j without touching the file', async (input, msg) => {
      write(files().user, { keep: 1 });
      const res = await saveHooks(input);
      expect(res.status).toBe('error');
      expect(res.error).toMatch(msg);
      expect(read(files().user)).toEqual({ keep: 1 });
    });

    it('DW_2_4 an invalid settings file is refused and left byte-identical', async () => {
      for (const [scope, file] of [['user', files().user], ['local', files().local]] as const) {
        write(file, '{ not json');
        const res = await saveHooks({ scope, hooks: hooksOf('Stop', 'x') }, project);
        expect(res.status).toBe('error');
        expect(res.error).toMatch(/refusing to overwrite/);
        expect(readFileSync(file, 'utf-8')).toBe('{ not json');
      }
    });

    it('DW_2_4 a file whose hooks key is malformed is refused and left byte-identical', async () => {
      write(files().project, { hooks: 'weird' });
      const before = readFileSync(files().project, 'utf-8');
      const res = await saveHooks({ scope: 'project', hooks: hooksOf('Stop', 'x') }, project);
      expect(res.status).toBe('error');
      expect(res.error).toMatch(/malformed/);
      expect(readFileSync(files().project, 'utf-8')).toBe(before);
      // writing only disableAllHooks does not touch the malformed key, so it is allowed
      expect((await saveHooks({ scope: 'project', disableAllHooks: true }, project)).status).toBe('ok');
      expect(read(files().project)).toEqual({ hooks: 'weird', disableAllHooks: true });
    });

    it('round trip: what readHooks lists can be saved back unchanged', async () => {
      const hooks = { Stop: [{ matcher: 'm', note: 1, hooks: [hook('a', { timeout: 3, async: true })] }], Future: [{ hooks: [hook('b')] }] };
      write(files().user, { hooks });
      const res = await readHooks();
      const rebuilt: Record<string, unknown[]> = {};
      for (const e of res.entries) (rebuilt[e.event] ??= []).push({ ...e.group, hooks: [e.raw] });
      expect(await saveHooks({ scope: 'user', hooks: rebuilt })).toEqual({ status: 'ok' });
      expect(read(files().user).hooks).toEqual(hooks);
    });
  });
});
