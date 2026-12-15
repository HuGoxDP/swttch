import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RefreshButton } from '../RefreshButton';
import { TabError, TabMessage } from '../TabMessage';

describe('RefreshButton', () => {
  it('is an icon button named Refresh, with a hidden icon, that calls back when clicked', async () => {
    const onClick = vi.fn();
    render(<RefreshButton onClick={onClick} loading={false} />);
    const button = screen.getByRole('button', { name: 'Refresh' });
    expect(button.getAttribute('title')).toBe('Refresh');
    expect(button.textContent).toBe('');
    expect(button.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(button.className).toContain('focus-visible:ring-2');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('spins and is disabled while fetching, so a second click cannot start another fetch', async () => {
    const onClick = vi.fn();
    render(<RefreshButton onClick={onClick} loading />);
    const button = screen.getByRole('button', { name: 'Refresh' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.querySelector('svg')!.getAttribute('class')).toContain('animate-spin');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('TabMessage', () => {
  it('puts a notice in a section card, with an optional shared section heading', () => {
    render(<TabMessage title="Things">Nothing here</TabMessage>);
    const note = screen.getByText('Nothing here');
    expect(note.closest('section')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Things' })).toBeTruthy();
  });

  it('has no heading when none is given', () => {
    render(<TabMessage>Loading</TabMessage>);
    expect(screen.queryByRole('heading')).toBeNull();
  });
});

describe('TabError', () => {
  it('is an alert with the reason and a Retry that calls back; a long reason wraps', async () => {
    const onRetry = vi.fn();
    const reason = `Could not read C:\\${'very\\long\\'.repeat(30)}file.json`;
    render(<TabError message={reason} onRetry={onRetry} />);
    const alert = screen.getByRole('alert');
    expect(alert.closest('section')).not.toBeNull();
    expect(screen.getByText(reason).classList.contains('break-words')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
