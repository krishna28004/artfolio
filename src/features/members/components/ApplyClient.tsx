"use client";
import { Conversation } from "@/features/members/components/Conversation";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";

type Application = { id: string; status: string; submitted_at: string; decision_reason: string | null };
type Access = { status: string; status_reason: string } | null;

export function ApplyClient({ membersOpen, applicationsOpen }: { membersOpen: boolean; applicationsOpen: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [portfolio, setPortfolio] = useState("");
  const [statement, setStatement] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [applications, setApplications] = useState<Application[]>([]);
  const [access, setAccess] = useState<Access>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    const { data: { user } } = await createClient().auth.getUser();
    setSignedIn(Boolean(user?.email_confirmed_at));
    if (!user?.email_confirmed_at) return;
    const response = await fetch("/api/artist/application", { cache: "no-store" });
    if (!response.ok) { setNotice("Your application status is temporarily unavailable."); return; }
    const data = await response.json() as { applications: Application[]; access: Access };
    setApplications(data.applications);
    setAccess(data.access);
  }, []);

  useEffect(() => {
    if (!membersOpen) return;
    const timer = window.setTimeout(() => {
      if (new URLSearchParams(window.location.search).get("error")) setNotice("Confirmation failed. Request a new link or sign in again.");
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [membersOpen, refresh]);

  async function authenticate(action: "signup" | "signin" | "resend") {
    setBusy(true); setNotice("");
    try {
      const supabase = createClient();
      if (action === "resend") {
        const { error } = await supabase.auth.resend({
          type: "signup", email: email.trim(),
          options: { emailRedirectTo: `${window.location.origin}/auth/member/callback` },
        });
        setNotice(error ? "Please wait a minute before requesting another link."
          : "If your email still needs confirmation, open the newest link in this browser.");
      } else if (action === "signup") {
        const result = await supabase.auth.signUp({
          email, password,
          options: { emailRedirectTo: `${window.location.origin}/auth/member/callback` },
        });
        setNotice(result.error ? result.error.message : "Check your email to confirm your account, then sign in.");
      } else {
        const result = await supabase.auth.signInWithPassword({ email, password });
        if (result.error) setNotice(result.error.message);
        else await refresh();
      }
    } catch { setNotice("Sign in is temporarily unavailable."); }
    finally { setBusy(false); setPassword(""); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/artist/application", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: name, portfolioUrl: portfolio, statement }),
      });
      const result = await response.json() as { message?: string };
      setNotice(response.ok ? "Application submitted for review." : result.message || "Application could not be submitted.");
      if (response.ok) await refresh();
    } catch { setNotice("Application could not be submitted."); }
    finally { setBusy(false); }
  }

  async function withdraw(id: string) {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/artist/application/withdraw", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: id }),
      });
      setNotice(response.ok ? "Application withdrawn." : "Withdrawal could not be completed.");
      if (response.ok) await refresh();
    } catch { setNotice("Withdrawal could not be completed."); }
    finally { setBusy(false); }
  }

  return <div className="mx-auto max-w-2xl px-5 py-16 text-white">
    <Link href="/" className="text-sm text-primary">← Artfolio</Link>
    <h1 className="mt-8 font-serif text-4xl">Join Artfolio</h1>
    <p className="mt-3 text-white/65">Create a member account to explore. Approved artists can manage their own work in Artist Studio.</p>
    {!membersOpen ? <p className="mt-8 border border-white/15 p-5">Member registration is coming soon.</p> : <>
      {notice && <p role="status" className="mt-6 border border-white/15 p-4">{notice}</p>}
      {!signedIn ? <div className="mt-8 space-y-4 border border-white/15 p-6">
        <label className="block text-sm">Email<input className="mt-2 w-full border border-white/20 bg-transparent p-3" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="block text-sm">Password<input className="mt-2 w-full border border-white/20 bg-transparent p-3" type="password" autoComplete="current-password" minLength={8} required value={password} onChange={e => setPassword(e.target.value)} /></label>
        <div className="flex flex-wrap gap-3"><button disabled={busy || !email || !password} onClick={() => void authenticate("signin")} className="border border-primary px-5 py-3 disabled:opacity-50">Sign in</button>
        <button disabled={busy || !email || !password} onClick={() => void authenticate("signup")} className="border border-white/30 px-5 py-3 disabled:opacity-50">Create account</button></div>
      <button type="button" disabled={busy || !email.trim()} onClick={() => void authenticate("resend")}
        className="py-3 text-sm text-primary underline underline-offset-4 disabled:opacity-50">Resend confirmation email</button>
      </div> : <>
        <div className="mt-8 flex items-center justify-between border border-white/15 p-5"><span>Signed in as a member</span><button onClick={() => void createClient().auth.signOut().then(() => { setSignedIn(false); setApplications([]); setAccess(null); })} className="text-primary">Sign out</button></div>
        {access && <div className="mt-5 border border-white/15 p-5">Artist access: <strong>{access.status}</strong>{access.status_reason && <> — {access.status_reason}</>}{access.status === "active" && <Link href="/studio" className="mt-4 block text-primary">Open Artist Studio →</Link>}</div>}
        {applications.map(a => <div key={a.id} className="mt-4 border border-white/15 p-5"><p>Application: <strong>{a.status}</strong> · {new Date(a.submitted_at).toLocaleDateString()}</p>{a.decision_reason && <p className="mt-2 text-white/65">Review note: {a.decision_reason}</p>}<Conversation application={a.id} closed={a.status !== "submitted"} />
        {a.status === "submitted" && <button disabled={busy} onClick={() => void withdraw(a.id)} className="mt-3 text-primary disabled:opacity-50">Withdraw application</button>}</div>)}
        {!access && !applications.some(a => a.status === "submitted") && (applicationsOpen ? <form onSubmit={submit} className="mt-8 space-y-5 border border-white/15 p-6">
          <h2 className="font-serif text-2xl">Artist application</h2>
          <label className="block text-sm">Artist name<input required minLength={2} maxLength={80} value={name} onChange={e => setName(e.target.value)} className="mt-2 w-full border border-white/20 bg-transparent p-3" /></label>
          <label className="block text-sm">Portfolio link (HTTPS)<input required type="url" value={portfolio} onChange={e => setPortfolio(e.target.value)} className="mt-2 w-full border border-white/20 bg-transparent p-3" /></label>
          <label className="block text-sm">Tell us about your work<textarea required minLength={80} maxLength={2000} value={statement} onChange={e => setStatement(e.target.value)} rows={6} className="mt-2 w-full border border-white/20 bg-transparent p-3" /></label>
          <button disabled={busy} className="border border-primary px-5 py-3 disabled:opacity-50">Submit application</button>
        </form> : <p className="mt-5 text-white/65">Artist applications are not open yet.</p>)}
      </>}
    </>}
  </div>;
}
