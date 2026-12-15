import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { GetHooksResponse, HookEntry } from '@/shared';
import { SETTING_BUTTON_CLASS, SETTING_INPUT_CLASS } from '../../../common';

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
}));
vi.mock('@/hooks/queries/useHooks', () => ({ useHooks: () => h.hooks }));
vi.mock('@/contexts/WorkingDirContext', () => ({ useWorkingDir: () => ({ workingDirectory: h.workingDirectory }) }));
vi.mock('@/adapters', () => ({ getAdapter: () => ({ openFile: vi.fn().mockResolvedValue(undefined) }) }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }));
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

const load = (entries: HookEntry[], extra: Partial<GetHooksResponse> = {}) => {
  h.hooks.data = { entries, disableAllHooks: false, disableAllHooksSource: null, unreadable: [], ...extra };
};
const classesOf = (cls: string) => cls.split(' ');

beforeEach(() => {
  h.hooks.data = null;
  h.hooks.isLoading = false;
  h.hooks.error = null;
  h.hooks.isConnected = true;
  h.hooks.refresh.mockReset();
  h.hooks.saveHooks.mockReset().mockResolvedValue(undefined);
  h.hooks.setDisableAllHooks.mockReset().mockResolvedValue(undefined);
  h.workingDirectory = '/proj';
});

describe('DW-3.1 structure: every row and list sits in a SettingSection', () => {
  it('each event list and the disable-all row are inside a section card, headed by the shared h2', () => {
    load([hookEntry({ command: 'a.sh' }), hookEntry({ command: 'b.sh', event: 'Stop' })]);
    const { container } = render(<HooksSettings />);
    for (const [command, event] of [['a.sh', 'SessionStart'], ['b.sh', 'Stop']]) {
      const section = screen.getByText(command).closest('section')!;
      expect(within(section).getByRole('heading', { level: 2 }).textContent).toBe(event);
    }
    expect(screen.getByText('Disable all hooks').closest('section')).not.toBeNull();
    // The hand-made bordered list is gone.
    expect(container.querySelector('.divide-y')).toBeNull();
  });

  it('loading, not-connected and empty notices sit in a section too', () => {
    h.hooks.isLoading = true;
    const { unmount } = render(<HooksSettings />);
    expect(screen.getByText('Loading…').closest('section')).not.toBeNull();
    unmount();
    h.hooks.isLoading = false;
    h.hooks.isConnected = false;
    const second = render(<HooksSettings />);
    expect(screen.getByText(/Not connected/).closest('section')).not.toBeNull();
    second.unmount();
    h.hooks.isConnected = true;
    load([]);
    render(<HooksSettings />);
    expect(screen.getByText('No hooks configured').closest('section')).not.toBeNull();
  });

  it('Retry and Add share one button style with a focus-visible ring', () => {
    h.hooks.error = 'backend down';
    render(<HooksSettings />);
    const retry = screen.getByRole('button', { name: 'Retry' });
    const add = screen.getByRole('button', { name: 'Add hook' });
    for (const btn of [retry, add]) {
      for (const c of classesOf(SETTING_BUTTON_CLASS)) expect(btn.classList.contains(c), c).toBe(true);
    }
    expect(SETTING_BUTTON_CLASS).toContain('focus-visible:ring-2');
  });
});

