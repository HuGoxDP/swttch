import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MessageType } from '../../../shared';

const m = vi.hoisted(() => ({ list: vi.fn(), set: vi.fn(), details: vi.fn(), markets: vi.fn() }));
vi.mock('../../features/plugins', () => ({
  listPlugins: m.list,
  setPluginEnabled: m.set,
  getPluginDetails: m.details,
  listPluginMarketplaces: m.markets,
}));

import { getPluginDetailsHandler, getPluginMarketplacesHandler, getPluginsHandler, setPluginEnabledHandler } from '../plugins';

const sendTo = vi.fn();
const connections = { sendTo } as unknown as Parameters<typeof getPluginsHandler>[2];
const bridge = {} as unknown as Parameters<typeof getPluginsHandler>[3];
const msg = (type: MessageType, payload?: unknown) => ({ type, requestId: 'r1', payload }) as Parameters<typeof getPluginsHandler>[1];
const ack = (body: object) => expect(sendTo).toHaveBeenCalledWith('c1', MessageType.ACK, { requestId: 'r1', ...body });

beforeEach(() => {
  sendTo.mockReset();
  Object.values(m).forEach((f) => f.mockReset());
});

describe('getPluginsHandler', () => {
  it('ACKs the plugins and forwards available and workingDir', async () => {
    m.list.mockResolvedValue({ plugins: [{ id: 'a@m' }] });
    await getPluginsHandler('c1', msg(MessageType.GET_PLUGINS, { available: true, workingDir: '/p' }), connections, bridge);
    expect(m.list).toHaveBeenCalledWith(true, '/p');
    ack({ status: 'ok', plugins: [{ id: 'a@m' }] });
  });

  it('DW_1_3 ACKs scopeSupported next to the plugins', async () => {
    m.list.mockResolvedValue({ plugins: [], scopeSupported: true });
    await getPluginsHandler('c1', msg(MessageType.GET_PLUGINS), connections, bridge);
    ack({ status: 'ok', plugins: [], scopeSupported: true });
  });

  it('works without a payload', async () => {
    m.list.mockResolvedValue({ plugins: [] });
    await getPluginsHandler('c1', msg(MessageType.GET_PLUGINS), connections, bridge);
    expect(m.list).toHaveBeenCalledWith(undefined, undefined);
  });

  it('DW_3_4 ACKs status error with the message and an empty list when the CLI failed', async () => {
    m.list.mockResolvedValue({ plugins: [], error: 'boom' });
    await getPluginsHandler('c1', msg(MessageType.GET_PLUGINS), connections, bridge);
    ack({ status: 'error', plugins: [], error: 'boom' });
  });

  it('rejects a payload of the wrong type without running the CLI', async () => {
    await getPluginsHandler('c1', msg(MessageType.GET_PLUGINS, 'x'), connections, bridge);
    expect(m.list).not.toHaveBeenCalled();
    ack({ status: 'error', error: 'payload must be an object', plugins: [] });
  });
});

describe('setPluginEnabledHandler', () => {
  it('DW_3_1 forwards name, enabled and workingDir and ACKs the result', async () => {
    m.set.mockResolvedValue({ status: 'ok' });
    await setPluginEnabledHandler('c1', msg(MessageType.SET_PLUGIN_ENABLED, { name: 'a@m', enabled: true, workingDir: '/p' }), connections, bridge);
    expect(m.set).toHaveBeenCalledWith('a@m', true, '/p', undefined);
    ack({ status: 'ok' });
  });

  it('DW_1_2 forwards scope as the fourth argument', async () => {
    m.set.mockResolvedValue({ status: 'ok' });
    await setPluginEnabledHandler('c1', msg(MessageType.SET_PLUGIN_ENABLED, { name: 'a@m', enabled: false, scope: 'local', workingDir: '/p' }), connections, bridge);
    expect(m.set).toHaveBeenCalledWith('a@m', false, '/p', 'local');
    ack({ status: 'ok' });
  });

  it('ACKs the CLI refusal', async () => {
    m.set.mockResolvedValue({ status: 'error', error: 'nope' });
    await setPluginEnabledHandler('c1', msg(MessageType.SET_PLUGIN_ENABLED, { name: 'a', enabled: false }), connections, bridge);
    ack({ status: 'error', error: 'nope' });
  });

  it.each([['string', 'x'], ['array', []]])('rejects a %s payload', async (_l, payload) => {
    await setPluginEnabledHandler('c1', msg(MessageType.SET_PLUGIN_ENABLED, payload), connections, bridge);
    expect(m.set).not.toHaveBeenCalled();
    ack({ status: 'error', error: 'payload must be an object' });
  });
});

describe('getPluginDetailsHandler', () => {
  it('DW_3_2 ACKs text and tokens', async () => {
    m.details.mockResolvedValue({ text: 't', tokens: 5 });
    await getPluginDetailsHandler('c1', msg(MessageType.GET_PLUGIN_DETAILS, { name: 'a@m' }), connections, bridge);
    expect(m.details).toHaveBeenCalledWith('a@m', undefined);
    ack({ status: 'ok', text: 't', tokens: 5 });
  });

  it('DW_3_4 ACKs error when the CLI fails', async () => {
    m.details.mockRejectedValue(new Error('gone'));
    await getPluginDetailsHandler('c1', msg(MessageType.GET_PLUGIN_DETAILS, { name: 'a@m' }), connections, bridge);
    ack({ status: 'error', error: 'gone' });
  });

  it('ACKs a stringified non-Error throw', async () => {
    m.details.mockRejectedValue('bad');
    await getPluginDetailsHandler('c1', msg(MessageType.GET_PLUGIN_DETAILS, { name: 'a@m' }), connections, bridge);
    ack({ status: 'error', error: 'bad' });
  });

  it('rejects a payload of the wrong type', async () => {
    await getPluginDetailsHandler('c1', msg(MessageType.GET_PLUGIN_DETAILS, 5), connections, bridge);
    expect(m.details).not.toHaveBeenCalled();
    ack({ status: 'error', error: 'payload must be an object' });
  });
});

describe('getPluginMarketplacesHandler', () => {
  it('ACKs the marketplaces', async () => {
    m.markets.mockResolvedValue({ marketplaces: [{ name: 'x' }] });
    await getPluginMarketplacesHandler('c1', msg(MessageType.GET_PLUGIN_MARKETPLACES, { workingDir: '/p' }), connections, bridge);
    expect(m.markets).toHaveBeenCalledWith('/p');
    ack({ status: 'ok', marketplaces: [{ name: 'x' }] });
  });

  it('DW_3_4 ACKs error with an empty list when the CLI failed', async () => {
    m.markets.mockResolvedValue({ marketplaces: [], error: 'boom' });
    await getPluginMarketplacesHandler('c1', msg(MessageType.GET_PLUGIN_MARKETPLACES), connections, bridge);
    ack({ status: 'error', marketplaces: [], error: 'boom' });
  });

  it('rejects a payload of the wrong type', async () => {
    await getPluginMarketplacesHandler('c1', msg(MessageType.GET_PLUGIN_MARKETPLACES, 'x'), connections, bridge);
    expect(m.markets).not.toHaveBeenCalled();
    ack({ status: 'error', error: 'payload must be an object', marketplaces: [] });
  });
});
