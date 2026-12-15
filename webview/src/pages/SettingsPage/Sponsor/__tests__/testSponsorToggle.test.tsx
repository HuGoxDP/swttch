import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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
});
