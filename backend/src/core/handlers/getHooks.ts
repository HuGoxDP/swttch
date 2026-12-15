import type { ConnectionManager } from '../../ws/connection-manager';
import type { Bridge } from '../../bridge/bridge-interface';
import type { IPCMessage } from '../types';
import { readHooks } from '../features/hooks';
import { MessageType } from '../../shared';

/** List every hook with its source and file. Payload: `{ workingDir?: string }`. */
export async function getHooksHandler(
  connectionId: string,
  message: IPCMessage,
  connections: ConnectionManager,
  _bridge: Bridge,
): Promise<void> {
  try {
    const result = await readHooks(message.payload?.workingDir);
    connections.sendTo(connectionId, MessageType.ACK, { requestId: message.requestId, status: 'ok', ...result });
  } catch (err) {
    connections.sendTo(connectionId, MessageType.ACK, {
      requestId: message.requestId,
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
