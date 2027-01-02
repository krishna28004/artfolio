"use client";
import { artistReturn } from "../schema/destination";
import { StudioGuide } from "./StudioGuide";
import { Conversation } from "@/features/members/components/Conversation";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Pencil, Users, Layers, Activity, ShoppingBag, BadgeCheck, MessageCircle, ChevronRight, LogOut } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { MemberCommissions } from "./MemberCommissions";
import { ArtAvatar } from "./ArtAvatar";

import { avatarOptions as stickers, type AvatarId as Sticker } from "./ArtAvatar";

export function MemberProfile({ enabled, commission, following, googleEnabled, applications, orders, embedded }: { embedded?: boolean; applications?: boolean; orders?: boolean; googleEnabled?: boolean; following?: boolean; enabled: boolean; commission: boolean }) {

  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [mode, setMode] = useState<"email" | "signin" | "signup">("email");
  const [delay, setDelay] = useState(0);
  useEffect(() => {
    if (!delay) return;
    const timer = setTimeout(() => setDelay(delay - 1), 1000);
    return () => clearTimeout(timer);
  }, [delay]);
  const [name, setName] = useState("");
  const [sticker, setSticker] = useState<Sticker>("palette");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<{ name: string; sticker: Sticker }>({ name: "", sticker: "palette" });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const confirmationFailed = new URLSearchParams(window.location.search).has("error");
    let live = true;
    async function load() {
      try {
        if (confirmationFailed) setNotice("Confirmation failed. Request a new link or sign in.");
        const { data: { user } } = await createClient().auth.getUser();
        if (!live || !user?.email_confirmed_at) return;
        setSignedIn(true); setEmail(user.email || "");
        const response = await fetch("/api/member/profile", { cache: "no-store" });
        const data = await response.json();
        if (!live) return;
        if (!response.ok) { setNotice(data.message || "Profile unavailable."); return; }
        setName(data.profile.display_name); setReady(true);
        const current = stickers.find(s => s.id === data.profile.sticker)?.id ?? "palette";
        setSticker(current);
        setSaved({name:data.profile.display_name, sticker:current});
      } catch { if (live) setNotice("Profile temporarily unavailable."); }
      finally { if (live) setLoading(false); }
    }
    void load();
    return () => { live = false; };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || busy || loading) return;
    const listener = createClient().auth.onAuthStateChange?.((event, session) => {
      if (event === "SIGNED_OUT" && signedIn) window.location.replace("/profile");
      if (event === "SIGNED_IN" && session?.user.email_confirmed_at &&
          (!signedIn || email !== session.user.email)) window.location.reload();
    });
    return () => listener?.data.subscription.unsubscribe();
  }, [enabled, busy, loading, signedIn, email]);

  async function authenticate(action: "signin" | "signup") {
    if (busy) return;
    setBusy(true); setNotice("");
    try {
      const auth = createClient().auth;
      const options = { emailRedirectTo: callbackUrl() };
      if (action === "signin") {
        const { data, error } = await auth.signInWithPassword({ email: email.trim(), password });
        if (error || !data.user?.email_confirmed_at) setNotice("Check your email and password, or use the email link instead.");
        else window.location.replace(callbackUrl());
      } else {
        if (delay) return;
        const { data, error } = await auth.signUp({ email: email.trim(), password, options });
        if (error) { setNotice(error.status === 429 ? "Too many requests. Wait a few minutes before trying again." : error.message); return; }
        if ("session" in data && data.session) { window.location.replace(callbackUrl()); return; }
        setDelay(60); setMode("email"); setCodeSent(true);
        setNotice("Open the confirmation link in this browser. Already registered? Sign in with your password.");
      }
    } catch { setNotice("Sign in is temporarily unavailable."); }
    finally { setBusy(false); setPassword(""); }
  }

  function callbackUrl() {
    const q = new URLSearchParams(window.location.search);
    const next = new URLSearchParams();
    if (commission) { next.set("next","commission"); next.set("ref",(q.get("ref") || "").slice(0,120)); }
    else if (following && artistReturn(q)) { next.set("next","artist"); next.set("slug",artistReturn(q)); }
    else if (following && ["feed","collection"].includes(q.get("next") || "")) next.set("next",q.get("next")!);
    return window.location.origin + "/auth/member/callback" + (next.size ? "?" + next : "");
  }
  async function google() {
    setBusy(true); setNotice("");
    try {
      const {error} = await createClient().auth.signInWithOAuth({provider:"google",options:{redirectTo:callbackUrl()}});
      if (error) throw error;
    } catch { setNotice("Google sign-in is unavailable. Please use email."); setBusy(false); }
  }
  async function sendCode() {
    if (busy || delay) return;
    setBusy(true); setNotice("");
    try {
      const {error} = await createClient().auth.signInWithOtp({email:email.trim(),options:{emailRedirectTo:callbackUrl(),shouldCreateUser:true}});
      if (error) throw error;
      setCode(""); setDelay(60); setCodeSent(true); setNotice("Open the newest email link in this browser. If you received a code, enter it below.");
    } catch { setNotice("Email could not be sent. Check the address or wait a few minutes and retry."); }
    finally { setBusy(false); }
  }
  async function verifyCode() {
    if (busy || !/^\d{6,10}$/.test(code)) return;
    setBusy(true); setNotice("");
    try {
      const {data,error} = await createClient().auth.verifyOtp({email:email.trim(),token:code,type:"email"});
      if (error || !data.user?.email_confirmed_at) throw Error();
      window.location.replace(callbackUrl());
    } catch { setNotice("Code invalid or expired. Request a new code."); setBusy(false); }
  }

  async function save(event: FormEvent) {
    event.preventDefault(); if (!ready || busy) return; setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/member/profile", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: name, sticker }) });
      setNotice(response.ok ? "Profile saved." : "Could not save your profile.");
      if (response.ok) {
        setName(name.trim()); setSaved({name:name.trim(),sticker});
        setEditing(false); setPickerOpen(false);
        window.dispatchEvent(new window.Event("artfolio:profile-updated"));
      }
    } catch { setNotice("Could not save your profile."); }
    finally { setBusy(false); }
  }
  async function signOut() {
    setBusy(true);
    try {
      const { error } = await createClient().auth.signOut({ scope: "local" });
      if (error) throw error;
      window.location.replace("/profile");
    } catch { setNotice("Could not sign out. Try again."); setBusy(false); }
  }
  const field = "mt-2 w-full border border-white/25 bg-[#171717] px-4 py-3.5 text-[#f1ede6] outline-none transition-colors focus:border-[#d8b77d] focus:ring-1 focus:ring-[#d8b77d]";
  if (!enabled || (loading && !embedded)) return <section className="mx-auto px-5 py-12 text-muted" role="status">
    {enabled ? "Loading your account…" : <>Member sign-in is unavailable. <a href="mailto:krishnakumar2811004@gmail.com" className="underline">Contact support</a></>}
  </section>;

  if (loading) return <section className="account-sheet account-embedded" aria-busy="true" role="status">
    <div className="flex items-center gap-4"><div className="size-16 rounded-full bg-white/10 animate-pulse"/>
      <div><p className="font-serif text-2xl">Your account</p><p className="text-sm text-muted">Checking your session…</p></div></div>
  </section>;
  const row = "flex min-h-14 cursor-pointer items-center gap-4 font-serif text-lg hover:text-[#ebc889]";
  const gold = "#e7bd7a";
  if (signedIn) return <section className={embedded ? "account-sheet account-embedded" : "account-sheet max-w-[580px]"} aria-label="Your profile">
    <div className="flex flex-wrap items-center gap-4 pb-5">
      <button type="button" aria-label="Change avatar" disabled={busy || !ready} aria-expanded={pickerOpen}
        className="relative shrink-0" onClick={() => { setEditing(true); setPickerOpen(!pickerOpen); setNotice(""); }}>
        <ArtAvatar sticker={sticker} className="size-16 sm:size-20" />
        <span className="absolute -bottom-1 -right-1 rounded-[50%] border border-[#d7ac6c] bg-[#151412] p-1.5"><Pencil size={14} color={gold}/></span>
      </button>
      <div className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
        <h1 className="font-serif text-2xl sm:text-3xl">{saved.name || "Your profile"}</h1>
        <p className="mt-1 text-sm text-muted">{email} <BadgeCheck className="inline" aria-label="Verified email" size={16} color={gold}/></p>
      </div>
      {!editing && ready && <button className="min-h-11 border border-[#b69664]/70 px-4 text-sm" onClick={() => { setEditing(true); setNotice(""); }}>Edit profile</button>}
    </div>
    {!ready && <button onClick={() => window.location.reload()} className="py-3 underline">Retry loading profile</button>}
    {editing && ready && <form onSubmit={save} className="space-y-4 border-t border-white/15 py-4">
      {pickerOpen && <fieldset><legend className="mb-3 text-sm">Choose an avatar</legend>
        <div className="flex flex-wrap gap-2">{stickers.map(({id,label}) =>
          <button type="button" key={id} title={label} disabled={busy} aria-label={label} aria-pressed={sticker===id}
            onClick={() => { setSticker(id); setPickerOpen(false); }}
            className="rounded-[50%] p-1 aria-pressed:ring-2 aria-pressed:ring-primary"><ArtAvatar sticker={id} className="size-9"/></button>)}</div>
      </fieldset>}
      <label className="block text-sm">Display name<input className={field} value={name} disabled={busy} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={80}/></label>
      <button disabled={busy || name.trim().length<2} className="bg-primary px-5 py-3 text-black disabled:opacity-60">{busy ? "Saving…" : "Save profile"}</button>
      <button type="button" disabled={busy} onClick={() => {setEditing(false); setPickerOpen(false); setSticker(saved.sticker); setName(saved.name); setNotice("");}} className="px-5 py-3">Cancel</button>
    </form>}
    {notice && <p role="status" className="pb-4 text-sm text-primary">{notice}</p>}
    {following && <nav aria-label="Your library" className="grid grid-cols-3 divide-x divide-white/15 py-4 text-center text-xs sm:text-sm">
      {([["Following","/feed",Users],["Collection","/collection",Layers],["Activity","/activity",Activity]] as const).map(([label,url,Icon]) =>
        <Link className="hover:text-primary" key={url} href={url}><Icon className="mx-auto mb-2" size={23} strokeWidth={1.5} color={gold}/>{label}</Link>)}
    </nav>}
    <details onToggle={e => setOrdersOpen(e.currentTarget.open)}><summary className={row}><ShoppingBag color={gold} size={20}/>My commissions<ChevronRight className="ml-auto" size={18}/></summary>
      {ordersOpen && <MemberCommissions orders={orders}/>}</details>
    {applications && <Link className={row+" border-t border-white/15"} href="/apply"><BadgeCheck color={gold} size={20}/>Artist applications<ChevronRight className="ml-auto" size={18}/></Link>}
    <details onToggle={e => setHelpOpen(e.currentTarget.open)}><summary className={row}><MessageCircle color={gold} size={20}/>Help &amp; messages<ChevronRight className="ml-auto" size={18}/></summary>
      {helpOpen && <><StudioGuide/><Conversation/></>}</details>
    <button disabled={busy} onClick={() => void signOut()} className={row+" w-full border-t border-white/15"}><LogOut size={20} color={gold}/>Sign out</button>
  </section>;

  return <section className={embedded ? "account-sheet account-embedded" : "account-sheet max-w-[444px]"}>
    <div className="text-center">
      <span aria-hidden className="font-serif text-5xl italic text-[#e7bd7a]">A</span>
      <h1 className="mt-4 font-serif text-3xl">{codeSent ? "Check your inbox" : mode === "signup" ? "Create your account" : "Sign in to Artfolio"}</h1>
      {commission && <p className="mt-3 text-sm">Continue to your commission after signing in.</p>}
    </div>
    <div className="mt-4">
        <p className="mb-6 break-words text-center text-sm leading-6 text-muted">{codeSent ? email :
          mode === "email" ? "We’ll email you a sign-in link. New members get a profile automatically." :
          mode === "signup" ? "Use at least 8 characters. Confirm your email to finish joining." : "Use your account password or choose an email link."}</p>
        {googleEnabled && !codeSent && <button type="button" disabled={busy} onClick={() => void google()} className="mb-5 w-full border border-white/25 px-5 py-3 hover:border-primary">Continue with Google</button>}
        <form className="space-y-5" onSubmit={e => { e.preventDefault(); void (codeSent ? verifyCode() : mode === "email" ? sendCode() : authenticate(mode)); }}>
          {!codeSent && <label className="block text-sm">Email address<input className={field} type="email" autoComplete="email" required disabled={busy} value={email} onChange={e => setEmail(e.target.value)} /></label>}
          {mode !== "email" && <label className="block text-sm">Password<input className={field} type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required minLength={mode === "signup" ? 8 : 1} disabled={busy} value={password} onChange={e => setPassword(e.target.value)} /></label>}
          {codeSent && <label className="block text-sm">Verification code<input className={field+" tracking-[.3em]"} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" maxLength={10} required value={code} onChange={e => setCode(e.target.value.replace(/\D/g,""))}/></label>}
          <button disabled={busy || (!codeSent && mode !== "signin" && delay > 0)} className="w-full bg-primary px-5 py-4 font-medium text-black transition-opacity hover:opacity-90 disabled:opacity-60">{busy ? "Please wait…" : codeSent ? "Verify and continue" : mode !== "signin" && delay ? "Try again in "+delay+"s" : mode === "email" ? "Send sign-in link" : mode === "signup" ? "Create account" : "Sign in"}</button>
          {codeSent && <button type="button" disabled={busy || delay > 0} onClick={() => void sendCode()} className="text-sm disabled:text-muted">{delay ? "Resend in "+delay+"s" : "Resend email"}</button>}
        </form>
        <div className="mt-6 flex flex-wrap justify-between gap-4 border-t border-white/15 pt-5 text-sm text-[#e2bf84]">
          {(["email","signin","signup"] as const).map(choice => (choice !== mode || codeSent) &&
            <button key={choice} disabled={busy} type="button" className="hover:underline underline-offset-4" onClick={() => {
              setMode(choice); setPassword(""); setCodeSent(false); setCode(""); setNotice("");
            }}>{choice === "email" ? codeSent ? "Change email" : "Use email link" : choice === "signin" ? "Sign in with password" : "Create account"}</button>)}
        </div>
        <p className="mt-6 text-xs leading-5 text-muted">Your email is used to secure your account. Need help? <a className="text-primary underline underline-offset-4" href="mailto:krishnakumar2811004@gmail.com">Contact support</a></p>
      </div>
    {notice && <p role="status" className="mt-4 text-sm text-primary">{notice}</p>}
  </section>;
}
