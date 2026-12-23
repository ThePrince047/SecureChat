import { io } from "socket.io-client";
const key = (localStorage.deviceKey ||= Array.from(
  crypto.getRandomValues(new Uint8Array(32)),
  (v) => v.toString(16).padStart(2, "0"),
).join(""));
const endpoint = import.meta.env.VITE_SERVER_URL?.trim() || location.origin;
export const socket = io(endpoint, {
  auth: { key },
  autoConnect: false,
  transports: ["polling", "websocket"],
  tryAllTransports: true,
  reconnectionDelay: 800,
  reconnectionDelayMax: 5000,
});
export function retryConnection() {
  if (!socket.connected) socket.connect();
}
export async function request(event, data) {
  if (!socket.connected)
    throw Error(
      "Waiting for the chat server. Check your connection and try again.",
    );
  const result = await socket.timeout(12000).emitWithAck(event, data);
  if (result.error) throw Error(result.error);
  return result.value;
}
export const tenorLink =
  /^https:\/\/media\.tenor\.com\/[\w-]{4,100}\/[\w-]{1,180}\.gif$/;
export const gif = (id) =>
  tenorLink.test(id) || id.startsWith("data:image/gif;base64,")
    ? id
    : "https://media.giphy.com/media/" + id + "/giphy.gif";
export const time = (t) =>
  new Date(t).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
export const day = (t) =>
  new Date(t).toDateString() === new Date().toDateString()
    ? "Today"
    : new Date(t).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
export const label = (r, me) =>
  r.title ||
  r.people.find((p) => p.id !== me.id)?.name ||
  "Waiting for contact";
