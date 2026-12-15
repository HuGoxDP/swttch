/** Where a hook comes from. Only user, project and local can be edited from the UI. */
export type HookSource = 'user' | 'project' | 'local' | 'plugin' | 'managed';

/** The scopes SAVE_HOOKS can write. */
export type HookScope = 'user' | 'project' | 'local';

export const HOOK_SCOPES: readonly HookScope[] = ['user', 'project', 'local'];

/** Hook events the CLI knows. An event outside this list is shown read-only and passed through untouched. */
export const HOOK_EVENTS: readonly string[] = [
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'PermissionDenied',
  'UserPromptSubmit',
  'Notification',
  'Stop',
  'StopFailure',
  'SubagentStart',
  'SubagentStop',
  'TaskCreated',
  'TaskCompleted',
  'TeammateIdle',
  'SessionStart',
  'SessionEnd',
  'PreCompact',
  'PostCompact',
  'InstructionsLoaded',
  'ConfigChange',
  'CwdChanged',
  'FileChanged',
  'WorktreeCreate',
  'WorktreeRemove',
  'Elicitation',
  'ElicitationResult',
  'Setup',
];

/** One hook, flattened out of a settings `hooks` object. */
export interface HookEntry {
  event: string;
  matcher?: string;
  /** `command`, `prompt`, ... as the CLI wrote it; */
  type: string;
  command?: string;
  prompt?: string;
  timeout?: number;
  source: HookSource;
  file: string;
  readOnly: boolean;
  /** True when the entry lives in the file SAVE_HOOKS writes for its source. A save rebuilds the file from these entries only. */
  inSaveFile: boolean;
  /** The hook object exactly as the file holds it, so an edit can put back every field the UI does not know. */
  raw: Record<string, unknown>;
  /** The matcher group the hook sits in, minus its `hooks` array (`matcher` and any field this UI does not know), so rebuilding the file keeps them. */
  group: Record<string, unknown>;
}

export interface UnreadableHooksFile {
  file: string;
  reason: string;
  /** The scope whose save would write this file, when it is one; absent for files the UI never writes. */
  scope?: HookScope;
}

/** The layer whose `disableAllHooks` is the effective one, or null when no layer sets it. */
export type DisableAllHooksSource = 'user' | 'project' | 'local' | 'managed';

export interface GetHooksResponse {
  entries: HookEntry[];
  disableAllHooks: boolean;
  /** Which layer sets the effective `disableAllHooks`; null when none does. */
  disableAllHooksSource: DisableAllHooksSource | null;
  unreadable: UnreadableHooksFile[];
}
