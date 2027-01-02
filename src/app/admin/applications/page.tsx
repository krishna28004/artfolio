"use client";
import { Conversation } from "@/features/members/components/Conversation";

import { useCallback, useEffect, useState } from "react";

type Application = { id: string; user_id: string; display_name: string; portfolio_url: string; statement: string; submitted_at: string };
type Artist = { user_id: string; status: string; granted_at: string; status_reason: string };

export default function ApplicationsPage() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [queue, access] = await Promise.all([
      fetch("/api/admin/artist-applications", { cache: "no-store" }),
      fetch("/api/admin/artist-access", { cache: "no-store" }),
    ]);
    if (!queue.ok || !access.ok) {
      setMessage(queue.status === 403 || access.status === 403
        ? "Admission review requires an active owner MFA session and a provisioned platform grant."
        : "Admission data is unavailable or member registration is closed.");
      return;
    }
    setApplications((await queue.json() as { applications: Application[] }).applications);
    setArtists((await access.json() as { artists: Artist[] }).artists);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh().catch(() => setMessage("Admission data is unavailable.")); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  async function decide(id: string, decision: "approved" | "rejected") {
    const reason = reasons[id]?.trim() || "";
    if (reason.length < 3) { setMessage("Enter a review reason of at least 3 characters."); return; }
    setBusy(id); setMessage("");
    try {
      const response = await fetch(`/api/admin/artist-applications/${id}/decision`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reason }),
      });
      setMessage(response.ok ? `Application ${decision}.` : "Decision failed; refresh the queue before retrying.");
      if (response.ok) await refresh();
    } catch { setMessage("Decision failed; refresh the queue before retrying."); }
    finally { setBusy(null); }
  }

  async function changeAccess(userId: string, state: "active" | "suspended" | "revoked") {
    const reason = reasons[userId]?.trim() || "";
    if (reason.length < 3) { setMessage("Enter an access reason of at least 3 characters."); return; }
    setBusy(userId); setMessage("");
    try {
      const response = await fetch(`/api/admin/artist-access/${userId}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state, reason }),
      });
      setMessage(response.ok ? `Artist access ${state}.` : "Access change failed; refresh before retrying.");
      if (response.ok) await refresh();
    } catch { setMessage("Access change failed; refresh before retrying."); }
    finally { setBusy(null); }
  }

  const reasonField = (id: string) => <label className="mt-4 block text-sm text-white/70">Reason
    <textarea value={reasons[id] || ""} onChange={e => setReasons({ ...reasons, [id]: e.target.value })}
      minLength={3} maxLength={1000} rows={2} className="mt-2 w-full border border-white/20 bg-transparent p-3 text-white" />
  </label>;

  return <div className="max-w-5xl text-white">
    <p className="text-xs uppercase tracking-[0.2em] text-primary">Platform authority</p>
    <h1 className="mt-3 font-serif text-3xl">Artist admission</h1>
    <p className="mt-3 text-white/60">Review applications and control artist access. Approved artists retain control of their own profiles and work.</p>
    {message && <p role="status" className="mt-6 border border-white/20 p-4">{message}</p>}
    <h2 className="mt-10 font-serif text-2xl">Pending applications ({applications.length})</h2>
    <div className="mt-4 space-y-5">{applications.length === 0 && <p className="text-white/50">No pending applications.</p>}
      {applications.map(a => <article key={a.id} className="border border-white/15 p-5">
        <h3 className="text-lg">{a.display_name}</h3><p className="mt-1 text-xs text-white/45">Submitted {new Date(a.submitted_at).toLocaleString()}</p>
        <a href={a.portfolio_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-primary underline">Open portfolio</a>
        <p className="mt-4 whitespace-pre-wrap text-sm text-white/70">{a.statement}</p>
        <Conversation member={a.user_id} application={a.id} />
        {reasonField(a.id)}
        <div className="mt-4 flex gap-3"><button disabled={Boolean(busy)} onClick={() => void decide(a.id, "approved")} className="border border-primary px-4 py-2 disabled:opacity-50">Approve</button>
          <button disabled={Boolean(busy)} onClick={() => void decide(a.id, "rejected")} className="border border-white/30 px-4 py-2 disabled:opacity-50">Reject</button></div>
      </article>)}
    </div>
    <h2 className="mt-12 font-serif text-2xl">Artist access ({artists.length})</h2>
    <div className="mt-4 space-y-4">{artists.map(a => <article key={a.user_id} className="border border-white/15 p-5">
      <p className="text-sm">{a.user_id} · <strong>{a.status}</strong></p>
      {a.status_reason && <p className="mt-2 text-xs text-white/50">Latest reason: {a.status_reason}</p>}
      {reasonField(a.user_id)}
      <div className="mt-4 flex flex-wrap gap-3">
        {a.status === "active" && <button disabled={Boolean(busy)} onClick={() => void changeAccess(a.user_id, "suspended")} className="border border-white/30 px-4 py-2 disabled:opacity-50">Suspend</button>}
        {a.status === "suspended" && <button disabled={Boolean(busy)} onClick={() => void changeAccess(a.user_id, "active")} className="border border-primary px-4 py-2 disabled:opacity-50">Reactivate</button>}
        {a.status !== "revoked" && <button disabled={Boolean(busy)} onClick={() => void changeAccess(a.user_id, "revoked")} className="border border-red-300/40 px-4 py-2 text-red-200 disabled:opacity-50">Revoke</button>}
      </div>
    </article>)}</div>
  </div>;
}
