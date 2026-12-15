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

/** Which of the two GET_PLUGINS reads a query key is for; the slow `--available` read never shares a key with the installed list. */
type PluginsRead = 'installed' | 'available';

export interface UsePluginsResult {
  /** What `claude plugin list --json` printed for the installed list, unedited; null until the first answer and after a failed one. */
  plugins: unknown;
  isLoading: boolean;
  error: string | null;
  isConnected: boolean;
  /** True when the CLI's `plugin enable`/`disable` accept `--scope`. False until the first answer. */
  scopeSupported: boolean;
  refresh: () => void;
  /** The slow `--available` read; asks nothing unless `available` was passed. `data` is the CLI's `{installed, available}`, unedited. */
  available: { data: unknown; isLoading: boolean; error: string | null; refresh: () => void };
  /** Enable or disable one plugin (in `scope` when given), then re-read the installed list only. Rejects with the CLI's reason. */
  setEnabled: (name: string, enabled: boolean, scope?: string) => Promise<void>;
}

/** GET_PLUGINS / SET_PLUGIN_ENABLED for the Settings > Customize > Plugins tab. */
export function usePlugins(workingDir: string | null | undefined, showAvailable: boolean): UsePluginsResult {
  const { isConnected, send } = useBridgeContext();
  const queryClient = useQueryClient();
  const keyFor = (read: PluginsRead) => [MessageType.GET_PLUGINS, workingDir ?? null, read];

  const installedQuery = useQuery<{ plugins: unknown; scopeSupported: boolean }, Error>({
    queryKey: keyFor('installed'),
    enabled: isConnected,
    queryFn: async () => {
      const body = okBody(await send(MessageType.GET_PLUGINS, { available: false, workingDir: workingDir ?? undefined }), 'Failed to load plugins');
      return { plugins: body.plugins, scopeSupported: body.scopeSupported === true };
    },
  });
  const availableQuery = useQuery<unknown, Error>({
    queryKey: keyFor('available'),
    enabled: isConnected && showAvailable,
    queryFn: async () =>
      okBody(await send(MessageType.GET_PLUGINS, { available: true, workingDir: workingDir ?? undefined }), 'Failed to load plugins').plugins,
  });

  const setEnabled = useCallback(
    async (name: string, enabled: boolean, scope?: string) => {
      let failure: Error | null = null;
      try {
        okBody(
          await send(MessageType.SET_PLUGIN_ENABLED, { name, enabled, workingDir: workingDir ?? undefined, ...(scope ? { scope } : {}) }),
          'Failed to change the plugin',
        );
      } catch (err) {
        failure = err instanceof Error ? err : new Error(String(err));
      }
      // Re-read either way (the CLI may have changed state before it failed), but only the cheap installed list.
      await queryClient.invalidateQueries({ queryKey: [MessageType.GET_PLUGINS, workingDir ?? null, 'installed'] });
      if (failure) throw failure;
    },
    [send, workingDir, queryClient],
  );

  return {
    plugins: installedQuery.data?.plugins ?? null,
    isLoading: installedQuery.isLoading,
    error: installedQuery.error?.message ?? null,
    isConnected,
    scopeSupported: installedQuery.data?.scopeSupported ?? false,
    refresh: () => void installedQuery.refetch(),
    available: {
      data: availableQuery.data ?? null,
      isLoading: availableQuery.isLoading,
      error: availableQuery.error?.message ?? null,
      refresh: () => void availableQuery.refetch(),
    },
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
