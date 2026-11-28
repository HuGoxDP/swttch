import { EventEmitter } from 'events';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A per-spawn win32 `--mcp-config` JSON carries the session id. If the CLI never starts, no
// `exit` follows, so the file must still go away. These tests drive the real ensureClaudeProcess
// and look only at the filesystem: is the file there after the failed spawn, or not?

const { spawnAuthedMock, applyConfigDirMock } = vi.hoisted(() => ({
  spawnAuthedMock: vi.fn(),
  applyConfigDirMock: vi.fn(async () => undefined),
}));

// Keep every other import real; stub only calls that would start a CLI or read the developer's
// own settings. Both failure paths below stop before a process is registered or an update runs.
vi.mock('../claude', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../claude')>();
  return {
    ...actual,
    Claude: class extends actual.Claude {
      static async applyConfigDir(_workingDir?: string) {
        return applyConfigDirMock();
      }
      static async spawnAuthed(...args: Parameters<typeof actual.Claude.spawnAuthed>) {
        return spawnAuthedMock(...args);
      }
    },
  };
});

vi.mock('../features/cli-flag-support', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/cli-flag-support')>();
  return { ...actual, cliTakesEffortFlag: async () => false };
});

vi.mock('../features/claude-settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/claude-settings')>();
  return { ...actual, readMergedClaudeSettings: async () => ({ settings: {} }) };
});

vi.mock('../features/settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/settings')>();
  return { ...actual, readSettingsFile: async () => ({}) };
});

vi.mock('../cli-registry', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../cli-registry')>();
  return { ...actual, findLiveCliForSession: () => null };
});

import { ensureClaudeProcess } from '../claude-process';
import { ConnectionManager } from '../../ws/connection-manager';
import type { Bridge } from '../../bridge/bridge-interface';

let home: string;
let workingDir: string;
const previousHome = process.env.CCG_HOME;
const previousMcpBin = process.env.SWTTCH_SESSION_MCP_BIN;

function mcpConfigFiles(): string[] {
  const dir = join(home, 'mcp-config');
  return existsSync(dir) ? readdirSync(dir) : [];
}

async function expectConfigGone(): Promise<void> {
  await vi.waitFor(() => expect(mcpConfigFiles()).toEqual([]));
}

function freshConnections(): ConnectionManager {
  const connections = new ConnectionManager(true);
  vi.spyOn(connections, 'broadcastToSession').mockImplementation(() => {});
  return connections;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'ccg-mcp-cleanup-'));
  workingDir = mkdtempSync(join(tmpdir(), 'ccg-mcp-workdir-'));
  process.env.CCG_HOME = home;
  process.env.SWTTCH_SESSION_MCP_BIN = join(home, 'session-mcp', 'cli.js');
  spawnAuthedMock.mockReset();
  applyConfigDirMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  if (previousHome === undefined) delete process.env.CCG_HOME;
  else process.env.CCG_HOME = previousHome;
  if (previousMcpBin === undefined) delete process.env.SWTTCH_SESSION_MCP_BIN;
  else process.env.SWTTCH_SESSION_MCP_BIN = previousMcpBin;
  rmSync(home, { recursive: true, force: true });
  rmSync(workingDir, { recursive: true, force: true });
});

describe('win32 per-spawn MCP config cleanup on failed spawns', () => {
  it('deletes the file when the child emits error and never exit', async () => {
    const child = new EventEmitter() as EventEmitter & { pid: number };
    child.pid = 4242;
    spawnAuthedMock.mockImplementation(async () => child);
    const spawned = ensureClaudeProcess(
      freshConnections(), 'conn', workingDir, 'sess-error', undefined, {} as Bridge,
    );

    await vi.waitFor(() => expect(child.listenerCount('error')).toBeGreaterThan(0));
    expect(mcpConfigFiles()).toHaveLength(1);

    child.emit('error', new Error('spawn claude ENOENT'));
    await expect(spawned).rejects.toThrow('spawn claude ENOENT');
    await expectConfigGone();
  });

  it('deletes the file when spawnAuthed throws before a child is attached', async () => {
    spawnAuthedMock.mockRejectedValue(new Error('applyConfigDir exploded'));

    await expect(ensureClaudeProcess(
      freshConnections(), 'conn', workingDir, 'sess-throw', undefined, {} as Bridge,
    )).rejects.toThrow('applyConfigDir exploded');

    expect(mcpConfigFiles()).toHaveLength(1); // the config really was written
    await expectConfigGone();
  });

  it('also deletes on exit/close, and repeated end events are harmless', async () => {
    const child = new EventEmitter() as EventEmitter & { pid: number };
    child.pid = 4243;
    spawnAuthedMock.mockImplementation(async () => child);
    const spawned = ensureClaudeProcess(
      freshConnections(), 'conn', workingDir, 'sess-events', undefined, {} as Bridge,
    );

    await vi.waitFor(() => expect(child.listenerCount('exit')).toBeGreaterThan(0));
    expect(mcpConfigFiles()).toHaveLength(1);

    child.emit('exit', 1);
    await expectConfigGone();
    expect(() => {
      child.emit('close');
      child.emit('error', new Error('late error after exit'));
    }).not.toThrow();
    await expect(spawned).rejects.toThrow('late error after exit');
  });
});
