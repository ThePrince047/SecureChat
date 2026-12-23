import { useState, useEffect } from "react";
import { gif } from "../data";
const key = import.meta.env.VITE_GIPHY_API_KEY;
const picks = [
  ["hello wave hi", "ASd0Ukj0y3qMM"],
  ["yes thumbs up", "111ebonMs90YLu"],
  ["funny laugh", "10JhviFuU2gWD6"],
  ["wow", "ZqlvCTNHpqrio"],
  ["love heart", "l4Ki4biBSwhjyrS48"],
  ["dance happy", "13CoXDiaCcCoyk"],
];
export default function GiphyPicker({ send }) {
  const [q, query] = useState(""),
    [state, set] = useState({});
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          api_key: key,
          limit: 24,
          rating: "pg",
          q: q.trim(),
        });
        const res = await fetch(
          "https://api.giphy.com/v1/gifs/" +
            (q.trim() ? "search" : "trending") +
            "?" +
            params,
          { signal: controller.signal },
        );
        if (!res.ok) throw Error();
        const { data } = await res.json();
        if (!controller.signal.aborted)
          set({
            q,
            items: data.map((g) => [g.title, g.id, g.images.fixed_width.url]),
          });
      } catch {
        if (!controller.signal.aborted) set({ q, error: true });
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [q]);
  const items =
    key && state.q !== q
      ? null
      : state.items ||
        picks.filter(([title]) => title.includes(q.trim().toLowerCase()));
  return (
    <>
      <input
        autoFocus
        placeholder={key ? "Search GIPHY" : "Filter featured GIFs"}
        value={q}
        onChange={(e) => query(e.target.value)}
      />
      {state.error && <small>GIPHY unavailable. Showing featured GIFs.</small>}
      <div className="gifs">
        {!items
          ? "Searching…"
          : !items.length
            ? "No matching GIFs"
            : items.map(([title, id, src]) => (
                <button key={id} onClick={() => send(id, "gif")}>
                  <img
                    onError={(e) =>
                      (e.currentTarget.parentElement.hidden = true)
                    }
                    alt={title || "GIF"}
                    src={src || gif(id)}
                    referrerPolicy="no-referrer"
                  />
                </button>
              ))}
      </div>
      <small>Powered by GIPHY</small>
    </>
  );
}
