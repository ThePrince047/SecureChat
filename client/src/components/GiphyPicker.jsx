import { Grid } from "@giphy/react-components";
import { GiphyFetch } from "@giphy/js-fetch-api";
import { useState } from "react";

// Standard Giphy Public Beta Key
const gf = new GiphyFetch("GlVGYHqcVGWPNWkvQ8VZhFsA5hnbZcO2");

const GiphyPicker = ({ onGifClick }) => {
  const [searchTerm, setSearchTerm] = useState("");

  const fetchGifs = (offset) => {
    if (searchTerm) {
      return gf.search(searchTerm, { offset, limit: 10 });
    }
    return gf.trending({ offset, limit: 10 });
  };

  return (
    <div className="w-[300px] h-[350px] bg-chat-surface rounded-xl flex flex-col shadow-2xl border border-white/10 overflow-hidden">
      <div className="p-3 border-b border-white/10 bg-chat-surface z-10">
        <input
          type="text"
          placeholder="Search Giphy..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full bg-chat-bg border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500 transition-colors"
        />
      </div>
      <div className="flex-1 overflow-y-auto custom-scrollbar p-1.5 bg-black/40">
        <Grid
          width={285}
          columns={2}
          gutter={6}
          fetchGifs={fetchGifs}
          key={searchTerm} // forces grid to remount and research on typing
          onGifClick={onGifClick}
          noLink={true}
          hideAttribution={true}
        />
      </div>
    </div>
  );
};

export default GiphyPicker;
