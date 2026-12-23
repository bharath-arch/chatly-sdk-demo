import { createHash, randomBytes, randomUUID } from 'node:crypto';
import http from 'node:http';
import { validateUserId, validateUsername } from 'chatly-sdk';
import { LocalStorageProvider } from 'chatly-sdk/node';
import { ChatServer } from 'chatly-sdk/server';

const MAX_JSON = 16 * 1024;
const MAX_FILE = 20 * 1024 * 1024; // A 10 MB file, encrypted and as base64
const FILE_KEY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * The backend of the demo. `ChatServer` from the SDK delivers the messages; the small HTTP
 * API next to it handles what belongs to an app: accounts, files and typing indicators.
 *
 * Messages and files arrive here already encrypted, and the keys never do.
 */
export async function createServer({ stores, port, host, uploads = './uploads' }) {
  const files = new LocalStorageProvider(uploads);
  const streams = new Map(); // User ID -> open event streams

  // Demo sign-in: whoever has the token is the user. It never expires. A real app needs
  // proper accounts, and short-lived tokens for the chat connection.
  const findByToken = (token) => stores.users.findByTokenHash(hash(token));

  async function signedIn(request) {
    const token = request.headers.authorization?.replace(/^Bearer /, '');
    const user = token && (await findByToken(token));
    if (!user) throw new HttpError(401, 'Not signed in');
    return user;
  }

  function sendEvent(userId, event) {
    for (const stream of streams.get(userId) ?? []) stream.write(`${JSON.stringify(event)}\n`);
  }

  const routes = {
    async 'POST /api/users'(request) {
      const body = await readJSON(request);
      // Only the public fields: a private key must never be stored here, even by mistake
      const user = {
        id: body.id,
        username: body.username,
        identityKey: body.identityKey,
        publicKey: body.publicKey,
      };
      try {
        validateUserId(user.id);
        validateUsername(user.username);
      } catch (error) {
        throw new HttpError(400, error.message);
      }
      for (const key of [user.identityKey, user.publicKey]) {
        if (typeof key !== 'string' || !key || key.length > 1000) throw new HttpError(400, 'Invalid key');
      }
      const token = randomBytes(32).toString('base64url');
      if (!(await stores.users.create(user, hash(token)))) {
        throw new HttpError(409, 'This username is taken. If it is yours, use the browser you created it in.');
      }
      for (const id of streams.keys()) sendEvent(id, { type: 'user', user });
      return { token };
    },

    async 'GET /api/users'(request) {
      await signedIn(request);
      return stores.users.list();
    },

    async 'POST /api/typing'(request) {
      const user = await signedIn(request);
      const { receiverId, isTyping } = await readJSON(request);
      sendEvent(receiverId, { type: 'typing', userId: user.id, isTyping: isTyping === true });
      return {};
    },

    async 'POST /api/files'(request) {
      await signedIn(request);
      const data = await readBody(request, MAX_FILE);
      const { storageKey } = await files.upload(data, randomUUID(), 'application/octet-stream');
      return { storageKey };
    },
  };

  async function getFile(request, response, key) {
    await signedIn(request);
    if (!FILE_KEY.test(key)) throw new HttpError(404, 'File not found');
    const data = await files.download(key).catch(() => {
      throw new HttpError(404, 'File not found');
    });
    response.writeHead(200, { 'Content-Type': 'text/plain', 'X-Content-Type-Options': 'nosniff' });
    response.end(data);
  }

  /** New users and typing indicators, one JSON object per line. */
  async function openStream(request, response) {
    const { id } = await signedIn(request);
    response.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' });
    response.flushHeaders();
    if (!streams.has(id)) streams.set(id, new Set());
    streams.get(id).add(response);
    response.on('close', () => {
      streams.get(id)?.delete(response);
      if (streams.get(id)?.size === 0) streams.delete(id);
    });
  }

  async function handle(request, response) {
    const { pathname } = new URL(request.url, 'http://localhost');
    const route = `${request.method} ${pathname}`;
    if (route === 'GET /api/events') return openStream(request, response);
    if (route.startsWith('GET /api/files/')) {
      return getFile(request, response, pathname.slice('/api/files/'.length));
    }
    if (!Object.hasOwn(routes, route)) throw new HttpError(404, 'Not found');
    sendJSON(response, 200, await routes[route](request));
  }

  const server = http.createServer((request, response) => {
    handle(request, response).catch((error) => {
      if (!(error instanceof HttpError)) console.error('❌', error);
      if (response.headersSent) return response.destroy();
      // The rest of a refused upload is still on its way, so nothing else can use this connection
      if (!request.complete) response.setHeader('Connection', 'close');
      const known = error instanceof HttpError;
      sendJSON(response, known ? error.status : 500, { error: known ? error.message : 'Server error' });
    });
  });

  const chat = await ChatServer.start({
    server,
    path: '/ws',
    authenticate: async (token) => {
      const user = await findByToken(token);
      return user && { userId: user.id };
    },
    canSeePresence: () => true, // Everyone in the demo sees everyone. Limit it to contacts in a real app.
    keyDirectory: stores.keyDirectory,
    queue: stores.queue,
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });

  return {
    port: server.address().port,
    async close() {
      await chat.close();
      for (const open of streams.values()) for (const stream of open) stream.end();
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
    },
  };
}

function hash(token) {
  return createHash('sha256').update(token).digest('hex');
}

function sendJSON(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}

async function readBody(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'Too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readJSON(request) {
  try {
    const body = JSON.parse(await readBody(request, MAX_JSON));
    if (body && typeof body === 'object') return body;
  } catch (error) {
    if (error instanceof HttpError) throw error;
  }
  throw new HttpError(400, 'Invalid JSON');
}
