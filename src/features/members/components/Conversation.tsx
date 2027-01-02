"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Message = { seen_at: string | null; id: string; sender: string; body: string; created_at: string };
export function Conversation({ member, application, closed = false }: {
  member?: string; application?: string; closed?: boolean;
}) {
  const params = new URLSearchParams();
  if (member) { params.set("studio", "1"); params.set("member", member); }
  if (application) params.set("application", application);
  const url = "/api/member/messages?" + params;
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(!application);
  const [unread, setUnread] = useState(0);
  const [more, setMore] = useState(false);
  const [older, setOlder] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const paging = useRef(false);
  const history = useRef(false);
  const attempt = useRef("");
  const version = useRef(0);
  const load = useCallback(async (before?: string) => {
    const current = ++version.current;
    try {
      const res = await fetch(url + (!open ? "&summary=1" : before ? "&before=" + before : ""), { cache: "no-store" });
      if (!res.ok) throw Error();
      const result = await res.json();
      if (current !== version.current) return;
      setUnread(result.unread);
      if (!open) return;
      const box = log.current;
      const height = box?.scrollHeight || 0;
      const bottom = !box || height - box.scrollTop - box.clientHeight < 40;
      if (before) history.current = true;
      if (before || !history.current) setMore(result.more);
      setMessages(previous => {
        const rows = new Map<string, Message>();
        for (const row of before ? [...result.messages, ...previous] : [...previous, ...result.messages]) rows.set(row.id, row);
        return Array.from(rows.values());
      });
      requestAnimationFrame(() => {
        if (box && before) box.scrollTop += box.scrollHeight - height;
        else if (box && bottom) box.scrollTop = box.scrollHeight;
      });
    } catch {
      if (current === version.current) setNotice("Could not refresh. Please try again.");
    }
  }, [url, open]);
  useEffect(() => {
    const polling = () => { if (!document.hidden && !paging.current) void load(); };
    const invalidate = () => { version.current += 1; };
    const start = setTimeout(() => void load(), 0);
    const timer = setInterval(polling, 30000);
    return () => { invalidate(); clearTimeout(start); clearInterval(timer); };
  }, [load, open]);
  useEffect(() => {
    if (!open || !log.current || !unread || !window.IntersectionObserver) return;
    const visible = new Set<string>();
    let timer: ReturnType<typeof setTimeout>;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = entry.target.getAttribute("data-unseen");
        if (id) {
          if (entry.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
      }
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (document.hidden || !visible.size) return;
        const ids = Array.from(visible).slice(0, 30);
        try {
          const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ids) });
          if (res.ok) {
            setUnread(n => Math.max(0, n - ids.length));
            setMessages(rows => rows.map(m => ids.includes(m.id) ? { ...m, seen_at: "seen" } : m));
            window.dispatchEvent(new Event("studio-read"));
          }
        } catch { /* Retry on refresh. */ }
      }, 750);
    });
    log.current.querySelectorAll("[data-unseen]").forEach(el => observer.observe(el));
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, [open, messages, unread, url]);
  async function send() {
    if (busy || !draft.trim()) return;
    setBusy(true); setNotice("");
    try {
      attempt.current ||= crypto.randomUUID();
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: attempt.current, body: draft.trim() }) });
      if (!res.ok) { setNotice((await res.json()).error || "Could not send."); return; }
      attempt.current = ""; setDraft(""); await load();
    } catch { setNotice("Delivery uncertain. Retry to confirm your message."); }
    finally { setBusy(false); }
  }
  return <details id={!member && !application ? "studio-support" : undefined} open={open} onToggle={e => setOpen(e.currentTarget.open)} className="my-5 border-y border-white/15 py-4">
    <summary className="cursor-pointer font-serif text-xl text-primary">{application ? "Application discussion" : "Studio support"}{unread > 0 && <span className="ml-3 inline-block rounded-[20px] bg-primary px-3 py-1 align-middle font-sans text-xs text-black">{unread} new</span>}</summary>
    <p className="my-3 text-sm text-white/65">Private conversation with the studio. Replies appear here.</p>
    {more && <button type="button" className="py-3 text-sm text-primary underline" disabled={older || busy}
      onClick={async () => { paging.current = true; setOlder(true); await load(messages[0]?.id); paging.current = false; setOlder(false); }}>{older ? "Loading…" : "Show earlier messages"}</button>}
    <div ref={log} role="log" aria-label="Conversation" className="max-h-80 overflow-auto [overflow-anchor:none]">
      {!messages.length && !closed && !notice && <p className="mb-4 text-sm text-muted">Start a conversation below.</p>}
      {messages.map(m => <div key={m.id} data-unseen={!m.seen_at && m.sender === (member ? "member" : "studio") ? m.id : undefined}
        className={"mb-3 w-fit max-w-[90%] rounded-[14px] px-4 py-3 " + (m.sender === (member ? "member" : "studio") ? "rounded-br-none bg-[#c6a46d]/15 ml-auto" : "rounded-bl-none bg-white/[.06]")}>
        <div className="text-xs text-primary">{m.sender === "studio" ? "Studio" : "Member"} · {new Date(m.created_at).toLocaleString()}</div>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere] py-1 text-sm">{m.body}</p></div>)}
    </div>
    {!closed && <label className="block text-sm">Your message
      <textarea value={draft} disabled={busy} maxLength={1500} onChange={e => { attempt.current = ""; setDraft(e.target.value); }}
        className="mt-2 block w-full border border-white/20 bg-transparent p-3" rows={3} /></label>}
    <div className="mt-3 flex gap-5">
      {!closed && <button type="button" disabled={busy || older || !draft.trim()} onClick={send} className="bg-primary px-5 py-3 text-black disabled:opacity-50">{busy ? "Sending…" : "Send message"}</button>}
      <button type="button" disabled={older} onClick={() => { setNotice(""); void load(); }} className="py-3 text-sm underline">Refresh</button>
    </div>
    {notice && <p role="alert" className="mt-3 text-sm">{notice}</p>}
  </details>;
}
