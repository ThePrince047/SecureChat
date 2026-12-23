import Alerts from "./components/Alerts";
import { useTyping, useMessages } from "./activity";
import { createElement, useEffect, useRef, useCallback, useState } from "react";
import {
  MessageCircleMore,
  Users,
  Star,
  Settings,
  SquarePen,
  Search,
  CheckCheck,
  X,
  ArrowRight,
  Link2,
  Copy,
  UserRound,
  ShieldCheck,
  Image,
  Sun,
  Moon,
} from "lucide-react";
import Chat, { Avatar } from "./components/Chat";
import VideoCall from "./components/VideoCall";
import { request, socket, label, time, day, retryConnection } from "./data";
const invitation = location.hash.slice(1);
const desktop = window.matchMedia("(min-width:761px)");
function App() {
  const [me, setMe] = useState({ name: "" }),
    [rooms, setRooms] = useState([]),
    [active, select] = useState(localStorage.active || null);
  const [connected, connect] = useState(false),
    [tab, filter] = useState("All"),
    [q, search] = useState(""),
    [mobile, open] = useState(!!localStorage.active);
  const [dialog, modal] = useState(invitation ? "join" : null),
    [name, rename] = useState(""),
    [title, setTitle] = useState(""),
    [group, setGroup] = useState(false),
    [code, setCode] = useState(invitation),
    [link, setLink] = useState(""),
    [error, fail] = useState(""),
    [working, wait] = useState(false);
  const [favorites, star] = useState(
      JSON.parse(localStorage.favorites || "[]"),
    ),
    [dark, theme] = useState(localStorage.dark === "true"),
    [outgoing, dial] = useState(null),
    [toast, show] = useState("");
  const timer = useRef();
  const [connectionIssue, setConnectionIssue] = useState("");
  const [wide, resize] = useState(desktop.matches);
  useEffect(() => {
    const update = () => resize(desktop.matches);
    desktop.addEventListener("change", update);
    return () => desktop.removeEventListener("change", update);
  }, []);
  const notify = useCallback((msg) => {
    show(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => show(""), 4200);
  }, []);
  useEffect(() => {
    function ready({ me, rooms }) {
      connect(true);
      setConnectionIssue("");
      setMe(me);
      setRooms(rooms);
      rename((draft) => draft || me.name);
    }
    function room(r) {
      setRooms((old) =>
        old.some((x) => x.id === r.id)
          ? old.map((x) => (x.id === r.id ? r : x))
          : [r, ...old],
      );
    }
    function removed(id) {
      setRooms((old) => old.filter((r) => r.id !== id));
      modal(null);
      notify("You are no longer in this group.");
    }
    function disconnected(reason) {
      connect(false);
      setConnectionIssue(
        navigator.onLine ? "Reconnecting…" : "You’re offline.",
      );
      if (reason === "io server disconnect") retryConnection();
    }
    function failed(error) {
      connect(false);
      setConnectionIssue(
        !navigator.onLine
          ? "You’re offline."
          : error.message === "Invalid session"
            ? "The server rejected this session."
            : "Chat server unavailable. Retrying…",
      );
    }
    function resume() {
      if (!document.hidden && navigator.onLine) retryConnection();
    }
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    socket
      .on("connect_error", failed)
      .on("removed", removed)
      .on("ready", ready)
      .on("room", room)
      .on("profile", setMe)
      .on("disconnect", disconnected)
      .connect();
    return () => {
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
      socket
        .off("connect_error", failed)
        .off("removed", removed)
        .off("ready", ready)
        .off("room", room)
        .off("profile", setMe)
        .off("disconnect", disconnected)
        .disconnect();
    };
  }, [notify]);
  function close() {
    modal(null);
    fail("");
    setTitle("");
    rename(me.name);
    if (location.hash)
      history.replaceState(null, "", location.pathname + location.search);
    setCode("");
  }
  useEffect(() => {
    function escape(e) {
      if (e.key === "Escape") {
        modal(null);
        fail("");
        if (location.hash)
          history.replaceState(null, "", location.pathname + location.search);
      }
    }
    function join() {
      if (location.hash) {
        setCode(location.hash.slice(1));
        modal("join");
      }
    }
    window.addEventListener("keydown", escape);
    window.addEventListener("hashchange", join);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("hashchange", join);
    };
  }, []);
  const typingFor = useTyping(me.id);
  const all = rooms
    .map((r) => ({
      ...r,
      typing: typingFor(r),
      online: !r.title && r.people.some((p) => p.id !== me.id && p.online),
      unread: Number(
        !!r.last &&
          r.last.sender !== me.id &&
          r.last.id > r.people.find((p) => p.id === me.id)?.seen,
      ),
    }))
    .sort((a, b) => (b.last?.time || 0) - (a.last?.time || 0));
  const current = all.find((r) => r.id === active) || all[0];
  useEffect(() => {
    if (current?.id && current.id !== active) select(current.id);
  }, [active, current?.id]);
  const filtered = all.filter(
    (r) =>
      label(r, me).toLowerCase().includes(q.toLowerCase()) &&
      (tab === "All" ||
        (tab === "Groups" && r.title) ||
        (tab === "Unread" && r.unread) ||
        (tab === "Starred" && favorites.includes(r.id))),
  );
  function choose(id) {
    select(id);
    open(true);
    localStorage.active = id;
  }
  useMessages(me.id, wide || mobile ? current?.id : null, choose, (id) => {
    const r = all.find((r) => r.id === id);
    if (r) notify("New message in " + label(r, me));
  });
  function change(t) {
    filter(t);
    search("");
    open(false);
  }
  function start() {
    setGroup(tab === "Groups");
    rename(me.name);
    modal("new");
  }
  function toggle() {
    localStorage.dark = !dark;
    theme(!dark);
  }
  async function removePerson(p) {
    const self = p.id === me.id;
    if (
      !window.confirm(
        (self ? "Leave this group?" : "Remove " + p.name + "?") +
          " Existing invitation links will expire." +
          (self && me.id === current.owner
            ? " Ownership passes to another member if available."
            : ""),
      )
    )
      return;
    try {
      await request("leaveGroup", { id: current.id, user: p.id });
    } catch (e) {
      fail(e.message);
    }
  }
  function favorite() {
    const next = favorites.includes(current.id)
      ? favorites.filter((v) => v !== current.id)
      : [...favorites, current.id];
    star(next);
    localStorage.favorites = JSON.stringify(next);
  }
  function invite(token) {
    setLink(location.origin + location.pathname + "#" + token);
    modal("link");
  }
  async function submit(e) {
    e.preventDefault();
    if (!connected) return retryConnection();
    wait(true);
    fail("");
    try {
      if (dialog === "info") {
        invite(await request("invite", { id: current.id }));
        return;
      }
      if (!me.name || dialog === "profile") await request("profile", { name });
      if (dialog === "profile") {
        modal(null);
        return;
      }
      if (dialog === "join") {
        const id = await request("join", {
          code: code.trim().split("#").at(-1),
        });
        change("All");
        choose(id);
        close();
      } else {
        const result = await request("create", { title: group ? title : "" });
        change("All");
        choose(result.id);
        setTitle("");
        invite(result.code);
      }
    } catch (err) {
      fail(err.message);
    } finally {
      wait(false);
    }
  }
  const starText = favorites.includes(current?.id)
    ? "Remove from starred"
    : "Star this chat";
  return (
    <div
      className={
        "shell " + (mobile ? "mobileChat " : "") + (dark ? "dark" : "")
      }
    >
      {!current ? (
        <section className="welcome">
          <div className="brandbar">
            <img alt="" src="/favicon.svg" />
            SecureChat
            <div className="grow" />
            <small className={connected ? "connected" : ""} role="status">
              {connected
                ? "Connected"
                : connectionIssue
                  ? "Offline"
                  : "Connecting…"}
            </small>
            <button title="Switch theme" onClick={toggle}>
              {dark ? <Sun /> : <Moon />}
            </button>
            <button title="My profile" onClick={() => modal("profile")}>
              {me.name ? <Avatar name={me.name} size={34} /> : <UserRound />}
            </button>
          </div>
          <div className="onboard">
            {connectionIssue && (
              <div className="disconnected" role="status">
                {connectionIssue}{" "}
                <button onClick={retryConnection}>Retry now</button>
              </div>
            )}
            <svg
              className="welcomeArt"
              viewBox="0 0 168 116"
              aria-hidden="true"
            >
              <g
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              >
                <path d="M16 33h10m-5-5v10m118 43h10m-5-5v10M122 9v8m-4-4h8" />
                <circle cx="30" cy="90" r="3" />
              </g>
              <g transform="rotate(9 100 65)">
                <path
                  fill="#78d9bc"
                  d="M87 36h28a23 23 0 0 1 23 23v8a23 23 0 0 1-9 18l2 15-19-10H87a23 23 0 0 1-23-23v-8a23 23 0 0 1 23-23Z"
                />
                <path
                  d="m99 66 7 7 15-17"
                  fill="none"
                  stroke="#07584e"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
              <g transform="rotate(-8 68 48)">
                <path
                  fill="#08796e"
                  d="M52 15h31a27 27 0 0 1 27 27v8a27 27 0 0 1-27 27H59L36 90l3-16a27 27 0 0 1-14-24v-8a27 27 0 0 1 27-27Z"
                />
                <path
                  stroke="white"
                  strokeWidth="6"
                  strokeLinecap="round"
                  d="M48 41h39M48 54h23"
                />
              </g>
            </svg>
            <h1>Start a conversation</h1>
            <p>Create a private invite or join with a link.</p>
            <div className="actions">
              <button
                title="New chat"
                onClick={() => {
                  start();
                  setGroup(false);
                }}
              >
                <span>
                  <MessageCircleMore />
                </span>
                <div>
                  Direct chat<p>Invite one person to message or call</p>
                </div>
                <ArrowRight />
              </button>
              <button
                onClick={() => {
                  start();
                  setGroup(true);
                }}
              >
                <span>
                  <Users />
                </span>
                <div>
                  New group<p>Chat with up to 32 people</p>
                </div>
                <ArrowRight />
              </button>
            </div>
            <button className="joinLink" onClick={() => modal("join")}>
              <Link2 size={19} />
              Join with a link
            </button>
          </div>
        </section>
      ) : (
        <>
          <nav>
            <img className="logo" alt="SecureChat" src="/favicon.svg" />
            {[
              ["All", MessageCircleMore, "Messages"],
              ["Groups", Users, "Groups"],
              ["Starred", Star, "Starred chats"],
            ].map(([key, icon, title]) => (
              <button
                key={key}
                title={title}
                className={
                  tab === key || (key === "All" && tab === "Unread")
                    ? "active"
                    : ""
                }
                onClick={() => change(key)}
              >
                {createElement(icon)}
              </button>
            ))}
            <div className="grow" />
            <button title="Switch theme" onClick={toggle}>
              {dark ? <Sun /> : <Moon />}
            </button>
            <button title="Settings" onClick={() => modal("profile")}>
              <Settings />
            </button>
            <button
              className="profile"
              title="My profile"
              onClick={() => modal("profile")}
            >
              <Avatar room={{ online: connected }} name={me.name} size={40} />
            </button>
          </nav>
          <aside>
            <div className="row heading">
              <h1>{tab === "Starred" ? "Starred" : "Messages"}</h1>
              <button title="New chat" className="primary" onClick={start}>
                <SquarePen />
              </button>
            </div>
            <label className="search">
              <Search size={19} />
              <input
                type="search"
                placeholder="Search chats"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <div className="tabs">
              {["All", "Unread", "Groups"].map((t) => (
                <button
                  className={tab === t ? "selected" : ""}
                  key={t}
                  onClick={() => filter(t)}
                >
                  {t}
                  {t === "Unread" && all.some((r) => r.unread > 0) && (
                    <span>{all.filter((r) => r.unread).length}</span>
                  )}
                </button>
              ))}
            </div>
            <div className="threads">
              {filtered.map((r) => {
                const last = r.last,
                  mine = last && last.sender === me.id;
                return (
                  <button
                    className={
                      "thread " + (r.id === current.id ? "chosen" : "")
                    }
                    key={r.id}
                    onClick={() => choose(r.id)}
                  >
                    <Avatar room={r} name={label(r, me)} size={49} />
                    <div className="grow">
                      <div className="row">
                        <b>{label(r, me)}</b>
                        <small>
                          {last &&
                            (day(last.time) === "Today"
                              ? time(last.time)
                              : day(last.time))}
                        </small>
                      </div>
                      <div className="row preview">
                        {r.typing ? (
                          <span className="writing">{r.typing}</span>
                        ) : (
                          <>
                            {mine && <CheckCheck size={16} />}
                            {(last?.kind === "photo" ||
                              last?.body === "Sent a photo") && (
                              <Image size={15} />
                            )}
                            <span>
                              {!last
                                ? "Start chatting"
                                : last.kind === "text"
                                  ? last.body
                                  : last.kind === "audio"
                                    ? "Voice message"
                                    : last.kind === "gif"
                                      ? "GIF"
                                      : "Photo"}
                            </span>
                          </>
                        )}
                        {r.unread > 0 ? (
                          <strong>{r.unread}</strong>
                        ) : favorites.includes(r.id) ? (
                          <Star size={15} />
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
              {!filtered.length && <p className="empty">No matching chats</p>}
            </div>
            <button className="status" onClick={() => modal("profile")}>
              <ShieldCheck size={16} />
              {connected ? "Connected" : "Reconnecting…"}
            </button>
          </aside>
          <Chat
            shown={wide || mobile}
            key={current.id}
            room={current}
            me={me}
            connected={connected}
            dial={dial}
            notify={notify}
            modal={modal}
            back={() => open(false)}
          />
        </>
      )}
      {dialog && (
        <div
          className="shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          {dialog.src ? (
            <button title="Close image" onClick={close}>
              <img className="full" src={dialog.src} alt="Shared image" />
            </button>
          ) : (
            <form role="dialog" onSubmit={submit}>
              <div className="row">
                <h2>
                  {
                    {
                      new: "New chat",
                      profile: "My profile",
                      join: "Join a chat",
                      info: "Chat details",
                      link: "Invite to chat",
                    }[dialog]
                  }
                </h2>
                <button title="Close" type="button" onClick={close}>
                  <X />
                </button>
              </div>
              {dialog === "new" && (
                <div className="tabs">
                  {[false, true].map((g) => (
                    <button
                      type="button"
                      key={String(g)}
                      className={group === g ? "selected" : ""}
                      onClick={() => setGroup(g)}
                    >
                      {g ? <Users /> : <UserRound />}
                      {g ? "Group" : "Direct"}
                    </button>
                  ))}
                </div>
              )}
              {(dialog === "profile" ||
                (!me.name && ["new", "join"].includes(dialog))) && (
                <label>
                  Your display name
                  <input
                    required
                    maxLength={40}
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                    placeholder="Enter your name"
                  />
                </label>
              )}
              {dialog === "profile" && (
                <>
                  <Alerts />
                  <p>
                    Your identity is stored in this browser. Clearing site data
                    removes your access. Chat history is stored on the server
                    without end-to-end encryption.
                  </p>
                  <button type="button" onClick={toggle}>
                    {dark ? "Use light theme" : "Use dark theme"}
                  </button>
                </>
              )}
              {dialog === "new" && group && (
                <label>
                  Group name
                  <input
                    required
                    maxLength={40}
                    value={title}
                    placeholder="Name your group"
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
              )}
              {dialog === "new" && (
                <p>
                  {group
                    ? "Invite up to 31 others with a private link."
                    : "Create a single-use link for one other person. You can call once they join."}
                </p>
              )}
              {dialog === "join" && (
                <>
                  <label>
                    Invitation link or code
                    <input
                      required
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </label>
                  <p>
                    Your display name will be visible to everyone in this chat.
                  </p>
                </>
              )}
              {dialog === "info" && current && (
                <>
                  <strong>{label(current, me)}</strong>
                  {current.people.map((p) => (
                    <div className="row" key={p.id}>
                      <span>
                        {p.name}
                        {p.id === me.id ? " (you)" : ""}
                        {current.title && p.id === current.owner
                          ? " · Owner"
                          : ""}
                      </span>
                      <small>{p.online ? "Online" : "Offline"}</small>
                      {current.title &&
                        (me.id === p.id || current.owner === me.id) && (
                          <button type="button" onClick={() => removePerson(p)}>
                            {p.id === me.id ? "Leave" : "Remove"}
                          </button>
                        )}
                    </div>
                  ))}
                  <button type="button" onClick={favorite}>
                    <Star size={18} />
                    {starText}
                  </button>
                  {current.owner === me.id &&
                  (current.title || current.people.length === 1) ? (
                    <button
                      disabled={working || !connected}
                      className="primary"
                    >
                      Replace invitation link
                    </button>
                  ) : null}
                </>
              )}
              {dialog === "link" && (
                <>
                  <p>
                    {current.title
                      ? "Anyone with this link can join and read earlier messages."
                      : "Only the first person to use this link can join."}{" "}
                    Share privately. Expires in 24 hours.
                  </p>
                  <input
                    readOnly
                    value={link}
                    onFocus={(e) => e.target.select()}
                  />
                  <button
                    type="button"
                    className="primary"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(link);
                        notify("Link copied");
                      } catch {
                        fail("Select and copy the link above.");
                      }
                    }}
                  >
                    <Copy />
                    Copy invitation
                  </button>
                </>
              )}
              {["profile", "new", "join"].includes(dialog) && (
                <button disabled={working || !connected} className="primary">
                  {working
                    ? "Connecting…"
                    : dialog === "profile"
                      ? "Save profile"
                      : dialog === "join"
                        ? "Join chat"
                        : "Create invitation"}
                  <ArrowRight />
                </button>
              )}
              {dialog === "new" && (
                <button
                  type="button"
                  onClick={() => {
                    fail("");
                    modal("join");
                  }}
                >
                  <Link2 />
                  Join with a link
                </button>
              )}
              {!connected && (
                <div role="status" className="disconnected">
                  {connectionIssue || "Connecting…"}{" "}
                  <button type="button" onClick={retryConnection}>
                    Retry now
                  </button>
                </div>
              )}
              {error && <p role="alert">{error}</p>}
            </form>
          )}
        </div>
      )}
      <VideoCall outgoing={outgoing} clear={dial} notify={notify} />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
export default App;
