import { useCallback, useEffect, useState } from 'react';
import type { GroupCallDirectory } from 'chatly-sdk';
import type { Call, CallManager, GroupCall, GroupCallInfo, LocalMedia, MissedCall } from 'chatly-sdk/calls';
import { createCalls, loadMediaServer } from './createCalls';
import type { Client } from '../hooks/useChatSDK';

/** The calls of the signed-in user. */
export function useCalls(client: Client | null, groupIds: string[]) {
  const [manager, setManager] = useState<{ calls: CallManager; directory: GroupCallDirectory } | null>(null);
  const [groupCalls, setGroupCalls] = useState(false);
  const [call, setCall] = useState<Call | null>(null);
  const [incoming, setIncoming] = useState<Call | null>(null);
  const [groupCall, setGroupCall] = useState<GroupCall | null>(null);
  /** Who is in the call of each group */
  const [inCall, setInCall] = useState<Record<string, string[]>>({});
  const [notice, setNotice] = useState('');

  const follow = useCallback((started: Call) => {
    setCall(started);
    started.on('state', (state) => {
      if (state !== 'ended') return;
      setCall(null);
      if (started.endReason !== 'hung-up' && started.endReason !== 'cancelled') setNotice(`Call ended: ${started.endReason}`);
    });
  }, []);

  useEffect(() => {
    if (!client) return;
    let created: CallManager | undefined;
    let isOver = false;
    void (async () => {
      const config = await client.api.getConfig();
      const mediaServer = await loadMediaServer(config.groupCalls);
      if (isOver) return;
      const result = createCalls(client.sdk, client.transport, mediaServer);
      created = result.calls;
      setGroupCalls(config.groupCalls);
      created.on('incoming', (ringing: Call) => {
        setIncoming(ringing);
        ringing.on('state', (state) => {
          if (state !== 'ringing') setIncoming((shown) => (shown === ringing ? null : shown));
          // Also when both called each other, and nobody had to press a button
          if (state === 'connecting') follow(ringing);
        });
      });
      created.on('missed', ({ contactId }: MissedCall) => setNotice(`Missed call from ${client.nameOf(contactId)}`));
      created.on('group-call', ({ groupId, participants }: GroupCallInfo) =>
        setInCall((known) => ({ ...known, [groupId]: participants }))
      );
      setManager(result);
    })().catch((cause) => setNotice(`Calls do not work: ${cause.message}`));
    return () => {
      isOver = true;
      void created?.close();
      setManager(null);
    };
  }, [client, follow]);

  // Is there a call already?
  const ids = groupIds.join();
  useEffect(() => {
    if (!manager || !groupCalls || !ids) return;
    for (const id of ids.split(',')) {
      manager.calls.groupCallParticipants(id).then((participants) => setInCall((known) => ({ ...known, [id]: participants })), () => {});
    }
  }, [manager, groupCalls, ids]);

  const run = useCallback(async (action: () => Promise<void>) => {
    setNotice('');
    await action().catch((cause) => setNotice(cause instanceof Error ? cause.message : String(cause)));
  }, []);

  const start = useCallback(
    (contactId: string, video: boolean) =>
      run(async () => {
        const started = await manager!.calls.call(contactId, { video });
        follow(started);
        await started.local.turnOnMicrophone();
        if (video) await started.local.turnOnCamera();
      }),
    [manager, follow, run]
  );

  const accept = useCallback(
    (ringing: Call, video: boolean) =>
      run(async () => {
        await ringing.local.turnOnMicrophone();
        if (video) await ringing.local.turnOnCamera();
        await ringing.accept();
      }),
    [run]
  );

  const show = useCallback((joined: GroupCall) => {
    setGroupCall(joined);
    joined.on('state', (state) => {
      if (state !== 'ended') return;
      setGroupCall(null);
      if (joined.endReason !== 'left') setNotice(`You are not in the call anymore: ${joined.endReason}`);
    });
  }, []);

  const join = useCallback(
    (groupId: string, local: LocalMedia) =>
      run(async () => show(await manager!.calls.joinGroupCall(groupId, { local }))),
    [manager, run, show]
  );

  return {
    isReady: manager !== null, directory: manager?.directory, groupCalls,
    call, incoming, groupCall, inCall, notice, clearNotice: () => setNotice(''), start, accept, join,
  };
}
