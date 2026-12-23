const express = require("express");
const { Server } = require("socket.io");
const { DatabaseSync } = require("node:sqlite");
const {
  randomUUID,
  createHash,
  randomBytes,
  createHmac,
} = require("node:crypto");
const path = require("node:path");
const app = express();
const server = require("node:http").createServer(app);
const port = process.env.PORT || 3001;
const configured = process.env.CLIENT_ORIGIN?.trim();
const origins = new Set(
  (configured || "http://localhost:5173,http://127.0.0.1:5173")
    .split(",")
    .filter((value) => value.trim())
    .map((value) => {
      const url = new URL(value.trim());
      if (
        !["https:", "http:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.pathname !== "/" ||
        url.search ||
        url.hash
      )
        throw Error("CLIENT_ORIGIN must contain only HTTP(S) origins");
      return url.origin;
    }),
);
function allowsOrigin(req) {
  const { origin, host } = req.headers;
  if (!origin || origins.has(origin)) return true;
  // Render can forward an internal Host, so prefer its public service name.
  const publicHost = process.env.RENDER_EXTERNAL_HOSTNAME || host;
  if (
    publicHost === "securechat-wy1i.onrender.com" &&
    origin === "https://securechat101.netlify.app"
  )
    return true;
  // On other hosts a configured allowlist takes precedence. Otherwise allow the site
  // serving this app, including TLS terminated by a Host-preserving proxy.
  if (configured || !host) return false;
  return origin === "https://" + host || origin === "http://" + host;
}
const io = new Server(server, {
  cors: (req, done) =>
    done(null, { origin: allowsOrigin(req) && !!req.headers.origin }),
  allowRequest: (req, cb) => cb(null, allowsOrigin(req)),
  maxHttpBufferSize: 800000,
});
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; connect-src 'self' https://api.giphy.com; img-src 'self' data: https://*.giphy.com https://media.tenor.com; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  });
  next();
});
app.get("/healthz", (_, res) => res.json({ service: "SecureChat", ok: true }));
app.use(express.static(path.join(__dirname, "../client/dist")));
const db = new DatabaseSync(
  process.env.CHAT_DB || path.join(__dirname, "chat.sqlite"),
);
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, secret TEXT UNIQUE,name TEXT);
CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,title TEXT,owner TEXT,invite TEXT UNIQUE,expires INTEGER);
CREATE TABLE IF NOT EXISTS members(room TEXT,user TEXT,seen INTEGER DEFAULT 0, PRIMARY KEY(room,user));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT,sender TEXT,kind TEXT,body TEXT,time INTEGER);
CREATE INDEX IF NOT EXISTS timeline ON messages(room,id);
CREATE TABLE IF NOT EXISTS hearts(message INTEGER,user TEXT,PRIMARY KEY(message,user));`);
const all = (sql, ...args) => db.prepare(sql).all(...args);
const get = (sql, ...args) => db.prepare(sql).get(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const hash = (s) => createHash("sha256").update(s).digest("hex");
const validName = (s) =>
  typeof s === "string" &&
  s.trim().length >= 1 &&
  s.length <= 40 &&
  !/[\p{C}]/u.test(s);
const requireThat = (ok, msg = "Invalid request") => {
  if (!ok) throw new Error(msg);
};
const channel = (id) => "room:" + id;
const online = (id) => io.sockets.adapter.rooms.has(id);
function details(id) {
  const { title, owner } = get("SELECT title,owner FROM rooms WHERE id=?", id);
  const people = all(
    "SELECT id,name,seen FROM members JOIN users ON users.id=members.user WHERE room=?",
    id,
  ).map((p) => ({ ...p, online: online(p.id) }));
  const last = get(
    "SELECT id,kind,time,sender,CASE WHEN kind='text' THEN substr(body,1,80) ELSE kind END AS body FROM messages WHERE room=? ORDER BY id DESC LIMIT 1",
    id,
  );
  return { id, title, owner, people, last };
}
const refresh = (id) => io.to(channel(id)).emit("room", details(id));
const history = (id, before) =>
  all(
    "SELECT * FROM messages WHERE room=? AND id<? ORDER BY id DESC LIMIT 40",
    id,
    before,
  )
    .reverse()
    .map((m) => ({ ...m, hearts: likes(m.id) }));
const likes = (id) =>
  all("SELECT user FROM hearts WHERE message=?", id).map((r) => r.user);
const calls = new Map();
function finish(call, reason) {
  clearTimeout(call.timer);
  for (const s of call.peers) {
    calls.delete(s.id);
    s.emit("ended", { id: call.id, reason });
  }
}
io.use((s, next) => {
  const key = s.handshake.auth.key;
  if (typeof key !== "string" || !/^([a-f0-9]{64})$/.test(key))
    return next(new Error("Invalid session"));
  const secret = hash(key);
  s.user = get("SELECT id,name FROM users WHERE secret=?", secret) || {
    id: randomUUID(),
    name: "",
  };
  s.secret = secret;
  next();
});
io.on("connection", (s) => {
  const me = s.user;
  const rooms = () =>
    all("SELECT room FROM members WHERE user=?", me.id).map((r) => r.room);
  s.join(me.id);
  for (const id of rooms()) {
    s.join(channel(id));
    refresh(id);
  }
  s.emit("ready", { me, rooms: rooms().map(details) });
  let budget = 90,
    reset = Date.now();
  function handle(event, cost, fn) {
    s.on(event, (data, ack) => {
      if (typeof ack !== "function") return;
      try {
        if (Date.now() - reset > 10000) {
          budget = 90;
          reset = Date.now();
        }
        requireThat((budget -= cost) >= 0, "Slow down and try again shortly.");
        requireThat(data && typeof data === "object");
        if (event !== "profile") requireThat(me.name, "Set your name first.");
        ack({ value: fn(data) });
      } catch (e) {
        ack({
          error: e.code ? "Could not save changes. Please retry." : e.message,
        });
      }
    });
  }
  function member(id) {
    requireThat(
      typeof id === "string" &&
        get("SELECT 1 FROM members WHERE room=? AND user=?", id, me.id),
      "No access to this chat.",
    );
    return get("SELECT * FROM rooms WHERE id=?", id);
  }
  handle("profile", 4, ({ name }) => {
    requireThat(validName(name), "Enter a display name (1–40 characters).");
    run(
      "INSERT INTO users VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name",
      me.id,
      s.secret,
      name.trim(),
    );
    me.name = name.trim();
    for (const peer of io.sockets.adapter.rooms.get(me.id) || [])
      io.sockets.sockets.get(peer).user.name = me.name;
    io.to(me.id).emit("profile", me);
    rooms().forEach(refresh);
    return me;
  });
  function add(id) {
    requireThat(rooms().length < 100, "Chat limit reached.");
    run("INSERT INTO members(room,user) VALUES(?,?)", id, me.id);
    io.in(me.id).socketsJoin(channel(id));
    refresh(id);
    return id;
  }
  function invite(id) {
    const room = member(id);
    requireThat(
      room.owner === me.id && (room.title || details(id).people.length === 1),
      "Invitations unavailable.",
    );
    const code = randomBytes(24).toString("hex");
    run(
      "UPDATE rooms SET invite=?,expires=? WHERE id=?",
      hash(code),
      Date.now() + 86400000,
      id,
    );
    return code;
  }
  handle("create", 10, ({ title }) => {
    requireThat(title === "" || validName(title), "Enter a group name.");
    requireThat(rooms().length < 100, "Chat limit reached.");
    const id = randomUUID();
    run(
      "INSERT INTO rooms(id,title,owner) VALUES(?,?,?)",
      id,
      title.trim(),
      me.id,
    );
    add(id);
    return { id, code: invite(id) };
  });
  handle("invite", 5, ({ id }) => invite(id));
  handle("join", 6, ({ code }) => {
    requireThat(
      typeof code === "string" && code.length === 48,
      "Invalid invitation.",
    );
    const r = get(
      "SELECT * FROM rooms WHERE invite=? AND expires>?",
      hash(code),
      Date.now(),
    );
    requireThat(r, "This link has expired or was already used.");
    if (rooms().includes(r.id)) return r.id;
    requireThat(
      details(r.id).people.length < (r.title ? 32 : 2),
      "This chat is full.",
    );
    add(r.id);
    if (!r.title) run("UPDATE rooms SET invite=NULL WHERE id=?", r.id);
    return r.id;
  });
  handle("leaveGroup", 5, ({ id, user }) => {
    const r = member(id);
    requireThat(
      r.title &&
        typeof user === "string" &&
        (user === me.id || r.owner === me.id),
      "Only the owner can remove others.",
    );
    const people = details(id).people;
    requireThat(
      people.some((p) => p.id === user),
      "Member already left.",
    );
    const owner =
      user === r.owner
        ? people.find((p) => p.id !== user)?.id || null
        : r.owner;
    db.exec("BEGIN");
    try {
      run("DELETE FROM members WHERE room=? AND user=?", id, user);
      run("UPDATE rooms SET invite=NULL,owner=? WHERE id=?", owner, id);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    io.in(user).socketsLeave(channel(id));
    io.to(user).emit("removed", id);
    refresh(id);
  });
  handle("history", 2, ({ id, before }) =>
    history(
      member(id).id,
      Number.isSafeInteger(before) ? before : Number.MAX_SAFE_INTEGER,
    ),
  );
  handle("seen", 1, ({ id, message }) => {
    member(id);
    requireThat(
      Number.isSafeInteger(message) &&
        get("SELECT 1 FROM messages WHERE room=? AND id=?", id, message),
    );
    if (
      run(
        "UPDATE members SET seen=? WHERE room=? AND user=? AND seen<?",
        message,
        id,
        me.id,
        message,
      ).changes
    )
      refresh(id);
  });
  handle("typing", 1, ({ id, active = true }) => {
    member(id);
    s.to(channel(id)).emit("typing", {
      id,
      user: me.id,
      active: active === true,
    });
  });
  handle("heart", 2, ({ id, message }) => {
    member(id);
    requireThat(
      Number.isSafeInteger(message) &&
        get("SELECT 1 FROM messages WHERE room=? AND id=?", id, message),
    );
    if (
      !run("DELETE FROM hearts WHERE message=? AND user=?", message, me.id)
        .changes
    )
      run("INSERT INTO hearts VALUES(?,?)", message, me.id);
    io.to(channel(id)).emit("heart", { id, message, hearts: likes(message) });
  });
  handle("send", 3, ({ id, kind, body }) => {
    member(id);
    requireThat(typeof body === "string" && body.length <= 750000);
    requireThat(
      (kind === "text" && body.trim() && body.length <= 4000) ||
        (kind === "gif" &&
          (/^[a-zA-Z0-9]{3,80}$/.test(body) ||
            /^https:\/\/media\.tenor\.com\/[\w-]{4,100}\/[\w-]{1,180}\.gif$/.test(
              body,
            ) ||
            /^data:image\/gif;base64,R0lGOD[ld]h[A-Za-z0-9+/]+=*$/.test(
              body,
            ))) ||
        (kind === "photo" &&
          /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(body)) ||
        (kind === "audio" &&
          /^data:audio\/(webm|ogg|mp4)(;codecs=opus)?;base64,[A-Za-z0-9+/]+=*$/.test(
            body,
          )),
      "Invalid or oversized message.",
    );
    const time = Date.now();
    const { lastInsertRowid } = run(
      "INSERT INTO messages(room,sender,kind,body,time) VALUES(?,?,?,?,?)",
      id,
      me.id,
      kind,
      body,
      time,
    );
    io.to(channel(id)).emit("message", {
      room: id,
      id: lastInsertRowid,
      sender: me.id,
      time,
      kind,
      body,
      hearts: [],
    });
    refresh(id);
  });
  handle("iceServers", 3, ({ room }) => {
    requireThat(
      !member(room).title && details(room).people.length === 2,
      "Select a direct chat.",
    );
    const ice = [
      { urls: process.env.STUN_URL || "stun:stun.l.google.com:19302" },
    ];
    const { TURN_URL, TURN_SECRET } = process.env;
    if (TURN_URL && TURN_SECRET) {
      const username = Math.floor(Date.now() / 1000 + 3600) + ":" + me.id;
      const credential = createHmac("sha1", TURN_SECRET)
        .update(username)
        .digest("base64");
      ice.push({ urls: TURN_URL.split(","), username, credential });
    }
    return ice;
  });
  handle("ring", 10, ({ id, video }) => {
    requireThat(!member(id).title, "Calls are available in direct chats.");
    const peer = details(id).people.find((p) => p.id !== me.id);
    const target =
      peer && io.sockets.adapter.rooms.get(peer.id)?.values().next().value;
    requireThat(target, "Your contact is offline.");
    requireThat(!calls.has(s.id) && !calls.has(target), "Line busy.");
    const call = {
      id: randomUUID(),
      peers: [s, io.sockets.sockets.get(target)],
    };
    call.timer = setTimeout(() => finish(call, "No answer"), 30000);
    for (const p of call.peers) calls.set(p.id, call);
    call.peers[1].emit("incoming", {
      id: call.id,
      room: id,
      name: me.name,
      video: !!video,
    });
    return call.id;
  });
  handle("signal", 0.1, ({ id, type, data }) => {
    const call = calls.get(s.id);
    requireThat(call && call.id === id, "Call ended.");
    if (type === "end") return finish(call, "Call ended");
    requireThat(
      (call.count = (call.count || 0) + 1) < 300 &&
        JSON.stringify(data ?? null).length < 32000,
    );
    if (type === "accept") {
      requireThat(call.peers[1] === s && !call.active);
      call.active = true;
      clearTimeout(call.timer);
    }
    requireThat(
      call.active && ["accept", "offer", "answer", "ice"].includes(type),
    );
    call.peers.find((p) => p !== s).emit("signal", { id, type, data });
  });
  s.on("disconnect", () => {
    if (calls.has(s.id)) finish(calls.get(s.id), "Connection lost");
    rooms().forEach(refresh);
  });
});
server.listen(port, process.env.CHAT_HOST, () =>
  console.log("SecureChat listening on " + server.address().port),
);
