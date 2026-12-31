import { useEffect, useState } from 'react';
import type { GroupCallDirectory } from 'chatly-sdk';
import type { GroupCall, GroupCallParticipant, Pin, Reaction, VideoSource } from 'chatly-sdk/calls';
import { useEvents } from '../../calls/useEvents';
import { Controls } from './Controls';
import { OwnCamera, Sound, Video } from './Media';

const EMOJIS = ['👍', '❤️', '😂', '👏', '🎉'];
const REACTION_SHOWN_FOR = 4000;

interface GroupCallViewProps {
  call: GroupCall;
  title: string;
  ownId: string;
  /** Of members. Guests bring their own name */
  nameOf: (userId: string) => string;
  /** For making a link. Guests do not have it */
  directory?: GroupCallDirectory;
}

/** The call of a group. */
export function GroupCallView({ call, title, ownId, nameOf, directory }: GroupCallViewProps) {
  useEvents(call, 'state', 'participants', 'participant', 'speaker', 'hands', 'waiting', 'locked', 'pin', 'recording');
  useEvents(call.local, 'change');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [link, setLink] = useState('');
  const [isGrid, setIsGrid] = useState(true);
  const reactions = useReactions(call);

  const nameIn = (userId: string) => {
    if (userId === ownId) return 'You';
    const person = call.participants.find((one) => one.userId === userId);
    return person?.name ?? nameOf(userId);
  };
  useEffect(() => {
    const muted = (source: string) => setNotice(`A host turned off your ${source}`);
    const unreachable = (userId: string) => setNotice(`${nameOf(userId)} cannot hear you. Their safety number may have changed.`);
    call.on('muted', muted);
    call.on('unreachable', unreachable);
    return () => {
      call.off('muted', muted);
      call.off('unreachable', unreachable);
    };
  }, [call, nameOf]);

  const run = (action: () => Promise<unknown>) => () => {
    setError('');
    action().catch((cause) => setError(cause.message));
  };
  const makeLink = run(async () => {
    const { id } = await directory!.createLink(call.groupId, { lifetime: 24 * 3600_000 });
    // After the #, so that web servers do not write it into their logs
    setLink(`${location.origin}/#meet=${id}`);
  });

  const { participants, pinned, activeSpeaker, raisedHands, isHost, recordedBy } = call;
  const sharing = participants.find(({ media }) => media.screen);
  // What to show large: what the user pinned, a screen, or whoever speaks
  const stage: Pin | undefined =
    pinned ?? (sharing && { userId: sharing.userId, source: 'screen' }) ??
    (isGrid || !activeSpeaker ? undefined : { userId: activeSpeaker.userId, source: 'camera' });
  const onStage = stage && participants.find(({ userId }) => userId === stage.userId);

  const tile = (person: GroupCallParticipant, source: VideoSource, isLarge: boolean) => (
    <Tile
      key={`${person.userId}-${source}`} person={person} source={source} isLarge={isLarge} name={nameIn(person.userId)}
      reaction={reactions[person.userId]} isPinned={pinned?.userId === person.userId && pinned.source === source}
      onPin={(isPinned) => call.pin(isPinned ? { userId: person.userId, source } : undefined)}
      {...(isHost && { onMute: run(() => call.mute(person.userId)), onRemove: run(() => call.remove(person.userId)) })}
    />
  );

  return (
    <div className="call">
      <div className="call-header">
        <h2>📹 {title}{call.isLocked && ' 🔒'}</h2>
        <span role="status">{call.state === 'connected' ? `${participants.length + 1} in the call` : `${call.state}…`}</span>
        <button className="btn-link" onClick={() => setIsGrid(!isGrid)}>{isGrid ? 'Show who speaks' : 'Show everyone'}</button>
      </div>
      {recordedBy.length > 0 && <div className="call-recorded" role="status">🔴 Recorded by {recordedBy.map(nameIn).join(', ')}</div>}
      {raisedHands.length > 0 && <div className="call-hands">✋ {raisedHands.map(nameIn).join(', ')}</div>}
      {notice && <div className="call-notice" role="status">{notice} <button className="btn-link" onClick={() => setNotice('')}>OK</button></div>}
      {error && <div className="error-message">{error}</div>}
      {call.waitingGuests.map(({ userId, name }) => (
        <div key={userId} className="call-notice" role="alert">
          {/* Anyone with the link can type any name */}
          A guest who says they are <strong>{name}</strong> wants to join.{' '}
          <button className="btn-link" onClick={run(() => call.admit(userId))}>Let them in</button>{' '}
          <button className="btn-link" onClick={run(() => call.refuse(userId))}>No</button>
        </div>
      ))}

      {participants.map(({ userId, streams }) => <Sound key={userId} stream={streams.microphone} />)}
      <div className={`call-stage ${onStage ? 'with-stage' : 'grid'}`}>
        {onStage && tile(onStage, stage.source, true)}
        <div className="call-tiles">
          <div className="tile">
            {call.local.cameraTrack ? <OwnCamera track={call.local.cameraTrack} /> : <span className="tile-avatar">👤</span>}
            {reactions[ownId] && <span className="tile-reaction">{reactions[ownId]}</span>}
            <span className="tile-name">{call.local.isMicrophoneOn ? '' : '🔇 '}You</span>
          </div>
          {participants.filter((person) => !(person === onStage && stage?.source === 'camera')).map((person) => tile(person, 'camera', false))}
        </div>
      </div>

      <Controls local={call.local} screen={call.screen} onLeave={() => call.leave()}>
        <button className={`call-button ${raisedHands.includes(ownId) ? 'on' : ''}`} title="Raise or lower your hand"
          onClick={() => (raisedHands.includes(ownId) ? call.lowerHand() : call.raiseHand())}>✋</button>
        {EMOJIS.map((emoji) => <button key={emoji} className="call-button small" title={`React with ${emoji}`} onClick={() => call.react(emoji)}>{emoji}</button>)}
      </Controls>
      {isHost && (
        <div className="call-host">
          <strong>Host:</strong>
          <button className="btn-link" onClick={run(() => call.muteEveryone())}>Mute everyone</button>
          <button className="btn-link" onClick={run(() => call.lock(!call.isLocked))}>{call.isLocked ? 'Unlock' : 'Lock'}</button>
          <button className="btn-link" onClick={makeLink}>Invite a guest</button>
          <button className="btn-link" onClick={run(() => call.endForEveryone())}>End for everyone</button>
          {link && <input readOnly aria-label="Link for guests" className="search-input" value={link} onFocus={({ target }) => target.select()} />}
        </div>
      )}
    </div>
  );
}

