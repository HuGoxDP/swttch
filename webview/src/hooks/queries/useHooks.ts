import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useBridgeContext } from '@/contexts/BridgeContext';
import { MessageType, type GetHooksResponse, type HookScope } from '@/shared';

interface AckResponse extends Partial<GetHooksResponse> {
  status?: string;
  error?: string;
}

export interface UseHooksResult {
  /** Null until the first answer, and after a failed one. */
  data: GetHooksResponse | null;
  isLoading: boolean;
  error: string | null;
  isConnected: boolean;
  refresh: () => void;
  /** Write the scope's whole `hooks` object. Rejects with the backend's reason when the save is refused. */
  saveHooks: (scope: HookScope, hooks: Record<string, unknown[]>) => Promise<void>;
  /** Switch every hook off or on in the file `scope` names (default user). Rejects with the backend's reason. */
  setDisableAllHooks: (disabled: boolean, scope?: HookScope) => Promise<void>;
}

/** GET_HOOKS / SAVE_HOOKS for the Settings > Customize > Hooks tab. A save re-reads the list. */
export function useHooks(workingDir: string | null | undefined): UseHooksResult {
  const { isConnected, send } = useBridgeContext();
  const queryClient = useQueryClient();
  const queryKey = [MessageType.GET_HOOKS, workingDir ?? null];

  const query = useQuery<GetHooksResponse, Error>({
    queryKey,
    enabled: isConnected,
    queryFn: async () => {
      const res = (await send(MessageType.GET_HOOKS, { workingDir: workingDir ?? undefined })) as AckResponse | undefined;
      if (res?.status !== 'ok' || !Array.isArray(res.entries)) throw new Error(res?.error ?? 'Failed to load hooks');
      return {
        entries: res.entries,
        disableAllHooks: res.disableAllHooks === true,
        disableAllHooksSource: ['user', 'project', 'local', 'managed'].includes(res.disableAllHooksSource as string) ? res.disableAllHooksSource! : null,
        unreadable: Array.isArray(res.unreadable) ? res.unreadable : [],
      };
    },
  });

  const write = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = (await send(MessageType.SAVE_HOOKS, { ...payload, workingDir: workingDir ?? undefined })) as AckResponse | undefined;
      // Re-read either way: a refused save can still mean the file changed under us.
      await queryClient.invalidateQueries({ queryKey: [MessageType.GET_HOOKS] });
      if (res?.status !== 'ok') throw new Error(res?.error ?? 'Failed to save hooks');
    },
    [send, workingDir, queryClient],
  );

  const saveHooks = useCallback((scope: HookScope, hooks: Record<string, unknown[]>) => write({ scope, hooks }), [write]);
  const setDisableAllHooks = useCallback(
    (disabled: boolean, scope: HookScope = 'user') => write({ scope, disableAllHooks: disabled }),
    [write],
  );

  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error?.message ?? null,
    isConnected,
    refresh: () => void query.refetch(),
    saveHooks,
    setDisableAllHooks,
  };
}
