import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MessageType } from '../../../shared';

const { mockRead, mockSave } = vi.hoisted(() => ({ mockRead: vi.fn(), mockSave: vi.fn() }));
vi.mock('../../features/hooks', () => ({ readHooks: mockRead, saveHooks: mockSave }));

import { getHooksHandler } from '../getHooks';
import { saveHooksHandler } from '../saveHooks';

const sendTo = vi.fn();
const connections = { sendTo } as unknown as Parameters<typeof getHooksHandler>[2];
const bridge = {} as unknown as Parameters<typeof getHooksHandler>[3];
const msg = (type: MessageType, payload?: unknown) => ({ type, requestId: 'r1', payload }) as Parameters<typeof getHooksHandler>[1];

beforeEach(() => {
  sendTo.mockReset();
  mockRead.mockReset();
  mockSave.mockReset();
});

describe('getHooksHandler', () => {
  it('ACKs the entries with the request id and passes workingDir', async () => {
    const result = { entries: [], disableAllHooks: true, unreadable: [] };
    mockRead.mockResolvedValue(result);
    await getHooksHandler('c1', msg(MessageType.GET_HOOKS, { workingDir: '/p' }), connections, bridge);
    expect(mockRead).toHaveBeenCalledWith('/p');
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, { requestId: 'r1', status: 'ok', ...result });
  });

  it('works without a payload', async () => {
    mockRead.mockResolvedValue({ entries: [], disableAllHooks: false, unreadable: [] });
    await getHooksHandler('c1', msg(MessageType.GET_HOOKS), connections, bridge);
    expect(mockRead).toHaveBeenCalledWith(undefined);
  });

  it('ACKs error when the read throws', async () => {
    mockRead.mockRejectedValue(new Error('boom'));
    await getHooksHandler('c1', msg(MessageType.GET_HOOKS), connections, bridge);
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, { requestId: 'r1', status: 'error', error: 'boom' });
  });

  it('ACKs error with a stringified non-Error throw', async () => {
    mockRead.mockRejectedValue('bad');
    await getHooksHandler('c1', msg(MessageType.GET_HOOKS), connections, bridge);
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, { requestId: 'r1', status: 'error', error: 'bad' });
  });
});

describe('saveHooksHandler', () => {
  it('forwards only the known payload fields and ACKs the result', async () => {
    mockSave.mockResolvedValue({ status: 'ok' });
    await saveHooksHandler(
      'c1',
      msg(MessageType.SAVE_HOOKS, { scope: 'user', hooks: {}, disableAllHooks: true, workingDir: '/p', extra: 1 }),
      connections,
      bridge,
    );
    expect(mockSave).toHaveBeenCalledWith({ scope: 'user', hooks: {}, disableAllHooks: true }, '/p');
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, { requestId: 'r1', status: 'ok' });
  });

  it('relays an error result from the feature', async () => {
    mockSave.mockResolvedValue({ status: 'error', error: 'no project' });
    await saveHooksHandler('c1', msg(MessageType.SAVE_HOOKS, { scope: 'local' }), connections, bridge);
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, { requestId: 'r1', status: 'error', error: 'no project' });
  });

  it.each([undefined, null])('rejects payload %s without calling the feature', async (p) => {
    await saveHooksHandler('c1', msg(MessageType.SAVE_HOOKS, p), connections, bridge);
    expect(mockSave).not.toHaveBeenCalled();
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, expect.objectContaining({ requestId: 'r1', status: 'error' }));
  });

  it.each([new Error('disk full'), 'plain'])('ACKs error when the save throws %s', async (thrown) => {
    mockSave.mockRejectedValue(thrown);
    await saveHooksHandler('c1', msg(MessageType.SAVE_HOOKS, { scope: 'user' }), connections, bridge);
    expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, {
      requestId: 'r1',
      status: 'error',
      error: thrown instanceof Error ? thrown.message : thrown,
    });
  });
});
