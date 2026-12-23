import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Phone,
  Video,
  Ellipsis,
  Search,
  Smile,
  SendHorizontal,
  Mic,
  Paperclip,
  Square,
  CheckCheck,
  Check,
  Heart,
  X,
  Users,
} from "lucide-react";
import {
  gif,
  tenorLink,
  time,
  day,
  label,
  request,
  socket,
  retryConnection,
} from "../data";
import GiphyPicker from "./GiphyPicker";
export function Avatar({ room: r, name = "", size = 46 }) {
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      {r?.title ? (
        <Users size={size * 0.5} />
      ) : (
        name.slice(0, 1).toUpperCase() || "Y"
      )}
      {r?.online && <i />}
    </span>
  );
}
const emojis = Array.from(
  "😀😄😂🤣😊😍🥰😎🥳🤩😅😭🥹🙃😉🤗🤔😴😮😬😇🤯👍👋🙌👏🙏💜🔥✨🎉🌿🌈🌻🍕🚀",
);
function read(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error("Cannot read file."));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}
async function compress(file) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 15000000
  )
    throw Error("Choose a JPG, PNG or WebP under 15 MB.");
  const img = await createImageBitmap(file);
  const canvas = document.createElement("canvas"),
    scale = Math.min(1, 1080 / Math.max(img.width, img.height));
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return canvas.toDataURL("image/jpeg", 0.75);
}
export default function Chat({
  room: r,
  me,
  shown,
  back,
  modal,
  notify,
  dial,
  connected,
}) {
  const [messages, list] = useState([]),
    [draft, edit] = useState(""),
    [picker, pick] = useState(""),
    [query, search] = useState(null),
    [recording, record] = useState(false),
    [more, setMore] = useState(false),
    [busy, pending] = useState(false);
  const log = useRef(),
    input = useRef(),
    file = useRef(),
    rec = useRef(),
    lastType = useRef(0),
    sticky = useRef(true),
    sending = useRef(false);
  const { id, typing } = r,
    name = label(r, me),
    items = messages;
  const last = items.at(-1)?.id;
  useEffect(() => {
    if (!connected) return;
    let alive = true;
    function receive(m) {
      if (m.room !== id) return;

      if (m.sender === me.id) sticky.current = true;
      list((old) => (old.some((x) => x.id === m.id) ? old : [...old, m]));
    }
    function heart(e) {
      if (e.id === id)
        list((old) =>
          old.map((m) => (m.id === e.message ? { ...m, hearts: e.hearts } : m)),
        );
    }
    socket.on("message", receive).on("heart", heart);
    request("history", { id })
      .then((rows) => {
        if (alive) {
          list((old) => [
            ...rows,
            ...old.filter((m) => m.id > (rows.at(-1)?.id || 0)),
          ]);
          setMore(rows.length === 40);
        }
      })
      .catch((e) => notify(e.message));
    return () => {
      alive = false;
      if (lastType.current && socket.connected)
        request("typing", { id, active: false }).catch(() => {});
      lastType.current = 0;
      socket.off("message", receive).off("heart", heart);
    };
  }, [id, connected, me.id, notify]);
  useEffect(() => {
    if (!last || !connected || !shown) return;
    const mark = () => {
      if (!document.hidden)
        request("seen", { id, message: last }).catch(() => {});
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [last, id, connected, shown]);
  useEffect(() => {
    if (sticky.current) log.current.scrollTop = log.current.scrollHeight;
  }, [last, typing, query, shown]);
  useEffect(
    () => () => {
      if (rec.current) {
        rec.current.onstop = null;
        rec.current.stream.getTracks().forEach((t) => t.stop());
        rec.current = null;
      }
    },
    [],
  );
  async function older() {
    try {
      const rows = await request("history", { id, before: items[0].id });
      const el = log.current,
        h = el.scrollHeight;
      list((old) => [...rows, ...old]);
      setMore(rows.length === 40);
      requestAnimationFrame(() => (el.scrollTop = el.scrollHeight - h));
    } catch (e) {
      notify(e.message);
    }
  }
  function stopTyping() {
    if (!lastType.current) return;
    lastType.current = 0;
    if (connected) request("typing", { id, active: false }).catch(() => {});
  }
  async function send(body, kind = "text") {
    if (!connected) return retryConnection();
    if (!body.trim() || sending.current) return;
    sticky.current = true;
    if (body.length > 750000)
      return notify(
        "Attachment too large. Try a shorter recording or smaller photo.",
      );
    pick("");
    sending.current = true;
    pending(true);
    try {
      await request("send", {
        id,
        kind: kind === "text" && tenorLink.test(body.trim()) ? "gif" : kind,
        body: kind === "text" ? body.trim() : body,
      });
      if (kind === "text") {
        edit("");
        lastType.current = 0;
      }
      sticky.current = true;
      input.current?.focus();
    } catch (e) {
      notify(e.message);
    } finally {
      sending.current = false;
      pending(false);
    }
  }
  async function sendGif(f) {
    if (f.size > 562470)
      return notify(
        "GIF too large. Paste a Tenor media link or choose a GIF under 549 KB.",
      );
    try {
      await send(await read(f), "gif");
    } catch {
      notify("Cannot read GIF.");
    }
  }
  async function mic() {
    if (rec.current) {
      if (rec.current.state === "recording") rec.current.stop();
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!input.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const recorder = (rec.current = new MediaRecorder(stream, {
        audioBitsPerSecond: 48000,
      }));
      const chunks = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = async () => {
        clearTimeout(timer);
        stream.getTracks().forEach((t) => t.stop());
        rec.current = null;
        record(false);
        const blob = new Blob(chunks, {
          type: recorder.mimeType.split(";")[0],
        });
        if (blob.size) send(await read(blob), "audio");
      };
      recorder.start();
      record(true);
      const timer = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 45000);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      notify("Check microphone permission and use HTTPS or localhost.");
    }
  }
  function like(m) {
    request("heart", { id, message: m.id }).catch((e) => notify(e.message));
  }
  function call(video) {
    if (!r.online) return notify("Your contact needs to be online to call.");
    dial({ video, name, room: id });
  }
  function popup(key) {
    pick(picker === key ? "" : key);
  }
  const status = typing
    ? typing
    : r.title
      ? r.people.length + " members"
      : r.online
        ? "Online"
        : r.people.length === 1
          ? "Waiting for contact"
          : "Offline";
  const visible = query
    ? items.filter(
        (m) =>
          m.kind === "text" &&
          m.body.toLowerCase().includes(query.toLowerCase()),
      )
    : items;
  return (
    <main
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          pick("");
          search(null);
        }
      }}
    >
      <header>
        <button className="mobile" title="Back" onClick={back}>
          <ArrowLeft />
        </button>
        <button className="identity" onClick={() => modal("info")}>
          <Avatar room={r} name={name} />
          <span>
            <b>{name}</b>
            <small
              aria-live="polite"
              className={typing ? "writing" : r.online ? "online" : ""}
            >
              {typing && (
                <i className="dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </i>
              )}
              {status}
            </small>
          </span>
        </button>
        {!r.title && (
          <>
            <button title="Audio call" onClick={() => call(false)}>
              <Phone />
            </button>
            <button title="Video call" onClick={() => call(true)}>
              <Video />
            </button>
            <em />
          </>
        )}
        <button
          title="Search messages"
          onClick={() => search(query === null ? "" : null)}
        >
          <Search />
        </button>
        <button title="Chat details" onClick={() => modal("info")}>
          <Ellipsis />
        </button>
      </header>
      {!connected && (
        <div className="disconnected" role="status">
          Reconnecting… Your draft will stay here.
          <button onClick={retryConnection}>Retry now</button>
        </div>
      )}
      {query !== null && (
        <div className="row find">
          <input
            autoFocus
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="Search loaded messages"
          />
          <button title="Close search" onClick={() => search(null)}>
            <X />
          </button>
        </div>
      )}
      <div
        className="log"
        ref={log}
        onClick={() => pick("")}
        onScroll={(e) => {
          const el = e.currentTarget;
          sticky.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 90;
        }}
      >
        {more && (
          <button className="date" onClick={older}>
            Load earlier messages
          </button>
        )}
        {!visible.length && (
          <div className="empty">
            {query ? "No matches" : "Say hello to start the conversation."}
            {!query && r.owner === me.id && r.people.length === 1 && (
              <button className="primary" onClick={() => modal("info")}>
                Invite someone
              </button>
            )}
          </div>
        )}
        {visible.map((m, i) => {
          const mine = m.sender === me.id,
            author = r.people.find((p) => p.id === m.sender)?.name || name;
          const seen = r.people.some((p) => p.id !== me.id && p.seen >= m.id);
          const src = m.kind === "gif" ? gif(m.body) : m.body;
          const liked = m.hearts.includes(me.id);
          return (
            <div key={m.id}>
              {(!i || day(m.time) !== day(visible[i - 1].time)) && (
                <div className="date">{day(m.time)}</div>
              )}
              <div className={"message " + (mine ? "mine" : "")}>
                {!mine && <Avatar size={34} name={author} />}
                <div className="stack">
                  {r.title && !mine && <strong>{author}</strong>}
                  <div
                    className={"bubble " + m.kind}
                    onDoubleClick={() => like(m)}
                  >
                    {m.kind === "text" ? (
                      m.body
                    ) : m.kind === "audio" ? (
                      <audio controls src={m.body} />
                    ) : (
                      <button key={src} onClick={() => modal({ src })}>
                        <img
                          src={src}
                          alt="Shared image"
                          referrerPolicy="no-referrer"
                          onLoad={() => {
                            if (sticky.current)
                              log.current.scrollTop = log.current.scrollHeight;
                          }}
                        />
                      </button>
                    )}
                    {m.hearts.length > 0 && (
                      <button
                        title="Heart reaction"
                        className="reaction"
                        onClick={() => like(m)}
                      >
                        ❤️ {m.hearts.length > 1 ? m.hearts.length : ""}
                      </button>
                    )}
                  </div>
                  <small>
                    {time(m.time)}{" "}
                    {mine &&
                      (seen ? <CheckCheck size={16} /> : <Check size={14} />)}
                  </small>
                </div>
                <button
                  title={liked ? "Remove heart" : "React with heart"}
                  className="like"
                  onClick={() => like(m)}
                >
                  <Heart size={16} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <footer>
        {picker && (
          <section className="picker">
            {picker === "gif" ? (
              <GiphyPicker send={send} />
            ) : (
              <div className="emoji">
                {emojis.map((e) => (
                  <button
                    key={e}
                    onClick={() => {
                      edit(draft + e);
                      input.current.focus();
                    }}
                  >
                    {e}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
        <div className="composer">
          <input
            type="file"
            hidden
            ref={file}
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={async (e) => {
              const f = e.target.files[0];
              e.target.value = "";
              if (f)
                try {
                  if (f.type === "image/gif") await sendGif(f);
                  else await send(await compress(f), "photo");
                } catch (err) {
                  notify(err.message);
                }
            }}
          />
          <button title="Attach photo" onClick={() => file.current.click()}>
            <Paperclip />
          </button>
          <input
            ref={input}
            placeholder={
              recording ? "Recording… Tap stop to send" : "Type a message..."
            }
            value={draft}
            readOnly={busy || recording}
            maxLength={4000}
            onBlur={stopTyping}
            onPaste={(e) => {
              const f = e.clipboardData.files[0];
              if (f?.type === "image/gif") {
                e.preventDefault();
                sendGif(f);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) send(draft);
            }}
            onChange={(e) => {
              edit(e.target.value);
              if (!e.target.value.trim()) return stopTyping();
              if (connected && Date.now() - lastType.current > 1200) {
                lastType.current = Date.now();
                request("typing", { id }).catch(() => {});
              }
            }}
          />
          <button title="Emoji" onClick={() => popup("emoji")}>
            <Smile />
          </button>
          <button title="GIFs" onClick={() => popup("gif")}>
            <span className="gifIcon">GIF</span>
          </button>
          <button
            title={recording ? "Stop and send" : "Record voice message"}
            onClick={mic}
          >
            {recording ? <Square fill="red" /> : <Mic />}
          </button>
          <button
            className="primary send"
            title="Send message"
            disabled={busy || recording || !connected}
            onClick={() => send(draft)}
          >
            <SendHorizontal />
          </button>
        </div>
      </footer>
    </main>
  );
}
