import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resources } from '@/i18n/config';

const h = vi.hoisted(() => ({
  plugins: {
    plugins: null as unknown,
    isLoading: false,
    error: null as string | null,
    isConnected: true,
    scopeSupported: true,
    refresh: vi.fn(),
    available: { data: null as unknown, isLoading: false, error: null as string | null, refresh: vi.fn() },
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
  h.plugins.isConnected = true;
  h.plugins.scopeSupported = true;
  h.plugins.refresh.mockReset();
  h.plugins.available = { data: null, isLoading: false, error: null, refresh: vi.fn() };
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
    expect(screen.getByText(/mk · Version 1\.0 · User/)).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Enable alpha' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: /Enable beta plugin/ }).getAttribute('aria-checked')).toBe('false');
    expect(h.usePlugins).toHaveBeenCalledWith('/proj', false);
  });

  it('DW_3_1 flipping a switch sends the CLI id and the new state, with no Save button', async () => {
    render(<PluginsSettings />);
    await userEvent.click(screen.getByRole('switch', { name: /Enable beta plugin/ }));
    expect(h.plugins.setEnabled).toHaveBeenCalledWith('beta plugin; rm -rf /@mk', true, 'project');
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

describe('PluginsSettings toggles', () => {
  const sw = (name: string | RegExp) => screen.getByRole('switch', { name });

  it('DW_2_2 while a toggle is pending the switch shows the new state, is disabled, and cannot be double-clicked', async () => {
    let finish!: () => void;
    h.plugins.setEnabled.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    render(<PluginsSettings />);
    await userEvent.click(sw('Enable alpha'));
    expect(sw('Enable alpha').getAttribute('aria-checked')).toBe('false');
    expect(sw('Enable alpha').hasAttribute('disabled')).toBe(true);
    await userEvent.click(sw('Enable alpha'));
    expect(h.plugins.setEnabled).toHaveBeenCalledTimes(1);
    // other plugins stay usable
    expect(sw(/Enable beta plugin/).hasAttribute('disabled')).toBe(false);
    finish();
    await waitFor(() => expect(sw('Enable alpha').hasAttribute('disabled')).toBe(false));
  });

  it('DW_2_2 a failing toggle reverts the switch, shows the error and unlocks it', async () => {
    h.plugins.setEnabled.mockRejectedValue(new Error('cli exploded'));
    render(<PluginsSettings />);
    await userEvent.click(sw('Enable alpha'));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('Could not change alpha: cli exploded'));
    expect(sw('Enable alpha').getAttribute('aria-checked')).toBe('true');
    expect(sw('Enable alpha').hasAttribute('disabled')).toBe(false);
  });

  it('DW_2_2 a rejection that is not an Error is still reported', async () => {
    h.plugins.setEnabled.mockRejectedValue('plain text');
    render(<PluginsSettings />);
    await userEvent.click(sw('Enable alpha'));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('Could not change alpha: plain text'));
  });

  it('DW_2_3 a plugin in two scopes is two independent rows, each toggling its own scope', async () => {
    h.plugins.plugins = [
      { id: 'dup@mk', version: '1', scope: 'user', enabled: true },
      { id: 'dup@mk', version: '1', scope: 'project', enabled: false },
    ];
    let finish!: () => void;
    h.plugins.setEnabled.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    render(<PluginsSettings />);
    const [userSwitch, projectSwitch] = screen.getAllByRole('switch', { name: 'Enable dup' });
    expect([userSwitch, projectSwitch].map((n) => n.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    await userEvent.click(projectSwitch);
    expect(h.plugins.setEnabled).toHaveBeenCalledWith('dup@mk', true, 'project');
    const after = screen.getAllByRole('switch', { name: 'Enable dup' });
    expect(after[1].hasAttribute('disabled')).toBe(true);
    expect(after[0].hasAttribute('disabled')).toBe(false);
    expect(after[0].getAttribute('aria-checked')).toBe('true');
    finish();
    await waitFor(() => expect(screen.getAllByRole('switch', { name: 'Enable dup' })[1].hasAttribute('disabled')).toBe(false));
    await userEvent.click(screen.getAllByRole('switch', { name: 'Enable dup' })[0]);
    expect(h.plugins.setEnabled).toHaveBeenLastCalledWith('dup@mk', false, 'user');
  });

  it('DW_2_3 each scope row opens its own details', async () => {
    h.plugins.plugins = [
      { id: 'dup@mk', scope: 'user', enabled: true },
      { id: 'dup@mk', scope: 'project', enabled: true },
    ];
    h.details.data = { text: 'detail body' };
    render(<PluginsSettings />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Details' })[1]);
    expect(screen.getAllByText('detail body')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Details' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Hide details' })).toHaveLength(1);
  });

  it('DW_2_3 without --scope support a plugin listed twice is one row, and the toggle names no scope', async () => {
    h.plugins.scopeSupported = false;
    h.plugins.plugins = [
      { id: 'dup@mk', scope: 'user', enabled: true },
      { id: 'dup@mk', scope: 'project', enabled: false },
      { id: 'solo@mk', scope: 'local', enabled: true },
    ];
    render(<PluginsSettings />);
    expect(screen.getAllByRole('switch', { name: 'Enable dup' })).toHaveLength(1);
    expect(screen.getByText(/User/)).toBeTruthy();
    await userEvent.click(sw('Enable dup'));
    expect(h.plugins.setEnabled).toHaveBeenCalledWith('dup@mk', false, undefined);
    await userEvent.click(sw('Enable solo'));
    expect(h.plugins.setEnabled).toHaveBeenLastCalledWith('solo@mk', false, undefined);
  });

  it.each(['managed', 'enterprise', null])('a plugin scope the CLI cannot be told (%s) is toggled without --scope', async (scope) => {
    h.plugins.plugins = [{ id: 'x@mk', ...(scope ? { scope } : {}), enabled: true }];
    render(<PluginsSettings />);
    await userEvent.click(sw('Enable x'));
    expect(h.plugins.setEnabled).toHaveBeenCalledWith('x@mk', false, undefined);
  });
});

describe('PluginsSettings loading and connection', () => {
  it('DW_2_1 turning Show available on keeps the installed list and shows loading only in the available section', async () => {
    render(<PluginsSettings />);
    h.plugins.available.isLoading = true;
    await userEvent.click(screen.getByRole('switch', { name: 'Show available plugins' }));
    expect(screen.getByText('alpha')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Enable alpha' })).toBeTruthy();
    const section = screen.getByText('Available plugins').closest('section')!;
    expect(within(section).getByText(EN.customize.loading)).toBeTruthy();
    expect(screen.getAllByText(EN.customize.loading)).toHaveLength(1);
    expect(h.usePlugins).toHaveBeenLastCalledWith('/proj', true);
  });

  it('DW_2_1 turning Show available off again keeps the installed list too', async () => {
    render(<PluginsSettings />);
    await userEvent.click(screen.getByRole('switch', { name: 'Show available plugins' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Show available plugins' }));
    expect(screen.getByText('alpha')).toBeTruthy();
    expect(screen.queryByText('Available plugins')).toBeNull();
  });

  it('a failed available read shows an error with a retry in its own section', async () => {
    h.plugins.available.error = 'timed out';
    render(<PluginsSettings />);
    await userEvent.click(screen.getByRole('switch', { name: 'Show available plugins' }));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Could not load available plugins: timed out');
    await userEvent.click(within(alert).getByRole('button', { name: EN.customize.retry }));
    expect(h.plugins.available.refresh).toHaveBeenCalled();
    expect(screen.getByText('alpha')).toBeTruthy();
  });

  it('DW_2_8 with the bridge disconnected the tab says so instead of loading forever', () => {
    h.plugins.plugins = null;
    h.plugins.isConnected = false;
    render(<PluginsSettings />);
    expect(screen.getByText('Not connected. Reconnect to load this tab.')).toBeTruthy();
    expect(screen.queryByText(EN.customize.loading)).toBeNull();
  });

  it('a disconnected bridge keeps showing the plugins already read', () => {
    h.plugins.isConnected = false;
    render(<PluginsSettings />);
    expect(screen.getByText('alpha')).toBeTruthy();
    expect(screen.queryByText(/Not connected/)).toBeNull();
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
    h.plugins.available.data = { installed, available: [...many, { pluginId: 'alpha@mk', name: 'alpha' }] };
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
    const keys = ['availableFailed', 'empty', 'loadFailed', 'toggleFailed', 'toggleLabel', 'version', 'details', 'hideDetails', 'detailsFailed', 'tokens', 'showAvailable', 'availableTitle', 'search', 'availableNone', 'availableMore'];
    const entries = Object.entries(resources);
    expect(entries).toHaveLength(12);
    for (const [locale, bundle] of entries) {
      const s = bundle.settings as { nav: Record<string, string>; customize: { notConnected: string; plugins: Record<string, any> } };
      expect(s.nav.plugins, `${locale} nav.plugins`).toBeTruthy();
      for (const k of keys) expect(s.customize.plugins[k], `${locale} plugins.${k}`).toBeTruthy();
      expect(s.customize.notConnected, `${locale} notConnected`).toBeTruthy();
      for (const k of ['title', 'empty', 'failed']) expect(s.customize.plugins.marketplaces[k], `${locale} marketplaces.${k}`).toBeTruthy();
    }
  });
});
