import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

// No network in tests: the normal (switch off) path would revalidate and claim remotely.
vi.mock('../license-revalidation', () => ({ revalidateStoredLicense: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../license-claim', () => ({ claimSponsorByInstall: vi.fn().mockResolvedValue(false) }));

import { isTestSponsorOn, setTestSponsor } from '../test-sponsor';
import { getSponsorStatus, deactivateLicense } from '../license';

let home: string;
const prevHome = process.env.CCG_HOME;
const switchFile = () => join(home, 'test-sponsor.json');
const licenseFile = () => join(home, 'license.json');

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'test-sponsor-'));
  process.env.CCG_HOME = home;
});
afterEach(async () => {
  if (prevHome === undefined) delete process.env.CCG_HOME;
  else process.env.CCG_HOME = prevHome;
  await rm(home, { recursive: true, force: true });
});

describe('test sponsor switch', () => {
  it('test_DW_1_3_missing_file_reads_as_off', async () => {
    expect(await isTestSponsorOn()).toBe(false);
  });

  it.each(['not json{', '', 'null', '[]', '{"on":"true"}', '{"on":1}', '{}'])(
    'test_DW_1_3_corrupt_content %j reads as off',
    async (content) => {
      await writeFile(switchFile(), content);
      expect(await isTestSponsorOn()).toBe(false);
    },
  );

  it('persists on and off across reads', async () => {
    await setTestSponsor(true);
    expect(await isTestSponsorOn()).toBe(true);
    await setTestSponsor(false);
    expect(await isTestSponsorOn()).toBe(false);
  });

  it('creates the home folder when missing', async () => {
    await rm(home, { recursive: true, force: true });
    await setTestSponsor(true);
    expect(await isTestSponsorOn()).toBe(true);
  });

  it('test_DW_1_2_real_license_file_byte_identical_after_toggling', async () => {
    const bytes = Buffer.from('{"licenseKey":"K-1","status":"active","tier":"pro"}\r\né', 'utf-8');
    await writeFile(licenseFile(), bytes);
    await setTestSponsor(true);
    await getSponsorStatus();
    await setTestSponsor(false);
    await getSponsorStatus();
    expect(Buffer.compare(await readFile(licenseFile()), bytes)).toBe(0);
  });

  it('never creates a license file when there was none', async () => {
    await setTestSponsor(true);
    await getSponsorStatus();
    await setTestSponsor(false);
    await expect(readFile(licenseFile())).rejects.toThrow();
  });
});

describe('getSponsorStatus with the switch', () => {
  it('test_DW_1_1_on_reports_sponsor_with_test_tier', async () => {
    await setTestSponsor(true);
    expect(await getSponsorStatus()).toMatchObject({ isSponsor: true, tier: 'test' });
  });

  it('test_DW_1_1_off_restores_previous_status', async () => {
    const before = await getSponsorStatus();
    expect(before.isSponsor).toBe(false);
    await setTestSponsor(true);
    await setTestSponsor(false);
    expect(await getSponsorStatus()).toEqual(before);
  });

  it('on while the real license is deactivated still reports a sponsor', async () => {
    await deactivateLicense();
    expect((await getSponsorStatus()).isSponsor).toBe(false);
    await setTestSponsor(true);
    expect((await getSponsorStatus()).isSponsor).toBe(true);
  });

  it('off with a stored active license falls through to the real license', async () => {
    await writeFile(licenseFile(), JSON.stringify({ licenseKey: 'K-1', status: 'active', tier: 'pro' }));
    await setTestSponsor(false);
    expect(await getSponsorStatus()).toMatchObject({ isSponsor: true, licenseKey: 'K-1', tier: 'pro' });
  });
});
