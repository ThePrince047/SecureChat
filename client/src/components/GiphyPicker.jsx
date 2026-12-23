import { useState, useEffect } from "react";
import { gif, tenorLink } from "../data";
const key = import.meta.env.VITE_GIPHY_API_KEY;
const tenor = [
  ["hello wave hi", "H6u0Oa591tEAAAAM/hello-hi"],
  ["funny laugh lol", "M5eeMI-sp7gAAAAM/funny"],
  ["happy dance baby", "qsvu86PKZksAAAAM/happy-baby"],
  ["love kiss heart", "rKUSiVu2bB0AAAAM/kiss-blow-kiss"],
  ["yes cat thumbs up", "TsVXIAMBZXoAAAAM/cat-thumbs-up-thumbs-up"],
  ["wow surprised", "td7DxNAX_UwAAAAM/mochi-mochimons"],
  ["thank you thanks", "D78eyBb8DywAAAAM/thnx-pengu"],
  ["sad crying dog", "dUFSMab-AH4AAAAM/dog-meme-meme-dog"],
  [
    "good morning flowers",
    "GamkTB4cfSUAAAAM/good-morning-good-morning-flowers",
  ],
  ["applause clapping", "f3_kfNdFAb0AAAAM/leonardo-dicaprio-clapping"],
  ["celebrate party", "nCHz8iwNRGsAAAAM/woo-hoo"],
  ["good night sleep", "oD1MMHkgII0AAAAM/good-night"],
].map(([title, path]) => [title, "https://media.tenor.com/" + path + ".gif"]);
const picks = [
  ["hello wave hi", "ASd0Ukj0y3qMM"],
  ["yes thumbs up", "111ebonMs90YLu"],
  ["funny laugh", "10JhviFuU2gWD6"],
  ["wow", "ZqlvCTNHpqrio"],
  ["love heart", "l4Ki4biBSwhjyrS48"],
  ["dance happy", "13CoXDiaCcCoyk"],
];
export default function GiphyPicker({ send }) {
  const [provider, select] = useState("Tenor"),
    [page, go] = useState(0);
  const [q, query] = useState(""),
    [state, set] = useState({});
  const direct = tenorLink.test(q.trim());
  const remote = provider === "GIPHY" && key && !direct;
  useEffect(() => {
    if (!remote) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          api_key: key,
          limit: 24,
          offset: 24 * page,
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
            page,
            items: data.map((g) => [g.title, g.id, g.images.fixed_width.url]),
          });
      } catch {
        if (!controller.signal.aborted) set({ q, page, error: true });
      }
    }, 350);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [q, page, remote]);
  const items = direct
    ? [["Tenor GIF", q.trim()]]
    : remote && (state.q !== q || state.page !== page)
      ? null
      : (remote && state.items) ||
        (provider === "Tenor" ? tenor : picks).filter(([title]) =>
          title.includes(q.trim().toLowerCase()),
        );
  return (
    <>
      <div className="tabs">
        {["Tenor", "GIPHY"].map((v) => (
          <button
            key={v}
            className={provider === v ? "selected" : ""}
            onClick={() => {
              select(v);
              query("");
              go(0);
            }}
          >
            {v}
          </button>
        ))}
      </div>
      <input
        autoFocus
        placeholder={
          remote ? "Search GIPHY" : "Filter GIFs or paste a Tenor GIF link"
        }
        value={q}
        onChange={(e) => {
          query(e.target.value);
          go(0);
        }}
      />
      {remote && state.error && (
        <small>GIPHY unavailable. Showing featured GIFs.</small>
      )}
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
      {provider === "Tenor" ? (
        <a
          target="_blank"
          rel="noreferrer"
          href={
            "https://tenor.com/search/" +
            encodeURIComponent(q.trim() || "reaction") +
            "-gifs"
          }
        >
          More on Tenor ↗
        </a>
      ) : (
        <div className="row">
          <small>Powered by GIPHY</small>
          {remote && (
            <>
              <button disabled={!page} onClick={() => go(page - 1)}>
                Back
              </button>
              <button
                disabled={items?.length !== 24}
                onClick={() => go(page + 1)}
              >
                Next
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
