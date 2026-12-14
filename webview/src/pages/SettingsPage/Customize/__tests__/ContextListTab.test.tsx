import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import fixture from './context.fixture.md?raw';
import { parseContextUsage, parseTokenValue, type ContextUsage } from '@/utils/parseContextUsage';
import { formatTokenCount } from '@/utils/contextWindow';

const report = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const openFile = vi.hoisted(() => vi.fn(() => Promise.resolve()));
const refresh = vi.hoisted(() => vi.fn());

vi.mock('@/hooks/queries/useContextReport', () => ({ useContextReport: () => report.current }));
vi.mock('@/contexts/WorkingDirContext', () => ({ useWorkingDir: () => ({ workingDirectory: '/p' }) }));
vi.mock('@/adapters', () => ({ getAdapter: () => ({ openFile }) }));

import { ContextListTab, openReportedPath, sumTokenLabels, type ContextListKind } from '../ContextListTab';

const usage = parseContextUsage(fixture) as ContextUsage;
const ok = (u: ContextUsage | null = usage) => {
  report.current = { usage: u, raw: fixture, error: null, loading: false, refresh };
};

beforeEach(() => {
  openFile.mockClear();
  refresh.mockClear();
  ok();
});

type Entry = { tokensLabel: string; name?: string; path?: string };
const rows = () => screen.getAllByRole('listitem');
const sumOf = (labels: string[]) => labels.reduce((n, l) => n + parseTokenValue(l.replace(/^~/, '')), 0);

describe('ContextListTab', () => {
  it('fixture parses with every section populated', () => {
    expect(usage.skills.length).toBeGreaterThan(0);
    expect(usage.customAgents.length).toBeGreaterThan(0);
    expect(usage.memoryFiles.length).toBeGreaterThan(0);
  });

  it.each([
    ['skills', () => usage.skills as Entry[], 'Skills'],
    ['agents', () => usage.customAgents as Entry[], 'Agents'],
    ['memory', () => usage.memoryFiles as Entry[], 'Memory'],
  ] as [ContextListKind, () => Entry[], string][])('DW_2_2 %s lists every entry with its token label and a header total equal to the row sum', (kind, entries) => {
    render(<ContextListTab kind={kind} />);
    const all = entries();
    expect(rows()).toHaveLength(all.length);
    for (const e of all) {
      const name = (e.path ?? e.name) as string;
      const row = screen.getAllByTitle(name)[0].closest('li') as HTMLElement;
      expect(within(row).getByText(new RegExp(`${e.tokensLabel}\\b`))).toBeTruthy();
    }
    const expected = formatTokenCount(sumOf(all.map((e) => e.tokensLabel)));
    expect(screen.getByTestId('customize-total').textContent).toContain(expected);
  });

  it('DW_2_2 skills are grouped by source with a heading per source', () => {
    render(<ContextListTab kind="skills" />);
    const sources = new Set(usage.skills.map((s) => s.source));
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(new Set(headings)).toEqual(sources);
  });

  it('DW_2_3 memory rows open the file through the adapter', () => {
    render(<ContextListTab kind="memory" />);
    const path = usage.memoryFiles[0].path;
    fireEvent.click(screen.getByRole('button', { name: path }));
    expect(openFile).toHaveBeenCalledWith(path);
  });

  it('skill and agent rows are not clickable', () => {
    render(<ContextListTab kind="skills" />);
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Refresh']);
  });

  it('dirty: a path the report did not name is refused and the Bridge is not called', () => {
    const openable = new Set(usage.memoryFiles.map((f) => f.path));
    expect(openReportedPath('C:\\Windows\\system32\\evil.txt', openable)).toBe(false);
    expect(openFile).not.toHaveBeenCalled();
    expect(openReportedPath(usage.memoryFiles[0].path, openable)).toBe(true);
    expect(openFile).toHaveBeenCalledTimes(1);
  });

  it('dirty: an empty section renders the empty state, with no total', () => {
    ok({ ...usage, skills: [] });
    render(<ContextListTab kind="skills" />);
    expect(screen.getByText('No skills loaded')).toBeTruthy();
    expect(screen.queryByTestId('customize-total')).toBeNull();
  });

  it('DW_2_5 an error shows the CLI message verbatim with Retry that refreshes', () => {
    report.current = { usage: null, raw: null, error: 'claude: boom\nsecond line', loading: false, refresh };
    render(<ContextListTab kind="agents" />);
    expect(screen.getByRole('alert').textContent).toContain('claude: boom\nsecond line');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('DW_2_5 a null parse shows the raw text', () => {
    report.current = { usage: null, raw: 'not a report', error: null, loading: false, refresh };
    render(<ContextListTab kind="memory" />);
    expect(screen.getByTestId('customize-raw').textContent).toBe('not a report');
  });

  it('header Refresh calls refresh and is disabled while loading', () => {
    const { rerender } = render(<ContextListTab kind="skills" />);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(refresh).toHaveBeenCalledTimes(1);
    report.current = { ...report.current, loading: true };
    rerender(<ContextListTab kind="skills" />);
    expect((screen.getByRole('button', { name: 'Refresh' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('sumTokenLabels', () => {
  it('adds k-suffixed, plain and approximate labels and flags estimates', () => {
    expect(sumTokenLabels(['1.5k', '538', '~120'])).toEqual({ total: 2158, approximate: true });
  });
  it('treats unreadable labels as zero', () => {
    expect(sumTokenLabels(['?', '10'])).toEqual({ total: 10, approximate: false });
  });
});
