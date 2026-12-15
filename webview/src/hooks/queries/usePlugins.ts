import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useBridgeContext } from '@/contexts/BridgeContext';
import { MessageType, type GetPluginDetailsResponse } from '@/shared';

interface Ack {
  status?: string;
  error?: string;
  [key: string]: unknown;
}

/** The ACK's body when the backend said ok; otherwise throws the backend's reason so the query shows an error state. */
function okBody(res: unknown, fallback: string): Ack {
  const ack = res as Ack | undefined;
  if (ack?.status !== 'ok') throw new Error(ack?.error ?? fallback);
  return ack;
}

export interface UsePluginsResult {
  /** What `claude plugin list --json` printed, unedited; null until the first answer and after a failed one. */
  plugins: unknown;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  /** Enable or disable one plugin, then re-read the list. Rejects with the CLI's reason. */
  setEnabled: (name: string, enabled: boolean) => Promise<void>;
}

/** GET_PLUGINS / SET_PLUGIN_ENABLED for the Settings > Customize > Plugins tab. */
export function usePlugins(workingDir: string | null | undefined, available: boolean): UsePluginsResult {
  const { isConnected, send } = useBridgeContext();
  const queryClient = useQueryClient();
  const query = useQuery<unknown, Error>({
    queryKey: [MessageType.GET_PLUGINS, workingDir ?? null, available],
    enabled: isConnected,
    queryFn: async () =>
      okBody(await send(MessageType.GET_PLUGINS, { available, workingDir: workingDir ?? undefined }), 'Failed to load plugins').plugins,
  });

  const setEnabled = useCallback(
    async (name: string, enabled: boolean) => {
      let failure: Error | null = null;
      try {
        okBody(await send(MessageType.SET_PLUGIN_ENABLED, { name, enabled, workingDir: workingDir ?? undefined }), 'Failed to change the plugin');
      } catch (err) {
        failure = err instanceof Error ? err : new Error(String(err));
      }
      // Re-read either way: the CLI may have changed state before it failed.
      await queryClient.invalidateQueries({ queryKey: [MessageType.GET_PLUGINS] });
      if (failure) throw failure;
    },
    [send, workingDir, queryClient],
  );

  return {
    plugins: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error?.message ?? null,
    refresh: () => void query.refetch(),
    setEnabled,
  };
}

export interface UsePluginDetailsResult {
  data: GetPluginDetailsResponse | null;
  isLoading: boolean;
  error: string | null;
}

/** GET_PLUGIN_DETAILS for one plugin; asks nothing while `name` is null. */
export function usePluginDetails(name: string | null, workingDir: string | null | undefined): UsePluginDetailsResult {
  const { isConnected, send } = useBridgeContext();
  const query = useQuery<GetPluginDetailsResponse, Error>({
    queryKey: [MessageType.GET_PLUGIN_DETAILS, name, workingDir ?? null],
    enabled: isConnected && name !== null,
    queryFn: async () => {
      const body = okBody(await send(MessageType.GET_PLUGIN_DETAILS, { name, workingDir: workingDir ?? undefined }), 'Failed to load plugin details');
      return { text: typeof body.text === 'string' ? body.text : '', ...(typeof body.tokens === 'number' ? { tokens: body.tokens } : {}) };
    },
  });
  return { data: query.data ?? null, isLoading: query.isLoading, error: query.error?.message ?? null };
}

export interface UsePluginMarketplacesResult {
  /** What `claude plugin marketplace list --json` printed, unedited. */
  marketplaces: unknown;
  isLoading: boolean;
  error: string | null;
}

/** GET_PLUGIN_MARKETPLACES for the marketplaces section. */
export function usePluginMarketplaces(workingDir: string | null | undefined): UsePluginMarketplacesResult {
  const { isConnected, send } = useBridgeContext();
  const query = useQuery<unknown, Error>({
    queryKey: [MessageType.GET_PLUGIN_MARKETPLACES, workingDir ?? null],
    enabled: isConnected,
    queryFn: async () =>
      okBody(await send(MessageType.GET_PLUGIN_MARKETPLACES, { workingDir: workingDir ?? undefined }), 'Failed to load marketplaces').marketplaces,
  });
  return { marketplaces: query.data ?? null, isLoading: query.isLoading, error: query.error?.message ?? null };
}
