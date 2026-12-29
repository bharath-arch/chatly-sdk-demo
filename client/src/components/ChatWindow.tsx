import type { UserProfile } from 'chatly-sdk';
import type { ChatMessage } from '../hooks/useChatSDK';
import { MessageList } from './MessageList';
import { MessageInput } from './MessageInput';
import { SafetyNumber } from './SafetyNumber';

interface ChatWindowProps {
  currentUser: UserProfile;
  contact: UserProfile | null;
  messages: ChatMessage[];
  typing: boolean;
  error: string;
  onSendMessage: (text: string) => Promise<void>;
  onSendMedia: (file: File) => Promise<void>;
  onTyping: (isTyping: boolean) => void;
  onGetSafetyNumber: (contactId: string) => Promise<{ number: string; verified: boolean }>;
  onVerify: (contactId: string, number: string) => Promise<void>;
  onLogout: () => void;
  /** Undefined while calls are not ready */
  onCall: ((video: boolean) => void) | undefined;
}

export function ChatWindow({
  currentUser,
  contact,
  messages,
  typing,
  error,
  onSendMessage,
  onSendMedia,
  onTyping,
  onGetSafetyNumber,
  onVerify,
  onLogout,
  onCall,
}: ChatWindowProps) {
  return (
    <div className="chat-window">
      <div className="chat-header">
        <div className="chat-header-left">
          <span className="current-user">👤 {currentUser.username}</span>
        </div>
        <div className="chat-header-center">
          {contact ? (
            <h2>💬 Chat with {contact.username}</h2>
          ) : (
            <h2>Select a user to start chatting</h2>
          )}
        </div>
        <div className="chat-header-right">
          {contact && onCall && (
            <>
              <button className="btn-icon" title={`Call ${contact.username}`} onClick={() => onCall(false)}>📞</button>
              <button className="btn-icon" title={`Call ${contact.username} with video`} onClick={() => onCall(true)}>📹</button>
            </>
          )}
          <button onClick={onLogout} className="btn-logout">
            Logout
          </button>
        </div>
      </div>

      {contact ? (
        <>
          <SafetyNumber key={contact.id} contact={contact} onGet={onGetSafetyNumber} onVerify={onVerify} />
          <MessageList messages={messages} currentUser={currentUser} typing={typing} />
          {error && <div className="error-message">{error}</div>}
          <MessageInput
            key={`input-${contact.id}`}
            onSendMessage={onSendMessage}
            onSendMedia={onSendMedia}
            onTyping={onTyping}
          />
        </>
      ) : (
        <div className="no-session">
          <p>👈 Select a user from the sidebar to start chatting</p>
        </div>
      )}
    </div>
  );
}
