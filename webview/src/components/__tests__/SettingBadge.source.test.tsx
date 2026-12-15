import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SettingBadge, SettingBadgeVariant } from '../SettingBadge';

describe('SettingBadge (source)', () => {
  it('shows the caller\'s text in the chip and uses it as the accessible name', () => {
    render(<SettingBadge variant={SettingBadgeVariant.Source} label="Project" />);
    const chip = screen.getByRole('img', { name: 'Project' });
    expect(chip.textContent).toBe('Project');
    expect(chip.className).toContain('bg-surface-overlay');
  });

  it('a tooltip override still wins for the accessible name, the label stays the chip text', () => {
    render(<SettingBadge variant={SettingBadgeVariant.Source} label="Project" tooltipOverride="Set in .claude/settings.json" />);
    const chip = screen.getByRole('img', { name: 'Set in .claude/settings.json' });
    expect(chip.textContent).toBe('Project');
  });

  it('the label can also replace the glyph of the other variants, which keep their own tooltip', () => {
    render(<SettingBadge variant={SettingBadgeVariant.Inherited} label="Same" />);
    const chip = screen.getByRole('img');
    expect(chip.textContent).toBe('Same');
    expect(chip.getAttribute('aria-label')).not.toBe('Same');
  });
});
