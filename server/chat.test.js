const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { io } = require("../client/node_modules/socket.io-client");

test(
  "private direct and group chat boundaries",
  { timeout: 15000 },
  async (t) => {
    const child = spawn(process.execPath, [require.resolve("./index")], {
      env: { ...process.env, PORT: "0", CHAT_DB: ":memory:" },
    });
    t.after(() => child.kill());
    const [line] = await once(child.stdout, "data");
    const url = "http://localhost:" + String(line).trim().split(" ").at(-1);
    async function user(name, key = randomBytes(32).toString("hex")) {
      const socket = io(url, {
        auth: { key },
        transports: ["websocket"],
        reconnection: false,
      });
      t.after(() => socket.close());
      const [{ me, rooms }] = await once(socket, "ready");
      async function request(event, data) {
        const { error, value } = await socket
          .timeout(2000)
          .emitWithAck(event, data);
        if (error) throw Error(error);
        return value;
      }
      if (!me.name) await request("profile", { name });
      return { key, me, rooms, request, socket };
    }
    const alice = await user("Alice"),
      bob = await user("Bob"),
      outsider = await user("Mallory");
    const { id, code } = await alice.request("create", { title: "" });
    await bob.request("join", { code });
    await assert.rejects(outsider.request("join", { code }), /expired/);
    await assert.rejects(alice.request("invite", { id }), /unavailable/);
    for (const event of [
      "history",
      "send",
      "heart",
      "seen",
      "ring",
      "typing",
      "invite",
    ]) {
      await assert.rejects(outsider.request(event, { id }), /access/);
    }
    await assert.rejects(
      bob.request("send", {
        id,
        kind: "gif",
        body: "https://example.com/image.gif",
      }),
      /Invalid/,
    );
    const incoming = once(bob.socket, "message");
    await alice.request("send", {
      id,
      kind: "text",
      body: "hi",
      sender: outsider.me.id,
    });
    const [message] = await incoming;
    assert.equal(message.sender, alice.me.id);
    await bob.request("heart", { id, message: message.id });
    const restored = await user("", alice.key);
    assert.equal(restored.rooms[0].id, id);
    const [saved] = await restored.request("history", { id });
    assert.deepEqual(saved.hearts, [bob.me.id]);
    for (const active of [true, false]) {
      const event = once(bob.socket, "typing");
      await alice.request("typing", { id, active, user: outsider.me.id });
      assert.deepEqual((await event)[0], { id, active, user: alice.me.id });
    }
    for (const body of [
      "https://media.tenor.com/H6u0Oa591tEAAAAM/hello-hi.gif",
      "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
    ]) {
      const received = once(bob.socket, "message");
      await alice.request("send", { id, kind: "gif", body });
      assert.equal((await received)[0].body, body);
    }
    await assert.rejects(
      alice.request("send", {
        id,
        kind: "gif",
        body: "https://media.tenor.com.example.org/path/hello.gif",
      }),
      /Invalid/,
    );
    const calls = once(bob.socket, "incoming");
    const call = await alice.request("ring", { id, video: true });
    assert.equal((await calls)[0].id, call);
    await assert.rejects(
      outsider.request("signal", { id: call, type: "end" }),
      /ended/,
    );
    await assert.rejects(
      alice.request("signal", { id: call, type: "offer" }),
      /Invalid/,
    );
    await bob.request("signal", { id: call, type: "accept" });
    const ended = once(alice.socket, "ended");
    bob.socket.disconnect();
    assert.equal((await ended)[0].id, call);
    const group = await alice.request("create", { title: "Friends" });
    const replacement = await alice.request("invite", { id: group.id });
    await assert.rejects(
      outsider.request("join", { code: group.code }),
      /expired/,
    );
    await outsider.request("join", { code: replacement });
    await restored.request("send", {
      id: group.id,
      kind: "text",
      body: "group",
    });
    assert.equal(
      (await outsider.request("history", { id: group.id }))[0].body,
      "group",
    );
    await assert.rejects(
      outsider.request("invite", { id: group.id }),
      /unavailable/,
    );
    await assert.rejects(outsider.request("ring", { id: group.id }), /direct/);
    await assert.rejects(
      outsider.request("leaveGroup", { id: group.id, user: alice.me.id }),
      /owner/,
    );
    await restored.request("leaveGroup", {
      id: group.id,
      user: outsider.me.id,
    });
    await assert.rejects(
      outsider.request("history", { id: group.id }),
      /access/,
    );
    await assert.rejects(
      outsider.request("join", { code: replacement }),
      /expired/,
    );
  },
);

async function startServer(t, origin = "", renderHost = "") {
  const child = spawn(process.execPath, [require.resolve("./index")], {
    env: {
      ...process.env,
      CLIENT_ORIGIN: origin,
      RENDER_EXTERNAL_HOSTNAME: renderHost,
      CHAT_HOST: "127.0.0.1",
      PORT: "0",
      CHAT_DB: ":memory:",
    },
  });
  t.after(() => child.kill());
  const [line] = await once(child.stdout, "data");
  return "http://127.0.0.1:" + String(line).trim().split(" ").at(-1);
}
test(
  "only the production Render service trusts the Netlify frontend by default",
  { timeout: 15000 },
  async (t) => {
    const site = "https://securechat101.netlify.app";
    const render = await startServer(t, "", "securechat-wy1i.onrender.com");
    const other = await startServer(t, "", "other.onrender.com");
    for (const transport of ["polling", "websocket"]) {
      await handshake(t, render, site, transport);
      await assert.rejects(handshake(t, other, site, transport));
      await assert.rejects(
        handshake(t, render, site + ".example.com", transport),
      );
      await assert.rejects(
        handshake(t, render, "https://another.netlify.app", transport),
      );
    }
    const res = await fetch(render + "/socket.io/?EIO=4&transport=polling", {
      headers: { Origin: site },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), site);
  },
);
function handshake(t, url, origin, transport) {
  const socket = io(url, {
    auth: { key: randomBytes(32).toString("hex") },
    extraHeaders: { Origin: origin },
    transports: [transport],
    reconnection: false,
    timeout: 3000,
  });
  t.after(() => socket.close());
  return new Promise((resolve, reject) => {
    socket.once("ready", resolve);
    socket.once("connect_error", reject);
  });
}
test(
  "same-host and split hosting enforce allowed origins",
  { timeout: 15000 },
  async (t) => {
    const local = await startServer(t);
    const split = await startServer(
      t,
      " https://example.test/, https://chat.example.test/ ",
    );
    for (const transport of ["polling", "websocket"]) {
      await handshake(t, local, local, transport);
      await handshake(t, local, local.replace("http:", "https:"), transport);
      await handshake(t, split, "https://chat.example.test", transport);
      await assert.rejects(
        handshake(t, local, "https://untrusted.example.test", transport),
      );
      await assert.rejects(handshake(t, split, split, transport));
      await assert.rejects(
        handshake(t, split, "https://chat.example.test.other.test", transport),
      );
    }
    const response = await fetch(
      split + "/socket.io/?EIO=4&transport=polling",
      { headers: { Origin: "https://chat.example.test" } },
    );
    assert.equal(
      response.headers.get("access-control-allow-origin"),
      "https://chat.example.test",
    );
  },
);
