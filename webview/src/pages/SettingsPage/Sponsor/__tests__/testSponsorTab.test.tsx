import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '@/hooks/queries/__tests__/testQueryClient';

// DW-1.1: the Sponsor tab shows the switch and wires it to setTestSponsor.
let mockTestSponsor = false;
const mockSetTestSponsor = vi.fn();

vi.mock('@/hooks/queries/useSponsorStatus', () => ({
  useSponsorStatus: () => ({
    isSponsor: mockTestSponsor,
    licenseKey: null,
    licenseStatus: null,
    tier: null,
    interval: null,
    price: null,
    cancellable: false,
    deactivatedAt: null,
    cancelSubscription: vi.fn(),
    isLoading: false,
    verify: vi.fn(),
    deactivate: vi.fn(),
    checkByInstall: vi.fn().mockResolvedValue(false),
    testSponsor: mockTestSponsor,
    setTestSponsor: mockSetTestSponsor,
  }),
}));
vi.mock('@/contexts/BridgeContext', () => ({
  useBridgeContext: () => ({ send: vi.fn(), isConnected: true }),
}));
vi.mock('@/hooks/queries/useAccounts', () => ({ useAccounts: () => ({ activeEmail: 'user@example.com' }) }));
vi.mock('@/adapters', () => ({ getAdapter: () => ({ openUrl: vi.fn() }) }));

import { SponsorSettings } from '../index';

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockTestSponsor = false;
  mockSetTestSponsor.mockReset().mockResolvedValue(undefined);
});

describe('SponsorSettings test switch', () => {
  it('renders the switch and turns it on', async () => {
    render(<SponsorSettings />, { wrapper });
    const toggle = screen.getByRole('switch', { name: 'Sponsor test mode' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    await waitFor(() => expect(mockSetTestSponsor).toHaveBeenCalledWith(true));
  });

  it('DW_3.3 is always visible, whatever the sponsor state (never gated behind a dev flag)', () => {
    render(<SponsorSettings />, { wrapper });
    expect(screen.getByRole('switch', { name: 'Sponsor test mode' })).toBeInTheDocument();
  });

  it('shows the on state and turns it off', async () => {
    mockTestSponsor = true;
    render(<SponsorSettings />, { wrapper });
    const toggle = screen.getByRole('switch', { name: 'Sponsor test mode' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(toggle);
    await waitFor(() => expect(mockSetTestSponsor).toHaveBeenCalledWith(false));
  });
});
