import type { Message, MessageStoreAdapter } from 'chatly-sdk';

/** How far a message got, in this order. For received messages, `read` is what matters. */
export const STATUSES = ['pending', 'sent', 'delivered', 'read'] as const;
export type MessageStatus = (typeof STATUSES)[number];

const MESSAGES = 'messages';
const STATUS = 'status';

/**
 * The user's messages, in the browser's IndexedDB. Only the device that sent or received
 * a message can read it, so the history lives there too. The messages stay encrypted.
 */
export class IndexedDBMessageStore implements MessageStoreAdapter {
  private readonly database: Promise<IDBDatabase>;

  constructor(userId: string) {
    const request = indexedDB.open(`chatly-demo-messages-${userId}`, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(MESSAGES, { keyPath: 'id' });
      request.result.createObjectStore(STATUS);
    };
    this.database = done(request);
  }

  async create(message: Message): Promise<Message> {
    await this.run(MESSAGES, 'readwrite', (store) => store.put(message));
    return message;
  }

  async findById(id: string): Promise<Message | undefined> {
    return this.run(MESSAGES, 'readonly', (store) => store.get(id));
  }

  async listByUser(userId: string): Promise<Message[]> {
    return (await this.all()).filter((m) => m.senderId === userId || m.receiverId === userId);
  }

  async listByGroup(groupId: string): Promise<Message[]> {
    return (await this.all()).filter((m) => m.groupId === groupId);
  }

  async delete(id: string): Promise<void> {
    await this.run(MESSAGES, 'readwrite', (store) => store.delete(id));
    await this.run(STATUS, 'readwrite', (store) => store.delete(id));
  }

  async getStatus(id: string): Promise<MessageStatus | undefined> {
    return this.run(STATUS, 'readonly', (store) => store.get(id));
  }

  /** Never goes back: a late "sent" does not replace "read". Returns the status that holds. */
  async advanceStatus(id: string, status: MessageStatus): Promise<MessageStatus> {
    const store = (await this.database).transaction(STATUS, 'readwrite').objectStore(STATUS);
    const current: MessageStatus | undefined = await done(store.get(id));
    if (current && STATUSES.indexOf(current) >= STATUSES.indexOf(status)) return current;
    await done(store.put(status, id));
    return status;
  }

  private async all(): Promise<Message[]> {
    const messages: Message[] = await this.run(MESSAGES, 'readonly', (store) => store.getAll());
    return messages.sort((a, b) => a.timestamp - b.timestamp);
  }

  private async run<T>(
    name: string,
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> {
    const transaction = (await this.database).transaction(name, mode);
    const saved = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    const result = await done(action(transaction.objectStore(name)));
    await saved;
    return result;
  }
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
