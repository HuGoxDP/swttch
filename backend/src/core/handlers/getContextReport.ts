import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import type { ConnectionManager } from '../../ws/connection-manager';
import type { Bridge } from '../../bridge/bridge-interface';
import type { IPCMessage } from '../types';
import { Claude } from '../claude';
import { MessageType } from '../../shared';

// `/context` starts every configured MCP server (#363), so it is slow and heavy: a long
// timeout, a cache, and de-duplication of concurrent requests for one directory.
const REPORT_TIMEOUT_MS = 60_000;
const CACHE_TTL_MS = 60_000;

export type ContextReportResult =
  | { raw: string; fetchedAt: number }
  | { error: string; raw?: string };

const cache = new Map<string, { raw: string; fetchedAt: number }>();
const inFlight = new Map<string, Promise<ContextReportResult>>();

export function resetContextReportCache(): void {
  cache.clear();
  inFlight.clear();
}

const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Resolve the webview-supplied directory (home if absent); undefined when it is not an existing directory. */
async function validateWorkingDir(input: unknown): Promise<string | undefined> {
  if (input === undefined || input === null || input === '') return homedir();
  if (typeof input !== 'string' || input.includes('\0')) return undefined;
  try {
    const dir = resolve(input);
    return (await stat(dir)).isDirectory() ? dir : undefined;
  } catch {
    return undefined;
  }
}

/** Run `claude -p "/context" --no-session-persistence` in [dir]; stdout is returned unedited. */
async function runContextReport(dir: string): Promise<ContextReportResult> {
  try {
    const proc = await Claude.spawnAuthed(['-p', '/context', '--no-session-persistence'], dir, {
      cwd: dir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { TERM: 'dumb', CI: 'true', CLAUDECODE: undefined },
    });
    return await new Promise<ContextReportResult>((resolvePromise) => {
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      let settled = false;
      let timer: NodeJS.Timeout | undefined;
      const settle = (r: ContextReportResult): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolvePromise(r);
      };
      proc.stdout?.on('data', (d: Buffer) => out.push(Buffer.from(d)));
      proc.stderr?.on('data', (d: Buffer) => err.push(Buffer.from(d)));
      proc.on('error', (e) => settle({ error: errText(e) }));
      proc.on('close', (code) => {
        const raw = Buffer.concat(out).toString('utf8');
        const stderr = Buffer.concat(err).toString('utf8').trim();
        const cliText = stderr || raw.trim();
        if (code !== 0) {
          settle({ error: cliText || `claude /context exited with code ${code}`, ...(raw ? { raw } : {}) });
        } else if (!raw.trim()) {
          settle({ error: stderr || 'claude /context returned no output' });
        } else {
          settle({ raw, fetchedAt: Date.now() });
        }
      });
      timer = setTimeout(() => {
        // killTree: on Windows the real claude is a grandchild of the shell spawn.
        try { Claude.killTree(proc); } catch { /* process already gone */ }
        settle({ error: 'claude /context timed out' });
      }, REPORT_TIMEOUT_MS);
    });
  } catch (e) {
    return { error: errText(e) };
  }
}

export async function getContextReport(workingDirInput: unknown, refresh: boolean): Promise<ContextReportResult> {
  const dir = await validateWorkingDir(workingDirInput);
  if (!dir) return { error: `Working directory does not exist or is not a directory: ${String(workingDirInput)}` };

  const hit = cache.get(dir);
  if (!refresh && hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS) return hit;

  const pending = inFlight.get(dir);
  if (pending) return pending;

  const run = runContextReport(dir).then((r) => {
    if ('raw' in r && !('error' in r)) cache.set(dir, { raw: r.raw, fetchedAt: r.fetchedAt });
    return r;
  }).finally(() => inFlight.delete(dir));
  inFlight.set(dir, run);
  return run;
}

export async function getContextReportHandler(
  connectionId: string,
  message: IPCMessage,
  connections: ConnectionManager,
  _bridge: Bridge,
): Promise<void> {
  const payload = (message.payload ?? {}) as { workingDir?: unknown; refresh?: unknown };
  let result: ContextReportResult;
  try {
    result = await getContextReport(payload.workingDir, payload.refresh === true);
  } catch (e) {
    result = { error: errText(e) };
  }
  connections.sendTo(connectionId, MessageType.ACK, {
    requestId: message.requestId,
    status: 'error' in result ? 'error' : 'ok',
    ...result,
  });
}
