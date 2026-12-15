import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MessageType } from '@/shared';
import { createTestQueryClient } from './testQueryClient';

const mockSend = vi.fn();
vi.mock('@/contexts/BridgeContext', () => ({
  useBridgeContext: () => ({ send: mockSend, isConnected: true }),
}));

import { useSponsorStatus } from '../useSponsorStatus';

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>;
}

let testSponsor = false;
beforeEach(() => {
  testSponsor = false;
  mockSend.mockReset().mockImplementation(async (type: MessageType, payload?: { on?: boolean }) => {
    if (type === MessageType.SET_TEST_SPONSOR) {
      testSponsor = payload?.on === true;
      return { status: 'ok' };
    }
    return { status: 'ok', isSponsor: testSponsor, testSponsor };
  });
});

describe('useSponsorStatus test switch', () => {
  it('maps testSponsor from the response, false by default', async () => {
    const { result } = renderHook(() => useSponsorStatus(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.testSponsor).toBe(false);
  });

  it('test_DW_1_1_setTestSponsor sends {on}, refetches and reflects the new state', async () => {
    const { result } = renderHook(() => useSponsorStatus(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => {
      await result.current.setTestSponsor(true);
    });
    expect(mockSend).toHaveBeenCalledWith(MessageType.SET_TEST_SPONSOR, { on: true });
    await waitFor(() => expect(result.current.testSponsor).toBe(true));
    expect(result.current.isSponsor).toBe(true);
    await act(async () => {
      await result.current.setTestSponsor(false);
    });
    expect(mockSend).toHaveBeenCalledWith(MessageType.SET_TEST_SPONSOR, { on: false });
    await waitFor(() => expect(result.current.testSponsor).toBe(false));
  });

  it.each([
    [{ status: 'error', error: 'disk full' }, 'disk full'],
    [undefined, 'Failed to change test mode'],
    [{}, 'Failed to change test mode'],
  ])('DW_2_6 setTestSponsor rejects when the ACK is %j, and changes nothing', async (ack, message) => {
    const { result } = renderHook(() => useSponsorStatus(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const reads = () => mockSend.mock.calls.filter(([t]) => t !== MessageType.SET_TEST_SPONSOR).length;
    const before = reads();
    mockSend.mockImplementation(async (type: MessageType) => (type === MessageType.SET_TEST_SPONSOR ? ack : { status: 'ok', isSponsor: false }));
    await expect(result.current.setTestSponsor(true)).rejects.toThrow(message);
    expect(reads()).toBe(before);
    expect(result.current.testSponsor).toBe(false);
  });
});
