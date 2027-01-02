"use client";

import { useEffect, useState } from "react";
import { FAVORITES_KEY, parseFavorites, toggleFavoriteId } from "./favorites-storage";

const FAVORITES_CHANGED = "artfolio:favorites-changed";
let sessionFavorites: string[] = [];

let temporary = false;

function readFavorites(): string[] {
  if (temporary) return sessionFavorites;
  try { sessionFavorites = parseFavorites(window.localStorage.getItem(FAVORITES_KEY)); }
  catch { temporary = true; }
  return sessionFavorites;
}

export function useFavorites() {
  const [state, setState] = useState({ favorites: [] as string[], temporary: false, ready: false });

  useEffect(() => {
    const sync = () => setState({ favorites: readFavorites(), temporary, ready: true });
    let active = true;
    queueMicrotask(() => { if (active) sync(); });
    window.addEventListener(FAVORITES_CHANGED, sync);
    window.addEventListener("storage", sync);
    return () => {
      active = false;
      window.removeEventListener(FAVORITES_CHANGED, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const toggleFavorite = (id: string) => {
    const nextFavorites = toggleFavoriteId(readFavorites(), id);
    sessionFavorites = nextFavorites;
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(nextFavorites));
      temporary = false;
    } catch { temporary = true; }
    window.dispatchEvent(new window.Event(FAVORITES_CHANGED));
  };

  const isFavorite = (id: string) => state.favorites.includes(id);

  return { ...state, toggleFavorite, isFavorite };
}
