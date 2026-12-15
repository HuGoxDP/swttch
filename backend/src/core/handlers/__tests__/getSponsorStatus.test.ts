import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MessageType } from '../../../shared';

const { mockStatus, mockIsOn } = vi.hoisted(() => ({ mockStatus: vi.fn(), mockIsOn: vi.fn() }));
vi.mock('../../features/license', () => ({ getSponsorStatus: mockStatus }));
vi.mock('../../features/test-sponsor', () => ({ isTestSponsorOn: mockIsOn }));

import { getSponsorStatusHandler } from '../getSponsorStatus';

const sendTo = vi.fn();
const connections = { sendTo } as unknown as Parameters<typeof getSponsorStatusHandler>[2];
const bridge = {} as unknown as Parameters<typeof getSponsorStatusHandler>[3];
const message = { type: MessageType.GET_SPONSOR_STATUS, requestId: 'r1' } as Parameters<
  typeof getSponsorStatusHandler
>[1];

beforeEach(() => {
  sendTo.mockReset();
  mockStatus.mockReset();
  mockIsOn.mockReset();
});

describe('getSponsorStatusHandler', () => {
  it('test_DW_1_1_reports_sponsor_and_testSponsor true while the switch is on', async () => {
    mockStatus.mockResolvedValue({ isSponsor: true, status: 'active', tier: 'test' });
    mockIsOn.mockResolvedValue(true);
    await getSponsorStatusHandler('c1', message, connections, bridge);
    expect(sendTo).toHaveBeenCalledWith(
      'c1',
      MessageType.ACK,
      expect.objectContaining({ requestId: 'r1', status: 'ok', isSponsor: true, tier: 'test', testSponsor: true }),
    );
  });

  it('reports testSponsor false and the real status when the switch is off', async () => {
    mockStatus.mockResolvedValue({ isSponsor: false });
    mockIsOn.mockResolvedValue(false);
    await getSponsorStatusHandler('c1', message, connections, bridge);
    expect(sendTo).toHaveBeenCalledWith(
      'c1',
      MessageType.ACK,
      expect.objectContaining({ status: 'ok', isSponsor: false, testSponsor: false }),
    );
  });
});
