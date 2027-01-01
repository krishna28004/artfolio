"use client";

import { useState } from "react";

export function ArtistProfileReportButton({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("inappropriate");
  const [details, setDetails] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/artist/profile/report", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, reason, details }) });
      const result = await response.json() as { message?: string };
      setNotice(result.message || (response.ok ? "Report sent." : "Report could not be sent."));
      if (response.ok) setOpen(false);
    } catch { setNotice("Report could not be sent."); }
    finally { setBusy(false); }
  }
  return <div className="mt-10 border-t border-white/10 pt-5 text-sm text-white/50">
    <button onClick={() => setOpen(value => !value)} className="underline underline-offset-4">Report this profile</button>
    {notice && <p role="status" className="mt-3">{notice}</p>}
    {open && <form onSubmit={event => void submit(event)} className="mt-4 grid max-w-lg gap-3 border border-white/15 p-4">
      <label>Reason<select value={reason} onChange={event => setReason(event.target.value)} className="mt-1 block w-full bg-[#111] p-2 text-white">
        <option value="impersonation">Impersonation</option><option value="copyright">Copyright concern</option>
        <option value="inappropriate">Inappropriate content</option><option value="spam">Spam</option><option value="other">Other</option>
      </select></label>
      <label>Details (optional)<textarea maxLength={1000} rows={3} value={details} onChange={event => setDetails(event.target.value)} className="mt-1 block w-full bg-transparent p-2 text-white ring-1 ring-white/20" /></label>
      <button disabled={busy} className="w-fit border border-white/30 px-4 py-2 text-white disabled:opacity-50">{busy ? "Sending…" : "Send report"}</button>
    </form>}
  </div>;
}
