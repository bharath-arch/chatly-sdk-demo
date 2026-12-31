import { MongoClient } from 'mongodb';
import { QueueFullError } from 'chatly-sdk/server';

const DUPLICATE_KEY = 11000;
const MAX_WAITING = 1000; // Messages per recipient

export async function openMongoStores(uri) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db();
    const [users, groups, deviceKeys, oneTimeKeys, waiting] = ['users', 'groups', 'deviceKeys', 'oneTimeKeys', 'waitingMessages'].map(
      (name) => db.collection(name)
    );
    await users.createIndex({ name: 1 }, { unique: true });
    await users.createIndex({ tokenHash: 1 }, { unique: true });
    await groups.createIndex({ memberIds: 1 });
    await oneTimeKeys.createIndex({ userId: 1, identityKey: 1 });
    await waiting.createIndex({ userId: 1, _id: 1 });
    await waiting.createIndex({ userId: 1, senderId: 1, messageId: 1 }, { unique: true });
    return {
      users: new MongoUsers(users),
      groups: new MongoGroups(groups),
      keyDirectory: new MongoKeyDirectory(deviceKeys, oneTimeKeys),
      queue: new MongoQueue(waiting),
      close: () => client.close(),
    };
  } catch (error) {
    await client.close();
    throw error;
  }
}

class MongoUsers {
  constructor(users) {
    this.users = users;
  }

  /** Returns false if the username or ID is taken. */
  async create({ id, ...profile }, tokenHash) {
    return insertOnce(this.users, { _id: id, ...profile, name: profile.username.toLowerCase(), tokenHash });
  }

  async list() {
    return (await this.users.find().sort({ name: 1 }).toArray()).map(toUser);
  }

  async findByTokenHash(tokenHash) {
    const found = await this.users.findOne({ tokenHash });
    return found ? toUser(found) : undefined;
  }
}

class MongoGroups {
  constructor(groups) {
    this.groups = groups;
  }

  async create({ id, ...group }) {
    await this.groups.insertOne({ _id: id, ...group });
  }

  async find(id) {
    const found = await this.groups.findOne({ _id: id });
    return found ? toGroup(found) : undefined;
  }

  async listFor(userId) {
    return (await this.groups.find({ memberIds: userId }).sort({ createdAt: 1 }).toArray()).map(toGroup);
  }
}

/** The public keys that let someone start a chat with a user who is offline. */
class MongoKeyDirectory {
  constructor(deviceKeys, oneTimeKeys) {
    this.deviceKeys = deviceKeys;
    this.oneTimeKeys = oneTimeKeys;
  }

  async getDeviceKeys(userId) {
    const found = await this.deviceKeys.findOne({ _id: userId });
    if (!found) return undefined;
    const { _id, ...keys } = found;
    return { userId: _id, ...keys };
  }

  async putDeviceKeys({ userId, ...keys }) {
    await this.deviceKeys.replaceOne({ _id: userId }, keys, { upsert: true });
    // One-time keys of an older identity are never handed out, so this is only a cleanup
    await this.oneTimeKeys.deleteMany({ userId, identityKey: { $ne: keys.identityKey } });
  }

  async addOneTimeKeys(userId, identityKey, keys) {
    const current = await this.getDeviceKeys(userId);
    if (current?.identityKey !== identityKey) throw new Error('These keys belong to another identity');
    if (keys.length === 0) return;
    await this.oneTimeKeys.insertMany(keys.map(({ key, signature }) => ({ userId, identityKey, key, signature })));
  }

  async countOneTimeKeys(userId) {
    const current = await this.getDeviceKeys(userId);
    return current ? this.oneTimeKeys.countDocuments({ userId, identityKey: current.identityKey }) : 0;
  }

  async claimKeys(userId) {
    const deviceKeys = await this.getDeviceKeys(userId);
    if (!deviceKeys) return undefined;
    // Finds and deletes in one step, so that nobody else gets the same key
    const claimed = await this.oneTimeKeys.findOneAndDelete({ userId, identityKey: deviceKeys.identityKey });
    if (!claimed) return { deviceKeys };
    return { deviceKeys, oneTimeKey: { key: claimed.key, signature: claimed.signature } };
  }
}

/** Encrypted messages that wait until their recipient's device has them. */
class MongoQueue {
  constructor(waiting) {
    this.waiting = waiting;
  }

  async add(userId, message) {
    if ((await this.waiting.countDocuments({ userId }, { limit: MAX_WAITING })) >= MAX_WAITING) {
      throw new QueueFullError();
    }
    // The database's own _id keeps the order. Adding a message again changes nothing.
    await insertOnce(this.waiting, { userId, senderId: message.senderId, messageId: message.id, message });
  }

  async list(userId) {
    return (await this.waiting.find({ userId }).sort({ _id: 1 }).toArray()).map(({ message }) => message);
  }

  async remove(userId, senderId, messageId) {
    await this.waiting.deleteOne({ userId, senderId, messageId });
  }
}

/** Returns false if it is already there. */
async function insertOnce(collection, document) {
  try {
    await collection.insertOne(document);
    return true;
  } catch (error) {
    if (error.code === DUPLICATE_KEY) return false;
    throw error;
  }
}

function toGroup({ _id, ...group }) {
  return { id: _id, ...group };
}

function toUser({ _id, username, identityKey, publicKey }) {
  return { id: _id, username, identityKey, publicKey };
}
