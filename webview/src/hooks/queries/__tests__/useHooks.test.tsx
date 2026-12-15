import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MessageType } from '@/shared';
import { createTestQueryClient } from './testQueryClient';

const mockSend = vi.fn();
vi.mock('@/contexts/BridgeContext', () => ({
  useBridgeContext: () => ({ send: mockSend, isConnected: true }),
}));

import { useHooks } from '../useHooks';

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>;
}

const ok = { status: 'ok', entries: [{ event: 'Stop' }], disableAllHooks: true, disableAllHooksSource: 'managed', unreadable: [{ file: 'f', reason: 'r' }] };

beforeEach(() => {
  mockSend.mockReset().mockImplementation(async (type: MessageType) => (type === MessageType.GET_HOOKS ? ok : { status: 'ok' }));
});

describe('useHooks', () => {
  it('sends workingDir and maps the answer', async () => {
    const { result } = renderHook(() => useHooks('/p'), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockSend).toHaveBeenCalledWith(MessageType.GET_HOOKS, { workingDir: '/p' });
    expect(result.current.data).toEqual({ entries: ok.entries, disableAllHooks: true, disableAllHooksSource: 'managed', unreadable: ok.unreadable });
    expect(result.current.error).toBeNull();
  });

  it('defaults a sparse answer: no disableAllHooks, no unreadable', async () => {
    mockSend.mockResolvedValue({ status: 'ok', entries: [] });
    const { result } = renderHook(() => useHooks(null), { wrapper });
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(result.current.data).toEqual({ entries: [], disableAllHooks: false, disableAllHooksSource: null, unreadable: [] });
    expect(mockSend).toHaveBeenCalledWith(MessageType.GET_HOOKS, { workingDir: undefined });
  });

  it('drops an unknown disableAllHooksSource', async () => {
    mockSend.mockResolvedValue({ status: 'ok', entries: [], disableAllHooksSource: 'plugin' });
    const { result } = renderHook(() => useHooks(null), { wrapper });
    await waitFor(() => expect(result.current.data).not.toBeNull());
    expect(result.current.data?.disableAllHooksSource).toBeNull();
  });

  it.each([
    [{ status: 'error', error: 'nope' }, 'nope'],
    [{ status: 'ok' }, 'Failed to load hooks'],
    [undefined, 'Failed to load hooks'],
  ])('a failed read %j surfaces %s and no data', async (res, message) => {
    mockSend.mockResolvedValue(res);
    const { result } = renderHook(() => useHooks('/p'), { wrapper });
    await waitFor(() => expect(result.current.error).toBe(message));
    expect(result.current.data).toBeNull();
  });

  it('saveHooks sends scope, hooks and workingDir, then re-reads', async () => {
    const { result } = renderHook(() => useHooks('/p'), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await result.current.saveHooks('local', { Stop: [] });
    expect(mockSend).toHaveBeenCalledWith(MessageType.SAVE_HOOKS, { scope: 'local', hooks: { Stop: [] }, workingDir: '/p' });
    await waitFor(() => expect(mockSend.mock.calls.filter(([t]) => t === MessageType.GET_HOOKS)).toHaveLength(2));
  });

  it('DW_2_5 setDisableAllHooks writes to the scope it is given', async () => {
    const { result } = renderHook(() => useHooks('/p'), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await result.current.setDisableAllHooks(false, 'project');
    expect(mockSend).toHaveBeenCalledWith(MessageType.SAVE_HOOKS, { scope: 'project', disableAllHooks: false, workingDir: '/p' });
  });

  it('DW_2_8 reports isConnected and refresh re-reads', async () => {
    const { result } = renderHook(() => useHooks('/p'), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isConnected).toBe(true);
    result.current.refresh();
    await waitFor(() => expect(mockSend.mock.calls.filter(([t]) => t === MessageType.GET_HOOKS)).toHaveLength(2));
  });

  it('setDisableAllHooks writes to the user scope by default', async () => {
    const { result } = renderHook(() => useHooks('/p'), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await result.current.setDisableAllHooks(true);
    expect(mockSend).toHaveBeenCalledWith(MessageType.SAVE_HOOKS, { scope: 'user', disableAllHooks: true, workingDir: '/p' });
  });

  it.each([
    [{ status: 'error', error: 'refusing to overwrite' }, 'refusing to overwrite'],
    [undefined, 'Failed to save hooks'],
  ])('a refused save %j rejects with the reason and still re-reads', async (res, message) => {
    const { result } = renderHook(() => useHooks('/p'), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    mockSend.mockImplementation(async (type: MessageType) => (type === MessageType.GET_HOOKS ? ok : res));
    await expect(result.current.saveHooks('user', {})).rejects.toThrow(message);
    await waitFor(() => expect(mockSend.mock.calls.filter(([t]) => t === MessageType.GET_HOOKS)).toHaveLength(2));
  });
});
