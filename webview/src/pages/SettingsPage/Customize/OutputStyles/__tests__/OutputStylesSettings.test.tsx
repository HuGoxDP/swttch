import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { resources } from '@/i18n/config';

const h = vi.hoisted(() => ({
  cli: { controlResponse: null as unknown, isLoading: false },
  scope: 'global' as 'global' | 'project',
  scopeSettings: {} as Record<string, unknown>,
  merged: {} as Record<string, unknown>,
  workingDirectory: '/proj' as string | null,
  updateSetting: vi.fn(),
  resetToGlobal: vi.fn(),
}));

vi.mock('@/contexts/CliConfigContext', () => ({ useCliConfig: () => h.cli }));
vi.mock('@/contexts/WorkingDirContext', () => ({ useWorkingDir: () => ({ workingDirectory: h.workingDirectory }) }));
vi.mock('@/contexts/SettingsContext', () => ({ useSettingsOrNull: () => null }));
vi.mock('@/contexts/ClaudeSettingsContext', () => {
  const ctx = () => ({
    scope: h.scope,
    scopeSettings: h.scopeSettings,
    settings: h.merged,
    overrides: [],
    updateSetting: h.updateSetting,
    resetToGlobal: h.resetToGlobal,
  });
  return { useClaudeSettings: ctx, useClaudeSettingsOrNull: ctx };
});

import { OutputStylesSettings } from '../index';

const init = (styles: unknown, active: unknown) => ({
  type: 'control_response',
  response: { subtype: 'success', request_id: 'r', response: { output_style: active, available_output_styles: styles } },
});

const trigger = () => screen.getByRole('button', { name: 'Output style' });

beforeEach(() => {
  h.cli = { controlResponse: init(['default', 'Explanatory', 'Learning'], 'Explanatory'), isLoading: false };
  h.scope = 'global';
  h.scopeSettings = {};
  h.merged = {};
  h.workingDirectory = '/proj';
  h.updateSetting.mockReset().mockResolvedValue(undefined);
});

describe('OutputStylesSettings', () => {
  it('DW_4.1 the dropdown offers every available style, with the active one selected', () => {
    render(<OutputStylesSettings />);
    fireEvent.click(trigger());
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options.map((o) => o.textContent?.replace('✓', ''))).toEqual(['default', 'Explanatory', 'Learning']);
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(trigger().textContent).toContain('Explanatory');
  });

  it('DW_3.4 the styles are not listed a second time outside the dropdown', () => {
    render(<OutputStylesSettings />);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText('Active')).toBeNull();
  });

  it('DW_3.1 the row sits in a section card, and the empty and unavailable notices do too', () => {
    const { container, rerender } = render(<OutputStylesSettings />);
    expect(trigger().closest('section')).not.toBeNull();
    h.cli = { controlResponse: null, isLoading: false };
    rerender(<OutputStylesSettings />);
    expect(screen.getByText('The output styles are not available yet.').closest('section')).not.toBeNull();
    expect(container.querySelector('section h2')).toBeNull();
  });

  it('shows the active style as the dropdown value when nothing is saved', () => {
    render(<OutputStylesSettings />);
    expect(trigger().textContent).toContain('Explanatory');
  });

  it('shows the saved style of the open scope', () => {
    h.scopeSettings = { outputStyle: 'Learning' };
    render(<OutputStylesSettings />);
    expect(trigger().textContent).toContain('Learning');
  });

  it('DW_4.2 choosing a style saves outputStyle to the open scope', () => {
    render(<OutputStylesSettings />);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('option', { name: 'Learning' }));
    expect(h.updateSetting).toHaveBeenCalledWith('outputStyle', 'Learning');
  });

  it('DW_4.2 on the project tab with a project open the save goes through', () => {
    h.scope = 'project';
    render(<OutputStylesSettings />);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('option', { name: 'default' }));
    expect(h.updateSetting).toHaveBeenCalledWith('outputStyle', 'default');
  });

  it('a project-scope save with no project open shows an error and saves nothing', () => {
    h.scope = 'project';
    h.workingDirectory = null;
    render(<OutputStylesSettings />);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('option', { name: 'Learning' }));
    expect(screen.getByRole('alert').textContent).toBe('Open a project to save a project setting.');
    expect(h.updateSetting).not.toHaveBeenCalled();
  });

  it('a later valid save clears the error', () => {
    h.scope = 'project';
    h.workingDirectory = null;
    const { rerender } = render(<OutputStylesSettings />);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('option', { name: 'Learning' }));
    h.workingDirectory = '/proj';
    rerender(<OutputStylesSettings />);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('option', { name: 'Learning' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(h.updateSetting).toHaveBeenCalledWith('outputStyle', 'Learning');
  });

  it('DW_2_6 a failed save shows the reason on the row, with no unhandled rejection', async () => {
    h.updateSetting.mockRejectedValue(new Error('disk full'));
    render(<OutputStylesSettings />);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('option', { name: 'Learning' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not save: disk full');
  });

  it('DW_2_6 the failed-save error is cleared when the scope tab changes, and by the next good save', async () => {
    h.updateSetting.mockRejectedValueOnce(new Error('disk full')).mockResolvedValue(undefined);
    const { rerender } = render(<OutputStylesSettings />);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('option', { name: 'Learning' }));
    await screen.findByRole('alert');
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('option', { name: 'default' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    h.updateSetting.mockRejectedValueOnce(new Error('again'));
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('option', { name: 'Learning' }));
    await screen.findByRole('alert');
    h.scope = 'project';
    rerender(<OutputStylesSettings />);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a saved style that is no longer available is shown as missing and can be replaced', () => {
    h.scopeSettings = { outputStyle: 'Gone' };
    render(<OutputStylesSettings />);
    expect(trigger().textContent).toContain('Gone (not available)');
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('option', { name: 'default' }));
    expect(h.updateSetting).toHaveBeenCalledWith('outputStyle', 'default');
  });

  it('shows the loading state while the CLI init is pending', () => {
    h.cli = { controlResponse: null, isLoading: true };
    render(<OutputStylesSettings />);
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Output style' })).toBeNull();
  });

  it('says the styles are unavailable when the init never arrived', () => {
    h.cli = { controlResponse: null, isLoading: false };
    render(<OutputStylesSettings />);
    expect(screen.getByText('The output styles are not available yet.')).toBeTruthy();
  });

  it('shows an empty state when the CLI offers no styles', () => {
    h.cli = { controlResponse: init([], 'default'), isLoading: false };
    render(<OutputStylesSettings />);
    expect(screen.getByText('The CLI reports no output styles.')).toBeTruthy();
  });
});

describe('Output styles strings', () => {
  it('DW_4.4 every locale carries every new key', () => {
    const keys = ['label', 'description', 'missing', 'noProject', 'unavailable', 'empty'];
    const locales = Object.entries(resources);
    expect(locales).toHaveLength(12);
    for (const [locale, bundle] of locales) {
      const s = bundle.settings as { nav: Record<string, string>; customize: { outputStyles: Record<string, string> } };
      expect(s.nav['output-styles'], `${locale} nav.output-styles`).toBeTruthy();
      for (const k of keys) expect(s.customize.outputStyles[k], `${locale} outputStyles.${k}`).toBeTruthy();
      expect(s.customize.outputStyles.description, locale).toMatch(/\n.+: outputStyle$/);
      expect(s.customize.outputStyles.missing, locale).toContain('{{name}}');
    }
  });
});
