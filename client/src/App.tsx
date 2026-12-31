import { useState } from 'react';
import { useChatSDK } from './hooks/useChatSDK';
import { useCalls } from './calls/useCalls';
import { Auth } from './components/Auth';
import { ChatWindow } from './components/ChatWindow';
import { UserStatus } from './components/UserStatus';
import { DirectCall, IncomingCall } from './components/calls/DirectCall';
import { GroupCallView } from './components/calls/GroupCallView';
import { GroupPage } from './components/calls/GroupPage';
import { MeetPage } from './components/calls/MeetPage';

/** A link such as https://example.com/#meet=abc is for guests. */
const meeting = /^#meet=([\w-]+)$/.exec(location.hash)?.[1];

function App() {
  return meeting ? <MeetPage linkId={meeting} /> : <Chat />;
}

function Chat() {
  const chat = useChatSDK();
  const calls = useCalls(chat.client, chat.groups.map(({ id }) => id));
  const [groupId, setGroupId] = useState<string>();

  if (chat.restoring) return <div className="no-session">Loading...</div>;
  if (!chat.currentUser) return <Auth onLogin={chat.login} accounts={chat.accounts} notice={chat.error} />;
  const { nameOf } = chat;
  const { call, groupCall, incoming } = calls;
  const group = chat.groups.find(({ id }) => id === groupId);
  const nameOfGroup = (id: string) => chat.groups.find((one) => one.id === id)?.name ?? 'Group';

  return (
    <div className="app">
      <aside className="sidebar">
        <UserStatus
          contacts={chat.contacts}
          onSelect={(user) => {
            setGroupId(undefined);
            chat.selectContact(user);
          }}
          onlineUsers={chat.onlineUsers}
          countUnread={chat.countUnread}
          connectionState={chat.connectionState}
          groups={chat.groups}
          inCall={calls.inCall}
          onSelectGroup={({ id }) => setGroupId(id)}
          onCreateGroup={chat.createGroup}
        />
      </aside>
      <main className="main-content">
        {calls.notice && (
          <div className="call-notice" role="status">
            {calls.notice} <button className="btn-link" onClick={calls.clearNotice}>OK</button>
          </div>
        )}
        {incoming && <IncomingCall call={incoming} name={nameOf(incoming.contactId)} onAccept={(video) => void calls.accept(incoming, video)} />}
        {call && <DirectCall call={call} name={nameOf(call.contactId)} />}
        {groupCall && (
          <GroupCallView call={groupCall} title={nameOfGroup(groupCall.groupId)} ownId={chat.currentUser.id} nameOf={nameOf} directory={calls.directory} />
        )}
        {group && !groupCall && !call ? (
          <GroupPage
            group={group}
            inCall={calls.inCall[group.id] ?? []}
            nameOf={nameOf}
            isAvailable={calls.groupCalls}
            onJoin={(local) => calls.join(group.id, local)}
          />
        ) : (
          <ChatWindow
            currentUser={chat.currentUser}
            contact={chat.contact}
            messages={chat.messages}
            typing={chat.typing}
            error={chat.error}
            onSendMessage={chat.sendMessage}
            onSendMedia={chat.sendMedia}
            onTyping={chat.sendTyping}
            onGetSafetyNumber={chat.getSafetyNumber}
            onVerify={chat.verifyContact}
            onLogout={chat.logout}
            onCall={calls.isReady && !call && !groupCall ? (video) => void calls.start(chat.contact!.id, video) : undefined}
          />
        )}
      </main>
    </div>
  );
}

export default App;
