"use client";
import { useState, useEffect } from "react";
import { Conversation } from "@/features/members/components/Conversation";

type Thread = { unread: number; display_name: string | null; member_id: string; created_at: string; sender: string };
export default function Support() {
  const [rows, setRows] = useState<Thread[]>([]);
  const [selected, setSelected] = useState("");
  const [status, setStatus] = useState("Loading…");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision(n => n + 1);
    window.addEventListener("studio-read", refresh);
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 30000);
    const controller = new AbortController();
    fetch("/api/member/messages?studio=1&inbox=1", { signal: controller.signal, cache: "no-store" })
      .then(async res => {
        if (!res.ok) throw Error();
        const { inbox } = await res.json();
        setRows(inbox); setStatus(inbox.length ? "" : "No conversations yet.");
      }).catch(() => { if (!controller.signal.aborted) setStatus("Support inbox unavailable."); });
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("studio-read", refresh); };
  }, [revision]);
  return <section className="max-w-3xl text-white">
    <h1 className="font-serif text-3xl">Member support</h1>
    <p role="status">{status}</p>
    {rows.map(row => <div key={row.member_id}>
      <button className="w-full border-b border-white/15 py-4 text-left" onClick={() => setSelected(row.member_id)}>
        {row.unread > 0 && <span className="mr-3 rounded-full bg-primary px-3 py-1 text-xs text-black">{row.unread} new</span>}{row.display_name || "Member"} · {row.member_id.slice(0, 8)} · {new Date(row.created_at).toLocaleString()} · {row.sender === "studio" ? "Replied" : "Member message"}
      </button>
      {selected === row.member_id && <Conversation member={selected} />}
    </div>)}
  </section>;
}
