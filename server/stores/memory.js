import { InMemoryKeyDirectory } from 'chatly-sdk';
import { InMemoryQueue } from 'chatly-sdk/server';

/** For trying the demo without a database. */
export function openMemoryStores() {
  const users = new Map(); // Lowercase username -> { user, tokenHash }
  const groups = new Map();
  return {
    users: {
      /** Returns false if the username or ID is taken. */
      async create(user, tokenHash) {
        const name = user.username.toLowerCase();
        if (users.has(name) || [...users.values()].some((entry) => entry.user.id === user.id)) return false;
        users.set(name, { user, tokenHash });
        return true;
      },
      async list() {
        return [...users.values()].map(({ user }) => user);
      },
      async findByTokenHash(tokenHash) {
        return [...users.values()].find((entry) => entry.tokenHash === tokenHash)?.user;
      },
    },
    groups: {
      async create(group) {
        groups.set(group.id, group);
      },
      async find(id) {
        return groups.get(id);
      },
      async listFor(userId) {
        return [...groups.values()].filter(({ memberIds }) => memberIds.includes(userId));
      },
    },
    keyDirectory: new InMemoryKeyDirectory(),
    queue: new InMemoryQueue(),
    async close() {},
  };
}
