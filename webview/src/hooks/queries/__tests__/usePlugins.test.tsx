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
    if (type === MessageType.GET_PLUGINS) return { status: 'ok', plugins: list, scopeSupported: true };
    if (type === MessageType.GET_PLUGIN_DETAILS) return { status: 'ok', text: 'txt', tokens: 7 };
    if (type === MessageType.GET_PLUGIN_MARKETPLACES) return { status: 'ok', marketplaces: [{ name: 'm' }] };
    return { status: 'ok' };
  });
});

const reads = (available?: boolean) =>
  mockSend.mock.calls.filter(([t, p]) => t === MessageType.GET_PLUGINS && (available === undefined || (p as { available: boolean }).available === available)).length;

describe('usePlugins', () => {
  it('sends workingDir and returns the installed plugins unedited, with scopeSupported', async () => {
    const { result } = renderHook(() => usePlugins('/p', false), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockSend).toHaveBeenCalledWith(MessageType.GET_PLUGINS, { available: false, workingDir: '/p' });
    expect(result.current.plugins).toBe(list);
    expect(result.current.scopeSupported).toBe(true);
    expect(result.current.isConnected).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it('DW_2_1 the available read is a separate query that runs only when asked for', async () => {
    const { result, rerender } = renderHook(({ show }) => usePlugins('/p', show), { wrapper, initialProps: { show: false } });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(reads(true)).toBe(0);
    expect(result.current.available.data).toBeNull();
    mockSend.mockImplementation(async (type: MessageType, p?: { available?: boolean }) =>
      type === MessageType.GET_PLUGINS && p?.available ? { status: 'ok', plugins: { installed: list, available: [{ pluginId: 'z@m' }] } } : { status: 'ok', plugins: list, scopeSupported: true },
    );
    rerender({ show: true });
    // The installed list never goes back to loading while the available read runs.
    expect(result.current.isLoading).toBe(false);
    expect(result.current.plugins).toBe(list);
    await waitFor(() => expect(result.current.available.data).not.toBeNull());
    expect(mockSend).toHaveBeenCalledWith(MessageType.GET_PLUGINS, { available: true, workingDir: '/p' });
    expect(reads(false)).toBe(1);
  });

  it('DW_2_1 a failed available read is its own error and leaves the installed list alone', async () => {
    mockSend.mockImplementation(async (_type: MessageType, p?: { available?: boolean }) =>
      p?.available ? { status: 'error', error: 'too slow' } : { status: 'ok', plugins: list, scopeSupported: false },
    );
    const { result } = renderHook(() => usePlugins('/p', true), { wrapper });
    await waitFor(() => expect(result.current.available.error).toBe('too slow'));
    expect(result.current.error).toBeNull();
    expect(result.current.scopeSupported).toBe(false);
    result.current.available.refresh();
    await waitFor(() => expect(reads(true)).toBeGreaterThan(1));
  });

  it('scopeSupported is false until the backend says true, and when the field is missing', async () => {
    mockSend.mockResolvedValue({ status: 'ok', plugins: list });
    const { result } = renderHook(() => usePlugins('/p', false), { wrapper });
    expect(result.current.scopeSupported).toBe(false);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.scopeSupported).toBe(false);
  });

  it('asks nothing while disconnected, and says it is disconnected', () => {
    connected = false;
    const { result } = renderHook(() => usePlugins(null, true), { wrapper });
    expect(mockSend).not.toHaveBeenCalled();
    expect(result.current.isConnected).toBe(false);
    expect(result.current.plugins).toBeNull();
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

  it('DW_2_3 setEnabled passes the scope when given', async () => {
    const { result } = renderHook(() => usePlugins('/p', false), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await result.current.setEnabled('a@m', true, 'project');
    expect(mockSend).toHaveBeenCalledWith(MessageType.SET_PLUGIN_ENABLED, { name: 'a@m', enabled: true, workingDir: '/p', scope: 'project' });
  });

  it('DW_2_1 a toggle re-reads only the installed list, never the slow available one', async () => {
    const { result } = renderHook(() => usePlugins('/p', true), { wrapper });
    await waitFor(() => expect(result.current.available.data).not.toBeNull());
    expect(reads(true)).toBe(1);
    await result.current.setEnabled('a@m', false);
    await waitFor(() => expect(reads(false)).toBe(2));
    expect(reads(true)).toBe(1);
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
