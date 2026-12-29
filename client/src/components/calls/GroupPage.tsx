import type { Group } from 'chatly-sdk';
import type { LocalMedia } from 'chatly-sdk/calls';
import { JoinPreview } from './JoinPreview';

interface GroupPageProps {
  group: Group;
  inCall: string[];
  nameOf: (userId: string) => string;
  isAvailable: boolean;
  onJoin: (local: LocalMedia) => Promise<void>;
}

/** A group, and its call. */
export function GroupPage({ group, inCall, nameOf, isAvailable, onJoin }: GroupPageProps) {
  return (
    <div className="group-page">
      <h2>👥 {group.name}</h2>
      <p>{group.members.map(({ username }) => username).join(', ')}</p>
      {!isAvailable ? (
        <p>Group calls need a LiveKit server. The README says how to start one.</p>
      ) : (
        <>
          <p role="status">{inCall.length > 0 ? `📹 In the call: ${inCall.map(nameOf).join(', ')}` : 'Nobody is in the call.'}</p>
          <JoinPreview key={group.id}>
            {(local, joined) => (
              <button className="btn-primary" onClick={() => { joined(); void onJoin(local); }}>
                {inCall.length > 0 ? 'Join the call' : 'Start a call'}
              </button>
            )}
          </JoinPreview>
        </>
      )}
    </div>
  );
}
