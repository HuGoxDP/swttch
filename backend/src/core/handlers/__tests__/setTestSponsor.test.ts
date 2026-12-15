import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MessageType } from '../../../shared';

const { mockSet, mockIsOn } = vi.hoisted(() => ({ mockSet: vi.fn(), mockIsOn: vi.fn() }));
vi.mock('../../features/test-sponsor', () => ({ setTestSponsor: mockSet, isTestSponsorOn: mockIsOn }));

import { setTestSponsorHandler } from '../setTestSponsor';

const sendTo = vi.fn();
const connections = { sendTo } as unknown as Parameters<typeof setTestSponsorHandler>[2];
const bridge = {} as unknown as Parameters<typeof setTestSponsorHandler>[3];
const msg = (payload?: unknown) =>
  ({ type: MessageType.SET_TEST_SPONSOR, requestId: 'r1', payload }) as Parameters<typeof setTestSponsorHandler>[1];

beforeEach(() => {
  sendTo.mockReset();
  mockSet.mockReset().mockResolvedValue(undefined);
  mockIsOn.mockReset().mockResolvedValue(true);
});

describe('setTestSponsorHandler', () => {
  it.each([true, false])('stores %s and ACKs ok with the request id', async (on) => {
    mockIsOn.mockResolvedValue(on);
    await setTestSponsorHandler('c1', msg({ on }), connections, bridge);
    expect(mockSet).toHaveBeenCalledWith(on);
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, { requestId: 'r1', status: 'ok', testSponsor: on });
  });

  it.each([undefined, {}, { on: 'true' }, { on: 1 }, null])('rejects payload %j without writing', async (p) => {
    await setTestSponsorHandler('c1', msg(p), connections, bridge);
    expect(mockSet).not.toHaveBeenCalled();
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, expect.objectContaining({ requestId: 'r1', status: 'error' }));
  });

  it('ACKs error when the write fails', async () => {
    mockSet.mockRejectedValue(new Error('disk full'));
    await setTestSponsorHandler('c1', msg({ on: true }), connections, bridge);
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, { requestId: 'r1', status: 'error', error: 'disk full' });
  });
});
