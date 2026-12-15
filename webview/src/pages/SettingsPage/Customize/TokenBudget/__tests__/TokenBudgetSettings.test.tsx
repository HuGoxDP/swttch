import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import fixture from '../../__tests__/context.fixture.md?raw';
import { parseContextUsage } from '@/utils/parseContextUsage';
import { ModelInfo } from '@/types/ModelInfo';
import { resources } from '@/i18n/config';

const h = vi.hoisted(() => ({
  report: {} as Record<string, unknown>,
  cli: { controlResponse: null as unknown, isLoading: false },
  scope: 'global' as 'global' | 'project',
  scopeSettings: {} as Record<string, unknown>,
  merged: {} as Record<string, unknown>,
  workingDirectory: '/proj' as string | null,
  updateSetting: vi.fn(),
  resetToGlobal: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock('@/hooks/queries/useContextReport', () => ({ useContextReport: () => h.report }));
vi.mock('@/contexts/CliConfigContext', () => ({ useCliConfig: () => h.cli }));
vi.mock('@/contexts/WorkingDirContext', () => ({ useWorkingDir: () => ({ workingDirectory: h.workingDirectory }) }));
vi.mock('@/contexts/SettingsContext', () => ({ useSettingsOrNull: () => null }));
vi.mock('@/router', async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ navigate: h.navigate }) }));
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

import { Route } from '@/router';
import { TokenBudgetSettings } from '../index';

