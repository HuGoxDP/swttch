import type { ConnectionManager } from '../../ws/connection-manager';
import type { Bridge } from '../../bridge/bridge-interface';
import type { IPCMessage } from '../types';
import { getPluginDetails, listPluginMarketplaces, listPlugins, setPluginEnabled } from '../features/plugins';
import { MessageType } from '../../shared';

/** The four Plugins-tab requests. Each answers one ACK `{requestId, status, ...}`; a CLI failure is `status: 'error'` with `error`. */

function ack(connections: ConnectionManager, connectionId: string, message: IPCMessage, body: Record<string, unknown>): void {
  connections.sendTo(connectionId, MessageType.ACK, { requestId: message.requestId, ...body });
}

/** The payload as an object, or null: a payload of the wrong type is an error, not coerced (Decision #2). */
function payloadOf(message: IPCMessage): Record<string, unknown> | null {
  const p = message.payload as unknown;
  if (p === undefined || p === null) return {};
  return typeof p === 'object' && !Array.isArray(p) ? (p as Record<string, unknown>) : null;
}

const BAD_PAYLOAD = { status: 'error', error: 'payload must be an object' };

/** Payload: `{ available?: boolean, workingDir?: string }`. */
export async function getPluginsHandler(
  connectionId: string,
  message: IPCMessage,
  connections: ConnectionManager,
  _bridge: Bridge,
): Promise<void> {
  const p = payloadOf(message);
  if (!p) return ack(connections, connectionId, message, { ...BAD_PAYLOAD, plugins: [] });
  const result = await listPlugins(p.available, p.workingDir);
  ack(connections, connectionId, message, { status: result.error ? 'error' : 'ok', ...result });
}

/** Payload: `{ name: string, enabled: boolean, scope?: string, workingDir?: string }`. */
export async function setPluginEnabledHandler(
  connectionId: string,
  message: IPCMessage,
  connections: ConnectionManager,
  _bridge: Bridge,
): Promise<void> {
  const p = payloadOf(message);
  ack(connections, connectionId, message, p ? await setPluginEnabled(p.name, p.enabled, p.workingDir, p.scope) : BAD_PAYLOAD);
}

/** Payload: `{ name: string, workingDir?: string }`. */
export async function getPluginDetailsHandler(
  connectionId: string,
  message: IPCMessage,
  connections: ConnectionManager,
  _bridge: Bridge,
): Promise<void> {
  const p = payloadOf(message);
  if (!p) return ack(connections, connectionId, message, BAD_PAYLOAD);
  try {
    ack(connections, connectionId, message, { status: 'ok', ...(await getPluginDetails(p.name, p.workingDir)) });
  } catch (err) {
    ack(connections, connectionId, message, { status: 'error', error: err instanceof Error ? err.message : String(err) });
  }
}

/** Payload: `{ workingDir?: string }`. */
export async function getPluginMarketplacesHandler(
  connectionId: string,
  message: IPCMessage,
  connections: ConnectionManager,
  _bridge: Bridge,
): Promise<void> {
  const p = payloadOf(message);
  if (!p) return ack(connections, connectionId, message, { ...BAD_PAYLOAD, marketplaces: [] });
  const result = await listPluginMarketplaces(p.workingDir);
  ack(connections, connectionId, message, { status: result.error ? 'error' : 'ok', ...result });
}
