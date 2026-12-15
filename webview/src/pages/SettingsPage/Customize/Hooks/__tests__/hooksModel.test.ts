import { describe, it, expect } from 'vitest';
import type { HookEntry } from '@/shared';
import {
  EMPTY_DRAFT,
  buildHooksObject,
  draftOf,
  draftProblem,
  groupByEvent,
  hookKey,
  hooksAfterAdd,
  hooksAfterDelete,
  hooksAfterEdit,
  isFormEditable,
  scriptPathOf,
} from '../hooksModel';

const entry = (over: Partial<HookEntry> & { raw?: Record<string, unknown> }): HookEntry => {
  const raw = over.raw ?? { type: 'command', command: 'x' };
  return {
    event: 'Stop',
    type: raw.type as string,
    command: raw.command as string | undefined,
    source: 'user',
    file: '/u/settings.json',
    readOnly: false,
    inSaveFile: true,
    group: over.matcher ? { matcher: over.matcher } : {},
    ...over,
    raw,
  };
};

describe('groupByEvent', () => {
  it('orders known events by the CLI order, then unknown ones, keeping file order inside an event', () => {
    const a = entry({ event: 'Zeta' });
    const b = entry({ event: 'SessionStart' });
    const c = entry({ event: 'PreToolUse' });
    const d = entry({ event: 'SessionStart', raw: { type: 'command', command: 'second' } });
    const groups = groupByEvent([a, b, c, d]);
    expect(groups.map((g) => g.event)).toEqual(['PreToolUse', 'SessionStart', 'Zeta']);
    expect(groups[1].entries).toEqual([b, d]);
  });

  it('returns nothing for no entries', () => {
    expect(groupByEvent([])).toEqual([]);
  });
});

describe('buildHooksObject', () => {
  it('keeps only the scope, joins hooks of equal groups and preserves group extras and raw hooks', () => {
    const raw1 = { type: 'command', command: 'a', async: true };
    const raw2 = { type: 'command', command: 'b' };
    const e = [
      entry({ raw: raw1, matcher: 'Bash', group: { matcher: 'Bash', note: 1 } }),
      entry({ raw: raw2, matcher: 'Bash', group: { matcher: 'Bash', note: 1 } }),
      entry({ raw: { type: 'command', command: 'c' }, group: {} }),
      entry({ source: 'project', raw: { type: 'command', command: 'other scope' } }),
    ];
    expect(buildHooksObject(e, 'user')).toEqual({
      Stop: [
        { matcher: 'Bash', note: 1, hooks: [raw1, raw2] },
        { hooks: [{ type: 'command', command: 'c' }] },
      ],
    });
  });

  it('DW_2_2 never copies a read-only hook from another file of the same source into the target file', () => {
    const fromLocal = entry({ source: 'user', file: '/u/settings.local.json', readOnly: true, inSaveFile: false, raw: { type: 'command', command: 'only in local' } });
    const mine = entry({ raw: { type: 'command', command: 'mine' } });
    expect(buildHooksObject([fromLocal, mine], 'user')).toEqual({ Stop: [{ hooks: [mine.raw] }] });
    expect(hooksAfterAdd([fromLocal, mine], { ...EMPTY_DRAFT, event: 'Stop', command: 'new' })).toEqual({
      Stop: [{ hooks: [mine.raw, { type: 'command', command: 'new' }] }],
    });
    expect(hooksAfterDelete([fromLocal, mine], mine)).toEqual({});
  });

  it('keeps an unknown-event hook of the target file, though it is read-only', () => {
    const unknown = entry({ event: 'FutureEvent', readOnly: true, inSaveFile: true });
    expect(buildHooksObject([unknown], 'user')).toEqual({ FutureEvent: [{ hooks: [unknown.raw] }] });
  });

  it('is empty when the scope has no entries', () => {
    expect(buildHooksObject([entry({ source: 'plugin' })], 'user')).toEqual({});
  });
});

