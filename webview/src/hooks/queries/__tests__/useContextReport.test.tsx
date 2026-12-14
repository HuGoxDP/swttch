import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { MessageType } from '@/shared';
import { createTestQueryClient } from './testQueryClient';

const send = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/BridgeContext', () => ({ useBridgeContext: () => ({ isConnected: true, send }) }));

import { useContextReport } from '../useContextReport';

const REPORT =
  '## Context Usage\n\n**Model:** m  \n**Tokens:** 1k / 200k (1%)\n\n### Estimated usage by category\n\n' +
  '| Category | Tokens | Percentage |\n|----------|--------|------------|\n| System prompt | 1k | 0.5% |\n';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>
);

beforeEach(() => send.mockReset());

describe('useContextReport', () => {
  it('parses an ok report and asks without refresh first', async () => {
    send.mockResolvedValue({ status: 'ok', raw: REPORT });
    const { result } = renderHook(() => useContextReport('/p'), { wrapper });
    await waitFor(() => expect(result.current.usage).not.toBeNull());
    expect(send).toHaveBeenCalledWith(MessageType.GET_CONTEXT_REPORT, { workingDir: '/p', refresh: false });
    expect(result.current.error).toBeNull();
  });

  it('surfaces the CLI error and keeps stdout as raw', async () => {
    send.mockResolvedValue({ status: 'error', error: 'cli exploded', raw: 'partial' });
    const { result } = renderHook(() => useContextReport('/p'), { wrapper });
    await waitFor(() => expect(result.current.error).toBe('cli exploded'));
    expect(result.current.usage).toBeNull();
    expect(result.current.raw).toBe('partial');
  });

  it('returns usage null with raw text when the output is not a report', async () => {
    send.mockResolvedValue({ status: 'ok', raw: 'hello' });
    const { result } = renderHook(() => useContextReport('/p'), { wrapper });
    await waitFor(() => expect(result.current.raw).toBe('hello'));
    expect(result.current.usage).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('refresh bypasses the backend cache and recovers from an error', async () => {
    send.mockResolvedValueOnce({ status: 'error', error: 'boom' }).mockResolvedValueOnce({ status: 'ok', raw: REPORT });
    const { result } = renderHook(() => useContextReport('/p'), { wrapper });
    await waitFor(() => expect(result.current.error).toBe('boom'));
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.usage).not.toBeNull());
    expect(send).toHaveBeenLastCalledWith(MessageType.GET_CONTEXT_REPORT, { workingDir: '/p', refresh: true });
    expect(result.current.error).toBeNull();
  });

  it('a malformed response is an error, not a crash', async () => {
    send.mockResolvedValue(undefined);
    const { result } = renderHook(() => useContextReport(null), { wrapper });
    await waitFor(() => expect(result.current.error).toBeTruthy());
  });
});
