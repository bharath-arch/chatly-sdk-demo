import { serverGroupCalls, serverIceServers } from 'chatly-sdk';
import type { ChatSDK, WebSocketClient } from 'chatly-sdk';
import { CallManager } from 'chatly-sdk/calls';
import type { MediaServer } from 'chatly-sdk/calls';

/** LiveKit's client is large, so it is only loaded if the server has a LiveKit server. */
export async function loadMediaServer(groupCalls: boolean): Promise<MediaServer | undefined> {
  return groupCalls ? new (await import('chatly-sdk/calls/livekit')).LiveKitMediaServer() : undefined;
}

/** Makes and receives calls. One at a time per `ChatSDK`: close it before you make another. */
export function createCalls(sdk: ChatSDK, transport: WebSocketClient, mediaServer: MediaServer | undefined) {
  const directory = serverGroupCalls(transport);
  const calls = new CallManager(sdk, {
    iceServers: serverIceServers(transport),
    ...(mediaServer && { mediaServer, groupCalls: directory }),
  });
  return { calls, directory };
}
