import { ring } from "../activity";
import { useRef, useState, useEffect } from "react";
import { Video, VideoOff, Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { request, socket } from "../data";

export default function VideoCall({ outgoing, clear, notify }) {
  const [view, set] = useState(null);
  const controller = useRef(),
    session = useRef(null),
    remote = useRef(),
    local = useRef();
  useEffect(() => {
    function show(c, patch) {
      if (session.current === c) set({ ...Object.assign(c, patch) });
    }
    function stop(reason, send = true) {
      const c = session.current;
      if (!c) return;
      session.current = null;
      if (send && c.id)
        request("signal", { id: c.id, type: "end" }).catch(() => {});
      clearTimeout(c.timeout);
      c.pc?.close();
      c.stream?.getTracks().forEach((t) => t.stop());
      set(null);
      if (reason) notify(reason);
    }
    function create(info) {
      const c = { ...info, pending: [], stop };
      session.current = c;
      c.signal = (type, data) =>
        request("signal", { id: c.id, type, data }).catch((e) => {
          if (session.current === c) stop(e.message);
        });
      c.start = async () => {
        show(c, { status: "Requesting devices…" });
        try {
          if (!navigator.mediaDevices)
            throw Error("Calls require HTTPS or localhost.");
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: c.video,
          });
          if (session.current !== c) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          c.stream = stream;
          local.current.srcObject = stream;
          const iceServers = await request("iceServers", { room: c.room });
          if (session.current !== c) return;
          const pc = (c.pc = new RTCPeerConnection({ iceServers }));
          for (const track of stream.getTracks()) pc.addTrack(track, stream);
          pc.ontrack = (e) => {
            if (session.current === c) remote.current.srcObject = e.streams[0];
          };
          pc.onicecandidate = (e) => {
            if (e.candidate && session.current === c)
              c.signal("ice", e.candidate);
          };
          pc.onconnectionstatechange = () => {
            if (session.current !== c) return;
            if (pc.connectionState === "connected") {
              clearTimeout(c.timeout);
              show(c, { status: "Connected" });
            }
            if (pc.connectionState === "failed")
              stop(
                "Call connection failed. Check your network or TURN configuration.",
              );
            if (pc.connectionState === "disconnected") {
              show(c, { status: "Reconnecting…" });
              watch(c);
            }
          };
          if (c.incoming) {
            show(c, { status: "Connecting…" });
            watch(c);
            await c.signal("accept");
          } else {
            show(c, { status: "Ringing…" });
            c.id = await request("ring", { id: c.room, video: c.video });
            if (session.current !== c) c.signal("end");
          }
        } catch (e) {
          if (session.current === c)
            stop(
              e.name === "NotAllowedError"
                ? "Allow microphone and camera access to call."
                : e.message,
            );
        }
      };
      show(c, { status: info.incoming ? "Incoming call" : "Calling…" });
      if (!info.incoming) c.start();
    }
    function watch(c) {
      clearTimeout(c.timeout);
      c.timeout = setTimeout(() => {
        if (session.current === c) stop("Call timed out. Check your network.");
      }, 25000);
    }
    async function signal({ type, id, data }) {
      const c = session.current;
      if (!c || c.id !== id) return;
      const pc = c.pc;
      try {
        if (type === "ice") {
          if (pc.remoteDescription) await pc.addIceCandidate(data);
          else c.pending.push(data);
          return;
        }
        if (type === "accept") {
          show(c, { status: "Connecting…" });
          watch(c);
          await pc.setLocalDescription(await pc.createOffer());
          await c.signal("offer", pc.localDescription);
          return;
        }
        await pc.setRemoteDescription(data);
        if (type === "offer") {
          await pc.setLocalDescription(await pc.createAnswer());
          await c.signal("answer", pc.localDescription);
        }
        for (const ice of c.pending) await pc.addIceCandidate(ice);
        c.pending = [];
      } catch {
        if (session.current === c) stop("Could not connect the call.");
      }
    }
    function incoming(info) {
      if (session.current)
        request("signal", { id: info.id, type: "end" }).catch(() => {});
      else create({ ...info, incoming: true });
    }
    function ended({ id, reason }) {
      if (session.current?.id === id) stop(reason, false);
    }
    function disconnect() {
      stop("Disconnected", false);
    }
    function dial(info) {
      if (!session.current) create(info);
    }
    socket
      .on("incoming", incoming)
      .on("signal", signal)
      .on("ended", ended)
      .on("disconnect", disconnect);
    controller.current = dial;
    return () => {
      socket
        .off("incoming", incoming)
        .off("signal", signal)
        .off("ended", ended)
        .off("disconnect", disconnect);
      stop();
    };
  }, [notify]);
  useEffect(() => {
    if (outgoing) {
      controller.current(outgoing);
      clear(null);
    }
  }, [outgoing, clear]);
  useEffect(() => {
    if (view?.status === "Incoming call") return ring(view.video);
  }, [view?.status, view?.video]);
  if (!view) return null;
  function toggle(kind) {
    const track = view.stream.getTracks().find((t) => t.kind === kind);
    track.enabled = !track.enabled;
    session.current[kind + "Off"] = !track.enabled;
    set({ ...session.current });
  }
  return (
    <div className="shade">
      <section className="call">
        <video
          ref={remote}
          autoPlay
          playsInline
          controls={false}
          hidden={!view.video || view.status !== "Connected"}
        />
        <video
          ref={local}
          muted
          autoPlay
          playsInline
          hidden={!view.video || view.videoOff}
        />
        <h2>{view.name}</h2>
        <p>
          {view.video ? "Video" : "Audio"} · {view.status}
        </p>
        <div className="row">
          {view.status === "Incoming call" && (
            <button title="Accept call" className="accept" onClick={view.start}>
              <Phone />
            </button>
          )}
          {view.stream && (
            <>
              <button
                title={view.audioOff ? "Unmute" : "Mute"}
                onClick={() => toggle("audio")}
              >
                {view.audioOff ? <MicOff /> : <Mic />}
              </button>
              {view.video && (
                <button title="Toggle camera" onClick={() => toggle("video")}>
                  {view.videoOff ? <VideoOff /> : <Video />}
                </button>
              )}
            </>
          )}
          <button className="hang" title="End call" onClick={() => view.stop()}>
            <PhoneOff />
          </button>
        </div>
      </section>
    </div>
  );
}
