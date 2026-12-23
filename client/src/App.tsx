import { useChatSDK } from './hooks/useChatSDK';
import { Auth } from './components/Auth';
import { ChatWindow } from './components/ChatWindow';
import { UserStatus } from './components/UserStatus';

function App() {
  const chat = useChatSDK();

  if (chat.restoring) return <div className="no-session">Loading...</div>;
  if (!chat.currentUser) return <Auth onLogin={chat.login} accounts={chat.accounts} notice={chat.error} />;

  return (
    <div className="app">
      <aside className="sidebar">
        <UserStatus
          contacts={chat.contacts}
          onSelect={chat.selectContact}
          onlineUsers={chat.onlineUsers}
          countUnread={chat.countUnread}
          connectionState={chat.connectionState}
        />
      </aside>
      <main className="main-content">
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
        />
      </main>
    </div>
  );
}

export default App;
