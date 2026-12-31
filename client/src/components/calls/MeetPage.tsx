import { useRef, useState } from 'react';
import type { GroupCall, LocalMedia } from 'chatly-sdk/calls';
import { Api } from '../../chat/api';
import { createGuestSDK } from '../../chat/createSDK';
import { createCalls, loadMediaServer } from '../../calls/createCalls';
import { GroupCallView } from './GroupCallView';
import { JoinPreview } from './JoinPreview';

/** For someone who opened a link, without an account. */
export function MeetPage({ linkId }: { linkId: string }) {
  const [name, setName] = useState('');
  const [status, setStatus] = useState<'choosing' | 'joining' | 'not-started' | 'waiting' | 'over'>('choosing');
  const [error, setError] = useState('');
  const [call, setCall] = useState<{ call: GroupCall; ownId: string } | null>(null);
  const waiting = useRef<AbortController>();

  const join = async (local: LocalMedia) => {
    setError('');
    setStatus('joining');
    const controller = new AbortController();
    waiting.current = controller;
    const api = new Api();
    const { sdk, transport } = createGuestSDK(api);
    try {
      const mediaServer = await loadMediaServer((await api.getConfig()).groupCalls);
      if (!mediaServer) throw new Error('This server has no group calls');
      const me = await sdk.createUser(`guest-${crypto.randomUUID().slice(0, 8)}`);
      await sdk.setCurrentUser(me);
      await sdk.publishKeys(); // So that those in the call can encrypt for this guest
      const { calls } = createCalls(sdk, transport, mediaServer);
      const joined = await calls.joinWithLink(linkId, { name, local, signal: controller.signal, onStatus: setStatus });
      joined.on('state', (state) => {
        if (state !== 'ended') return;
        setCall(null);
        setStatus('over');
        void calls.close().then(() => sdk.disconnect());
      });
      setCall({ call: joined, ownId: me.id });
    } catch (cause) {
      local.stop();
      await sdk.disconnect().catch(() => {});
      setStatus('over');
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  if (call) return <GroupCallView call={call.call} ownId={call.ownId} title="Meeting" nameOf={() => 'Someone'} />;
  if (status === 'over') {
    return (
      <div className="auth-container"><div className="auth-card">
        <h2>You are not in the meeting</h2>
        {error && <div className="error-message">{error}</div>}
        <button className="btn-primary" onClick={() => location.reload()}>Try again</button>
      </div></div>
    );
  }
  return (
    <div className="auth-container"><div className="auth-card">
      <div className="auth-header"><h1>Meeting</h1><p>The call is end-to-end encrypted.</p></div>
      {/* Stays, so that the camera goes on while waiting */}
      <JoinPreview>
        {(local, joined) =>
          status === 'choosing' ? (
            <form onSubmit={(event) => { event.preventDefault(); joined(); void join(local); }}>
              <input className="search-input" placeholder="Your name" aria-label="Your name" required maxLength={80} value={name}
                onChange={({ target }) => setName(target.value)} />
              <button className="btn-primary" disabled={!name.trim()}>Ask to join</button>
            </form>
          ) : (
            <p role="status">
              {status === 'not-started' ? 'The meeting has not started yet.' : status === 'waiting' ? 'A host will let you in soon.' : 'Connecting…'}{' '}
              <button className="btn-link" onClick={() => waiting.current?.abort()}>Cancel</button>
            </p>
          )
        }
      </JoinPreview>
    </div></div>
  );
}
