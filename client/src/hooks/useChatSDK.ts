import { useCallback, useEffect, useRef, useState } from 'react';
import { ConnectionState, createMediaAttachment, EVENTS } from 'chatly-sdk';
import type { ChatSDK, Group, MediaAttachment, Message, UserProfile, WebSocketClient } from 'chatly-sdk';
import { Api } from '../chat/api';
import { findAccount, getSignedIn, listAccounts, saveAccount, setSignedIn } from '../chat/accounts';
import type { Account } from '../chat/accounts';
import { createSDK } from '../chat/createSDK';
import { IndexedDBMessageStore } from '../chat/messageStore';
import type { MessageStatus } from '../chat/messageStore';

/** A message as shown on screen. It exists only in memory; what is stored is encrypted. */
export interface ChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  timestamp: number;
  /** Undefined if this device cannot read the message */
  text?: string;
  media?: MediaAttachment;
  status?: MessageStatus;
}

export interface Client {
  me: UserProfile;
  sdk: ChatSDK;
  transport: WebSocketClient;
  store: IndexedDBMessageStore;
  api: Api;
  nameOf(userId: string): string;
}

const TYPING_TIMEOUT = 5000;
const MAX_FILE = 10 * 1024 * 1024;

export function useChatSDK() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [connectionState, setConnectionState] = useState(ConnectionState.DISCONNECTED);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [openClient, setOpenClient] = useState<Client | null>(null);
  const names = useRef(new Map<string, string>());
  for (const { id, username } of users) names.current.set(id, username);
  const nameOf = useCallback((userId: string) => names.current.get(userId) ?? 'Someone', []);
  const [contact, setContact] = useState<UserProfile | null>(null);
  const [typingUsers, setTypingUsers] = useState<Set<string>>(new Set());
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const [restoring, setRestoring] = useState(() => getSignedIn() !== undefined);
  const [error, setError] = useState('');

  const clientRef = useRef<Client | null>(null);
  const startedRef = useRef(false);

  const setStatus = useCallback(async ({ store }: Client, id: string, status: MessageStatus) => {
    const current = await store.advanceStatus(id, status);
    setMessages((shown) => shown.map((m) => (m.id === id ? { ...m, status: current } : m)));
  }, []);

  /** Decrypt a message, and add it to the screen. */
  const show = useCallback(async ({ sdk, me, store }: Client, message: Message) => {
    const { id, senderId, receiverId = '', timestamp } = message;
    let content: Pick<ChatMessage, 'text' | 'media'> = {};
    try {
      content =
        message.type === 'media'
          ? await sdk.decryptMediaMessage(message, me)
          : { text: await sdk.decryptMessage(message, me) };
    } catch (cause) {
      // One unreadable message must not hide the others
      console.error(`Cannot read message ${id}`, cause);
    }
    const status = await store.getStatus(id);
    setMessages((shown) =>
      shown.some((m) => m.id === id)
        ? shown
        : [...shown, { id, senderId, receiverId, timestamp, ...content, status }].sort(
            (a, b) => a.timestamp - b.timestamp
          )
    );
  }, []);

  /** Sign in with an account of this browser, and connect. */
  const open = useCallback(
    async (account: Account) => {
      const me = account.user;
      const api = new Api();
      api.token = account.token;
      const store = new IndexedDBMessageStore(me.id);
      const { sdk, transport } = createSDK(api, store);
      const client: Client = { me, sdk, transport, store, api, nameOf };
      try {
        setUsers(await sdk.listUsers());
      } catch (cause) {
        if (api.lastError?.status === 401) {
          throw new Error(
            'The server does not know this account. If its data was cleared, create a new user under another name.'
          );
        }
        throw api.lastError ?? cause;
      }

      sdk.on(EVENTS.CONNECTION_STATE_CHANGED, setConnectionState);
      sdk.on(EVENTS.MESSAGE_RECEIVED, (message: Message) => void show(client, message));
      sdk.on(EVENTS.MESSAGE_SENT, (message: Message) => void setStatus(client, message.id, 'sent'));
      sdk.on(EVENTS.MESSAGE_DELIVERED, ({ messageId }) => void setStatus(client, messageId, 'delivered'));
      sdk.on(EVENTS.MESSAGE_READ, ({ messageId }) => void setStatus(client, messageId, 'read'));
      // Without `willRetry`, the server refused the message. Otherwise the SDK tries again.
      sdk.on(EVENTS.MESSAGE_FAILED, (_message, cause, { willRetry }) => {
        if (!willRetry) setError(`A message was not sent: ${cause.message}`);
      });

      await sdk.setCurrentUser(me); // Connects
      await sdk.publishKeys(); // So that others can start a chat with this user
      for (const message of await sdk.getMessagesForUser(me.id)) await show(client, message);

      const typingTimers = new Map<string, number>();
      const setTyping = (userId: string, isTyping: boolean) => {
        clearTimeout(typingTimers.get(userId));
        // In case the other side disappears while typing
        if (isTyping) typingTimers.set(userId, window.setTimeout(() => setTyping(userId, false), TYPING_TIMEOUT));
        setTypingUsers((current) => {
          const next = new Set(current);
          if (isTyping) next.add(userId);
          else next.delete(userId);
          return next;
        });
      };
      const addUsers = (added: UserProfile[]) =>
        setUsers((known) => [...known, ...added.filter(({ id }) => !known.some((user) => user.id === id))]);
      void api.followEvents(
        () => {
          // What happened in the meantime
          void api.listUsers().then(addUsers, () => {});
          void api.listGroups().then(setGroups, () => {});
        },
        (event) => {
          if (event.type === 'user') addUsers([event.user]);
          else if (event.type === 'group') setGroups((known) => [...known.filter(({ id }) => id !== event.group.id), event.group]);
          else setTyping(event.userId, event.isTyping);
        }
      );

      clientRef.current = client;
      setOpenClient(client);
      setSignedIn(me.id);
      setCurrentUser(me);
    },
    [show, setStatus, nameOf]
  );

  // Stay signed in after a reload
  useEffect(() => {
    const account = getSignedIn();
    if (!account || startedRef.current) return;
    startedRef.current = true;
    open(account)
      .catch((cause) => setError(messageOf(cause)))
      .finally(() => setRestoring(false));
  }, [open]);

  // Who is online
  useEffect(() => {
    if (!currentUser) return;
    const ids = users.map(({ id }) => id).filter((id) => id !== currentUser.id);
    clientRef.current?.transport.watchPresence(ids, (id, online) =>
      setOnlineUsers((current) => {
        const next = new Set(current);
        if (online) next.add(id);
        else next.delete(id);
        return next;
      })
    );
  }, [currentUser, users]);

  // Tell the sender once their messages are on screen
  useEffect(() => {
    const markRead = () => {
      const client = clientRef.current;
      if (!client || !contact || document.visibilityState !== 'visible') return;
      const unread = messages.filter((m) => isUnread(m, contact.id));
      for (const { id } of unread) {
        void client.store.findById(id).then((message) => message && client.sdk.markAsRead(message));
        void setStatus(client, id, 'read');
      }
    };
    markRead();
    document.addEventListener('visibilitychange', markRead);
    return () => document.removeEventListener('visibilitychange', markRead);
  }, [contact, messages, setStatus]);

  /** Use this browser's account with that name, or create it. */
  const login = useCallback(
    async (username: string) => {
      setError('');
      let account = findAccount(username);
      if (!account) {
        const api = new Api();
        // Creates the private key in this browser, and registers the public one
        const { sdk } = createSDK(api, new IndexedDBMessageStore('registration'));
        const user = await sdk.createUser(username).catch((cause) => {
          throw api.lastError ?? cause;
        });
        account = { user, token: api.token! };
        saveAccount(account);
      }
      await open(account);
    },
    [open]
  );

  const logout = useCallback(async () => {
    setSignedIn(undefined);
    await clientRef.current?.sdk.disconnect().catch(() => {});
    window.location.reload();
  }, []);

  const send = useCallback(
    async (action: (client: Client, to: UserProfile) => Promise<Message>) => {
      const client = clientRef.current;
      if (!client || !contact) return;
      setError('');
      try {
        await show(client, await action(client, contact));
      } catch (cause) {
        setError(messageOf(cause));
        throw cause;
      }
    },
    [contact, show]
  );

  const sendMessage = useCallback(
    (text: string) =>
      send(async ({ sdk, me }, to) => sdk.sendMessage(await sdk.startSession(me, to), text)),
    [send]
  );

  const sendMedia = useCallback(
    (file: File) =>
      send(async ({ sdk, me }, to) => {
        if (file.size > MAX_FILE) throw new Error('Files can be up to 10 MB in this demo');
        const media = await createMediaAttachment(file);
        return sdk.sendMediaMessage(await sdk.startSession(me, to), '', media);
      }),
    [send]
  );

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      if (contact) void clientRef.current?.api.sendTyping(contact.id, isTyping).catch(() => {});
    },
    [contact]
  );

  /** The same 60 digits on both devices, unless someone is in between. */
  const getSafetyNumber = useCallback(async (contactId: string) => {
    const { sdk } = clientRef.current!;
    return { number: await sdk.getSafetyNumber(contactId), verified: await sdk.isContactVerified(contactId) };
  }, []);

  const verifyContact = useCallback(
    (contactId: string, number: string) => clientRef.current!.sdk.verifyContact(contactId, number),
    []
  );

  return {
    currentUser,
    client: openClient,
    groups,
    nameOf,
    createGroup: async (name: string, memberIds: string[]) => void (await clientRef.current!.api.createGroup(name, memberIds)),
    accounts: listAccounts(),
    restoring,
    connectionState,
    contact,
    contacts: users.filter(({ id }) => id !== currentUser?.id),
    messages: messages.filter((m) => m.senderId === contact?.id || m.receiverId === contact?.id),
    countUnread: (userId: string) => messages.filter((m) => isUnread(m, userId)).length,
    typing: contact !== null && typingUsers.has(contact.id),
    onlineUsers,
    error,
    login,
    logout,
    selectContact: setContact,
    sendMessage,
    sendMedia,
    sendTyping,
    getSafetyNumber,
    verifyContact,
  };
}

function isUnread(message: ChatMessage, senderId: string): boolean {
  return message.senderId === senderId && message.status !== 'read';
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
