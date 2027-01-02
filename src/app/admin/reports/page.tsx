"use client";

import { useCallback, useEffect, useState } from "react";

type Report = { id: string; reporter_user_id: string; artist_user_id: string; reason: string; details: string; created_at: string;
  profile: { slug: string; display_name: string; is_public: boolean } | null };
type HeldProfile = { user_id: string; display_name: string; slug: string; bio: string;
  website_url: string | null; instagram_handle: string | null; updated_at: string };

export default function ArtistReportsPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [held, setHeld] = useState<HeldProfile[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    setState("loading");
    try {
      const response = await fetch("/api/admin/artist-profile-reports", { cache: "no-store" });
      const result = await response.json() as { reports?: Report[]; held?: HeldProfile[]; message?: string };
      if (!response.ok || !result.reports || !result.held) {
        setMessage(result.message || "Moderation queue is unavailable.");
        setState("error");
        return;
      }
      setReports(result.reports);
      setHeld(result.held);
      setState("ready");
    } catch {
      setMessage("Could not load the review queue.");
      setState("error");
    }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void refresh(), 0); return () => window.clearTimeout(timer); }, [refresh]);
  async function decide(item: Report | HeldProfile, decision: "dismissed" | "profile_hidden" | "release") {
    const key = "id" in item ? item.id : item.user_id + ":" + item.updated_at;
    const reason = reasons[key]?.trim() || "";
    if (reason.length < 3) { setMessage("Add a review reason of at least 3 characters."); return; }
    setBusy(key); setMessage("");
    try {
      const response = await fetch("/api/admin/artist-profile-reports", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify("id" in item ? { reportId: item.id, decision, reason } :
          { artistId: item.user_id, revision: item.updated_at, decision, reason }) });
      const result = await response.json() as { message?: string };
      const success = { dismissed: "Report dismissed.", profile_hidden: "Profile hidden.", release: "Hold lifted. Only the artist can make the profile public again." };
      setMessage(response.ok ? success[decision] : result.message || "Decision failed.");
      if (response.ok || response.status === 409) await refresh();
    } catch { setMessage("Decision unconfirmed. Refresh the queue before retrying."); setState("error"); }
    finally { setBusy(null); }
  }
  return <section className="max-w-5xl text-white">
    <p className="text-xs uppercase tracking-[0.2em] text-primary">Platform authority</p>
    <h1 className="mt-3 font-serif text-3xl">Artist profile reports</h1>
    <p className="mt-3 text-white/60">Review reports, hide profiles that break platform policies, and keep a reasoned audit record.</p>
    {message && <p role="status" className="mt-5 border border-white/20 p-4">{message}</p>}
    {state === "loading" ? <p role="status" className="mt-6">Loading reports…</p> :
      state === "error" ? <button className="mt-5 py-3 text-primary underline" onClick={() => { setMessage(""); void refresh(); }}>Reload reports</button> :
    <div className="mt-7 space-y-5">{reports.length === 0 && <p className="text-white/55">No open reports.</p>}
      {reports.map(report => <article key={report.id} className="border border-white/15 p-5">
        <p className="text-xs text-white/45">Received {new Date(report.created_at).toLocaleString()}</p>
        <h2 className="mt-2 font-serif text-xl">{report.profile?.display_name || "Unavailable artist"} · {report.reason}</h2>
        {report.profile?.is_public && <a className="mt-2 inline-block text-sm text-primary underline" href={`/artists/${report.profile.slug}`} target="_blank" rel="noreferrer">Open profile</a>}
        <p className="mt-3 whitespace-pre-wrap text-sm text-white/70">{report.details || "No extra details."}</p>
        <p className="mt-3 break-all text-xs text-white/40">Reporter: {report.reporter_user_id}</p>
        <label className="mt-4 block text-sm text-white/70">Review reason<textarea required minLength={3} maxLength={1000} rows={2} value={reasons[report.id] || ""}
          onChange={event => setReasons(current => ({ ...current, [report.id]: event.target.value }))}
          className="mt-2 w-full border border-white/20 bg-transparent p-3 text-white" /></label>
        <div className="mt-4 flex flex-wrap gap-3"><button disabled={Boolean(busy)} onClick={() => void decide(report, "dismissed")} className="border border-white/30 px-4 py-2 disabled:opacity-50">Dismiss report</button>
          <button disabled={Boolean(busy) || !report.profile?.is_public} onClick={() => void decide(report, "profile_hidden")} className="border border-red-300/40 px-4 py-2 text-red-200 disabled:opacity-50">Hide profile</button></div>
      </article>)}
      <h2 className="border-t border-white/15 pt-8 font-serif text-2xl">Hidden profiles</h2>
      {!held.length && <p className="text-white/55">There are no active holds.</p>}
      {held.map(profile => {
        const key = profile.user_id + ":" + profile.updated_at;
        return <article key={key} className="border border-white/15 p-5 [overflow-wrap:anywhere]">
          <h3 className="font-serif text-xl">{profile.display_name}</h3>
          <p className="mt-2 text-sm text-white/60">/artists/{profile.slug} · Updated {new Date(profile.updated_at).toLocaleString()}</p>
          <p className="my-3 whitespace-pre-wrap">{profile.bio}</p>
          <p className="text-sm text-white/70">{[profile.website_url, profile.instagram_handle].filter(Boolean).join(" · ")}</p>
          <label className="mt-5 block text-sm">Reason for lifting the hold
            <textarea rows={2} maxLength={1000} value={reasons[key] || ""} className="mt-2 w-full border border-white/20 bg-transparent p-3"
              onChange={event => setReasons(current => ({ ...current, [key]: event.target.value }))} /></label>
          <p className="mt-3 text-sm text-white/65">The profile stays private until the artist chooses to share it.</p>
          <button type="button" disabled={Boolean(busy) || (reasons[key]?.trim().length || 0) < 3}
            className="mt-4 border border-primary px-4 py-3 text-primary disabled:opacity-40" onClick={() => void decide(profile, "release")}>Lift hold</button>
        </article>;
      })}
    </div>}
  </section>;
}