describe('add / edit / delete', () => {
  const existing = entry({ raw: { type: 'command', command: 'old', timeout: 9, statusMessage: 's' }, matcher: 'Bash', group: { matcher: 'Bash' } });
  const draft = { ...EMPTY_DRAFT, event: 'Stop', matcher: 'Bash', command: ' new ', scope: 'user' as const };

  it('add puts the new hook in the matching group of the scope, trimmed', () => {
    expect(hooksAfterAdd([existing], draft)).toEqual({
      Stop: [{ matcher: 'Bash', hooks: [existing.raw, { type: 'command', command: 'new' }] }],
    });
  });

  it('add without matcher makes a group without a matcher key, and sets timeout only when positive', () => {
    const out = hooksAfterAdd([], { ...draft, matcher: '', timeout: '12' });
    expect(out).toEqual({ Stop: [{ hooks: [{ type: 'command', command: 'new', timeout: 12 }] }] });
  });

  it('add of a prompt hook stores the prompt and no command', () => {
    const out = hooksAfterAdd([], { ...draft, matcher: '', type: 'prompt', prompt: 'is it safe?' });
    expect(out).toEqual({ Stop: [{ hooks: [{ type: 'prompt', prompt: 'is it safe?' }] }] });
  });

  it('edit replaces one hook, keeping unknown fields of the hook and group, and dropping a cleared timeout', () => {
    const withExtra = { ...existing, group: { matcher: 'Bash', note: 2 } };
    const out = hooksAfterEdit([withExtra], withExtra, { ...draft, matcher: 'Edit', timeout: '' });
    expect(out).toEqual({ Stop: [{ matcher: 'Edit', note: 2, hooks: [{ type: 'command', command: 'new', statusMessage: 's' }] }] });
  });

  it('edit leaves other entries untouched and in place', () => {
    const other = entry({ raw: { type: 'command', command: 'other' } });
    const out = hooksAfterEdit([other, existing], existing, { ...draft, matcher: '' });
    expect(out!.Stop).toEqual([{ hooks: [other.raw, { type: 'command', command: 'new', statusMessage: 's' }] }]);
  });

  it('edit can switch a command hook to a prompt hook', () => {
    const out = hooksAfterEdit([existing], existing, { ...draft, type: 'prompt', prompt: 'p' });
    expect(out!.Stop[0]).toMatchObject({ hooks: [{ type: 'prompt', prompt: 'p', statusMessage: 's' }] });
    expect((out!.Stop[0] as { hooks: Array<Record<string, unknown>> }).hooks[0]).not.toHaveProperty('command');
  });

  it('delete removes one hook and the event when it was the last', () => {
    expect(hooksAfterDelete([existing], existing)).toEqual({});
    const other = entry({ raw: { type: 'command', command: 'other' } });
    expect(hooksAfterDelete([existing, other], existing)).toEqual({ Stop: [{ hooks: [other.raw] }] });
  });

  it('DW_2_4 edit and delete still apply after a refetch: fresh objects with the same file, event and raw match', () => {
    const other = entry({ raw: { type: 'command', command: 'other' } });
    const refetched = [structuredClone(other), structuredClone(existing)];
    expect(hooksAfterDelete(refetched, existing)).toEqual({ Stop: [{ hooks: [other.raw] }] });
    expect(hooksAfterEdit(refetched, existing, { ...draft, matcher: 'Bash' })!.Stop).toHaveLength(2);
  });

  it('DW_2_4 edit and delete return null when no entry matches, so nothing can be written', () => {
    const gone = entry({ raw: { type: 'command', command: 'removed meanwhile' } });
    expect(hooksAfterDelete([existing], gone)).toBeNull();
    expect(hooksAfterEdit([existing], gone, draft)).toBeNull();
    expect(hooksAfterDelete([], existing)).toBeNull();
    // same raw in another file or event is another hook
    expect(hooksAfterDelete([entry({ file: '/other.json', raw: existing.raw })], existing)).toBeNull();
    expect(hooksAfterDelete([entry({ event: 'Start', raw: existing.raw })], existing)).toBeNull();
  });

  it('an exact duplicate is removed once, not both', () => {
    const twin = structuredClone(existing);
    expect(hooksAfterDelete([existing, twin], existing)).toEqual({ Stop: [{ matcher: 'Bash', hooks: [existing.raw] }] });
  });

  it('hookKey differs by matcher group, file, event and raw', () => {
    const a = entry({ raw: { type: 'command', command: 'x' } });
    expect(hookKey(a)).toBe(hookKey(structuredClone(a)));
    for (const other of [entry({ file: '/f' }), entry({ event: 'Stop2' }), entry({ matcher: 'Bash' }), entry({ raw: { type: 'command', command: 'y' } })]) {
      expect(hookKey(other)).not.toBe(hookKey(a));
    }
  });

  it('delete keeps other-scope entries out of the result', () => {
    const proj = entry({ source: 'project' });
    expect(hooksAfterDelete([existing, proj], existing)).toEqual({});
  });
});

