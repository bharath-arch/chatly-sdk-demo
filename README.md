# Chatly SDK demo

A chat app built with [**chatly-sdk**](https://github.com/bharath-arch/chatly-sdk) 3.x: a React client and a Node.js server.

**The SDK:** [GitHub](https://github.com/bharath-arch/chatly-sdk) · [npm](https://www.npmjs.com/package/chatly-sdk) · [Documentation](https://github.com/bharath-arch/chatly-sdk#readme) · [Server guide](https://github.com/bharath-arch/chatly-sdk/blob/main/docs/server.md) · [Moving from 2.x](https://github.com/bharath-arch/chatly-sdk/blob/main/docs/migration-v2-to-v3.md)

> [!IMPORTANT]
> Messages and files are end-to-end encrypted, but **no independent third party has audited the SDK yet** ([#22](https://github.com/bharath-arch/chatly-sdk/issues/22)). This is a demo: its sign-in is deliberately simple, see [below](#before-you-build-on-it).

## Try it

You need [Node.js](https://nodejs.org/) 22 or newer.

**1. Start the server.** Without a database, keeping everything in memory:

```bash
git clone https://github.com/bharath-arch/chatly-sdk-demo.git
cd chatly-sdk-demo/server
npm install
npm run start:memory
```

Or with [MongoDB](https://www.mongodb.com/) running on your computer, so that accounts survive a restart:

```bash
npm start
```

**2. Start the client** in a second terminal:

```bash
cd chatly-sdk-demo/client
npm install
npm run dev
```

**3. Chat with yourself.** Open <http://localhost:5173> in two tabs, and create a different user in each. Then press 📞 or 📹 above a chat.

**4. Group calls** also need a [LiveKit](https://livekit.io) server. With [Docker](https://www.docker.com/):

```bash
docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server:v1.13.11 --dev --bind 0.0.0.0 --node-ip 127.0.0.1
```

Start the demo server with its address:

```bash
LIVEKIT_URL=ws://localhost:7880 npm run start:memory
```

In PowerShell: `$env:LIVEKIT_URL='ws://localhost:7880'; npm run start:memory`. Then make a group, and start a call in it. Whoever made the group is the host, and can invite guests with a link.

## Features

- 1:1 chats, with images and documents up to 10 MB
- Sent, delivered and read, plus unread counts
- Who is online, and who is typing
- Messages wait on the server while the recipient is away, and in the browser while the server is away
- Safety numbers, to check that nobody is in between
- **Calls with one person:** audio, video, screen sharing and a choice of devices
- **Calls of groups:** a grid or whoever speaks, pinning, raised hands and reactions
- **Meetings:** links for guests, a waiting room, and controls for the host

Calls are experimental in the SDK. Use Chrome or Firefox on a computer.

## How it works

```
Browser                                Server                               MongoDB
React + chatly-sdk                     chatly-sdk/server + a small API
├─ private keys (IndexedDB)            ├─ delivers encrypted messages  ───▶ messages that still wait
├─ encrypted history (IndexedDB)  ◀──▶ ├─ hands out public keys        ───▶ public keys
└─ encrypts and decrypts               ├─ accounts                     ───▶ usernames
                                       └─ encrypted files (uploads/)
```

Calls between two people go directly from browser to browser if they can, and those of groups through LiveKit. Both are encrypted in the browser, so neither server can hear or see them.

The server never has the keys, so it cannot read messages or files. It does see who writes to whom and when, and who is typing.

This also means that **an account works only in the browser that created it**. Clearing that browser's data deletes the account's keys and history for good.

| File | Shows how to |
|---|---|
| [`client/src/chat/createSDK.ts`](client/src/chat/createSDK.ts) | set up the SDK in a browser |
| [`client/src/hooks/useChatSDK.ts`](client/src/hooks/useChatSDK.ts) | use it from React: messages, receipts, presence, files |
| [`client/src/calls/useCalls.ts`](client/src/calls/useCalls.ts) | make and receive calls from React |
| [`client/src/components/calls/GroupCallView.tsx`](client/src/components/calls/GroupCallView.tsx) | show a group call, with everything a host can do |
| [`client/src/components/calls/MeetPage.tsx`](client/src/components/calls/MeetPage.tsx) | let guests join with a link |
| [`client/src/chat/messageStore.ts`](client/src/chat/messageStore.ts) | keep the history in IndexedDB |
| [`server/server.js`](server/server.js) | run `ChatServer` next to your own API |
| [`server/stores/mongodb.js`](server/stores/mongodb.js) | keep public keys and waiting messages in MongoDB |

## Settings

| Variable | For | Default |
|---|---|---|
| `MONGODB_URI` | server | `mongodb://127.0.0.1:27017/chatly_v3` |
| `PORT`, `HOST` | server | `8080`, `127.0.0.1` |
| `LIVEKIT_URL` | server | none, so there are no group calls |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | server | `devkey`, `secret`, which LiveKit's `--dev` uses |
| `TURN_URL`, `TURN_SECRET` | server | none. Needed for calls between different networks, see the [server guide](https://github.com/bharath-arch/chatly-sdk/blob/main/docs/server.md) |
| `SERVER_URL` | client (`npm run dev`) | `http://127.0.0.1:8080` |

`npm test` in `e2e` tries calls between several users in Chrome, after `npm install` there and `npx playwright install chromium`. `npm test` in `server` runs the tests, also against MongoDB if you set `MONGODB_URI` to a database that they may write to.

## Before you build on it

- **Sign-in.** The server gives each new account a token that never expires, and the browser keeps it in `localStorage`. Use real accounts and short-lived tokens instead.
- **Who may see whom.** Everyone sees every user, and may write to them. Limit that with `canSend` and `canSeePresence`.
- **Limits.** The SDK limits chat traffic, but nothing limits how many accounts or files someone creates, and uploaded files are never deleted.
- **Guests.** Everyone can make up to 200 of them together, without an account. Limit how many one address can get.
- **LiveKit.** `devkey` and `secret` are known to everyone. Use your own.
- **HTTPS.** Browsers offer their encryption, cameras and microphones only over HTTPS or on `localhost`.

## If you used the old version of this demo

It used chatly-sdk 2.0.0, encrypted messages on the server, and stored everyone's private keys there. Its data does not work with this version, which uses a new database (`chatly_v3`) and does not touch the old one. If you do not need the old demo data, delete the `chatly` database and the files in `server/uploads`.
