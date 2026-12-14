import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import fixture from './context.fixture.md?raw';
import { parseContextUsage, parseTokenValue, type ContextUsage } from '@/utils/parseContextUsage';
import { formatTokenCount } from '@/utils/contextWindow';
import { McpServerStatus, McpServerScope, McpTransportType, type McpServer } from '@/shared';

const report = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const mcp = vi.hoisted(() => ({
  servers: [] as unknown[],
  fetch: vi.fn(() => Promise.resolve()),
  reconnect: vi.fn(() => Promise.resolve(null)),
  setEnabled: vi.fn(() => Promise.resolve()),
  addServer: vi.fn(() => Promise.resolve()),
  removeServer: vi.fn(() => Promise.resolve()),
  authenticate: vi.fn(() => Promise.resolve({})),
  clearAuth: vi.fn(() => Promise.resolve({})),
}));

vi.mock('@/hooks/queries/useContextReport', () => ({ useContextReport: () => report.current }));
vi.mock('@/contexts/WorkingDirContext', () => ({ useWorkingDir: () => ({ workingDirectory: '/p' }) }));
vi.mock('@/hooks/useMcpServers', () => ({
  useMcpServers: () => ({ ...mcp, configPath: '~/.claude.json', loading: false, refreshing: false, error: null }),
}));
vi.mock('@/hooks/useMcpServerTools', () => ({
  useMcpServerTools: () => ({ tools: [], loading: false, error: null }),
}));
vi.mock('@/components/Portal', () => ({ Portal: ({ children }: { children: unknown }) => <>{children}</> }));

import { McpSettings } from '..';
import { McpModal } from '@/components/McpModal';

const usage = parseContextUsage(fixture) as ContextUsage;
const server = (name: string, over: Partial<McpServer> = {}) =>
  ({
    name,
    scope: McpServerScope.USER,
    status: McpServerStatus.CONNECTED,
    config: { type: McpTransportType.HTTP, url: 'https://x.test/mcp' },
    ...over,
  }) as McpServer;

beforeEach(() => {
  Object.values(mcp).forEach((v) => typeof v === 'function' && 'mockClear' in v && v.mockClear());
  mcp.servers = [server('swarm-control'), server('ghost', { status: McpServerStatus.FAILED })];
  report.current = { usage, raw: fixture, error: null, loading: false, refresh: vi.fn() };
});

describe('McpSettings (settings/mcp tab)', () => {
  it('DW-3.1: the tab and the modal both render the same manager (list, add button, servers)', () => {
    const tab = render(<McpSettings />);
    expect(screen.getByText('swarm-control')).toBeTruthy();
    expect(screen.getByTitle('Add MCP server')).toBeTruthy();
    tab.unmount();

    const onClose = vi.fn();
    render(<McpModal onClose={onClose} />);
    expect(screen.getByText('swarm-control')).toBeTruthy();
    expect(screen.getByTitle('Add MCP server')).toBeTruthy();
    // Modal-only behaviour: Escape on the list closes.
    expect(fireEvent.keyDown(window, { key: 'Escape' })).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the tab ignores Escape (host owns it) and has no close button', () => {
    const { container } = render(<McpSettings />);
    // fireEvent returns false when a listener called preventDefault (the modal does).
    expect(fireEvent.keyDown(window, { key: 'Escape' })).toBe(true);
    expect(container.querySelectorAll('svg').length).toBeGreaterThan(0);
    expect(screen.queryByText('MCP servers')).toBeTruthy();
  });

  it('DW-3.2: add from the tab', async () => {
    const { container } = render(<McpSettings />);
    fireEvent.click(screen.getByTitle('Add MCP server'));
    fireEvent.change(container.querySelector('textarea')!, {
      target: { value: '{"mcpServers":{"fresh":{"command":"npx"}}}' },
    });
    fireEvent.click(screen.getByText('Add server'));
    await waitFor(() => expect(mcp.addServer).toHaveBeenCalledTimes(1));
    expect((mcp.addServer.mock.calls[0] as unknown[])[0]).toBe('fresh');
  });

  it('DW-3.2: edit (remove then add), remove, enable/disable, reconnect, authenticate from the tab', async () => {
    mcp.servers = [server('swarm-control', { status: McpServerStatus.NEEDS_AUTH })];
    const { container } = render(<McpSettings />);

    // authenticate + reconnect + disable from the detail view
    fireEvent.click(screen.getByText('swarm-control'));
    fireEvent.click(screen.getByText('Authenticate'));
    await waitFor(() => expect(mcp.authenticate).toHaveBeenCalledWith('swarm-control'));
    fireEvent.click(screen.getByText('Reconnect'));
    await waitFor(() => expect(mcp.reconnect).toHaveBeenCalledWith('swarm-control'));
    fireEvent.click(screen.getByText('Disable'));
    await waitFor(() => expect(mcp.setEnabled).toHaveBeenCalledWith('swarm-control', false));

    // edit: remove old + add new
    fireEvent.click(screen.getByText('Edit'));
    expect(container.querySelector('textarea')).toBeTruthy();
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(mcp.addServer).toHaveBeenCalled());
    expect(mcp.removeServer).toHaveBeenCalledWith('swarm-control', 'user');

    // remove (back on the list after an edit)
    mcp.removeServer.mockClear();
    fireEvent.click(await screen.findByText('swarm-control'));
    fireEvent.click(screen.getByText('Remove server'));
    fireEvent.click(screen.getByText('Remove'));
    await waitFor(() => expect(mcp.removeServer).toHaveBeenCalledWith('swarm-control', 'user'));
  });
});

describe('MCP tool cost badges', () => {
  const rows = usage.mcpTools.filter((r) => r.server === 'swarm-control');

  it('DW-3.3: count and token sum match the report', () => {
    expect(rows.length).toBeGreaterThan(0);
    const sum = rows.reduce((n, r) => n + parseTokenValue(r.tokensLabel), 0);
    render(<McpSettings />);
    const [first] = screen.getAllByTestId('mcp-tool-cost');
    expect(first.textContent).toBe(`${rows.length} tools · ${formatTokenCount(sum)} tokens`);
  });

  it('DW-3.3 dirty: a server missing from the report shows an em dash, not 0', () => {
    render(<McpSettings />);
    const badges = screen.getAllByTestId('mcp-tool-cost').map((b) => b.textContent);
    expect(badges).toHaveLength(2);
    expect(badges).toContain('—');
    expect(badges.join()).not.toMatch(/\b0 tools/);
  });

  it('dirty: a failed report hides the badges and keeps the list', () => {
    report.current = { usage: null, raw: null, error: 'boom', loading: false, refresh: vi.fn() };
    render(<McpSettings />);
    expect(screen.getByText('swarm-control')).toBeTruthy();
    expect(screen.getByText('ghost')).toBeTruthy();
    expect(screen.queryAllByTestId('mcp-tool-cost')).toHaveLength(0);
  });

  it('dirty: no servers shows the existing empty state', () => {
    mcp.servers = [];
    render(<McpSettings />);
    expect(screen.getByText(/No MCP servers configured/)).toBeTruthy();
  });

  it('modal shows no badges (it does not load the report)', () => {
    render(<McpModal onClose={() => {}} />);
    expect(screen.queryAllByTestId('mcp-tool-cost')).toHaveLength(0);
  });
});
