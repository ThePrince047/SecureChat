# SecureChat

Browser-based direct and group messaging built with React, Socket.IO, SQLite and WebRTC. Use Node.js 24 and npm. Node may print an experimental warning for its built-in SQLite module.

## Start locally

From the repository root, run these commands. Windows PowerShell users can use npm.cmd.

```sh
npm ci --prefix client
npm ci --prefix server
npm run build --prefix client
npm start --prefix server
```

Open http://localhost:3001. For live frontend editing, also run `npm run dev --prefix client` and open http://localhost:5173. Vite forwards Socket.IO traffic to the server on port 3001.

Select **Direct chat** or **New group**, enter your display name and create an invitation. For additional chats use the compose icon beside **Messages**. Copy the link into another browser profile or private window and join there. Tabs in the same browser profile share one identity. On mobile use the back arrow to return to Messages.

In a direct conversation, the phone and camera buttons call the other participant while they're online. Calls ring for 30 seconds and require permission to use your devices. Group chats support messages, photos, voice recordings, GIFs and reactions. Voice recordings send on stop or after 45 seconds. Double-click or double-tap a message to react.

## Typing, notifications and GIFs

- The inbox and chat header show who is typing. Indicators clear on send, clearing the input, leaving the field or three seconds of inactivity.
- Open **My profile → Notifications** to enable desktop alerts, mute message sounds or disable the incoming ringtone. Alerts require an open app and browser support. Interact with the page to allow sound. Desktop notifications omit message contents. Messages in the focused chat stay quiet.
- The GIF button opens a filterable set of Tenor reactions. Use **More on Tenor** for a wider selection, then paste a direct `https://media.tenor.com/…/….gif` image URL into the picker or composer. You can also paste or attach a GIF under 549 KiB. Tenor receives requests when its images load. Google [discontinued the Tenor developer API](https://support.google.com/tenor/answer/10455265?hl=en) in June 2026. Full in-app provider search uses GIPHY with a key.

## Privacy and access

- A random bearer credential in local storage identifies this browser. The server stores its hash. Anyone with browser profile access can use that identity. Clearing site data loses access. There is no account recovery, password login or verified display name.
- Invitations use URL fragments. Direct links work once. Group links allow up to 32 total members. Both expire after 24 hours and owners can replace them from chat details. Anyone holding a valid link can join and read prior messages. Removing a group member or leaving revokes existing links. If the owner leaves, another remaining member inherits ownership.
- Messages and attachments persist in SQLite without end-to-end encryption. The server operator can read them. There is no automatic deletion. Keep the database and backups private. Calls exchange signaling through the server. WebRTC may expose network addresses to the peer.
- GIPHY receives requests for displayed GIFs and search terms. A small featured collection works without a key. For trending and search, set VITE_GIPHY_API_KEY in client/.env.local and restart Vite or rebuild. Use a public web key from https://developers.giphy.com/. VITE variables are visible to visitors.

## Deployment

The production backend at `securechat-wy1i.onrender.com` accepts the frontend at `https://securechat101.netlify.app` in addition to configured origins. This exception is scoped to that backend. Other deployments should set their own origins as described below.

**One host** — Build the client and start the Node server as above. Leave `VITE_SERVER_URL` unset. Preserve the public Host header and forward both WebSocket upgrades and HTTP polling at `/socket.io/`. If the proxy rewrites Host, set `CLIENT_ORIGIN` to the public HTTPS origin.

**Separate hosts** — A static frontend such as Netlify also needs a running Node server. For example, if your app is at `https://chat.example.com` and the server is at `https://api.example.com`, use the following settings with your own domains.

1. Set `CLIENT_ORIGIN=https://chat.example.com` on the Node server and restart it.
2. Set `VITE_SERVER_URL=https://api.example.com` on the frontend build host, then rebuild and redeploy the frontend. Use the origin without a path.
3. Open `https://api.example.com/healthz` and check for JSON containing `"service":"SecureChat"`. Check `/socket.io/?EIO=4&transport=polling` on that server for a response beginning with `0{`. HTML usually means a static fallback intercepted the request.

**Other devices** — Open the public HTTPS address on both devices before creating an invitation. A localhost link points back to the device opening it. For local network development, use a reachable LAN address on a trusted network and ensure the backend listens on that interface. Calls require HTTPS outside localhost.

Set the following environment variables on the Node process. The server does not automatically load a .env file.

| Variable | Purpose |
| --- | --- |
| PORT | HTTP port, default 3001 |
| CHAT_DB | Persistent SQLite file, default server/chat.sqlite |
| CLIENT_ORIGIN | Comma-separated browser origins. When set, replaces the defaults of matching the requested host and local Vite on port 5173. |
| CHAT_HOST | Optional server bind address. Use 127.0.0.1 to restrict access to this computer. |
| STUN_URL | Defaults to stun:stun.l.google.com:19302 |
| TURN_URL | Comma-separated TURN endpoints, e.g. turns:relay.example.com:5349 |
| TURN_SECRET | Server-only shared secret for a TURN REST-compatible relay |

Use TURN for calls across restrictive networks. With both TURN settings present, the server issues one-hour credentials to paired users. Keep the relay secret out of client builds. Monitor relay usage and enforce quotas. The server uses in-memory presence and signaling. Run a single instance with persistent disk. Before public rollout, add deployment-specific abuse controls, storage quotas, retention rules and an account recovery strategy.

## Checks

Install both packages first. Run `npm test --prefix server` for integration tests using a temporary in-memory database. Run `npm run lint --prefix client` and `npm run build --prefix client` for the frontend. For network testing, use two devices on separate connections over HTTPS, verify audio and video in both directions, then check reconnection and hang-up.
