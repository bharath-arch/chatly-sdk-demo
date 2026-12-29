import {
  ChatSDK,
  IndexedDBKeyStore,
  InMemoryGroupStore,
  InMemoryKeyStore,
  InMemoryMessageStore,
  InMemoryUserStore,
  ServerKeyDirectory,
  WebSocketClient,
} from 'chatly-sdk';
import type { GroupStoreAdapter, MessageStoreAdapter, StorageProvider, UserProfile, UserStoreAdapter } from 'chatly-sdk';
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
    groupStore: groupStore(api),
  });
  return { sdk, transport };
}

/** For a guest in a call. Nothing of them is left when they close the page. */
export function createGuestSDK(api: Api) {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  const transport = new WebSocketClient(url, { getToken: () => api.token! });
  const users = new InMemoryUserStore();
  const sdk = new ChatSDK({
    transport,
    messageStore: new InMemoryMessageStore(),
    keyStore: new InMemoryKeyStore(),
    keyDirectory: new ServerKeyDirectory(transport),
    userStore: {
      list: () => users.list(),
      findById: (id) => users.findById(id),
      save: (user) => users.save(user),
      async create(user) {
        await api.registerGuest(user);
        return users.create(user);
      },
    },
    groupStore: new InMemoryGroupStore(),
  });
  return { sdk, transport };
}

/**
 * The groups, as the server knows them. In calls, the members decide who can hear the user, so
 * this always asks. The SDK tells the user when members were added, see `confirmNewMembers`.
 */
function groupStore(api: Api): GroupStoreAdapter {
  return {
    list: () => api.listGroups(),
    findById: async (id) => (await api.listGroups()).find((group) => group.id === id),
    async create() {
      throw new Error('Groups are made by the server in this demo');
    },
    async save() {
      throw new Error('Groups cannot be changed in this demo');
    },
  };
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
