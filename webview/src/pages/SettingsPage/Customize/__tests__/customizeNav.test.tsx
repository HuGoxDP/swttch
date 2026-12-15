import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Route } from '@/router';
import { CUSTOMIZE_SUB_ROUTES, ROUTE_META, SETTINGS_SUB_ROUTES, pathToRoute } from '@/router/routes';
import { resources } from '@/i18n/config';

let mockRoute: Route = Route.SETTINGS_SKILLS;
vi.mock('@/router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ route: mockRoute, navigate: vi.fn() }),
}));
vi.mock('@/hooks/useUpdateAvailable', () => ({ useUpdateAvailable: () => ({ hasUpdate: false }) }));
vi.mock('@/hooks/queries/useContextReport', () => ({
  useContextReport: () => ({ usage: null, raw: null, error: null, loading: false, refresh: vi.fn() }),
}));
vi.mock('@/hooks/queries/usePlugins', () => ({
  usePlugins: () => ({
    plugins: [],
    isLoading: false,
    error: null,
    isConnected: true,
    scopeSupported: true,
    refresh: vi.fn(),
    available: { data: null, isLoading: false, error: null, refresh: vi.fn() },
    setEnabled: vi.fn(),
  }),
  usePluginDetails: () => ({ data: null, isLoading: false, error: null }),
  usePluginMarketplaces: () => ({ marketplaces: [], isLoading: false, error: null }),
}));
vi.mock('@/hooks/queries/useHooks', () => ({
  useHooks: () => ({
    data: { entries: [], disableAllHooks: false, disableAllHooksSource: null, unreadable: [] },
    isLoading: false,
    error: null,
    isConnected: true,
    refresh: vi.fn(),
    saveHooks: vi.fn(),
    setDisableAllHooks: vi.fn(),
  }),
}));
vi.mock('@/contexts/CliConfigContext', () => ({ useCliConfig: () => ({ controlResponse: null, isLoading: true, refresh: vi.fn() }) }));
vi.mock('@/contexts/ClaudeSettingsContext', () => {
  const ctx = () => ({ scope: 'global', scopeSettings: {}, settings: {}, overrides: [], updateSetting: vi.fn(), resetToGlobal: vi.fn() });
  return { useClaudeSettings: ctx, useClaudeSettingsOrNull: ctx };
});
vi.mock('@/contexts/SettingsContext', () => ({ useSettingsOrNull: () => null }));
vi.mock('@/contexts/WorkingDirContext', () => ({ useWorkingDir: () => ({ workingDirectory: '/p' }) }));
vi.mock('@/hooks', () => ({ useStaticDocumentTitle: vi.fn() }));
vi.mock('../../SettingsLayout', () => ({
  SettingsLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import { SettingsSidebar } from '../../SettingsSidebar';
import { SettingsPage } from '../../index';
import { SidebarMode } from '../../useSidebarLayout';

const TABS = [
  [Route.SETTINGS_SKILLS, 'Skills'],
  [Route.SETTINGS_AGENTS, 'Agents'],
  [Route.SETTINGS_MEMORY, 'Memory'],
  [Route.SETTINGS_HOOKS, 'Hooks'],
  [Route.SETTINGS_PLUGINS, 'Plugins'],
  [Route.SETTINGS_OUTPUT_STYLES, 'Output styles'],
  [Route.SETTINGS_TOKEN_BUDGET, 'Token budget'],
] as const;

beforeEach(() => {
  mockRoute = Route.SETTINGS_SKILLS;
});

describe('Customize group', () => {
  it('DW_2_1 the sidebar shows the Customize heading and its eight entries', () => {
    render(<SettingsSidebar mode={SidebarMode.FULL} open />);
    expect(screen.getByText('Customize')).toBeTruthy();
    for (const name of ['MCP', 'Skills', 'Agents', 'Memory', 'Hooks', 'Plugins', 'Output styles', 'Token budget']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
  });

  it('DW_2_1 the eight entries are sub-routes with addresses that resolve back', () => {
    expect(CUSTOMIZE_SUB_ROUTES).toHaveLength(8);
    for (const r of CUSTOMIZE_SUB_ROUTES) {
      expect(SETTINGS_SUB_ROUTES).toContain(r);
      expect(pathToRoute(ROUTE_META[r].path)).toBe(r);
    }
  });

  it.each(TABS)('DW_2_1 %s tab renders as a new tab and as an overlay', (route, title) => {
    mockRoute = route;
    for (const asOverlay of [false, true]) {
      const { unmount } = render(<SettingsPage asOverlay={asOverlay} />);
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeTruthy();
      unmount();
    }
  });

  it('DW_2_6 every locale carries the strings this feature added', () => {
    const keys = ['tokens', 'retry', 'refresh', 'loading'];
    const locales = Object.entries(resources);
    expect(locales).toHaveLength(12);
    for (const [locale, bundle] of locales) {
      const s = bundle.settings as { nav: Record<string, string>; customize: Record<string, any> };
      for (const k of ['customize', 'mcp', 'skills', 'agents', 'memory', 'hooks', 'plugins', 'output-styles', 'token-budget']) {
        expect(typeof s.nav[k], `${locale} nav.${k}`).toBe('string');
      }
      for (const k of keys) expect(s.customize[k], `${locale} customize.${k}`).toBeTruthy();
      for (const k of ['skills', 'agents', 'memory']) {
        expect(s.customize[k].empty, `${locale} ${k}.empty`).toBeTruthy();
      }
    }
  });
});