describe('DW-3.2 hook form', () => {
  it('is a card (section) headed by its title, with the shared Select and shared input class and no native select', async () => {
    load([]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    const form = screen.getByRole('form', { name: 'Add hook' });
    expect(form.closest('section')).not.toBeNull();
    expect(within(form.closest('section')!).getByRole('heading', { level: 2 }).textContent).toBe('Add hook');
    expect(form.querySelector('select')).toBeNull();
    for (const name of ['Scope', 'Event', 'Type']) {
      expect(within(form).getByRole('button', { name }).getAttribute('aria-haspopup')).toBe('listbox');
    }
    const field = within(form).getByLabelText('Matcher');
    for (const c of classesOf(SETTING_INPUT_CLASS)) expect(field.classList.contains(c), c).toBe(true);
    expect(field.classList.contains('w-full')).toBe(true);
  });

  it('autofocuses its first field: the scope for an add, the matcher for an edit (scope and event are locked)', async () => {
    load([hookEntry()]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Scope' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Matcher'));
  });

  it('returns focus to the control that opened it on cancel', async () => {
    load([hookEntry()]);
    render(<HooksSettings />);
    const add = screen.getByRole('button', { name: 'Add hook' });
    await userEvent.click(add);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form')).toBeNull();
    expect(document.activeElement).toBe(add);
    const edit = screen.getByRole('button', { name: 'Edit' });
    await userEvent.click(edit);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(edit);
  });

  it('returns focus to the opener after a successful save too', async () => {
    load([]);
    render(<HooksSettings />);
    const add = screen.getByRole('button', { name: 'Add hook' });
    await userEvent.click(add);
    await userEvent.type(screen.getByLabelText('Command'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull());
    expect(document.activeElement).toBe(add);
  });

  it('shows a saving state while the write is in flight, and the form is marked busy', async () => {
    let finish: () => void = () => {};
    h.hooks.saveHooks.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    load([]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    await userEvent.type(screen.getByLabelText('Command'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    const saving = await screen.findByRole('button', { name: 'Saving…' });
    expect((saving as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('form').getAttribute('aria-busy')).toBe('true');
    finish();
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull());
  });

  it('marks the field a problem belongs to aria-invalid and points aria-describedby at the message', async () => {
    load([]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    const command = screen.getByLabelText('Command');
    const timeout = screen.getByLabelText('Timeout (seconds)');
    // Untouched: no scolding.
    expect(command.getAttribute('aria-invalid')).toBeNull();
    await userEvent.type(command, 'x');
    await userEvent.type(timeout, 'abc');
    const message = screen.getByText('Timeout must be a positive number');
    expect(timeout.getAttribute('aria-invalid')).toBe('true');
    expect(timeout.getAttribute('aria-describedby')).toBe(message.id);
    expect(command.getAttribute('aria-invalid')).toBeNull();
    await userEvent.clear(timeout);
    expect(timeout.getAttribute('aria-invalid')).toBeNull();
    expect(timeout.getAttribute('aria-describedby')).toBeNull();
    await userEvent.clear(command);
    // Emptied again, the draft equals the untouched form, which is not scolded; touching another field is.
    await userEvent.type(screen.getByLabelText('Matcher'), 'Bash');
    const missing = screen.getByText('Enter a command');
    expect(command.getAttribute('aria-invalid')).toBe('true');
    expect(command.getAttribute('aria-describedby')).toBe(missing.id);
  });

  it('a prompt hook marks the prompt field, not a command field', async () => {
    load([]);
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    await userEvent.click(screen.getByRole('button', { name: 'Type' }));
    await userEvent.click(screen.getByRole('option', { name: 'Prompt' }));
    const prompt = screen.getByLabelText('Prompt');
    await userEvent.type(prompt, 'a');
    await userEvent.clear(prompt);
    expect(prompt.getAttribute('aria-invalid')).toBe('true');
    expect(prompt.getAttribute('aria-describedby')).toBe(screen.getByText('Enter a prompt').id);
  });
});

describe('DW-3.2 hook rows', () => {
  const LONG = `node "C:\\Users\\Someone With Spaces\\AppData\\Local\\Programs\\tool\\bin\\run-hook.js" --flag ${'x'.repeat(120)}`;

  it('matches the card padding, wraps its text and actions at narrow widths, and does not squeeze the text', () => {
    load([hookEntry()]);
    render(<HooksSettings />);
    const row = screen.getByText('echo hi').closest('li')!;
    expect(row.classList.contains('py-4')).toBe(true);
    const layout = row.firstElementChild as HTMLElement;
    expect(layout.classList.contains('flex-wrap')).toBe(true);
    // Neither the text column nor the buttons may force the other off the line.
    expect(layout.firstElementChild!.classList.contains('min-w-0')).toBe(true);
    expect((layout.lastElementChild as HTMLElement).classList.contains('flex-wrap')).toBe(true);
  });

  it('clamps a long command to three lines with a title, and an expand control toggles it', async () => {
    load([hookEntry({ command: LONG })]);
    render(<HooksSettings />);
    const body = screen.getByText(LONG);
    expect(body.classList.contains('line-clamp-3')).toBe(true);
    expect(body.getAttribute('title')).toBe(LONG);
    const more = screen.getByRole('button', { name: 'Show more' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(more.getAttribute('aria-controls')).toBe(body.id);
    await userEvent.click(more);
    expect(body.classList.contains('line-clamp-3')).toBe(false);
    const less = screen.getByRole('button', { name: 'Show less' });
    expect(less.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(less);
    expect(body.classList.contains('line-clamp-3')).toBe(true);
  });

  it('offers no expand control for a short command, and offers one for a command of many short lines', () => {
    load([hookEntry({ command: 'echo hi' }), hookEntry({ command: 'a\nb\nc\nd\ne', event: 'Stop' })]);
    render(<HooksSettings />);
    expect(screen.getAllByRole('button', { name: 'Show more' })).toHaveLength(1);
    expect(screen.getByText('echo hi').closest('li')!.querySelector('[aria-expanded]')).toBeNull();
  });

  it('expanding one hook leaves the others clamped', async () => {
    load([hookEntry({ command: LONG }), hookEntry({ command: `${LONG} second`, event: 'Stop' })]);
    render(<HooksSettings />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Show more' })[0]);
    expect(screen.getAllByRole('button', { name: 'Show more' })).toHaveLength(1);
  });

  it('shows the type translated, falling back to the raw type for one without a translation', () => {
    load([
      hookEntry({ type: 'command' }),
      hookEntry({ type: 'prompt', command: undefined, prompt: 'p?', raw: { type: 'prompt', prompt: 'p?' }, event: 'Stop' }),
      hookEntry({ type: 'http', command: undefined, raw: { type: 'http' }, event: 'Stop' }),
    ]);
    render(<HooksSettings />);
    expect(screen.getByText('Command')).toBeTruthy();
    expect(screen.getByText('Prompt')).toBeTruthy();
    expect(screen.getByText('http', { selector: 'span' })).toBeTruthy();
  });

  it('shows the source as a SettingBadge chip', () => {
    load([hookEntry({ source: 'project', file: '/proj/.claude/settings.json' })]);
    render(<HooksSettings />);
    const badge = within(screen.getByTestId('hook-source')).getByRole('img');
    expect(badge.textContent).toBe('Project');
    expect(badge.getAttribute('aria-label')).toBe('Project');
  });
});

describe('DW-3.2 unreadable-file alert', () => {
  const PATH = `C:\\Users\\Someone With A Very Long Name\\AppData\\Roaming\\${'Nested Folder\\'.repeat(12)}settings.json`;

  it('breaks a very long Windows path instead of overflowing', () => {
    load([], { unreadable: [{ file: PATH, reason: 'bad json', scope: 'user' }] });
    render(<HooksSettings />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(PATH);
    expect(alert.classList.contains('break-all')).toBe(true);
  });

  it('shows the message once: the form for that scope points back to the alert instead of repeating the path', async () => {
    load([], { unreadable: [{ file: PATH, reason: 'bad json', scope: 'user' }] });
    render(<HooksSettings />);
    await userEvent.click(screen.getByRole('button', { name: 'Add hook' }));
    expect(screen.getAllByText((_, el) => !!el && el.children.length === 0 && (el.textContent ?? '').includes(PATH))).toHaveLength(1);
    expect(screen.getByText("This scope's file cannot be read. See the message above.")).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
