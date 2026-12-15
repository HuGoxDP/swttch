import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TestSponsorToggle } from '../TestSponsorToggle';

const toggle = () => screen.getByRole('switch', { name: 'Sponsor test mode' });

describe('TestSponsorToggle', () => {
  it('test_DW_1_1_off: an off switch turns the mode on', async () => {
    const onChange = vi.fn().mockResolvedValue(undefined);
    render(<TestSponsorToggle testSponsor={false} onChange={onChange} />);
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle());
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('on: an on switch turns the mode off', async () => {
    const onChange = vi.fn().mockResolvedValue(undefined);
    render(<TestSponsorToggle testSponsor onChange={onChange} />);
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(toggle());
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('DW_3.3 the label is fixed in both states, the icon is hidden from assistive tech, and the row sits in a section card', () => {
    const { container, rerender } = render(<TestSponsorToggle testSponsor={false} onChange={vi.fn()} />);
    expect(screen.getByText('Sponsor test mode')).toBeInTheDocument();
    rerender(<TestSponsorToggle testSponsor onChange={vi.fn()} />);
    expect(screen.getByText('Sponsor test mode')).toBeInTheDocument();
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(toggle().closest('section')).not.toBeNull();
  });

  it('DW_2_6 a refused change shows the reason, with no unhandled rejection, and the switch works again', async () => {
    const onChange = vi.fn().mockRejectedValue(new Error('disk full'));
    render(<TestSponsorToggle testSponsor={false} onChange={onChange} />);
    await userEvent.click(toggle());
    expect((await screen.findByRole('alert')).textContent).toBe('Could not change test mode: disk full');
    expect((toggle() as HTMLButtonElement).disabled).toBe(false);
  });

  it('DW_2_6 a non-Error rejection is shown too, and the next attempt clears the message', async () => {
    const onChange = vi.fn().mockRejectedValueOnce('boom').mockResolvedValue(undefined);
    render(<TestSponsorToggle testSponsor={false} onChange={onChange} />);
    await userEvent.click(toggle());
    expect((await screen.findByRole('alert')).textContent).toContain('boom');
    await userEvent.click(toggle());
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('the switch is disabled while a change is in flight', async () => {
    let finish: () => void = () => {};
    const onChange = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<TestSponsorToggle testSponsor={false} onChange={onChange} />);
    await userEvent.click(toggle());
    expect((toggle() as HTMLButtonElement).disabled).toBe(true);
    finish();
    await waitFor(() => expect((toggle() as HTMLButtonElement).disabled).toBe(false));
  });
});
