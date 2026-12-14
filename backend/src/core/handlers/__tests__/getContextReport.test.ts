import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { homedir, tmpdir } from 'node:os';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../claude', () => ({
  Claude: { spawnAuthed: vi.fn(), killTree: vi.fn() },
}));

import { Claude } from '../../claude';
import { getContextReport, getContextReportHandler, resetContextReportCache } from '../getContextReport';
import { MessageType } from '../../../shared';
import type { ConnectionManager } from '../../../ws/connection-manager';
import type { Bridge } from '../../../bridge/bridge-interface';
import type { IPCMessage } from '../../types';

const spawn = vi.mocked(Claude.spawnAuthed);

interface FakeProc extends EventEmitter { stdout: EventEmitter; stderr: EventEmitter }
function fakeProc(): FakeProc {
  const p = new EventEmitter() as FakeProc;
  p.stdout = new EventEmitter();
  p.stderr = new EventEmitter();
  return p;
}
/** Queue a spawn that finishes shortly after with the given output. */
function finishWith(stdout: string, code = 0, stderr = ''): void {
  const p = fakeProc();
  setTimeout(() => {
    if (stdout) p.stdout.emit('data', Buffer.from(stdout));
    if (stderr) p.stderr.emit('data', Buffer.from(stderr));
    p.emit('close', code);
  }, 5);
  spawn.mockResolvedValueOnce(p as never);
}

const dir = mkdtempSync(join(tmpdir(), 'ctxrep-'));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  resetContextReportCache();
});

describe('getContextReport', () => {
  it('DW_1_2 runs the official command via argv in the dir and returns stdout byte-for-byte', async () => {
    const out = '## Context Usage\r\n  trailing \n\n';
    finishWith(out);
    const r = await getContextReport(dir, false);
    expect(r).toMatchObject({ raw: out });
    expect(spawn).toHaveBeenCalledWith(
      ['-p', '/context', '--no-session-persistence'],
      expect.any(String),
      expect.objectContaining({ cwd: expect.any(String) }),
    );
    expect(spawn.mock.calls[0][2]).not.toHaveProperty('shell');
  });

  it('DW_1_2 uses the home directory when workingDir is absent', async () => {
    finishWith('x');
    await getContextReport(undefined, false);
    expect(spawn.mock.calls[0][1]).toBe(homedir());
  });

  it('keeps multi-byte characters split across chunks intact', async () => {
    const p = fakeProc();
    spawn.mockResolvedValueOnce(p as never);
    const buf = Buffer.from('héllo');
    setTimeout(() => {
      p.stdout.emit('data', buf.subarray(0, 2));
      p.stdout.emit('data', buf.subarray(2));
      p.emit('close', 0);
    }, 5);
    expect(await getContextReport(dir, false)).toMatchObject({ raw: 'héllo' });
  });

  it('DW_1_3 rejects a missing directory without spawning', async () => {
    expect(await getContextReport(join(dir, 'nope'), false)).toHaveProperty('error');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('DW_1_3 rejects a file path and a non-string without spawning', async () => {
    const file = join(dir, 'f.txt');
    writeFileSync(file, 'x');
    expect(await getContextReport(file, false)).toHaveProperty('error');
    expect(await getContextReport(42, false)).toHaveProperty('error');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('DW_1_4 concurrent requests share one spawn, repeat is cached, refresh spawns again', async () => {
    finishWith('one');
    const [a, b] = await Promise.all([getContextReport(dir, false), getContextReport(dir, false)]);
    expect(a).toEqual(b);
    expect(spawn).toHaveBeenCalledTimes(1);

    expect(await getContextReport(dir, false)).toMatchObject({ raw: 'one' });
    expect(spawn).toHaveBeenCalledTimes(1);

    finishWith('two');
    expect(await getContextReport(dir, true)).toMatchObject({ raw: 'two' });
    expect(spawn).toHaveBeenCalledTimes(2);
  });

  it('does not cache failures', async () => {
    finishWith('', 1, 'boom');
    await getContextReport(dir, false);
    finishWith('ok');
    expect(await getContextReport(dir, false)).toMatchObject({ raw: 'ok' });
  });

  it('DW_1_5 non-zero exit returns the CLI text (stderr, else stdout)', async () => {
    finishWith('', 1, "There's an issue with the selected model (default)");
    expect(await getContextReport(dir, false)).toEqual({ error: "There's an issue with the selected model (default)" });
    finishWith('model problem on stdout', 1);
    expect(await getContextReport(dir, true)).toMatchObject({ error: 'model problem on stdout', raw: 'model problem on stdout' });
  });

  it('DW_1_5 empty output is an error', async () => {
    finishWith('  \n', 0);
    expect(await getContextReport(dir, false)).toHaveProperty('error');
  });

  it('DW_1_5 spawn rejection and process error event are errors', async () => {
    spawn.mockRejectedValueOnce(new Error('ENOENT claude'));
    expect(await getContextReport(dir, false)).toEqual({ error: 'ENOENT claude' });
    const p = fakeProc();
    spawn.mockResolvedValueOnce(p as never);
    setTimeout(() => p.emit('error', new Error('spawn failed')), 5);
    expect(await getContextReport(dir, false)).toEqual({ error: 'spawn failed' });
  });

  it('DW_1_5 timeout kills the process tree and returns an error', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const p = fakeProc();
    spawn.mockResolvedValueOnce(p as never);
    const pending = getContextReport(dir, false);
    await vi.waitFor(() => expect(spawn).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await pending).toEqual({ error: 'claude /context timed out' });
    expect(Claude.killTree).toHaveBeenCalledWith(p);
  });
});

describe('getContextReportHandler', () => {
  const msg = (payload: unknown) =>
    ({ type: MessageType.GET_CONTEXT_REPORT, requestId: 'r1', payload }) as unknown as IPCMessage;
  const conns = (sendTo: unknown) => ({ sendTo }) as unknown as ConnectionManager;

  it('acks ok with raw and fetchedAt', async () => {
    finishWith('report');
    const sendTo = vi.fn();
    await getContextReportHandler('c1', msg({ workingDir: dir }), conns(sendTo), {} as Bridge);
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, expect.objectContaining({
      requestId: 'r1', status: 'ok', raw: 'report', fetchedAt: expect.any(Number),
    }));
  });

  it('DW_1_5 never throws, even with no payload or a bad dir', async () => {
    const sendTo = vi.fn();
    await expect(getContextReportHandler('c1', msg(undefined), conns(sendTo), {} as Bridge)).resolves.toBeUndefined();
    await getContextReportHandler('c1', msg({ workingDir: join(dir, 'nope') }), conns(sendTo), {} as Bridge);
    expect(sendTo).toHaveBeenLastCalledWith('c1', MessageType.ACK, expect.objectContaining({ status: 'error', error: expect.any(String) }));
  });

  it('DW_1_1 enum is declared once and identically in both mirrors', () => {
    const lines = (p: string) =>
      readFileSync(join(__dirname, p), 'utf8').split(/\r?\n/).filter((l) => l.includes('GET_CONTEXT_REPORT'));
    const be = lines('../../../shared/message-type.ts');
    expect(be).toHaveLength(1);
    expect(lines('../../../../../webview/src/shared/message-type.ts')).toEqual(be);
  });
});
