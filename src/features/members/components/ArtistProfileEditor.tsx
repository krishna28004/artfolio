"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";

type Profile = { slug: string; display_name: string; bio: string; website_url: string | null; instagram_handle: string | null; is_public: boolean; updated_at: string; moderation_hidden: boolean };
type Values = { slug: string; displayName: string; bio: string; websiteUrl: string; instagramHandle: string; isPublic: boolean };
const empty: Values = { slug: "", displayName: "", bio: "", websiteUrl: "", instagramHandle: "", isPublic: false };
const slugify = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function ArtistProfileEditor() {
  const [values, setValues] = useState<Values>(empty);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [publicSlug, setPublicSlug] = useState("");
  const [revision, setRevision] = useState<string | null>(null);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch("/api/artist/profile", { cache: "no-store" }).then(async response => {
      const result = await response.json() as { profile: Profile | null; suggestedName?: string; message?: string };
      if (!active) return;
      if (!response.ok) { setNotice(result.message || "Artist profile could not be loaded."); return; }
      setPublicSlug(result.profile?.is_public ? result.profile.slug : "");
      setRevision(result.profile?.updated_at ?? null);
      setHeld(Boolean(result.profile?.moderation_hidden));
      if (result.profile) setValues({ slug: result.profile.slug, displayName: result.profile.display_name,
        bio: result.profile.bio, websiteUrl: result.profile.website_url || "", instagramHandle: result.profile.instagram_handle || "",
        isPublic: result.profile.is_public });
      else if (result.suggestedName) setValues(current => ({ ...current, displayName: result.suggestedName!, slug: slugify(result.suggestedName!) }));
      setLoaded(true);
    }).catch(() => { if (active) setNotice("Artist profile could not be loaded."); });
    return () => { active = false; };
  }, [attempt]);

  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/artist/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, revision }) });
      const result = await response.json() as { profile?: Profile; message?: string };
      if (!response.ok) setNotice(result.message || "Profile could not be saved.");
      else {
        const profile = result.profile!;
        setPublicSlug(profile.is_public ? profile.slug : "");
        setRevision(profile.updated_at);
        setHeld(Boolean(profile.moderation_hidden));
        setValues({ slug: profile.slug, displayName: profile.display_name, bio: profile.bio,
          websiteUrl: profile.website_url || "", instagramHandle: profile.instagram_handle || "", isPublic: profile.is_public });
        setNotice(profile.is_public ? "Your public profile is live." : "Profile saved as private.");
      }
    } catch { setNotice("Profile could not be saved."); }
    finally { setBusy(false); }
  }

  const field = (label: string, key: keyof Values, maxLength: number, type = "text") => <label className="block text-sm text-white/80">{label}
    <input required={key === "slug" || key === "displayName"} type={type} maxLength={maxLength} value={String(values[key])}
      onChange={event => setValues(current => ({ ...current, [key]: event.target.value }))}
      className="mt-2 w-full border border-white/20 bg-transparent px-3 py-3 text-white outline-none focus:border-primary" />
  </label>;

  return <section className="mt-10 border border-white/15 p-6">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="font-serif text-2xl">Artist profile</h2>
      <p className="mt-2 text-sm text-white/60">You manage your name, biography and links. Artfolio controls platform policies and moderation.</p></div>
      {publicSlug && <Link href={`/artists/${publicSlug}`} className="text-sm text-primary">View public profile →</Link>}</div>
    {notice && <p role="status" className="mt-5 border border-white/20 p-3 text-sm">{notice}</p>}
    {!loaded ? notice ? <button type="button" className="mt-4 py-3 text-primary underline" onClick={() => {
      setNotice(""); setAttempt(n => n + 1);
    }}>Try loading profile again</button> : <p className="mt-6 text-white/55">Loading profile…</p> : <form onSubmit={event => void save(event)} className="mt-6 grid gap-5">
      <fieldset disabled={busy} className="grid min-w-0 gap-5">
      {field("Artist name", "displayName", 80)}
      {field("Profile address", "slug", 80)}
      <p className="-mt-3 break-all text-xs leading-5 text-muted">/artists/{values.slug || "your-name"} · Use lowercase letters, numbers and hyphens.</p>
      <label className="block text-sm text-white/80">Biography<textarea maxLength={2000} rows={5} value={values.bio}
        onChange={event => setValues(current => ({ ...current, bio: event.target.value }))}
        className="mt-2 w-full resize-y border border-white/20 bg-transparent px-3 py-3 text-white outline-none focus:border-primary" /></label>
      {field("Website (HTTPS)", "websiteUrl", 500, "url")}
      {field("Instagram username", "instagramHandle", 31)}
      <label className="flex items-start gap-3 text-sm text-white/75"><input type="checkbox" disabled={held} checked={values.isPublic}
        onChange={event => setValues(current => ({ ...current, isPublic: event.target.checked }))} className="mt-1 accent-amber-300" />
        <span>{held ? "Your profile is under review. You can save private changes while public visibility is paused." : "List my profile and published work on Artfolio. Turning this off hides the listing. Previously shared image links may still work."}</span></label>
      <button disabled={busy || !values.displayName.trim() || !values.slug.trim()} className="w-fit border border-primary px-5 py-3 text-primary disabled:opacity-50">{busy ? "Saving…" : "Save profile"}</button>
      </fieldset>
    </form>}
  </section>;
}
