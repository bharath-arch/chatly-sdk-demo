import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import {
  ChatSDK, EVENTS, InMemoryGroupStore, InMemoryKeyStore, InMemoryMessageStore, InMemoryUserStore,
  LogLevel, serverGroupCalls, ServerKeyDirectory, WebSocketClient,
} from 'chatly-sdk';
import { createServer } from '../server.js';
import { openMemoryStores } from '../stores/memory.js';

const { MONGODB_URI } = process.env; // A database that the tests may write to

// Nothing runs there. It is enough for what these tests ask
const livekit = { url: 'ws://127.0.0.1:9', apiKey: 'devkey', apiSecret: 'secret' };

const kinds = {
  memory: async () => openMemoryStores(),
  MongoDB: async () => (await import('../stores/mongodb.js')).openMongoStores(MONGODB_URI),
};

for (const [name, openStores] of Object.entries(kinds)) {
  describe(name, { skip: name === 'MongoDB' && !MONGODB_URI && 'MONGODB_URI is not set' }, () => {
    let uploads, stores, server, url;
    const devices = [];

    const start = async () => {
      server = await createServer({ stores, port: 0, host: '127.0.0.1', uploads, livekit });
      url = `http://127.0.0.1:${server.port}`;
    };
    before(async () => {
      uploads = await mkdtemp(path.join(tmpdir(), 'chatly-demo-'));
      stores = await openStores();
      await start();
    });
    after(async () => {
      for (const { sdk } of devices) await sdk.disconnect();
      await server.close();
      await stores.close();
      await rm(uploads, { recursive: true });
    });

    const call = (method, route, { token, body } = {}) =>
      fetch(url + route, {
        method,
        body: typeof body === 'object' ? JSON.stringify(body) : body,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

    // Unique, because the database can hold users of an earlier run
    const newName = () => `u-${randomUUID().slice(0, 12)}`;

    async function createDevice() {
      const device = { token: undefined, received: [] };
      const transport = new WebSocketClient(`${url.replace('http', 'ws')}/ws`, { getToken: () => device.token });
      device.transport = transport;
      const userStore = new InMemoryUserStore();
      device.sdk = new ChatSDK({
        transport,
        userStore: {
          create: async (user) => {
            const response = await call('POST', '/api/users', { body: { ...user, privateKey: 'must not be stored' } });
            assert.equal(response.status, 200);
            device.token = (await response.json()).token;
            return user;
          },
          findById: async (id) =>
            (await (await call('GET', '/api/users', { token: device.token })).json()).find((user) => user.id === id),
          save: (user) => userStore.save(user),
          list: () => userStore.list(),
        },
        keyDirectory: new ServerKeyDirectory(transport),
        keyStore: new InMemoryKeyStore(),
        messageStore: new InMemoryMessageStore(),
        groupStore: new InMemoryGroupStore(),
        logLevel: LogLevel.NONE,
      });
      device.user = await device.sdk.createUser(newName());
      device.sdk.on(EVENTS.ERROR, () => {});
      device.sdk.on(EVENTS.MESSAGE_RECEIVED, async (message) =>
        device.received.push(await device.sdk.decryptMessage(message, device.user))
      );
      await device.sdk.setCurrentUser(device.user);
      await device.sdk.publishKeys();
      devices.push(device);
      return device;
    }

    const send = async (from, to, text) =>
      from.sdk.sendMessage(await from.sdk.startSession(from.user, to.user), text);

    async function until(check) {
      for (let i = 0; i < 100; i++) {
        if (await check()) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.fail('Timed out');
    }

    test('two users chat, and messages wait for a user who is away', async () => {
      const [alice, bob] = [await createDevice(), await createDevice()];
      await send(alice, bob, 'Hi Bob!');
      await until(() => bob.received.length === 1);
      await send(bob, alice, 'Hi Alice!');
      await until(() => alice.received.length === 1);

      await bob.sdk.disconnect();
      const texts = ['one', 'two', 'three'];
      for (const text of texts) await send(alice, bob, text);
      await until(async () => (await stores.queue.list(bob.user.id)).length >= 3);
      assert.doesNotMatch(JSON.stringify(await stores.queue.list(bob.user.id)), /Hi Bob|"one"|three/);
      await bob.sdk.reconnect();
      await until(() => bob.received.length === 4);
      assert.deepEqual(bob.received, ['Hi Bob!', ...texts]);
      await until(async () => (await stores.queue.list(bob.user.id)).length === 0);
    });

    test('hands out each one-time key once, and none of an old identity', async () => {
      const { user, sdk } = await createDevice();
      await sdk.disconnect(); // It would upload more keys in the meantime
      const directory = stores.keyDirectory;
      const count = await directory.countOneTimeKeys(user.id);
      assert(count > 20);
      const claimed = await Promise.all(Array.from({ length: 20 }, () => directory.claimKeys(user.id)));
      assert.equal(new Set(claimed.map(({ oneTimeKey }) => oneTimeKey.key)).size, 20);
      assert.equal(await directory.countOneTimeKeys(user.id), count - 20);

      const keys = await directory.getDeviceKeys(user.id);
      await assert.rejects(directory.addOneTimeKeys(user.id, 'other', [{ key: 'k', signature: 's' }]));
      await directory.putDeviceKeys({ ...keys, identityKey: 'new' });
      assert.equal(await directory.countOneTimeKeys(user.id), 0);
      assert.equal((await directory.claimKeys(user.id)).oneTimeKey, undefined);
      assert.equal(await directory.claimKeys(randomUUID()), undefined);
    });

    test('keeps a waiting message once', async () => {
      const [userId, senderId] = [randomUUID(), randomUUID()];
      const message = { id: randomUUID(), senderId, receiverId: userId, ciphertext: 'x', iv: '', timestamp: 1, type: 'text' };
      await stores.queue.add(userId, message);
      await stores.queue.add(userId, message);
      assert.deepEqual(await stores.queue.list(userId), [message]);
      await stores.queue.remove(userId, senderId, message.id);
      assert.deepEqual(await stores.queue.list(userId), []);
    });

    test('a username belongs to whoever created it, and only public data is stored', async () => {
      const { user, token } = await createDevice();
      const again = { ...user, id: randomUUID(), username: user.username.toUpperCase() };
      assert.equal((await call('POST', '/api/users', { body: again })).status, 409);
      assert.equal((await call('POST', '/api/users', { body: { ...user, username: newName() } })).status, 409);
      const listed = await (await call('GET', '/api/users', { token })).json();
      assert.deepEqual(listed.find(({ id }) => id === user.id), user);
    });

    test('refuses strangers and wrong input', async () => {
      const { token } = await createDevice();
      for (const [method, route] of [['GET', '/api/users'], ['GET', '/api/events'], ['POST', '/api/typing'], ['POST', '/api/files'], ['GET', '/api/groups'], ['GET', `/api/files/${randomUUID()}`]]) {
        assert.equal((await call(method, route)).status, 401, route);
        assert.equal((await call(method, route, { token: 'wrong' })).status, 401, route);
      }
      assert.equal((await call('POST', '/api/users', { body: 'not json' })).status, 400);
      assert.equal((await call('POST', '/api/users', { body: { id: randomUUID(), username: 'x' } })).status, 400);
      assert.equal((await call('POST', '/api/users', { body: { id: { $ne: 1 }, username: newName() } })).status, 400);
      assert.equal((await call('GET', '/api/files/..%2Fpackage.json', { token })).status, 404);
      assert.equal((await call('GET', '/api/toString', { token })).status, 404);

      const stranger = new WebSocketClient(`${url.replace('http', 'ws')}/ws`, { getToken: () => 'wrong' });
      await assert.rejects(stranger.connect(randomUUID()));
      await stranger.disconnect();
    });

    test('groups are known to their members only', async () => {
      const [alice, bob, carol] = [await createDevice(), await createDevice(), await createDevice()];
      const create = (body, token = alice.token) => call('POST', '/api/groups', { token, body });
      const response = await create({ name: ' Team ', memberIds: [bob.user.id, bob.user.id] });
      const group = await response.json();
      assert.equal(group.name, 'Team');
      assert.deepEqual(group.members.map(({ id }) => id), [alice.user.id, bob.user.id]);
      const groupsOf = async ({ token }) => (await (await call('GET', '/api/groups', { token })).json()).map(({ id }) => id);
      assert.deepEqual([await groupsOf(alice), await groupsOf(bob), await groupsOf(carol)], [[group.id], [group.id], []]);
      for (const bad of [{ name: '', memberIds: [bob.user.id] }, { name: 'x' }, { name: 'x', memberIds: [] }, { name: 'x', memberIds: ['stranger'] }]) {
        assert.equal((await create(bad)).status, 400);
      }
      assert.equal((await create({ name: 'x', memberIds: [bob.user.id] }, 'wrong')).status, 401);
    });

    test('only the one who made a group is the host of its call', async () => {
      const [alice, bob, carol] = [await createDevice(), await createDevice(), await createDevice()];
      const { id } = await (await call('POST', '/api/groups', { token: alice.token, body: { name: 'Team', memberIds: [bob.user.id] } })).json();
      const callsOf = ({ transport }) => serverGroupCalls(transport);
      const link = await callsOf(alice).createLink(id);
      assert.equal(link.groupId, id);
      await assert.rejects(callsOf(bob).createLink(id), /Only a host/);
      await assert.rejects(callsOf(carol).join(id), /not a member/);
    });

    test('a guest can do nothing but take part in a call', async () => {
      const { user, token } = await createDevice();
      const guest = { ...user, id: randomUUID() }; // The same name is fine: calls show that it is a guest
      const response = await call('POST', '/api/guests', { body: guest });
      assert.equal(response.status, 200);
      const guestToken = (await response.json()).token;
      for (const [method, route] of [['GET', '/api/users'], ['GET', '/api/groups'], ['POST', '/api/groups'], ['POST', '/api/files'], ['GET', '/api/events']]) {
        assert.equal((await call(method, route, { token: guestToken })).status, 401, route);
      }
      assert.equal((await call('POST', '/api/guests', { body: guest })).status, 409);
      assert.equal((await call('POST', '/api/guests', { body: user })).status, 409);
      assert.equal((await call('POST', '/api/users', { body: { ...guest, username: newName() } })).status, 409);
      assert((await (await call('GET', '/api/users', { token })).json()).every(({ id }) => id !== guest.id));
      const transport = new WebSocketClient(`${url.replace('http', 'ws')}/ws`, { getToken: () => guestToken });
      await transport.connect(guest.id);
      const message = { id: randomUUID(), senderId: guest.id, receiverId: user.id, ciphertext: 'chatly3.x', iv: '', timestamp: 1, type: 'text' };
      try {
        await assert.rejects(transport.send(message), (error) => error.details.code === 'forbidden');
      } finally {
        await transport.disconnect();
      }
    });

    test('stores files, up to a limit', async () => {
      const { token } = await createDevice();
      const data = Buffer.from('encrypted').toString('base64');
      const { storageKey } = await (await call('POST', '/api/files', { token, body: data })).json();
      assert.equal(await (await call('GET', `/api/files/${storageKey}`, { token })).text(), data);
      // The server may close the connection before it has read everything
      const large = await call('POST', '/api/files', { token, body: 'a'.repeat(21 * 1024 * 1024) }).catch(() => undefined);
      assert(!large || large.status === 413);
      // The refused upload must not break the requests after it
      for (let i = 0; i < 3; i++) assert.equal((await call('GET', '/api/users', { token })).status, 200);
    });

    test('accounts and waiting messages survive a restart of the server', { skip: name === 'memory' }, async () => {
      const [alice, bob] = [await createDevice(), await createDevice()];
      await bob.sdk.disconnect();
      await send(alice, bob, 'Sent before the restart');
      await server.close();
      await stores.close();
      stores = await openStores();
      await start();
      assert.equal((await stores.queue.list(bob.user.id)).length, 1);
      assert((await stores.users.list()).some(({ id }) => id === alice.user.id));
    });
  });
}
