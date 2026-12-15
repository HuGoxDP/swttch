import { readFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { ccgHomeDir } from '../../config/ccg-home';
import { atomicWriteFile } from './atomic-json';

// Local-only test switch: turns the sponsor features on without a key. Kept in
// its own file next to license.json so it never touches a real license and
// survives restarts.
const testSponsorFile = (): string => join(ccgHomeDir(), 'test-sponsor.json');

export async function isTestSponsorOn(): Promise<boolean> {
  try {
    const parsed = JSON.parse(await readFile(testSponsorFile(), 'utf-8')) as { on?: unknown };
    return parsed.on === true;
  } catch {
    return false;
  }
}

export async function setTestSponsor(on: boolean): Promise<void> {
  await mkdir(ccgHomeDir(), { recursive: true });
  await atomicWriteFile(testSponsorFile(), JSON.stringify({ on }, null, 2) + '\n');
}
