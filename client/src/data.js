import { io } from "socket.io-client";
const key = (localStorage.deviceKey ||= Array.from(
  crypto.getRandomValues(new Uint8Array(32)),
  (v) => v.toString(16).padStart(2, "0"),
).join(""));
export const socket = io(import.meta.env.VITE_SERVER_URL || location.origin, {
  auth: { key },
  autoConnect: false,
});
export async function request(event, data) {
  if (!socket.connected)
    throw Error(
      "Waiting for the chat server. Check your connection and try again.",
    );
  const result = await socket.timeout(12000).emitWithAck(event, data);
  if (result.error) throw Error(result.error);
  return result.value;
}
export const portrait = (n) => "/media/" + n + ".jpg";
export const gif = (id) => "https://media.giphy.com/media/" + id + "/giphy.gif";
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
  r.name ||
  r.title ||
  r.people.find((p) => p.id !== me.id)?.name ||
  "Waiting for contact";
const examples = [
  ["Maya Bennett", 2, "Let’s do it! 🙌", 0],
  ["Design Studio", "design", "Alex: Just shared the new mockups", 3],
  ["James Wilson", 3, "Sounds good to me!", 0],
  ["Weekend Crew", "mountain", "Sofia: Who’s bringing snacks? 🍕", 2],
  ["Olivia Martin", 4, "Sent a photo", 0],
  ["Ethan Brooks", 5, "Catch you tomorrow 👋", 0],
  ["Sofia Davis", 6, "That’s amazing!!", 0],
  ["Book Club", "book", "Liam: I loved that chapter", 0],
  ["Noah Clark", 8, "Thanks for the heads up!", 0],
  ["Isabella Lee", 9, "See you soon!", 0],
];
export const samples = examples.map(([name, pic, body, unread], i) => {
  const id = "sample" + i,
    stamp =
      Date.now() - [0, 5, 23, 45, 74, 115, 194, 260, 1440, 1500][i] * 60000;
  const item = (text, minutes = 0, mine = false, kind = "text") => ({
    body: text,
    time: stamp - minutes * 60000,
    kind,
    id: id + minutes,
    sender: mine ? "self" : id,
    hearts: kind === "pair" ? ["self"] : [],
  });
  const messages = i
    ? [item(body)]
    : [
        item("Hey! Have you picked a spot for our next trip? 🌿", 8),
        item("I think I found the perfect place 👀", 7, true),
        item("Look at these views!", 6, true, "pair"),
        item("Oh wow, this looks incredible! 😍 Where is this?", 4),

        item("The Dolomites, Italy! We could go in September.", 1, true),
        item(body),
      ];
  return {
    id,
    name,
    pic,
    unread,
    sample: true,
    title: typeof pic === "string" ? name : "",
    online: [0, 2, 5, 8].includes(i),
    people: [],
    messages,
    last: messages.at(-1),
  };
});
