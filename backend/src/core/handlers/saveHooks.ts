import type { ConnectionManager } from '../../ws/connection-manager';
import type { Bridge } from '../../bridge/bridge-interface';
import type { IPCMessage } from '../types';
import { saveHooks } from '../features/hooks';
import { MessageType } from '../../shared';

/** Save hooks into one scope's file. Payload: `{ scope, hooks?, disableAllHooks?, workingDir? }`. */
export async function saveHooksHandler(
  connectionId: string,
  message: IPCMessage,
  connections: ConnectionManager,
  _bridge: Bridge,
): Promise<void> {
  const payload = message.payload as Record<string, unknown> | null | undefined;
  let result: { status: 'ok' | 'error'; error?: string };
  try {
    result = payload && typeof payload === 'object'
      ? await saveHooks({ scope: payload.scope, hooks: payload.hooks, disableAllHooks: payload.disableAllHooks }, payload.workingDir)
      : { status: 'error', error: 'payload must be an object' };
  } catch (err) {
    result = { status: 'error', error: err instanceof Error ? err.message : String(err) };
  }
  connections.sendTo(connectionId, MessageType.ACK, { requestId: message.requestId, ...result });
}
