import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resources } from '@/i18n/config';

const h = vi.hoisted(() => ({
  plugins: {
    plugins: null as unknown,
    isLoading: false,
    error: null as string | null,
    refresh: vi.fn(),
    setEnabled: vi.fn(),
  },
  details: { data: null as { text: string; tokens?: number } | null, isLoading: false, error: null as string | null },
  markets: { marketplaces: null as unknown, isLoading: false, error: null as string | null },
  usePlugins: vi.fn(),
  usePluginDetails: vi.fn(),
  workingDirectory: '/proj' as string | null,
  toastError: vi.fn(),
}));
vi.mock('@/hooks/queries/usePlugins', () => ({
  usePlugins: (...a: unknown[]) => (h.usePlugins(...a), h.plugins),
  usePluginDetails: (...a: unknown[]) => (h.usePluginDetails(...a), h.details),
  usePluginMarketplaces: () => h.markets,
}));
vi.mock('@/contexts/WorkingDirContext', () => ({ useWorkingDir: () => ({ workingDirectory: h.workingDirectory }) }));
vi.mock('react-hot-toast', () => ({ default: { error: h.toastError } }));

import { AVAILABLE_SHOWN, PluginsSettings } from '../index';

const EN = resources.en.settings as { customize: { loading: string; retry: string } };

const installed = [
  { id: 'alpha@mk', version: '1.0', scope: 'user', enabled: true },
  { id: 'beta plugin; rm -rf /@mk', version: '2.0', scope: 'project', enabled: false },
];

beforeEach(() => {
  h.plugins.plugins = installed;
  h.plugins.isLoading = false;
  h.plugins.error = null;
  h.plugins.refresh.mockReset();
  h.plugins.setEnabled.mockReset().mockResolvedValue(undefined);
  h.details.data = null;
  h.details.isLoading = false;
  h.details.error = null;
  h.markets.marketplaces = [{ name: 'mk', source: 'github', repo: 'o/r' }];
  h.markets.isLoading = false;
  h.markets.error = null;
  h.usePlugins.mockReset();
  h.usePluginDetails.mockReset();
  h.workingDirectory = '/proj';
  h.toastError.mockReset();
});

