import { useEffect, useRef } from 'react';
import { MediaType } from 'chatly-sdk';
import type { MediaAttachment, UserProfile } from 'chatly-sdk';
import type { ChatMessage } from '../hooks/useChatSDK';

interface MessageListProps {
  messages: ChatMessage[];
  currentUser: UserProfile;
  typing: boolean;
}

const STATUS_ICONS = { pending: '🕓', sent: '✓', delivered: '✓✓', read: '✓✓ Read' };

export function MessageList({ messages, currentUser, typing }: MessageListProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, typing]);

  return (
    <div className="message-list">
      {messages.length === 0 ? (
        <div className="empty-state">
          <p>No messages yet. Start the conversation!</p>
        </div>
      ) : (
        messages.map((message) => (
          <MessageItem
            key={message.id}
            message={message}
            isOwnMessage={message.senderId === currentUser.id}
          />
        ))
      )}

      {typing && (
        <div className="typing-indicator">
          <span className="typing-dots">
            <span></span>
            <span></span>
            <span></span>
          </span>
          <span className="typing-text">typing...</span>
        </div>
      )}

      <div ref={messagesEndRef} />
    </div>
  );
}

interface MessageItemProps {
  message: ChatMessage;
  isOwnMessage: boolean;
}

function MessageItem({ message, isOwnMessage }: MessageItemProps) {
  const { text, media, status = 'pending', timestamp } = message;

  return (
    <div className={`message ${isOwnMessage ? 'message-own' : 'message-other'}`}>
      <div className="message-bubble">
        <div className="message-content">
          {media && <Media media={media} />}
          {text === undefined ? (
            <p className="message-loading">This message cannot be read on this device</p>
          ) : (
            text && <p className={media ? 'media-caption' : 'message-text'}>{text}</p>
          )}
        </div>
        <div className="message-meta">
          <span className="message-time">{formatTime(timestamp)}</span>
          {isOwnMessage && <span className="message-status">{STATUS_ICONS[status]}</span>}
        </div>
      </div>
    </div>
  );
}

function Media({ media }: { media: MediaAttachment }) {
  const { filename, mimeType } = media.metadata;

  return (
    <div className="media-message">
      {media.type === MediaType.IMAGE ? (
        <img src={`data:${mimeType};base64,${media.data}`} alt={filename} className="chat-image" />
      ) : (
        <div className="file-attachment">
          <span>📄 {filename}</span>
          {/* Never the sender's own file type: the browser should save it, not open it */}
          <a href={`data:application/octet-stream;base64,${media.data}`} download={filename} className="btn-download">
            Download
          </a>
        </div>
      )}
    </div>
  );
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}
