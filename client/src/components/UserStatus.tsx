import { useState } from 'react';
import { ConnectionState } from 'chatly-sdk';
import type { Group, UserProfile } from 'chatly-sdk';
import { NewGroup } from './NewGroup';

interface UserStatusProps {
  contacts: UserProfile[];
  onSelect: (user: UserProfile) => void;
  onlineUsers: Set<string>;
  countUnread: (userId: string) => number;
  connectionState: ConnectionState;
  groups: Group[];
  /** Who is in the call of each group */
  inCall: Record<string, string[]>;
  onSelectGroup: (group: Group) => void;
  onCreateGroup: (name: string, memberIds: string[]) => Promise<void>;
}

const CONNECTION_TEXT: Record<ConnectionState, string> = {
  [ConnectionState.CONNECTED]: '🟢 Connected',
  [ConnectionState.CONNECTING]: '🟡 Connecting...',
  [ConnectionState.RECONNECTING]: '🟡 Reconnecting...',
  [ConnectionState.DISCONNECTED]: '🔴 Disconnected',
  [ConnectionState.FAILED]: '💥 Connection Failed',
};

export function UserStatus({ contacts, onSelect, onlineUsers, countUnread, connectionState, groups, inCall, onSelectGroup, onCreateGroup }: UserStatusProps) {
  const [searchTerm, setSearchTerm] = useState('');

  const found = contacts.filter((user) =>
    user.username.toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  return (
    <div className="user-status">
      <div className="connection-status">
        <span>{CONNECTION_TEXT[connectionState]}</span>
      </div>

      <div className="user-search">
        <input
          type="text"
          placeholder="Search users..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="search-input"
        />
      </div>

      <div className="user-list">
        <h3>Groups</h3>
        {groups.map((group) => (
          <button key={group.id} onClick={() => onSelectGroup(group)} className="user-list-item">
            <span className="user-avatar">👥</span>
            <div className="user-info">
              <span className="user-name">{group.name}</span>
              <span className="user-status-badge">{inCall[group.id]?.length ? `📹 ${inCall[group.id]!.length} in a call` : `${group.members.length} members`}</span>
            </div>
          </button>
        ))}
        <NewGroup contacts={contacts} onCreate={onCreateGroup} />
        <h3>Available Users</h3>
        {found.length === 0 ? (
          <p className="no-users">
            {searchTerm ? `No users matching "${searchTerm}"` : 'No other users yet. Create one in another tab.'}
          </p>
        ) : (
          found.map((user) => {
            const status = onlineUsers.has(user.id) ? 'online' : 'offline';
            const unread = countUnread(user.id);

            return (
              <button key={user.id} onClick={() => onSelect(user)} className="user-list-item">
                <span className="user-avatar">👤</span>
                <div className="user-info">
                  <span className="user-name">{user.username}</span>
                  <span className={`user-status-badge ${status}`}>
                    {status === 'online' ? '🟢' : '⚪'} {status}
                  </span>
                </div>
                {unread > 0 && <span className="unread-count">{unread}</span>}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
