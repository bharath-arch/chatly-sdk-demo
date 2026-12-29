import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { LocalMedia } from 'chatly-sdk/calls';
import { useEvents } from '../../calls/useEvents';
import { Controls } from './Controls';
import { OwnCamera } from './Media';

/** Choose and check the devices before anyone can hear or see you. */
export function JoinPreview({ children }: { children: (local: LocalMedia, joined: () => void) => ReactNode }) {
  const [local] = useState(() => new LocalMedia());
  const isNeeded = useRef(false);
  const isJoined = useRef(false);
  useEvents(local, 'change');
  // Turn them off again if the user does not join
  useEffect(() => {
    isNeeded.current = true;
    return () => {
      isNeeded.current = false;
      // A moment later, because in development React takes everything away once and brings it back
      setTimeout(() => {
        if (!isNeeded.current && !isJoined.current) local.stop();
      });
    };
  }, [local]);
  return (
    <div className="join-preview">
      <div className="tile">{local.cameraTrack ? <OwnCamera track={local.cameraTrack} /> : <span className="tile-avatar">👤</span>}</div>
      <Controls local={local} />
      {children(local, () => (isJoined.current = true))}
    </div>
  );
}
