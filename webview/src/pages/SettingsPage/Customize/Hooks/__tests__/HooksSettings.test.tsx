import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resources } from '@/i18n/config';
import type { GetHooksResponse, HookEntry } from '@/shared';

const h = vi.hoisted(() => ({
  hooks: {
    data: null as GetHooksResponse | null,
    isLoading: false,
    error: null as string | null,
    isConnected: true,
    refresh: vi.fn(),
    saveHooks: vi.fn(),
    setDisableAllHooks: vi.fn(),
  },
  workingDirectory: '/proj' as string | null,
  openFile: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock('@/hooks/queries/useHooks', () => ({ useHooks: () => h.hooks }));
vi.mock('@/contexts/WorkingDirContext', () => ({ useWorkingDir: () => ({ workingDirectory: h.workingDirectory }) }));
vi.mock('@/adapters', () => ({ getAdapter: () => ({ openFile: h.openFile }) }));
vi.mock('react-hot-toast', () => ({ default: { error: h.toastError } }));
vi.mock('@/components/Portal', () => ({ Portal: ({ children }: { children: unknown }) => <>{children}</> }));

import { HooksSettings } from '../index';

const hookEntry = (over: Partial<HookEntry> = {}): HookEntry => ({
  event: 'SessionStart',
  type: 'command',
  command: 'echo hi',
  source: 'user',
  file: '/home/.claude/settings.json',
  readOnly: false,
  inSaveFile: true,
  raw: { type: 'command', command: over.command ?? 'echo hi' },
  group: {},
  ...over,
});

/** Opens a shared Select by its accessible name and picks an option. */
const choose = async (name: string, option: string) => {
  await userEvent.click(screen.getByRole('button', { name }));
  await userEvent.click(screen.getByRole('option', { name: option }));
};

const load = (entries: HookEntry[], extra: Partial<GetHooksResponse> = {}) => {
  h.hooks.data = { entries, disableAllHooks: false, disableAllHooksSource: null, unreadable: [], ...extra };
};

beforeEach(() => {
  h.hooks.data = null;
  h.hooks.isLoading = false;
  h.hooks.error = null;
  h.hooks.isConnected = true;
  h.hooks.refresh.mockReset();
  h.hooks.saveHooks.mockReset().mockResolvedValue(undefined);
  h.hooks.setDisableAllHooks.mockReset().mockResolvedValue(undefined);
  h.workingDirectory = '/proj';
  h.openFile.mockReset().mockResolvedValue(undefined);
  h.toastError.mockReset();
});

describe('HooksSettings list', () => {
  it('DW_2_1 lists hooks by event with source and file, and offers no edit or delete for plugin and managed hooks', () => {
    load([
      hookEntry({ source: 'user', command: 'u.sh' }),
      hookEntry({ source: 'project', file: '/proj/.claude/settings.json', command: 'p.sh' }),
      hookEntry({ source: 'local', file: '/proj/.claude/settings.local.json', command: 'l.sh', event: 'Stop' }),
      hookEntry({ source: 'plugin', file: '/plug/hooks/hooks.json', command: 'plug.sh', readOnly: true }),
      hookEntry({ source: 'managed', file: '/etc/managed.json', command: 'm.sh', readOnly: true }),
    ]);
    render(<HooksSettings />);
    // The page title, then one section heading per event.
    expect(screen.getAllByRole('heading', { level: 2 }).map((n) => n.textContent)).toEqual(['Hooks', 'Stop', 'SessionStart']);
    expect(screen.getAllByTestId('hook-source').map((n) => n.textContent)).toEqual(['Local', 'User', 'Project', 'Plugin', 'Managed']);
    expect(screen.getByText('/plug/hooks/hooks.json')).toBeTruthy();
    expect(screen.getByText('/proj/.claude/settings.local.json')).toBeTruthy();
    // 3 editable rows: edit + delete each; plugin and managed: none
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(3);
    const pluginRow = screen.getByText('plug.sh').closest('li')!;
    expect(within(pluginRow).queryByRole('button')).toBeNull();
  });

  it('shows matcher, type and timeout, and "all" when there is no matcher', () => {
    load([hookEntry({ matcher: 'Bash', timeout: 7 }), hookEntry({ command: 'other' })]);
    render(<HooksSettings />);
    expect(screen.getByText('Matcher: Bash')).toBeTruthy();
    expect(screen.getByText('Matcher: all')).toBeTruthy();
    expect(screen.getByText('7s timeout')).toBeTruthy();
  });

  it('an unknown event is labelled and read-only', () => {
    load([hookEntry({ event: 'FutureEvent', readOnly: true })]);
    render(<HooksSettings />);
    expect(screen.getByText('Unknown event (read-only)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('a hook type the form cannot edit can only be deleted', () => {
    load([hookEntry({ type: 'http', command: undefined, raw: { type: 'http', url: 'u' } })]);
    render(<HooksSettings />);
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });

  it('an empty hooks list shows the empty state', () => {
    load([]);
    render(<HooksSettings />);
    expect(screen.getByText('No hooks configured')).toBeTruthy();
  });

  it('shows loading while there is no data and the error when the read failed', () => {
    h.hooks.isLoading = true;
    const { unmount } = render(<HooksSettings />);
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Add hook' }) as HTMLButtonElement).disabled).toBe(true);
    unmount();
    h.hooks.isLoading = false;
    h.hooks.error = 'backend down';
    render(<HooksSettings />);
    expect(screen.getByRole('alert').textContent).toContain('Could not load hooks: backend down');
  });

  it('DW_2_8 a failed hooks query disables Add and offers a retry that re-reads', async () => {
    h.hooks.error = 'backend down';
    load([hookEntry()]);
    render(<HooksSettings />);
    expect((screen.getByRole('button', { name: 'Add hook' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Retry' }));
    expect(h.hooks.refresh).toHaveBeenCalledTimes(1);
  });

  it('DW_2_8 with the bridge disconnected the tab says so instead of loading forever', () => {
    h.hooks.isConnected = false;
    render(<HooksSettings />);
    expect(screen.getByText('Not connected. Reconnect to load this tab.')).toBeTruthy();
    expect(screen.queryByText('Loading…')).toBeNull();
    expect((screen.getByRole('button', { name: 'Add hook' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a disconnected bridge keeps showing the hooks already read', () => {
    h.hooks.isConnected = false;
    load([hookEntry({ command: 'kept.sh' })]);
    render(<HooksSettings />);
    expect(screen.getByText('kept.sh')).toBeTruthy();
    expect(screen.queryByText(/Not connected/)).toBeNull();
  });

  it('DW_2_4 reports an unreadable settings file in the tab', () => {
    load([], { unreadable: [{ file: '/proj/.claude/settings.json', reason: 'Unexpected token', scope: 'project' }] });
    render(<HooksSettings />);
    expect(screen.getByRole('alert').textContent).toContain('/proj/.claude/settings.json');
    expect(screen.getByRole('alert').textContent).toContain('Unexpected token');
  });
});

describe('HooksSettings open script', () => {
  it('opens an absolute script path in the editor, only that file', async () => {
    load([hookEntry({ command: '"/opt/hooks/run.sh" --x' }), hookEntry({ command: 'echo hi' })]);
    render(<HooksSettings />);
    const buttons = screen.getAllByRole('button', { name: 'Open script' });
    expect(buttons).toHaveLength(1);
    await userEvent.click(buttons[0]);
    expect(h.openFile).toHaveBeenCalledWith('/opt/hooks/run.sh');
  });

  it('a command that is not a path has no open button', () => {
    load([hookEntry({ command: 'node -e "1"' })]);
    render(<HooksSettings />);
    expect(screen.queryByRole('button', { name: 'Open script' })).toBeNull();
  });

  it('tells the user when the file cannot be opened', async () => {
    h.openFile.mockRejectedValue(new Error('missing'));
    load([hookEntry({ command: '/opt/gone.sh' })]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Open script' }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('Could not open /opt/gone.sh'));
  });
});

describe('HooksSettings add', () => {
  it('DW_2_2 adds a SessionStart command hook to the chosen scope', async () => {
    load([]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    const form = screen.getByRole('form', { name: 'Add hook' });
    await choose('Scope', 'Local');
    await choose('Event', 'SessionStart');
    await userEvent.type(within(form).getByLabelText('Command'), 'echo started');
    await userEvent.type(within(form).getByLabelText('Timeout (seconds)'), '10');
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(h.hooks.saveHooks).toHaveBeenCalledWith('local', {
      SessionStart: [{ hooks: [{ type: 'command', command: 'echo started', timeout: 10 }] }],
    });
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull());
  });

  it('adding keeps the scope\'s existing hooks and ignores other scopes', async () => {
    const mine = hookEntry({ command: 'keep' });
    load([mine, hookEntry({ source: 'project', command: 'not mine' })]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    await userEvent.type(screen.getByLabelText('Command'), 'new');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const [scope, hooks] = h.hooks.saveHooks.mock.calls[0];
    expect(scope).toBe('user');
    expect(JSON.stringify(hooks)).toContain('keep');
    expect(JSON.stringify(hooks)).not.toContain('not mine');
  });

  it('a prompt hook asks for a prompt, not a command', async () => {
    load([]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    await choose('Type', 'Prompt');
    expect(screen.queryByLabelText('Command')).toBeNull();
    await userEvent.type(screen.getByLabelText('Prompt'), 'is this ok?');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(h.hooks.saveHooks.mock.calls[0][1]).toEqual({ PreToolUse: [{ hooks: [{ type: 'prompt', prompt: 'is this ok?' }] }] });
  });

  it('the save button stays disabled and explains why until the draft is valid', async () => {
    load([]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(screen.queryByText('Enter a command')).toBeNull();
    await userEvent.type(screen.getByLabelText('Command'), 'x');
    await userEvent.type(screen.getByLabelText('Timeout (seconds)'), 'abc');
    expect(screen.getByText('Timeout must be a positive number')).toBeTruthy();
    expect(save.disabled).toBe(true);
    await userEvent.clear(screen.getByLabelText('Timeout (seconds)'));
    expect(save.disabled).toBe(false);
  });

  it('project and local are unavailable with no project open, so nothing can be saved to them', async () => {
    h.workingDirectory = null;
    load([]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    await userEvent.click(screen.getByRole('button', { name: 'Scope' }));
    expect((screen.getByRole('option', { name: 'Project' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('option', { name: 'Local' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('option', { name: 'User' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('DW_2_4 a scope whose file is unreadable is unavailable and shows why', async () => {
    load([], { unreadable: [{ file: '/proj/.claude/settings.json', reason: 'bad json', scope: 'project' }] });
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    await userEvent.click(screen.getByRole('button', { name: 'Scope' }));
    expect((screen.getByRole('option', { name: 'Project' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('option', { name: 'User' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('keeps the form open and shows the reason when the save is refused', async () => {
    h.hooks.saveHooks.mockRejectedValue(new Error('refusing to overwrite x'));
    load([]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    await userEvent.type(screen.getByLabelText('Command'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByText(/refusing to overwrite x/)).textContent).toContain('Could not save hooks');
    expect(screen.getByRole('form')).toBeTruthy();
  });

  it('cancel closes the form without saving', async () => {
    load([]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form')).toBeNull();
    expect(h.hooks.saveHooks).not.toHaveBeenCalled();
  });
});

describe('HooksSettings user-scope save with a user settings.local.json hook listed', () => {
  it('DW_2_2 add, edit and delete write only the settings.json hooks', async () => {
    const own = hookEntry({ command: 'own', raw: { type: 'command', command: 'own' } });
    const fromLocal = hookEntry({ command: 'localfile', file: '/home/.claude/settings.local.json', readOnly: true, inSaveFile: false, raw: { type: 'command', command: 'localfile' } });
    load([own, fromLocal]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    await userEvent.type(screen.getByLabelText('Command'), 'new');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.hooks.saveHooks).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(h.hooks.saveHooks.mock.calls[0][1])).not.toContain('localfile');
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await userEvent.type(screen.getByLabelText('Command'), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.hooks.saveHooks).toHaveBeenCalledTimes(2));
    expect(JSON.stringify(h.hooks.saveHooks.mock.calls[1][1])).not.toContain('localfile');
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = (await screen.findByText(/Delete this hook from/)).closest('[role="dialog"]') as HTMLElement;
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(h.hooks.saveHooks).toHaveBeenCalledTimes(3));
    expect(h.hooks.saveHooks.mock.calls[2][1]).toEqual({});
  });
});

describe('HooksSettings edit and delete', () => {
  it('editing opens the form filled in, locks scope and event, and saves the change in place', async () => {
    const e = hookEntry({ matcher: 'Bash', command: 'old', timeout: 3, raw: { type: 'command', command: 'old', timeout: 3, async: true }, group: { matcher: 'Bash' } });
    load([e]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const form = screen.getByRole('form', { name: 'Edit hook' });
    expect((within(form).getByLabelText('Scope') as HTMLSelectElement).disabled).toBe(true);
    expect((within(form).getByLabelText('Event') as HTMLSelectElement).disabled).toBe(true);
    expect((within(form).getByLabelText('Command') as HTMLInputElement).value).toBe('old');
    await userEvent.clear(within(form).getByLabelText('Command'));
    await userEvent.type(within(form).getByLabelText('Command'), 'new');
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(h.hooks.saveHooks).toHaveBeenCalledWith('user', {
      SessionStart: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'new', timeout: 3, async: true }] }],
    });
  });

  it('delete asks first and removes only after confirming', async () => {
    const a = hookEntry({ command: 'first' });
    const b = hookEntry({ command: 'second', raw: { type: 'command', command: 'second' } });
    load([a, b]);
    render(<HooksSettings />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    const dialog = await screen.findByText(/Delete this hook from/);
    expect(h.hooks.saveHooks).not.toHaveBeenCalled();
    const confirmButton = within(dialog.closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: 'Delete' });
    await userEvent.click(confirmButton);
    await waitFor(() => expect(h.hooks.saveHooks).toHaveBeenCalledWith('user', { SessionStart: [{ hooks: [b.raw] }] }));
  });

  it('DW_2_4 an edit still applies after a refetch replaced the entry objects', async () => {
    const e = hookEntry({ command: 'old' });
    load([e]);
    const { rerender } = render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    load([structuredClone(e)]);
    rerender(<HooksSettings />);
    const form = screen.getByRole('form', { name: 'Edit hook' });
    await userEvent.clear(within(form).getByLabelText('Command'));
    await userEvent.type(within(form).getByLabelText('Command'), 'new');
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(h.hooks.saveHooks).toHaveBeenCalledWith('user', { SessionStart: [{ hooks: [{ type: 'command', command: 'new' }] }] });
  });

  it('DW_2_4 an edit of a hook that is gone shows an error and sends nothing', async () => {
    const e = hookEntry({ command: 'old' });
    load([e]);
    const { rerender } = render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    load([hookEntry({ command: 'different', raw: { type: 'command', command: 'different' } })]);
    rerender(<HooksSettings />);
    await userEvent.click(within(screen.getByRole('form', { name: 'Edit hook' })).getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toContain('This hook changed on disk. Reload the list and try again.');
    expect(h.hooks.saveHooks).not.toHaveBeenCalled();
  });

  it('DW_2_4 a delete of a hook that is gone shows an error and sends nothing', async () => {
    load([hookEntry({ command: 'old' })]);
    const { rerender } = render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = (await screen.findByText(/Delete this hook from/)).closest('[role="dialog"]') as HTMLElement;
    load([]);
    rerender(<HooksSettings />);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('Could not save hooks: This hook changed on disk. Reload the list and try again.'));
    expect(h.hooks.saveHooks).not.toHaveBeenCalled();
  });

  it('declining the delete changes nothing', async () => {
    load([hookEntry()]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = (await screen.findByText(/Delete this hook from/)).closest('[role="dialog"]') as HTMLElement;
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(h.hooks.saveHooks).not.toHaveBeenCalled();
  });

  it('a refused delete is reported', async () => {
    h.hooks.saveHooks.mockRejectedValue(new Error('file locked'));
    load([hookEntry()]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = (await screen.findByText(/Delete this hook from/)).closest('[role="dialog"]') as HTMLElement;
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('Could not save hooks: file locked'));
  });
});

describe('disableAllHooks switch', () => {
  const toggle = () => screen.getByRole('switch', { name: 'Disable all hooks' });

  it('shows the current value and saves on change, to the user scope when nothing sets it', async () => {
    load([]);
    render(<HooksSettings />);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByTestId('disable-all-source')).toBeNull();
    await userEvent.click(toggle());
    expect(h.hooks.setDisableAllHooks).toHaveBeenCalledWith(true, 'user');
  });

  it('reflects an effective true value', () => {
    load([], { disableAllHooks: true });
    render(<HooksSettings />);
    expect(toggle().getAttribute('aria-checked')).toBe('true');
  });

  it('reports a refused save', async () => {
    h.hooks.setDisableAllHooks.mockRejectedValue(new Error('nope'));
    load([]);
    render(<HooksSettings />);
    await userEvent.click(toggle());
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('Could not save hooks: nope'));
    expect(toggle().hasAttribute('disabled')).toBe(false);
  });

  it('DW_2_5 names the winning source and writes to it by default', async () => {
    load([], { disableAllHooks: true, disableAllHooksSource: 'project' });
    render(<HooksSettings />);
    expect(screen.getByTestId('disable-all-source').textContent).toBe('Set by Project settings');
    expect(screen.getByRole('button', { name: 'Save to' }).textContent).toContain('Project');
    await userEvent.click(toggle());
    expect(h.hooks.setDisableAllHooks).toHaveBeenCalledWith(false, 'project');
  });

  it('DW_2_5 writes to the scope the user picks', async () => {
    load([], { disableAllHooks: true, disableAllHooksSource: 'project' });
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Save to' }));
    await userEvent.click(screen.getByRole('option', { name: 'Local' }));
    await userEvent.click(toggle());
    expect(h.hooks.setDisableAllHooks).toHaveBeenCalledWith(false, 'local');
  });

  it('DW_2_5 with no project open only the user scope is offered, even if a project layer wins', async () => {
    h.workingDirectory = null;
    load([], { disableAllHooks: true, disableAllHooksSource: 'project' });
    render(<HooksSettings />);
    expect(screen.getByRole('button', { name: 'Save to' }).textContent).toContain('User');
    await userEvent.click(screen.getByRole('button', { name: 'Save to' }));
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option').textContent).toContain('User');
  });

  it('DW_2_5 managed settings make the switch read-only with no scope picker', async () => {
    load([], { disableAllHooks: true, disableAllHooksSource: 'managed' });
    render(<HooksSettings />);
    expect(toggle().hasAttribute('disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save to' })).toBeNull();
    expect(screen.getByTestId('disable-all-source').textContent).toBe('Set by managed settings. It cannot be changed here.');
    await userEvent.click(toggle());
    expect(h.hooks.setDisableAllHooks).not.toHaveBeenCalled();
  });

  it('DW_2_5 the switch and picker are disabled while saving, so saves cannot overlap', async () => {
    let finish!: () => void;
    h.hooks.setDisableAllHooks.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    load([]);
    render(<HooksSettings />);
    await userEvent.click(toggle());
    expect(toggle().hasAttribute('disabled')).toBe(true);
    expect((screen.getByRole('button', { name: 'Save to' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(toggle());
    expect(h.hooks.setDisableAllHooks).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() => expect(toggle().hasAttribute('disabled')).toBe(false));
  });
});

describe('hooks strings', () => {
  const flat = (o: Record<string, unknown>, prefix = ''): string[] =>
    Object.entries(o).flatMap(([k, v]) =>
      typeof v === 'object' && v !== null ? flat(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`],
    );

  it('DW_2_5 every locale has the nav label and every customize.hooks string, non-empty', () => {
    const en = resources.en.settings as { nav: Record<string, string>; customize: { hooks: Record<string, unknown> } };
    const keys = flat(en.customize.hooks);
    expect(keys.length).toBeGreaterThan(30);
    for (const k of ['notFound', 'loadFailed', 'disableAll.scope', 'disableAll.source', 'disableAll.managed']) expect(keys, k).toContain(k);
    const locales = Object.entries(resources);
    expect(locales).toHaveLength(12);
    for (const [locale, bundle] of locales) {
      const s = bundle.settings as { nav: Record<string, string>; customize: { hooks: Record<string, unknown> } };
      expect(s.nav.hooks, `${locale} nav.hooks`).toBeTruthy();
      expect(flat(s.customize.hooks).sort(), `${locale} customize.hooks keys`).toEqual([...keys].sort());
      for (const k of keys) {
        const value = k.split('.').reduce<unknown>((acc, part) => (acc as Record<string, unknown>)[part], s.customize.hooks);
        expect(value, `${locale} customize.hooks.${k}`).toBeTruthy();
      }
    }
  });
});