interface TileProps {
  person: GroupCallParticipant;
  source: VideoSource;
  name: string;
  isLarge: boolean;
  isPinned: boolean;
  reaction: string | undefined;
  onPin: (isPinned: boolean) => void;
  onMute?: () => void;
  onRemove?: () => void;
}

function Tile({ person, source, name, isLarge, isPinned, reaction, onPin, onMute, onRemove }: TileProps) {
  const isOn = person.media[source];
  return (
    <div className={`tile ${isLarge ? 'large' : ''} ${person.isSpeaking ? 'speaking' : ''}`} data-name={name}>
      {isOn && person.hasKey ? <Video stream={person.streams[source]} /> : <span className="tile-avatar">👤</span>}
      {reaction && <span className="tile-reaction">{reaction}</span>}
      <span className="tile-name">
        {person.isHandRaised && '✋ '}
        {!person.media.microphone && '🔇 '}
        {name}
        {person.isGuest && <span className="tile-guest"> guest, not verified</span>}
        {source === 'screen' && "'s screen"}
        {!person.hasKey && ' 🔑…'}
        {person.connection !== 'good' && ' 📶'}
      </span>
      <span className="tile-actions">
        {(isOn || isPinned) && <button title={isPinned ? 'Unpin' : 'Pin'} onClick={() => onPin(!isPinned)}>📌</button>}
        {onMute && person.media.microphone && <button title={`Mute ${name}`} onClick={onMute}>🔇</button>}
        {onRemove && <button title={`Remove ${name}`} onClick={onRemove}>🚪</button>}
      </span>
    </div>
  );
}

/** The last emoji of everyone, by user ID, for a moment. */
function useReactions(call: GroupCall) {
  const [shown, setShown] = useState<Record<string, string>>({});
  useEffect(() => {
    const timers = new Map<string, number>();
    const show = ({ userId, emoji }: Reaction) => {
      clearTimeout(timers.get(userId));
      setShown((current) => ({ ...current, [userId]: emoji }));
      timers.set(userId, window.setTimeout(() => setShown(({ [userId]: _, ...rest }) => rest), REACTION_SHOWN_FOR));
    };
    call.on('reaction', show);
    return () => {
      call.off('reaction', show);
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, [call]);
  return shown;
}
