import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TestSponsorToggle } from '../TestSponsorToggle';

describe('TestSponsorToggle', () => {
  it('test_DW_1_1_off: shows Grant and turns the switch on', async () => {
    const onChange = vi.fn().mockResolvedValue(undefined);
    render(<TestSponsorToggle testSponsor={false} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /grant/i }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('on: shows Revoke and turns the switch off', async () => {
    const onChange = vi.fn().mockResolvedValue(undefined);
    render(<TestSponsorToggle testSponsor onChange={onChange} />);
    expect(screen.getByText(/test mode is on/i)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /revoke/i }));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('DW_2_6 a refused change shows the reason, with no unhandled rejection, and the button works again', async () => {
    const onChange = vi.fn().mockRejectedValue(new Error('disk full'));
    render(<TestSponsorToggle testSponsor={false} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /grant/i }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not change test mode: disk full');
    expect((screen.getByRole('button', { name: /grant/i }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('DW_2_6 a non-Error rejection is shown too, and the next attempt clears the message', async () => {
    const onChange = vi.fn().mockRejectedValueOnce('boom').mockResolvedValue(undefined);
    render(<TestSponsorToggle testSponsor={false} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /grant/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('boom');
    await userEvent.click(screen.getByRole('button', { name: /grant/i }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
