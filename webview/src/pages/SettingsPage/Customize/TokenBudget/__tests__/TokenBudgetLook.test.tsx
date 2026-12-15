import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fixture from '../../__tests__/context.fixture.md?raw';
import { parseContextUsage } from '@/utils/parseContextUsage';
import { ModelInfo } from '@/types/ModelInfo';

const h = vi.hoisted(() => ({
  report: {} as Record<string, unknown>,
  cli: { controlResponse: null as unknown, isLoading: false },
  /** What the global Settings context says; null = none. Set `overrides` to make a key project-overridden. */
  settingsCtx: null as null | { scope: 'global' | 'project'; overrides: string[] },
  claudeOverrides: [] as string[],
}));

vi.mock('@/hooks/queries/useContextReport', () => ({ useContextReport: () => h.report }));
vi.mock('@/contexts/CliConfigContext', () => ({ useCliConfig: () => h.cli }));
vi.mock('@/contexts/WorkingDirContext', () => ({ useWorkingDir: () => ({ workingDirectory: '/proj' }) }));
vi.mock('@/contexts/SettingsContext', () => ({ useSettingsOrNull: () => h.settingsCtx }));
vi.mock('@/router', async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ navigate: vi.fn() }) }));
vi.mock('@/contexts/ClaudeSettingsContext', () => {
  const ctx = () => ({
    scope: 'global',
    scopeSettings: {},
    settings: {},
    overrides: h.claudeOverrides,
    updateSetting: vi.fn().mockResolvedValue(undefined),
    resetToGlobal: vi.fn(),
  });
  return { useClaudeSettings: ctx, useClaudeSettingsOrNull: ctx };
});

import { TokenBudgetSettings } from '../index';

const usage = parseContextUsage(fixture);
const modelList = (n: number) =>
  ModelInfo.fromList(
    Array.from({ length: n }, (_, i) => ({
      value: `model-${i}`,
      resolvedModel: `claude-some-really-long-model-name-with-a-version-suffix-${i}`,
      supportsEffort: true,
      supportedEffortLevels: ['low', 'high'],
    })),
  );

beforeEach(() => {
  h.report = { usage, raw: fixture, error: null, loading: false, refresh: vi.fn() };
  h.cli = { controlResponse: { response: { response: { models: modelList(1) } } }, isLoading: false };
  h.settingsCtx = null;
  h.claudeOverrides = [];
});

describe('DW-3.1 structure and refresh', () => {
  it('the breakdown has the shared section heading, and every setting row sits in a section card', () => {
    render(<TokenBudgetSettings />);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((n) => n.textContent);
    expect(headings).toEqual(['Token budget', 'Persistent prefix']);
    expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0);
    for (const name of ['Auto-compact window', 'Always-on thinking']) {
      expect(screen.getByText(name).closest('section')).not.toBeNull();
    }
    expect(screen.getByText('Default effort per model').closest('section')).not.toBeNull();
  });

  it('the refresh button matches the one on the context tabs: icon, aria-label, spins while fetching', async () => {
    const refresh = vi.fn();
    h.report = { ...h.report, refresh, loading: true };
    const { rerender } = render(<TokenBudgetSettings />);
    const button = screen.getByRole('button', { name: 'Refresh' });
    expect(button.getAttribute('title')).toBe('Refresh');
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.querySelector('svg')!.getAttribute('class')).toContain('animate-spin');
    expect(button.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    h.report = { ...h.report, loading: false };
    rerender(<TokenBudgetSettings />);
    const idle = screen.getByRole('button', { name: 'Refresh' });
    expect(idle.querySelector('svg')!.getAttribute('class')).not.toContain('animate-spin');
    await userEvent.click(idle);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('DW-3.4 inputs, effort list and bar', () => {
  it('the text inputs are full width up to max-w-56, never a fixed w-56', () => {
    render(<TokenBudgetSettings />);
    for (const name of ['Auto-compact window', 'Subagent model']) {
      const input = screen.getByRole('textbox', { name });
      expect(input.classList.contains('w-full')).toBe(true);
      expect(input.classList.contains('max-w-56')).toBe(true);
      expect(input.classList.contains('w-56')).toBe(false);
    }
  });

  it('the per-model effort list is full width: it is the row\'s `below`, outside the shrink-to-fit control column', () => {
    h.cli = { controlResponse: { response: { response: { models: modelList(12) } } }, isLoading: false };
    render(<TokenBudgetSettings />);
    const list = screen.getByTestId('model-effort-list');
    expect(list.closest('.flex-shrink-0')).toBeNull();
    expect(within(list).getAllByRole('listitem')).toHaveLength(12);
    // Model names wrap rather than push the dropdown off the panel; the dropdown wraps under a long name.
    const item = within(list).getAllByRole('listitem')[0];
    expect(item.classList.contains('flex-wrap')).toBe(true);
    expect(item.firstElementChild!.classList.contains('break-all')).toBe(true);
    expect(item.firstElementChild!.classList.contains('min-w-0')).toBe(true);
  });

  it('a project-overridden effort setting is inert, like the other rows', () => {
    h.settingsCtx = { scope: 'global', overrides: [] };
    h.claudeOverrides = ['modelSettings'];
    render(<TokenBudgetSettings />);
    const list = screen.getByTestId('model-effort-list');
    expect(list.getAttribute('aria-disabled')).toBe('true');
    expect(list.classList.contains('pointer-events-none')).toBe(true);
  });

  it('an editable effort list is not inert', () => {
    render(<TokenBudgetSettings />);
    const list = screen.getByTestId('model-effort-list');
    expect(list.getAttribute('aria-disabled')).toBeNull();
    expect(list.classList.contains('pointer-events-none')).toBe(false);
  });

  it('with no model that takes an effort level, the list says so', () => {
    h.cli = { controlResponse: null, isLoading: false };
    render(<TokenBudgetSettings />);
    expect(within(screen.getByTestId('model-effort-list')).getByText(/has not listed any model/)).toBeTruthy();
  });

  it('the breakdown bars are themed divs sized against the largest category, not <progress>', () => {
    const { container } = render(<TokenBudgetSettings />);
    expect(container.querySelector('progress')).toBeNull();
    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(5);
    const widths = bars.map((bar) => {
      const fill = bar.firstElementChild as HTMLElement;
      expect(fill.classList.contains('bg-accent-primary')).toBe(true);
      expect(bar.classList.contains('bg-surface-pressed')).toBe(true);
      return parseFloat(fill.style.width);
    });
    const tokens = bars.map((bar) => Number(bar.getAttribute('aria-valuenow')));
    const max = Math.max(...tokens);
    expect(Math.max(...widths)).toBe(100);
    bars.forEach((bar, i) => {
      expect(Number(bar.getAttribute('aria-valuemax'))).toBe(max);
      expect(widths[i]).toBeCloseTo((tokens[i] / max) * 100, 5);
      expect(bar.getAttribute('aria-label')).toBeTruthy();
    });
  });
});
