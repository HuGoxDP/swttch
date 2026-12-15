import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { saveHooks } from '../hooks';

/**
 * DW-2.3: a hook saved through the SAVE_HOOKS code path fires in a new `claude -p` session.
 *
 * It needs the real CLI, a login and network, so it only runs when CLAUDE_HOOKS_IT=1 and is skipped otherwise
 * (never faked). Run it with:  CLAUDE_HOOKS_IT=1 bash ./scripts/build.sh be-test src/core/features/__tests__/hooks.integration.test.ts
 */
const enabled = process.env.CLAUDE_HOOKS_IT === '1';

describe.skipIf(!enabled)('hooks integration (real claude -p; set CLAUDE_HOOKS_IT=1)', () => {
  let root: string;
  const savedCfg = process.env.CLAUDE_CONFIG_DIR;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'hooks-it-'));
    mkdirSync(join(root, 'proj'), { recursive: true });
    // Settings are written by the code under test into the project; the user config dir stays the real one for auth.
    delete process.env.CLAUDE_CONFIG_DIR;
  });

  afterEach(() => {
    if (savedCfg !== undefined) process.env.CLAUDE_CONFIG_DIR = savedCfg;
    rmSync(root, { recursive: true, force: true });
  });

  it('DW_2_3 a SessionStart hook saved to .claude/settings.local.json runs in a new session', async () => {
    const project = join(root, 'proj');
    const marker = join(root, 'marker.txt').replace(/\\/g, '/');
    const script = join(root, 'mark.js');
    writeFileSync(script, `require('fs').writeFileSync(process.argv[2], 'fired');`);
    const command = `node "${script.replace(/\\/g, '/')}" "${marker}"`;

    const saved = await saveHooks(
      { scope: 'local', hooks: { SessionStart: [{ hooks: [{ type: 'command', command }] }] } },
      project,
    );
    expect(saved).toEqual({ status: 'ok' });

    spawnSync('claude', ['-p', 'reply with the single word ok', '--model', 'haiku'], {
      cwd: project,
      encoding: 'utf-8',
      timeout: 120_000,
      shell: process.platform === 'win32',
    });
    expect(existsSync(marker)).toBe(true);
  }, 150_000);
});
