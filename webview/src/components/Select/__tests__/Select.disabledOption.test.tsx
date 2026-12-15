import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Select } from '../index';
import type { SelectOption } from '../types';

const OPTIONS: SelectOption[] = [
  { value: 'a', label: 'Option A' },
  { value: 'b', label: 'Option B', disabled: true },
  { value: 'c', label: 'Option C' },
];

const open = (onChange = vi.fn()) => {
  render(<Select value="a" options={OPTIONS} onChange={onChange} ariaLabel="Pick" />);
  fireEvent.click(screen.getByRole('button', { name: 'Pick' }));
  return onChange;
};

describe('Select disabled option', () => {
  it('shows the option, marked disabled, and leaves the others enabled', () => {
    open();
    const b = screen.getByRole('option', { name: 'Option B' }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect((screen.getByRole('option', { name: /Option C/ }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole('option', { name: /Option C/ }).getAttribute('aria-disabled')).toBeNull();
  });

  it('clicking it chooses nothing and keeps the list open', () => {
    const onChange = open();
    fireEvent.click(screen.getByRole('option', { name: 'Option B' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('listbox')).toBeTruthy();
  });

  it('the keyboard cannot commit it either', () => {
    const onChange = vi.fn();
    render(<Select value="a" options={OPTIONS} onChange={onChange} ariaLabel="Pick" />);
    const trigger = screen.getByRole('button', { name: 'Pick' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); // opens on A
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); // moves to B
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' }); // C
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('c');
  });
});
