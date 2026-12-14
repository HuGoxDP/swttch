import { useCallback, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useBridgeContext } from '@/contexts/BridgeContext';
import { MessageType } from '@/shared';
import { parseContextUsage, type ContextUsage } from '@/utils/parseContextUsage';

interface RawContextReportResponse {
  status?: string;
  raw?: string | null;
  error?: string | null;
}

/** A failed report. Carries the CLI's stdout (when there was any) so the UI can still show it. */
class ContextReportError extends Error {
  constructor(message: string, readonly raw: string | null) {
    super(message);
  }
}

export interface ContextReport {
  /** The parsed report, or null while loading, on error, or when the text is not a `/context` report. */
  usage: ContextUsage | null;
  /** The CLI's stdout, unedited. Shown as preformatted text when {@link usage} is null. */
  raw: string | null;
  /** The CLI's failure text, verbatim. */
  error: string | null;
  loading: boolean;
  /** Re-run `/context`, bypassing the backend's 60s cache. */
  refresh(): void;
}

/**
 * GET_CONTEXT_REPORT query: what Claude Code loads into every request (MCP tools, skills, agents,
 * memory files) with token costs, parsed from `claude -p "/context"`. The query is shared by every
 * Customize tab, so switching tabs does not re-run the CLI.
 */
export function useContextReport(workingDir: string | null | undefined): ContextReport {
  const { isConnected, send } = useBridgeContext();
  const forceNext = useRef(false);

  const query = useQuery<{ raw: string }, ContextReportError>({
    queryKey: [MessageType.GET_CONTEXT_REPORT, workingDir ?? null],
    enabled: isConnected,
    // The backend caches 60s too; failures are not cached there, so do not retry them here either.
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const refresh = forceNext.current;
      forceNext.current = false;
      const res = (await send(MessageType.GET_CONTEXT_REPORT, {
        workingDir: workingDir ?? undefined,
        refresh,
      })) as RawContextReportResponse | undefined;
      const raw = typeof res?.raw === 'string' ? res.raw : null;
      if (res?.status !== 'ok' || raw === null) {
        throw new ContextReportError(res?.error || 'Failed to load context report', raw);
      }
      return { raw };
    },
  });

  const raw = query.data?.raw ?? query.error?.raw ?? null;
  const usage = useMemo(() => (query.data ? parseContextUsage(query.data.raw) : null), [query.data]);
  const { refetch } = query;
  const refresh = useCallback(() => {
    forceNext.current = true;
    void refetch();
  }, [refetch]);

  return {
    usage,
    raw,
    error: query.error ? query.error.message : null,
    loading: query.isFetching,
    refresh,
  };
}