const usage = parseContextUsage(fixture);
const okReport = () => ({ usage, raw: fixture, error: null, loading: false, refresh: vi.fn() });
const models = ModelInfo.fromList([
  { value: 'opus', resolvedModel: 'claude-opus-5-5', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high', 'xhigh'] },
]);
const input = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;

beforeEach(() => {
  h.report = okReport();
  h.cli = { controlResponse: { response: { response: { models } } }, isLoading: false };
  h.scope = 'global';
  h.scopeSettings = {};
  h.merged = {};
  h.workingDirectory = '/proj';
  h.updateSetting.mockReset().mockResolvedValue(undefined);
  h.navigate.mockReset();
});

describe('TokenBudgetSettings breakdown', () => {
  it('DW_5.1 shows the prefix categories and their total from the report', () => {
    render(<TokenBudgetSettings />);
    const section = screen.getByRole('region', { name: 'Persistent prefix' });
    const rows = within(section).getAllByRole('listitem').map((li) => li.textContent);
    expect(rows[0]).toContain('System prompt');
    expect(rows[0]).toContain('2.7k');
    expect(rows).toHaveLength(5);
    expect(within(section).getByText(/Total: 35k tokens/)).toBeTruthy();
    expect(within(section).getByText('Whole context: 35.2k of 200k')).toBeTruthy();
  });

  it('DW_5.3 a failed report hides only the breakdown; every setting row stays', () => {
    h.report = { usage: null, raw: null, error: 'boom', loading: false, refresh: vi.fn() };
    render(<TokenBudgetSettings />);
    expect(screen.queryByRole('region', { name: 'Persistent prefix' })).toBeNull();
    for (const name of ['Auto-compact window', 'Subagent model']) expect(input(name)).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Always-on thinking' })).toBeTruthy();
  });

  it('DW_5.3 an unparseable report (raw text, no usage) hides the breakdown too', () => {
    h.report = { usage: null, raw: 'not a report', error: null, loading: false, refresh: vi.fn() };
    render(<TokenBudgetSettings />);
    expect(screen.queryByRole('region', { name: 'Persistent prefix' })).toBeNull();
    expect(input('Subagent model')).toBeTruthy();
  });

  it('the refresh button asks the report to run again', () => {
    render(<TokenBudgetSettings />);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(h.report.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('TokenBudgetSettings economy rows', () => {
  it('every row shows its Key: line', () => {
    render(<TokenBudgetSettings />);
    for (const key of ['autoCompactWindow', 'disableClaudeAiConnectors', 'env.CLAUDE_CODE_SUBAGENT_MODEL', 'alwaysThinkingEnabled', 'modelSettings.<model>.effortLevel', 'enableArtifact']) {
      expect(screen.getByText(new RegExp(`Key: ${key.replace(/[.<>]/g, '\\$&')}$`)), key).toBeTruthy();
    }
  });

  it('DW_5.2 autoCompactWindow saves a valid number on blur', () => {
    render(<TokenBudgetSettings />);
    fireEvent.change(input('Auto-compact window'), { target: { value: '150000' } });
    fireEvent.blur(input('Auto-compact window'));
    expect(h.updateSetting).toHaveBeenCalledWith('autoCompactWindow', 150000);
  });

  it.each(['-5', 'abc', '99999'])('DW_5.2 autoCompactWindow rejects %j: nothing is saved and an error shows', (value) => {
    render(<TokenBudgetSettings />);
    fireEvent.change(input('Auto-compact window'), { target: { value } });
    fireEvent.blur(input('Auto-compact window'));
    expect(h.updateSetting).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('100000');
  });

  it('autoCompactWindow: blank clears the key', () => {
    h.scopeSettings = { autoCompactWindow: 200000 };
    render(<TokenBudgetSettings />);
    expect(input('Auto-compact window').value).toBe('200000');
    fireEvent.change(input('Auto-compact window'), { target: { value: '' } });
    fireEvent.blur(input('Auto-compact window'));
    expect(h.updateSetting).toHaveBeenCalledWith('autoCompactWindow', null);
  });

  it('DW_5.2 disableClaudeAiConnectors toggles', () => {
    render(<TokenBudgetSettings />);
    fireEvent.click(screen.getByRole('switch', { name: 'Disable claude.ai connectors' }));
    expect(h.updateSetting).toHaveBeenCalledWith('disableClaudeAiConnectors', true);
  });

  it('DW_5.2 alwaysThinkingEnabled reads absent as on and writes false when switched off', () => {
    render(<TokenBudgetSettings />);
    const toggle = screen.getByRole('switch', { name: 'Always-on thinking' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    expect(h.updateSetting).toHaveBeenCalledWith('alwaysThinkingEnabled', false);
  });

  it('DW_5.2 the subagent model write keeps the other env keys', () => {
    h.scopeSettings = { env: { FOO: 'bar', OTHER: '1' } };
    render(<TokenBudgetSettings />);
    fireEvent.change(input('Subagent model'), { target: { value: 'haiku' } });
    fireEvent.blur(input('Subagent model'));
    expect(h.updateSetting).toHaveBeenCalledWith('env', { FOO: 'bar', OTHER: '1', CLAUDE_CODE_SUBAGENT_MODEL: 'haiku' });
  });

  it('DW_5.2 a missing env object is created on write', () => {
    render(<TokenBudgetSettings />);
    fireEvent.change(input('Subagent model'), { target: { value: 'haiku' } });
    fireEvent.keyDown(input('Subagent model'), { key: 'Enter' });
    expect(h.updateSetting).toHaveBeenCalledWith('env', { CLAUDE_CODE_SUBAGENT_MODEL: 'haiku' });
  });

  it('the project tab writes from the project file env, not the inherited global env', () => {
    h.scope = 'project';
    h.merged = { env: { GLOBAL_ONLY: 'x' } };
    h.scopeSettings = {};
    render(<TokenBudgetSettings />);
    fireEvent.change(input('Subagent model'), { target: { value: 'sonnet' } });
    fireEvent.blur(input('Subagent model'));
    expect(h.updateSetting).toHaveBeenCalledWith('env', { CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet' });
  });

  it('DW_5.2 a per-model effort pick writes modelSettings and keeps the other models', () => {
    h.scopeSettings = { modelSettings: { 'claude-sonnet-5-5': { effortLevel: 'low' } } };
    render(<TokenBudgetSettings />);
    fireEvent.click(screen.getByRole('button', { name: /Default effort per model: claude-opus-5-5/ }));
    fireEvent.click(screen.getByRole('option', { name: 'high' }));
    expect(h.updateSetting).toHaveBeenCalledWith('modelSettings', {
      'claude-sonnet-5-5': { effortLevel: 'low' },
      'claude-opus-5-5': { effortLevel: 'high' },
    });
  });

  it('with no model that takes effort the row says so', () => {
    h.cli = { controlResponse: null, isLoading: true };
    render(<TokenBudgetSettings />);
    expect(screen.getByText(/has not listed any model/)).toBeTruthy();
  });

  it('DW_5.2 on the project tab with no project open, nothing is sent and the row says why', () => {
    h.scope = 'project';
    h.workingDirectory = null;
    render(<TokenBudgetSettings />);
    fireEvent.click(screen.getByRole('switch', { name: 'Disable claude.ai connectors' }));
    expect(h.updateSetting).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Open a project');
  });

  it('a rejected save does not escape as an unhandled rejection', async () => {
    h.updateSetting.mockRejectedValue(new Error('disk'));
    render(<TokenBudgetSettings />);
    fireEvent.click(screen.getByRole('switch', { name: 'Disable claude.ai connectors' }));
    await Promise.resolve();
    expect(h.updateSetting).toHaveBeenCalled();
  });

  it('the Artifacts row links to the General tab instead of duplicating the toggle', () => {
    render(<TokenBudgetSettings />);
    fireEvent.click(screen.getByRole('button', { name: 'Open General' }));
    expect(h.navigate).toHaveBeenCalledWith(Route.SETTINGS_GENERAL);
  });
});

describe('Token budget strings', () => {
  it('DW_5.4 every locale carries every new key', () => {
    const en = resources.en as unknown as { settings: { customize: { tokenBudget: Record<string, unknown> } }; commandPalette: { customize: Record<string, string> } };
    const leaves = (o: Record<string, unknown>, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v ? leaves(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));
    const keys = leaves(en.settings.customize.tokenBudget);
    const locales = Object.entries(resources);
    expect(locales).toHaveLength(12);
    for (const [locale, bundle] of locales) {
      const b = bundle as unknown as typeof en;
      expect(typeof (b.settings as unknown as { nav: Record<string, string> }).nav['token-budget'], `${locale} nav`).toBe('string');
      expect(b.commandPalette.customize.tokenBudget, `${locale} palette`).toBeTruthy();
      for (const key of keys) {
        const value = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], b.settings.customize.tokenBudget);
        expect(value, `${locale} tokenBudget.${key}`).toBeTruthy();
      }
      const tb = b.settings.customize.tokenBudget as Record<string, Record<string, string>>;
      expect(tb.autoCompactWindow.description, locale).toMatch(/\nKey: autoCompactWindow$/);
      expect(tb.subagentModel.description, locale).toMatch(/\nKey: env\.CLAUDE_CODE_SUBAGENT_MODEL$/);
      expect(tb.autoCompactWindow.invalid, locale).toContain('{{min}}');
      expect((tb.breakdown as unknown as Record<string, string>).total, locale).toContain('{{tokens}}');
    }
  });
});
