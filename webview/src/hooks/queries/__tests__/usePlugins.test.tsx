import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MessageType } from '@/shared';
import { createTestQueryClient } from './testQueryClient';

const mockSend = vi.fn();
let connected = true;
vi.mock('@/contexts/BridgeContext', () => ({
  useBridgeContext: () => ({ send: mockSend, isConnected: connected }),
}));

import { usePluginDetails, usePluginMarketplaces, usePlugins } from '../usePlugins';

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>;
}

const list = [{ id: 'a@m', enabled: true }];

beforeEach(() => {
  connected = true;
  mockSend.mockReset().mockImplementation(async (type: MessageType) => {
    if (type === MessageType.GET_PLUGINS) return { status: 'ok', plugins: list };
    if (type === MessageType.GET_PLUGIN_DETAILS) return { status: 'ok', text: 'txt', tokens: 7 };
    if (type === MessageType.GET_PLUGIN_MARKETPLACES) return { status: 'ok', marketplaces: [{ name: 'm' }] };
    return { status: 'ok' };
  });
});

const reads = () => mockSend.mock.calls.filter(([t]) => t === MessageType.GET_PLUGINS).length;

describe('usePlugins', () => {
  it('sends available and workingDir and returns the plugins unedited', async () => {
    const { result } = renderHook(() => usePlugins('/p', true), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockSend).toHaveBeenCalledWith(MessageType.GET_PLUGINS, { available: true, workingDir: '/p' });
    expect(result.current.plugins).toBe(list);
    expect(result.current.error).toBeNull();
  });

  it('asks nothing while disconnected', () => {
    connected = false;
    renderHook(() => usePlugins(null, false), { wrapper });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: 'error', error: 'cli missing' }, 'cli missing'],
    [undefined, 'Failed to load plugins'],
  ])('DW_3_4 a failed read %j surfaces the reason', async (res, message) => {
    mockSend.mockResolvedValue(res);
    const { result } = renderHook(() => usePlugins('/p', false), { wrapper });
    await waitFor(() => expect(result.current.error).toBe(message));
    expect(result.current.plugins).toBeNull();
  });

  it('DW_3_1 setEnabled sends name, enabled and workingDir, then re-reads', async () => {
    const { result } = renderHook(() => usePlugins('/p', false), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await result.current.setEnabled('a@m', false);
    expect(mockSend).toHaveBeenCalledWith(MessageType.SET_PLUGIN_ENABLED, { name: 'a@m', enabled: false, workingDir: '/p' });
    await waitFor(() => expect(reads()).toBe(2));
  });

  it('a refused toggle rejects with the CLI reason and still re-reads', async () => {
    const { result } = renderHook(() => usePlugins('/p', false), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    mockSend.mockImplementation(async (type: MessageType) =>
      type === MessageType.GET_PLUGINS ? { status: 'ok', plugins: list } : { status: 'error', error: 'not found' },
    );
    await expect(result.current.setEnabled('a@m', true)).rejects.toThrow('not found');
    await waitFor(() => expect(reads()).toBe(2));
  });

  it('a toggle with no answer rejects with a generic reason', async () => {
    const { result } = renderHook(() => usePlugins('/p', false), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    mockSend.mockImplementation(async (type: MessageType) => (type === MessageType.GET_PLUGINS ? { status: 'ok', plugins: list } : undefined));
    await expect(result.current.setEnabled('a@m', true)).rejects.toThrow('Failed to change the plugin');
  });

  it('wraps a non-Error send failure', async () => {
    const { result } = renderHook(() => usePlugins('/p', false), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    mockSend.mockImplementation(async (type: MessageType) => {
      if (type === MessageType.GET_PLUGINS) return { status: 'ok', plugins: list };
      throw 'socket closed';
    });
    await expect(result.current.setEnabled('a@m', true)).rejects.toThrow('socket closed');
  });

  it('refresh asks again', async () => {
    const { result } = renderHook(() => usePlugins('/p', false), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    result.current.refresh();
    await waitFor(() => expect(reads()).toBe(2));
  });
});

describe('usePluginDetails', () => {
  it('DW_3_2 returns text and tokens', async () => {
    const { result } = renderHook(() => usePluginDetails('a@m', '/p'), { wrapper });
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(mockSend).toHaveBeenCalledWith(MessageType.GET_PLUGIN_DETAILS, { name: 'a@m', workingDir: '/p' });
    expect(result.current.data).toEqual({ text: 'txt', tokens: 7 });
  });

  it('DW_3_2 leaves tokens out when the backend sent none, and text empty when it is not a string', async () => {
    mockSend.mockResolvedValue({ status: 'ok', text: 5 });
    const { result } = renderHook(() => usePluginDetails('a@m', null), { wrapper });
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(result.current.data).toEqual({ text: '' });
  });

  it('asks nothing for a null name', () => {
    renderHook(() => usePluginDetails(null, '/p'), { wrapper });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('DW_3_4 surfaces a failure', async () => {
    mockSend.mockResolvedValue({ status: 'error', error: 'gone' });
    const { result } = renderHook(() => usePluginDetails('a@m', '/p'), { wrapper });
    await waitFor(() => expect(result.current.error).toBe('gone'));
  });
});

describe('usePluginMarketplaces', () => {
  it('returns the marketplaces unedited', async () => {
    const { result } = renderHook(() => usePluginMarketplaces('/p'), { wrapper });
    await waitFor(() => expect(result.current.marketplaces).not.toBeNull());
    expect(mockSend).toHaveBeenCalledWith(MessageType.GET_PLUGIN_MARKETPLACES, { workingDir: '/p' });
    expect(result.current.marketplaces).toEqual([{ name: 'm' }]);
  });

  it('DW_3_4 surfaces a failure', async () => {
    mockSend.mockResolvedValue({ status: 'error', error: 'boom' });
    const { result } = renderHook(() => usePluginMarketplaces(null), { wrapper });
    await waitFor(() => expect(result.current.error).toBe('boom'));
    expect(result.current.marketplaces).toBeNull();
  });
});
