"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function CommissionAuth({ acceptingRequests }: { acceptingRequests: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const pending = useRef(false);
  const [sendUntil, setSendUntil] = useState(0);
  const [verifyUntil, setVerifyUntil] = useState(0);
  const [now, setNow] = useState(0);
  const sendWait = Math.max(0, Math.ceil((sendUntil - now) / 1000));
  const verifyWait = Math.max(0, Math.ceil((verifyUntil - now) / 1000));
  const ticking = sendWait > 0 || verifyWait > 0;

  useEffect(() => {
    const start = window.setTimeout(() => {
      const time = Date.now();
      setNow(time);
      try {
        const saved = JSON.parse(sessionStorage.getItem("commission-pending") || "null");
        if (saved?.expires > time && typeof saved.email === "string" && typeof saved.id === "string") {
          setEmail(saved.email); setSentTo(saved.email); setChallengeId(saved.id);
        } else sessionStorage.removeItem("commission-pending");
        const until = Number(sessionStorage.getItem("commission-send-until"));
        if (until > time && until <= time + 3600000) setSendUntil(until);
      } catch { /* Storage is optional. */ }
    }, 0);
    return () => window.clearTimeout(start);
  }, []);
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  function waitForSend(seconds: number) {
    const time = Date.now();
    setNow(time); setSendUntil(time + seconds * 1000);
    try { sessionStorage.setItem("commission-send-until", String(time + seconds * 1000)); } catch {}
  }
  function forgetChallenge() {
    try { sessionStorage.removeItem("commission-pending"); } catch {}
    setSentTo(""); setChallengeId(""); setCode(""); setNotice("");
  }

  async function sendCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (pending.current || sendWait) return;
    pending.current = true;
    const address = email.trim().toLowerCase();
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/commission/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success || !result.challengeId) {
        const retry = Number(response.headers.get("Retry-After"));
        if (retry > 0) waitForSend(retry);
        setError(result?.message || "We could not send a code right now. Please try again later.");
        return;
      }
      waitForSend(60);
      try {
        sessionStorage.setItem("commission-pending", JSON.stringify({
          email: address, id: result.challengeId, expires: Date.now() + 600000,
        }));
      } catch {}
      setChallengeId(result.challengeId);
      setSentTo(address);
      setCode("");
      setNotice(`A six-digit code was sent to ${address}. Check your inbox and spam folder. It expires in 10 minutes.`);
    } catch {
      setError("We could not send a code right now. Check the address or try again later.");
    } finally { pending.current = false; setBusy(false); }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || verifyWait) return;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the six-digit code from your email.");
      return;
    }
    pending.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/commission/email/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: sentTo, code, challengeId }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        const retry = Number(response.headers.get("Retry-After"));
        if (retry > 0) { setNow(Date.now()); setVerifyUntil(Date.now() + retry * 1000); }
        if (response.status === 401) forgetChallenge();
        setError(result?.message || "The code could not be verified. Request a new one if it expired.");
        return;
      }
      forgetChallenge();
      router.refresh();
    } catch {
      setError("Verification is unavailable right now. Please try again.");
    } finally { pending.current = false; setBusy(false); }
  }

  return <section className="mx-auto w-full max-w-md border border-white/20 bg-white/[0.025] p-6 sm:p-9" aria-labelledby="commission-email-title">
    <p className="mb-3 text-[10px] uppercase tracking-[0.24em] text-primary">Private commission access</p>
    <h2 id="commission-email-title" className="font-serif text-3xl text-text">Verify your email</h2>
    <p className="mt-3 text-sm leading-relaxed text-muted">Enter your email, then type the one-time code we send you. No password or account is needed.</p>
    {!acceptingRequests && <p role="status" className="mt-5 border border-primary/30 p-3 text-sm text-primary">The studio has paused new requests. You can verify your email, but submissions will open when the studio resumes intake.</p>}
    {error && <p role="alert" className="mt-5 border border-red-500/40 bg-red-950/20 p-3 text-sm text-red-300">{error}</p>}
    {notice && <p role="status" className="mt-5 border border-green-500/40 bg-green-950/20 p-3 text-sm text-green-300">{notice}</p>}
    {!sentTo ? <form onSubmit={(event) => void sendCode(event)} className="mt-7 space-y-5">
      <div><label htmlFor="commission-auth-email" className="mb-2 block text-[11px] uppercase tracking-widest text-muted">Your email</label>
        <input id="commission-auth-email" type="email" disabled={busy} required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)}
          className="w-full border border-white/20 bg-white/[0.04] px-4 py-3 text-text focus:border-primary focus:outline-none" /></div>
      <button type="submit" disabled={busy || sendWait > 0} className="w-full bg-[#F5F2EB] px-5 py-4 text-xs font-semibold uppercase tracking-[0.18em] text-[#0C0C0E] hover:bg-[#E8E0D2] disabled:opacity-50">
        {sendWait ? "Try again in " + sendWait + "s" : busy ? "Requesting code…" : "Send verification code"}
      </button>
    </form> : <form onSubmit={(event) => void verifyCode(event)} className="mt-7 space-y-5">
      <p className="text-sm text-muted">Code sent to <strong className="font-medium text-text">{sentTo}</strong></p>
      <div><label htmlFor="commission-auth-code" className="mb-2 block text-[11px] uppercase tracking-widest text-muted">Email verification code</label>
        <input id="commission-auth-code" type="text" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
          minLength={6} maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
          className="w-full border border-white/20 bg-white/[0.04] px-4 py-3 tracking-[0.3em] text-text focus:border-primary focus:outline-none" /></div>
      <button type="submit" disabled={busy || verifyWait > 0} className="w-full bg-[#F5F2EB] px-5 py-4 text-xs font-semibold uppercase tracking-[0.18em] text-[#0C0C0E] hover:bg-[#E8E0D2] disabled:opacity-50">
        {verifyWait ? "Try again in " + verifyWait + "s" : busy ? "Verifying…" : "Verify and open commissions"}
      </button>
      <div className="flex flex-wrap justify-between gap-4 text-sm">
        <button type="button" className="min-h-11 underline disabled:opacity-60" disabled={busy || sendWait > 0 || verifyWait > 0} onClick={() => void sendCode()}>
          {sendWait ? "Resend in " + sendWait + "s" : "Resend code"}
        </button>
        <button type="button" disabled={busy} className="min-h-11 underline" onClick={() => { forgetChallenge(); setError(""); }}>Change email</button>
      </div>
    </form>}
  </section>;
}