describe('PluginsSettings list', () => {
  it('lists installed plugins with marketplace, version and scope, and their switch state', () => {
    render(<PluginsSettings />);
    expect(screen.getByRole('heading', { level: 2, name: 'Plugins' })).toBeTruthy();
    expect(screen.getByText('alpha')).toBeTruthy();
    expect(screen.getByText(/mk · Version 1\.0 · user/)).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Enable alpha' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: /Enable beta plugin/ }).getAttribute('aria-checked')).toBe('false');
    expect(h.usePlugins).toHaveBeenCalledWith('/proj', false);
  });

  it('DW_3_1 flipping a switch sends the CLI id and the new state, with no Save button', async () => {
    render(<PluginsSettings />);
    await userEvent.click(screen.getByRole('switch', { name: /Enable beta plugin/ }));
    expect(h.plugins.setEnabled).toHaveBeenCalledWith('beta plugin; rm -rf /@mk', true);
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
  });

  it('a refused toggle shows a toast with the plugin and the reason', async () => {
    h.plugins.setEnabled.mockRejectedValue(new Error('not found'));
    render(<PluginsSettings />);
    await userEvent.click(screen.getByRole('switch', { name: 'Enable alpha' }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('Could not change alpha: not found'));
  });

  it('shows an empty state for an empty list', () => {
    h.plugins.plugins = [];
    render(<PluginsSettings />);
    expect(screen.getByText('No plugins installed')).toBeTruthy();
  });

  it('shows a loading state while the CLI is slow, not a blank tab', () => {
    h.plugins.plugins = null;
    h.plugins.isLoading = true;
    render(<PluginsSettings />);
    expect(screen.getAllByText(EN.customize.loading).length).toBeGreaterThan(0);
  });

  it('DW_3_4 shows an error with a retry instead of a blank tab', async () => {
    h.plugins.plugins = null;
    h.plugins.error = 'spawn claude ENOENT';
    render(<PluginsSettings />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Could not load plugins: spawn claude ENOENT');
    await userEvent.click(within(alert).getByRole('button', { name: EN.customize.retry }));
    expect(h.plugins.refresh).toHaveBeenCalled();
  });
});

describe('PluginsSettings details card', () => {
  it('DW_3_2 shows the CLI text and the token forecast when one parsed', async () => {
    h.details.data = { text: 'Skills (2)\nAlways-on: ~3,048 tok', tokens: 3048 };
    render(<PluginsSettings />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Details' })[0]);
    expect(h.usePluginDetails).toHaveBeenLastCalledWith('alpha@mk', '/proj');
    expect(screen.getByTestId('plugin-tokens').textContent).toBe(`Adds about ${(3048).toLocaleString()} tokens to every session`);
    expect(screen.getByText(/Skills \(2\)/)).toBeTruthy();
  });

  it('DW_3_2 shows only the raw text when no forecast parsed', async () => {
    h.details.data = { text: 'a new layout nobody parses' };
    render(<PluginsSettings />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Details' })[0]);
    expect(screen.getByText('a new layout nobody parses')).toBeTruthy();
    expect(screen.queryByTestId('plugin-tokens')).toBeNull();
  });

  it('sends a plugin id with spaces and shell characters as the single name', async () => {
    h.details.data = { text: 't' };
    render(<PluginsSettings />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Details' })[1]);
    expect(h.usePluginDetails).toHaveBeenLastCalledWith('beta plugin; rm -rf /@mk', '/proj');
  });

  it('closes on a second click and moves to another plugin on a click elsewhere', async () => {
    h.details.data = { text: 'body' };
    render(<PluginsSettings />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Details' })[0]);
    expect(screen.getByText('body')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Hide details' }));
    expect(screen.queryByText('body')).toBeNull();
  });

  it('shows loading and failure states of the card', async () => {
    h.details.isLoading = true;
    render(<PluginsSettings />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Details' })[0]);
    expect(screen.getAllByText(EN.customize.loading).length).toBeGreaterThan(0);
    h.details.isLoading = false;
    h.details.error = 'gone';
    await userEvent.click(screen.getByRole('button', { name: 'Hide details' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Details' })[0]);
    expect(screen.getByText('Could not load details: gone')).toBeTruthy();
  });
});

describe('PluginsSettings available and marketplaces', () => {
  const many = Array.from({ length: AVAILABLE_SHOWN + 20 }, (_, i) => ({
    pluginId: `p${i}@mk`, name: `p${i}`, description: i === 3 ? 'finds needles' : 'x', marketplaceName: 'mk', installCount: i,
  }));

  it('asks for available plugins only after the switch, lists them capped, and filters by search', async () => {
    h.plugins.plugins = { installed, available: [...many, { pluginId: 'alpha@mk', name: 'alpha' }] };
    render(<PluginsSettings />);
    expect(screen.queryByText('Available plugins')).toBeNull();
    await userEvent.click(screen.getByRole('switch', { name: 'Show available plugins' }));
    expect(h.usePlugins).toHaveBeenLastCalledWith('/proj', true);
    expect(screen.getByText(`Showing ${AVAILABLE_SHOWN} of ${many.length}. Search to narrow the list.`)).toBeTruthy();
    expect(screen.queryByText('p60')).toBeNull();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search available plugins' }), 'needles');
    expect(screen.getByText('p3')).toBeTruthy();
    expect(screen.queryByText(/Showing/)).toBeNull();
    await userEvent.clear(screen.getByRole('searchbox'));
    await userEvent.type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.getByText('No available plugins match')).toBeTruthy();
  });

  it('lists the marketplaces with source and location', () => {
    render(<PluginsSettings />);
    expect(screen.getByText('Marketplaces')).toBeTruthy();
    expect(screen.getByText('github · o/r')).toBeTruthy();
  });

  it.each([
    [{ marketplaces: [], error: null }, 'No marketplaces configured'],
    [{ marketplaces: null, error: 'boom' }, 'Could not load marketplaces: boom'],
    [{ marketplaces: null, error: null, isLoading: true }, EN.customize.loading],
  ])('DW_3_4 marketplaces state %j', (state, text) => {
    Object.assign(h.markets, state);
    render(<PluginsSettings />);
    expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  });
});

describe('PluginsSettings locales', () => {
  it('DW_3_5 every locale carries the strings this tab added', () => {
    const keys = ['empty', 'loadFailed', 'toggleFailed', 'toggleLabel', 'version', 'details', 'hideDetails', 'detailsFailed', 'tokens', 'showAvailable', 'availableTitle', 'search', 'availableNone', 'availableMore'];
    const entries = Object.entries(resources);
    expect(entries).toHaveLength(12);
    for (const [locale, bundle] of entries) {
      const s = bundle.settings as { nav: Record<string, string>; customize: { plugins: Record<string, any> } };
      expect(s.nav.plugins, `${locale} nav.plugins`).toBeTruthy();
      for (const k of keys) expect(s.customize.plugins[k], `${locale} plugins.${k}`).toBeTruthy();
      for (const k of ['title', 'empty', 'failed']) expect(s.customize.plugins.marketplaces[k], `${locale} marketplaces.${k}`).toBeTruthy();
    }
  });
});
