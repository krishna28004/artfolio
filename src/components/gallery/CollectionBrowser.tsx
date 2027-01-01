"use client";

import { useDeferredValue, useState } from "react";
import { Search, X } from "lucide-react";
import type { Artwork } from "@/features/artwork/data/artworks";
import { ArtGrid } from "./ArtGrid";
import { ArtCard } from "./ArtCard";

const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export function CollectionBrowser({ artworks }: { artworks: Artwork[] }) {
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(24);
  const search = useDeferredValue(query);
  const words = normalize(search).trim().split(/\s+/);
  const matches = search.trim() ? artworks.filter(artwork => {
    const text = normalize([artwork.title, artwork.artist, artwork.medium, artwork.category].join(" "));
    return words.every(word => text.includes(word));
  }) : artworks;

  function change(value: string) {
    setQuery(value);
    setVisible(24);
  }

  return <>
    <div role="search" className="mb-12 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
      <div className="flex w-full max-w-xl items-center gap-4 border-b border-white/25 focus-within:border-primary">
        <Search size={18} aria-hidden className="shrink-0 text-primary" />
        <input type="search" aria-label="Search by title, artist or medium" value={query}
          onChange={event => change(event.target.value)} placeholder="Search by title, artist or medium"
          className="min-w-0 flex-1 bg-transparent py-4 text-base text-text outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden" />
        {query && <button onClick={() => change("")} aria-label="Clear search" className="p-3 text-muted hover:text-primary"><X size={18} /></button>}
      </div>
      <span role="status" className="text-sm text-muted">{search.trim() && (matches.length === 1 ? "1 match" : matches.length + " matches")}</span>
    </div>
    {matches.length ? <ArtGrid>
      {matches.slice(0, visible).map((artwork, index) => <ArtCard key={artwork.id} artwork={artwork} index={index} priority={index === 0} />)}
    </ArtGrid> : <div className="py-16 text-center">
      <h2 className="font-serif text-3xl">No works found</h2>
      <p className="my-4 text-muted">Try a different name or medium.</p>
      <button className="min-h-11 border-b border-primary text-primary" onClick={() => change("")}>Show all works</button>
    </div>}
    {visible < matches.length && <button onClick={() => setVisible(count => count + 24)}
      className="mx-auto mt-14 block min-h-12 border-b border-primary text-primary">Show more works</button>}
  </>;
}
