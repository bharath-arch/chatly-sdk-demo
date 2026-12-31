import type { Call, CallState } from 'chatly-sdk/calls';
import { useEvents } from '../../calls/useEvents';
import { Controls } from './Controls';
import { OwnCamera, Sound, Video } from './Media';

const STATE_TEXT: Record<CallState, string> = {
  calling: 'Calling…',
  ringing: 'Ringing…',
  connecting: 'Connecting…',
  connected: 'Connected',
  reconnecting: 'The connection was lost. Trying again…',
  ended: 'Ended',
};

export function IncomingCall({ call, name, onAccept }: { call: Call; name: string; onAccept: (video: boolean) => void }) {
  return (
    <div className="incoming-call" role="alertdialog" aria-label={`Call from ${name}`}>
      <p>
        <strong>{name}</strong> is calling{call.video && ' with video'}
      </p>
      <div className="call-buttons">
        <button className="call-button on" title="Answer" onClick={() => onAccept(false)}>📞</button>
        {call.video && <button className="call-button on" title="Answer with video" onClick={() => onAccept(true)}>📹</button>}
        <button className="call-button leave" title="Decline" onClick={() => call.decline()}>✖️</button>
      </div>
    </div>
  );
}

/** A call with one other person. */
export function DirectCall({ call, name }: { call: Call; name: string }) {
  useEvents(call, 'state', 'remote-media');
  useEvents(call.local, 'change');
  const { remoteStreams: streams, remoteMedia: media } = call;
  const { cameraTrack } = call.local;
  return (
    <div className="call">
      <div className="call-stage">
        {streams && (
          <>
            <Sound stream={streams.microphone} />
            {media.screen && <div className="tile large"><Video stream={streams.screen} /><span className="tile-name">{name}'s screen</span></div>}
            <div className="tile large">
              {media.camera ? <Video stream={streams.camera} /> : <span className="tile-avatar">👤</span>}
              <span className="tile-name">{media.microphone ? '' : '🔇 '}{name}</span>
            </div>
          </>
        )}
        {!streams && <div className="tile large"><span className="tile-avatar">👤</span><span className="tile-name">{name}</span></div>}
        {cameraTrack && <div className="tile own"><OwnCamera track={cameraTrack} /></div>}
      </div>
      <p className="call-status" role="status">{STATE_TEXT[call.state]}</p>
      <Controls local={call.local} screen={call.isAccepted ? call.screen : undefined} onLeave={() => call.end()} />
    </div>
  );
}