describe('draftOf / draftProblem / isFormEditable', () => {
  it('draftOf mirrors an entry', () => {
    expect(draftOf(entry({ matcher: 'm', raw: { type: 'command', command: 'c', timeout: 4 }, timeout: 4 }))).toEqual({
      scope: 'user', event: 'Stop', matcher: 'm', type: 'command', command: 'c', prompt: '', timeout: '4',
    });
    expect(draftOf(entry({ raw: { type: 'prompt', prompt: 'p' }, prompt: 'p' }))).toMatchObject({ type: 'prompt', prompt: 'p', timeout: '' });
  });

  it.each([
    [{ event: ' ' }, 'event'],
    [{ command: '  ' }, 'command'],
    [{ type: 'prompt' as const, prompt: '' }, 'prompt'],
    [{ command: 'x', timeout: '-1' }, 'timeout'],
    [{ command: 'x', timeout: 'abc' }, 'timeout'],
    [{ command: 'x', timeout: '0' }, 'timeout'],
    [{ command: 'x', timeout: '5' }, null],
    [{ command: 'x', timeout: '' }, null],
    [{ type: 'prompt' as const, prompt: 'p' }, null],
  ])('draftProblem %j -> %s', (over, expected) => {
    expect(draftProblem({ ...EMPTY_DRAFT, ...over })).toBe(expected);
  });

  it('only command and prompt hooks open the form', () => {
    expect(isFormEditable(entry({ raw: { type: 'command' } }))).toBe(true);
    expect(isFormEditable(entry({ raw: { type: 'prompt' } }))).toBe(true);
    expect(isFormEditable(entry({ raw: { type: 'http' } }))).toBe(false);
  });
});

describe('scriptPathOf', () => {
  it.each([
    ['/usr/local/bin/hook.sh', '/usr/local/bin/hook.sh'],
    ['/opt/h.sh --flag value', '/opt/h.sh'],
    ['"C:\\Users\\me\\hook.ps1" arg', 'C:\\Users\\me\\hook.ps1'],
    ["'/path with space/h.sh' x", '/path with space/h.sh'],
    ['C:/tools/h.cmd', 'C:/tools/h.cmd'],
    ['\\\\server\\share\\h.bat', '\\\\server\\share\\h.bat'],
  ])('%s is openable', (command, expected) => {
    expect(scriptPathOf(command)).toBe(expected);
  });

  it.each([
    ['echo hi'],
    ['node script.js'],
    ['./relative.sh'],
    ['$HOME/h.sh'],
    ['"${CLAUDE_PLUGIN_ROOT}/h.sh" go'],
    ['/bin/sh|cat'],
    ['/a/b;rm -rf x'],
    ['//double'],
    ['   '],
    [''],
    [undefined],
  ])('%s is not a path', (command) => {
    expect(scriptPathOf(command as string | undefined)).toBeNull();
  });
});
