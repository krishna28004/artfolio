"use client";
import Link from "next/link";
import { Bookmark, ThumbsUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useFavorites } from "@/features/favorites/hooks/use-favorites";

type Marks = { liked: boolean; saved: boolean; likes: number };

async function update(ids: string[], kind: "like" | "save", add: boolean) {
  const res = await fetch("/api/member/marks", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, kind, add }),
  });
  if (!res.ok) throw Error();
  return (await res.json()).changed as number;
}

export function ArtworkMarks({ id }: { id: string }) {
  const [state, setState] = useState<Marks | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/member/marks?id=" + encodeURIComponent(id), { signal: controller.signal, cache: "no-store" })
      .then(async res => {
        if (res.status === 401 || res.status === 404) return;
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!controller.signal.aborted) setState(data);
      }).catch(() => { if (!controller.signal.aborted) setNotice("Account actions unavailable. Refresh to retry."); });
    return () => controller.abort();
  }, [id]);
  async function toggle(kind: "like" | "save") {
    if (!state || busy) return;
    setBusy(true); setNotice("");
    try {
      await update([id], kind, kind === "like" ? !state.liked : !state.saved);
      const res = await fetch("/api/member/marks?id=" + encodeURIComponent(id), { cache: "no-store" });
      if (!res.ok) throw Error();
      setState(await res.json());
    } catch { setNotice("Could not confirm your change. Refresh to check."); }
    finally { setBusy(false); }
  }
  const style = "inline-flex min-h-11 items-center gap-2 text-sm aria-pressed:text-[#e2bf84] disabled:opacity-60";
  return <>{state && <div className="mt-6 flex flex-wrap gap-x-6 border-t border-white/15 pt-4">
    <button disabled={busy} className={style} aria-pressed={state.liked} onClick={() => toggle("like")}><ThumbsUp size={17}/>{state.liked ? "Liked" : "Like"} · {state.likes}</button>
    <button disabled={busy} className={style} aria-pressed={state.saved} onClick={() => toggle("save")}><Bookmark size={17}/>{state.saved ? "Saved to account" : "Save to account"}</button>
    <Link className="py-3 text-sm underline" href="/collection">Private collection</Link>
  </div>}{notice && <p role="alert">{notice}</p>}</>;
}

export function ImportSaves() {
  const { favorites, ready } = useFavorites();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function copy() {
    setBusy(true); setNotice("");
    let added = 0;
    try {
      for (let i = 0; i < favorites.length; i += 100) added += await update(favorites.slice(i,i+100), "save", true);
      setNotice(added + " added. Duplicates and unavailable works were skipped.");
    } catch { setNotice("Import interrupted. Retry safely to finish."); }
    finally { router.refresh(); setBusy(false); }
  }
  if (!ready || !favorites.length) return null;
  return <div className="my-8 border-y border-white/15 py-5 text-sm">
    <p className="text-muted">Copy {favorites.length} device selections into your account. The originals stay on this device.</p>
    <button className="min-h-11 text-[#e2bf84] underline" disabled={busy} onClick={copy}>{busy ? "Importing…" : "Import device saves"}</button>
    <p role="status">{notice}</p>
  </div>;
}
