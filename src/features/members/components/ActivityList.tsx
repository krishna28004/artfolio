"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

type Item = { activity_key: string; kind: string; target: string; label: string | null; occurred_at: string; read: boolean };
export function ActivityList() {
  const [items, setItems] = useState<Item[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  async function load(last?: Item) {
    setBusy(true); setError("");
    try {
      const params = last ? "?" + new URLSearchParams({ before: last.occurred_at, key: last.activity_key }) : "";
      const response = await fetch("/api/member/activity" + params, { cache: "no-store" });
      if (!response.ok) throw Error();
      const data = await response.json();
      setItems(previous => last ? [...previous, ...data.items] : data.items);
      setMore(data.more); setLoaded(true);
    } catch { setError("Activity is temporarily unavailable. Please retry."); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, []);
  async function mark(item: Item) {
    if (item.read) return;
    try {
      const response = await fetch("/api/member/activity", { method: "PUT", keepalive: true,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(item.activity_key) });
      if (!response.ok) throw Error();
      setItems(previous => previous.map(row => row.activity_key === item.activity_key ? { ...row, read: true } : row));
    } catch { setError("Could not save the read status. Please retry."); }
  }
  return <section aria-label="Recent activity" className="py-5">
    {error && <p role="alert" className="my-4 text-primary">{error}</p>}
    {!loaded && !error && <p role="status">Loading activity…</p>}
    {loaded && !items.length && <div className="py-12">
      <h2 className="font-serif text-3xl">Your activity starts here</h2>
      <p className="my-4 text-muted">Follow an artist or request a commission to see updates.</p>
      <Link href="/artists" className="text-primary underline">Discover artists</Link>
    </div>}
    {items.map(item => <article key={item.activity_key} className="border-b border-white/10 py-5">
      <p className="text-xs uppercase tracking-widest text-muted">{item.kind === "work" ? "New artwork" : item.kind === "commission" ? "Commission update" : "Private message"} · {item.read ? "Read" : "Unread"}</p>
      <Link className="mt-2 inline-block font-serif text-2xl text-primary [overflow-wrap:anywhere]"
        href={item.kind === "work" ? "/artwork/" + encodeURIComponent(item.target) : item.kind === "commission" ?
          "/commission/track/" + encodeURIComponent(item.target) : item.target === "support" ? "/profile#studio-support" : "/apply"}
        onClick={() => void mark(item)}>{item.label || "View update"} →</Link>
      <p className="mt-2 text-xs text-muted"><time dateTime={item.occurred_at}>{new Date(item.occurred_at).toLocaleString()}</time></p>
      {!item.read && <button className="mt-2 min-h-11 text-sm text-muted underline" onClick={() => void mark(item)}>Mark as read</button>}
    </article>)}
    {more && <button disabled={busy} className="mt-5 border border-white/20 px-5 py-3" onClick={() => void load(items.at(-1))}>Older activity</button>}
    <button disabled={busy} className="ml-4 mt-5 min-h-11 text-sm text-primary underline" onClick={() => void load()}>Refresh</button>
  </section>;
}
