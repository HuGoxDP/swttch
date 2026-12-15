import type { ConnectionManager } from '../../ws/connection-manager';
import type { Bridge } from '../../bridge/bridge-interface';
import type { IPCMessage } from '../types';
import { isTestSponsorOn, setTestSponsor } from '../features/test-sponsor';
import { MessageType } from '../../shared';

/** Turn the local test sponsorship on or off. Payload: `{ on: boolean }`. */
export async function setTestSponsorHandler(
  connectionId: string,
  message: IPCMessage,
  connections: ConnectionManager,
  _bridge: Bridge,
): Promise<void> {
  const on = (message.payload as { on?: unknown } | undefined)?.on;
  if (typeof on !== 'boolean') {
    connections.sendTo(connectionId, MessageType.ACK, {
      requestId: message.requestId,
      status: 'error',
      error: 'on must be a boolean',
    });
    return;
  }
  try {
    await setTestSponsor(on);
    connections.sendTo(connectionId, MessageType.ACK, {
      requestId: message.requestId,
      status: 'ok',
      testSponsor: await isTestSponsorOn(),
    });
  } catch (err) {
    connections.sendTo(connectionId, MessageType.ACK, {
      requestId: message.requestId,
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
