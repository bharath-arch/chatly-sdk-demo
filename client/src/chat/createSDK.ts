import {
  ChatSDK,
  IndexedDBKeyStore,
  InMemoryGroupStore,
  ServerKeyDirectory,
  WebSocketClient,
} from 'chatly-sdk';
import type { MessageStoreAdapter, StorageProvider, UserProfile, UserStoreAdapter } from 'chatly-sdk';
import type { Api } from './api';

/** Everything the SDK needs to run in the browser, connected to the demo server. */
export function createSDK(api: Api, messageStore: MessageStoreAdapter) {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  const transport = new WebSocketClient(url, { getToken: () => api.token! });
  const sdk = new ChatSDK({
    transport,
    messageStore,
    keyStore: new IndexedDBKeyStore(), // The private keys. They stay in this browser.
    keyDirectory: new ServerKeyDirectory(transport), // Everyone's public keys
    userStore: userStore(api),
    storageProvider: fileStorage(api),
    groupStore: new InMemoryGroupStore(), // The demo has no groups
  });
  return { sdk, transport };
}

function userStore(api: Api): UserStoreAdapter {
  // The SDK looks up the sender of every message, also while the server is away. Users
  // never change in this demo, so each one is fetched only once.
  const known = new Map<string, UserProfile>();
  const list = async () => {
    const users = await api.listUsers();
    for (const user of users) known.set(user.id, user);
    return users;
  };
  return {
    list,
    async create(user) {
      await api.register(user);
      return user;
    },
    async save() {
      throw new Error('Users cannot be changed in this demo');
    },
    async findById(id) {
      if (!known.has(id)) await list();
      return known.get(id);
    },
  };
}

/** Uploads files to the server. The SDK encrypts them first. */
function fileStorage(api: Api): StorageProvider {
  return {
    name: 'local',
    upload: (data) => {
      if (typeof data !== 'string') throw new Error('Expected base64');
      return api.uploadFile(data);
    },
    download: (storageKey) => api.downloadFile(storageKey),
    async delete() {
      throw new Error('Files cannot be deleted in this demo');
    },
  };
}
