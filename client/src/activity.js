import { useEffect, useState } from "react";
import { socket } from "./data";

export function useTyping(me) {
  const [writers, set] = useState({});
  useEffect(() => {
    const timers = new Map();
    function update({ id, user, active }) {
      if (!user || user === me) return;
      const key = id + ":" + user;
      clearTimeout(timers.get(key));
      if (active) {
        timers.set(
          key,
          setTimeout(() => update({ id, user, active: false }), 3000),
        );
        set((old) => ({ ...old, [key]: true }));
      } else {
        timers.delete(key);
        set((old) => {
          if (!old[key]) return old;
          const copy = { ...old };
          delete copy[key];
          return copy;
        });
      }
    }
    function sent({ room, sender }) {
      update({ id: room, user: sender, active: false });
    }
    function clear() {
      timers.forEach(clearTimeout);
      timers.clear();
    }
    function reset() {
      clear();
      set({});
    }
    socket.on("typing", update).on("message", sent).on("disconnect", reset);
    return () => {
      clear();
      socket
        .off("typing", update)
        .off("message", sent)
        .off("disconnect", reset);
    };
  }, [me]);
  return (room) => {
    const names = room.people
      .filter((p) => p.online && writers[room.id + ":" + p.id])
      .map((p) => p.name);
    if (!names.length) return "";
    if (!room.title) return "Typing…";
    if (names.length === 1) return names[0] + " is typing…";
    if (names.length === 2) return names.join(" and ") + " are typing…";
    return names.length + " people are typing…";
  };
}

let audio;
export function enableAudio() {
  if (!window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") audio.resume().catch(() => {});
  } catch {
    /* Sound is optional on restricted browsers. */
  }
}
function melody(notes) {
  if (audio?.state !== "running") return;
  const output = audio.createGain();
  output.connect(audio.destination);
  for (const [i, hz] of notes.entries()) {
    const start = audio.currentTime + i * 0.15;
    const wave = audio.createOscillator(),
      volume = audio.createGain();
    wave.frequency.value = hz;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.085, start + 0.018);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.43);
    wave.connect(volume).connect(output);
    wave.start(start);
    wave.stop(start + 0.45);
  }
  return () => output.disconnect();
}

export function desktopAlert(body, tag, open) {
  if (
    !localStorage.desktopAlerts ||
    window.Notification?.permission !== "granted"
  )
    return;
  try {
    const n = new Notification("SecureChat", {
      body,
      tag,
      icon: "/favicon.svg",
      silent: true,
    });
    n.onclick = () => {
      window.focus();
      open?.();
      n.close();
    };
    const timeout = setTimeout(() => n.close(), 30000);
    return () => {
      clearTimeout(timeout);
      n.close();
    };
  } catch {
    /* Some mobile browsers require push via a service worker. */
  }
}

export function useMessages(me, current, open, notify) {
  useEffect(() => {
    window.addEventListener("pointerdown", enableAudio);
    window.addEventListener("keydown", enableAudio);
    function receive(m) {
      if (m.sender === me) return;
      const background = document.hidden || !document.hasFocus();
      if (!background && current === m.room) return;
      if (!localStorage.muteMessages) melody([660, 880]);
      if (background) desktopAlert("New message", m.room, () => open(m.room));
      else notify(m.room);
    }
    socket.on("message", receive);
    return () => {
      socket.off("message", receive);
      window.removeEventListener("pointerdown", enableAudio);
      window.removeEventListener("keydown", enableAudio);
    };
  }, [me, current, open, notify]);
}
export function ring(video) {
  const dismiss = desktopAlert(
    video ? "Incoming video call" : "Incoming audio call",
    "call",
  );
  let silence;
  function play() {
    silence?.();
    if (!localStorage.muteCalls)
      silence = melody([523, 659, 784, 1047, 784, 659]);
  }
  play();
  const timer = setInterval(play, 2700);
  return () => {
    clearInterval(timer);
    silence?.();
    dismiss?.();
  };
}
