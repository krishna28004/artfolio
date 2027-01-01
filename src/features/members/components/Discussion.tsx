"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Comment = {id:string; body:string; artwork_id?:string; created_at:string; status:string; mine?:boolean};
export function Discussion({ artwork }: { artwork?:string }) {
  const queue = artwork === undefined;
  const [rows,setRows] = useState<Comment[]>([]);
  const [signed,setSigned] = useState(false);
  const [page,setPage] = useState(0);
  const [more,setMore] = useState(false);
  const [draft,setDraft] = useState("");
  const [busy,setBusy] = useState(false);
  const [revision,setRevision] = useState(0);
  const [notice,setNotice] = useState("");
  const [loading,setLoading] = useState(true);
  const attempt = useRef("");
  useEffect(() => {
    const controller = new AbortController();
    const params = queue ? "queue=1" : new URLSearchParams({artwork,page:String(page)}).toString();
    fetch("/api/member/comments?" + params,{cache:"no-store",signal:controller.signal})
      .then(async response => {
        if (!response.ok) throw Error();
        const result = await response.json();
        if (controller.signal.aborted) return;
        setRows(result.rows); setMore(!!result.more); setSigned(!!result.signed);
      }).catch(() => {
        if (!controller.signal.aborted) { setRows([]); setNotice("Discussion unavailable. Refresh to retry."); }
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  },[artwork,page,queue,revision]);

  function refresh(next = page) {
    setLoading(true); setRevision(n => n+1); setPage(next);
  }
  async function act(action:string, row?:Comment) {
    if (busy) return;
    if (action === "remove" && !window.confirm("Remove your comment permanently?")) return;
    if (action === "report" && !window.confirm("Send this comment to the studio for review?")) return;
    setBusy(true); setNotice("");
    try {
      if (!row) attempt.current ||= crypto.randomUUID();
      const payload = row ? { action,id:row.id,...(queue ? {previous:row.status} : {artwork}) }
        : {action,id:attempt.current,artwork,body:draft.trim()};
      const res = await fetch("/api/member/comments",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
      if (res.status === 422) return setNotice("Please remove abusive language or threats.");
      if (res.status === 429) return setNotice("Please wait before posting again.");
      if (res.status === 409) { setNotice("This discussion changed. Please check the latest comments."); refresh(0); return; }
      if (!res.ok) throw Error();
      if (!row) { setDraft(""); attempt.current=""; setNotice("Sent for studio review."); }
      if (action === "report") setNotice("Thank you. The studio will review this comment.");
      refresh(0);
    } catch { setNotice("Could not confirm this change. Check the discussion before retrying."); }
    finally { setBusy(false); }
  }
  const control = "min-h-11 text-sm text-primary underline underline-offset-4 disabled:opacity-50";
  return <section className="mt-10 max-w-2xl border-t border-white/15 pt-7">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h2 className="font-serif text-3xl">{queue ? "Review comments" : "Artwork discussion"}</h2>
      <button className={control} disabled={busy || loading} onClick={() => { setNotice(""); refresh(); }}>Refresh</button>
    </div>
    {!queue && signed && <div className="my-5">
      <label className="block text-sm text-muted">Share a thought about this piece
        <textarea rows={3} maxLength={800} disabled={busy} value={draft} onChange={e=>{setDraft(e.target.value);attempt.current="";}}
          className="mt-3 block w-full resize-y border border-white/20 bg-transparent p-4 text-text focus:border-primary"/>
      </label>
      <p className="my-3 text-xs leading-5 text-muted">Approved comments appear publicly as “Artfolio member”. Keep personal details private.</p>
      <button className="bg-primary px-5 py-3 text-sm text-black disabled:opacity-50" disabled={busy || draft.trim().length<2} onClick={()=>act("submit")}>Send for review</button>
    </div>}
    {!queue && !signed && !loading && <Link href="/profile" className="my-4 inline-block text-primary underline">Sign in to comment</Link>}
    <p role="status" className="py-3 text-sm text-[#e2bf84]">{notice}</p>
    {loading ? <p>Loading discussion…</p> : !rows.length && !notice ? <p className="text-muted">{queue ? "No comments waiting for review." : "No comments yet."}</p> :
      rows.map(row=><article key={row.id} className="border-t border-white/10 py-5">
        <p className="text-xs text-muted">{queue ? row.status : row.mine ? "You" : "Artfolio member"} · {new Date(row.created_at).toLocaleDateString()} {row.mine && row.status==="pending" && "· Awaiting review"}</p>
        <p className="my-3 whitespace-pre-wrap [overflow-wrap:anywhere]">{row.body}</p>
        <div className="flex flex-wrap items-center gap-6">
          {queue ? <>
            <Link className={control} href={"/artwork/"+encodeURIComponent(row.artwork_id || "")}>View artwork</Link>
            <button className={control} disabled={busy} onClick={()=>act("approved",row)}>Approve</button>
            <button className={control} disabled={busy} onClick={()=>act("rejected",row)}>Reject</button>
          </> : signed && <button className={control} disabled={busy} onClick={()=>act(row.mine ? "remove":"report",row)}>{row.mine ? "Remove" : "Report"}</button>}
        </div>
      </article>)}
    <div className="flex gap-6">
      {page>0 && <button className={control} disabled={busy||loading} onClick={()=>refresh(page-1)}>Newer comments</button>}
      {more && <button className={control} disabled={busy||loading} onClick={()=>refresh(page+1)}>Older comments</button>}
    </div>
  </section>;
}
