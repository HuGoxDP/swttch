import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SETTING_BUTTON_CLASS, SETTING_INPUT_CLASS } from '../../../common';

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
  workingDirectory: '/proj' as string | null,
}));
vi.mock('@/hooks/queries/usePlugins', () => ({
  usePlugins: () => h.plugins,
  usePluginDetails: () => h.details,
  usePluginMarketplaces: () => h.markets,
}));
vi.mock('@/contexts/WorkingDirContext', () => ({ useWorkingDir: () => ({ workingDirectory: h.workingDirectory }) }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }));

import { PluginsSettings } from '../index';

const installed = [
  { id: 'alpha@mk', version: '1.0', scope: 'user', enabled: true },
  { id: 'beta@mk', version: '2.0', scope: 'project', enabled: false },
  { id: 'gamma@mk', version: '3.0', scope: 'enterprise', enabled: false },
];
const classesOf = (cls: string) => cls.split(' ');
const showAvailable = () => userEvent.click(screen.getByRole('switch', { name: 'Show available plugins' }));

beforeEach(() => {
  h.plugins.plugins = installed;
  h.plugins.isLoading = false;
  h.plugins.error = null;
  h.plugins.isConnected = true;
  h.plugins.scopeSupported = true;
  h.plugins.available = { data: null, isLoading: false, error: null, refresh: vi.fn() };
  h.details.data = { text: 'details text' };
  h.details.isLoading = false;
  h.details.error = null;
  h.markets.marketplaces = [{ name: 'mk', source: 'github', repo: 'o/r' }];
  h.markets.isLoading = false;
  h.markets.error = null;
  h.workingDirectory = '/proj';
});

describe('DW-3.1 structure', () => {
  it('the installed rows sit in one section card, with their dividers and no hand-made list', () => {
    const { container } = render(<PluginsSettings />);
    const section = screen.getByText('alpha').closest('section')!;
    expect(section.contains(screen.getByText('beta'))).toBe(true);
    expect(container.querySelector('.divide-y')).toBeNull();
    expect(container.querySelector('ul.rounded-lg')).toBeNull();
  });

  it('the Available plugins and Marketplaces sections use the shared h2 section heading', async () => {
    render(<PluginsSettings />);
    await showAvailable();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((n) => n.textContent);
    expect(headings).toEqual(['Plugins', 'Available plugins', 'Marketplaces']);
    // The old small grey h3 headings are gone.
    expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0);
    expect(screen.getByText('github · o/r').closest('section')).toBe(screen.getByRole('heading', { name: 'Marketplaces' }).closest('section'));
  });

  it('the loading, not-connected, empty and error notices sit in a section, and Retry uses the shared button style', () => {
    h.plugins.plugins = null;
    h.plugins.isLoading = true;
    const loading = render(<PluginsSettings />);
    expect(screen.getAllByText('Loading…')[0].closest('section')).not.toBeNull();
    loading.unmount();
    h.plugins.isLoading = false;
    h.plugins.isConnected = false;
    const offline = render(<PluginsSettings />);
    expect(screen.getByText(/Not connected/).closest('section')).not.toBeNull();
    offline.unmount();
    h.plugins.isConnected = true;
    h.plugins.plugins = [];
    const empty = render(<PluginsSettings />);
    expect(screen.getByText('No plugins installed').closest('section')).not.toBeNull();
    empty.unmount();
    h.plugins.error = 'boom';
    render(<PluginsSettings />);
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(retry.closest('section')).not.toBeNull();
    for (const c of classesOf(SETTING_BUTTON_CLASS)) expect(retry.classList.contains(c), c).toBe(true);
  });

  it('Details uses the shared button style and controls the details card it opens', async () => {
    render(<PluginsSettings />);
    const [details] = screen.getAllByRole('button', { name: 'Details' });
    for (const c of classesOf(SETTING_BUTTON_CLASS)) expect(details.classList.contains(c), c).toBe(true);
    expect(details.classList.contains('focus-visible:ring-2')).toBe(true);
    const id = details.getAttribute('aria-controls')!;
    expect(id).toBeTruthy();
    expect(document.getElementById(id)).toBeNull();
    await userEvent.click(details);
    const card = document.getElementById(id)!;
    expect(card.textContent).toContain('details text');
    expect(within(card).queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Hide details' }).getAttribute('aria-controls')).toBe(id);
  });

  it('every row controls its own card (ids differ)', () => {
    render(<PluginsSettings />);
    const ids = screen.getAllByRole('button', { name: 'Details' }).map((b) => b.getAttribute('aria-controls'));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shows the scope translated, and an unknown scope as the CLI reported it', () => {
    render(<PluginsSettings />);
    expect(screen.getByText(/Version 1\.0 · User$/)).toBeTruthy();
    expect(screen.getByText(/Version 2\.0 · Project$/)).toBeTruthy();
    expect(screen.getByText(/Version 3\.0 · enterprise$/)).toBeTruthy();
  });
});

describe('DW-3.4 available plugins', () => {
  const available = {
    installed: [],
    available: [
      { pluginId: 'p1@mk', name: 'p1', description: 'finds needles', marketplaceName: 'mk', installCount: 1 },
      { pluginId: 'p2@mk', name: 'p2', description: 'x', marketplaceName: 'mk', installCount: 2 },
    ],
  };

  it('uses the shared input class and a search clear control that empties and refocuses it', async () => {
    h.plugins.available.data = available;
    render(<PluginsSettings />);
    await showAvailable();
    const search = screen.getByRole('searchbox', { name: 'Search available plugins' });
    for (const c of classesOf(SETTING_INPUT_CLASS)) expect(search.classList.contains(c), c).toBe(true);
    expect(search.classList.contains('w-full')).toBe(true);
    // Nothing to clear yet.
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    await userEvent.type(search, 'needles');
    expect(screen.queryByText('p2')).toBeNull();
    const clear = screen.getByRole('button', { name: 'Clear search' });
    expect(clear.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    await userEvent.click(clear);
    expect((search as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(screen.getByText('p2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  it('says that installing is done through the CLI, only once the available list is on', async () => {
    h.plugins.available.data = available;
    render(<PluginsSettings />);
    expect(screen.queryByTestId('plugins-install-note')).toBeNull();
    await showAvailable();
    expect(screen.getByTestId('plugins-install-note').textContent).toContain('claude plugin install');
  });

  it('keeps the search, the note and the list in the one section card', async () => {
    h.plugins.available.data = available;
    render(<PluginsSettings />);
    await showAvailable();
    const section = screen.getByRole('heading', { name: 'Available plugins' }).closest('section')!;
    for (const node of [screen.getByRole('searchbox'), screen.getByTestId('plugins-install-note'), screen.getByText('p1')]) {
      expect(section.contains(node)).toBe(true);
    }
  });

  it('a failed available read keeps its Retry in the shared button style', async () => {
    h.plugins.available.error = 'timed out';
    render(<PluginsSettings />);
    await showAvailable();
    const retry = within(screen.getByRole('alert')).getByRole('button', { name: 'Retry' });
    for (const c of classesOf(SETTING_BUTTON_CLASS)) expect(retry.classList.contains(c), c).toBe(true);
  });
});
