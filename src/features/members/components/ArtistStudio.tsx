"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { createClient } from "@/utils/supabase/client";
import { ArtistProfileEditor } from "@/features/members/components/ArtistProfileEditor";

type Draft = {
  id: string;
  title: string;
  description: string | null;
  artist: string;
  medium: string | null;
  dimensions: string | null;
  category: string | null;
  publication_status: "draft";
  updated_at: string;
  previewUrl: string | null;
  previewUnavailable?: boolean;
};
type DraftFields = Pick<Draft, "title" | "description" | "medium" | "dimensions" | "category">;

const blank: DraftFields = { title: "", description: "", medium: "", dimensions: "", category: "" };
function fieldsOf(draft: Draft): DraftFields {
  return { title: draft.title, description: draft.description || "", medium: draft.medium || "",
    dimensions: draft.dimensions || "", category: draft.category || "" };
}
function hasChanges(draft: Draft, fields: DraftFields | undefined) {
  return !fields || (Object.keys(blank) as (keyof DraftFields)[]).some(key => fields[key] !== (draft[key] ?? ""));
}

export function ArtistStudio({ draftsEnabled, mediaEnabled, publishingEnabled }: {
  draftsEnabled: boolean;
  mediaEnabled: boolean;
  publishingEnabled: boolean;
}) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [values, setValues] = useState<Record<string, DraftFields>>({});
  const [newDraft, setNewDraft] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const [nextAfter, setNextAfter] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const refresh = useCallback(async (after?: string) => {
    setBusy(true);
    try {
      const { data: { user } } = await createClient().auth.getUser();
      setSignedIn(Boolean(user?.email_confirmed_at));
      if (!user?.email_confirmed_at || !draftsEnabled) return;
      const response = await fetch("/api/artist/artworks" + (after ? "?after=" + encodeURIComponent(after) : ""), { cache: "no-store" });
      const result = await response.json() as { artworks?: Draft[]; nextAfter?: string | null; message?: string };
      if (!response.ok) {
        setNotice(result.message || "Drafts could not be loaded.");
        return;
      }
      const page = result.artworks || [];
      setDrafts(current => {
        const ids = new Set(current.map(item => item.id));
        return [...current, ...page.filter(item => !ids.has(item.id))];
      });
      setValues(current => ({ ...Object.fromEntries(page.map(item => [item.id, fieldsOf(item)])), ...current }));
      setNextAfter(result.nextAfter ?? null);
      setLoaded(true);
      setNotice("");
    } catch { setNotice("Drafts could not be loaded. Please try again."); }
    finally { setBusy(false); }
  }, [draftsEnabled]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  async function save(event: FormEvent, id?: string) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    const fields = id ? values[id] : newDraft;
    try {
      const response = await fetch("/api/artist/artworks", {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id, revision: drafts.find(item => item.id === id)?.updated_at, ...fields } : fields),
      });
      const result = await response.json() as { message?: string; artwork: Draft };
      if (!response.ok) {
        setNotice(result.message || "Draft could not be saved.");
      } else {
        setNotice(id ? "Draft saved." : "Draft created.");
        if (!id) setNewDraft(blank);
        const saved = result.artwork;
        setDrafts(current => id
          ? current.map(item => item.id === id ? { ...item, ...saved } : item)
          : [{ ...saved, previewUrl: null }, ...current]);
        setValues(current => ({ ...current, [saved.id]: fieldsOf(saved) }));
      }
    } catch { setNotice("Draft could not be saved."); }
    finally { setBusy(false); }
  }

  async function uploadImage(event: FormEvent, id: string) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const input = form.elements.namedItem("artworkImage") as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) { setNotice("Choose an image file first."); return; }
    if (file.size > 4 * 1024 * 1024) { setNotice("Choose an image of 4 MB or less."); return; }
    setBusy(true); setNotice("");
    try {
      const payload = new FormData(); payload.set("file", file);
      payload.set("revision", drafts.find(item => item.id === id)?.updated_at ?? "");
      const response = await fetch(`/api/artist/artworks/${encodeURIComponent(id)}/media`, { method: "POST", body: payload });
      const result = await response.json() as { message?: string; previewUrl: string | null; updatedAt: string };
      setNotice(response.ok ? "Private artwork image saved." : result.message || "Image upload failed.");
      if (response.ok) {
        form.reset();
        setDrafts(current => current.map(item => item.id === id ? { ...item, updated_at: result.updatedAt,
          previewUrl: result.previewUrl, previewUnavailable: !result.previewUrl } : item));
      }
    } catch { setNotice("Image upload failed."); }
    finally { setBusy(false); }
  }

  async function publish(id: string) {
    const draft = drafts.find(item => item.id === id);
    if (!draft || hasChanges(draft, values[id])) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch(`/api/artist/artworks/${encodeURIComponent(id)}/publish`, {
        method: "POST", headers: { "X-Draft-Revision": draft.updated_at },
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) setNotice(result.message || "Artwork could not be published.");
      else {
        setNotice("Artwork published. It will appear on your profile when the profile is public.");
        setDrafts(current => current.filter(item => item.id !== id));
        setValues(current => { const next = { ...current }; delete next[id]; return next; });
      }
    } catch { setNotice("Artwork could not be published."); }
    finally { setBusy(false); }
  }

  const field = (label: string, key: keyof DraftFields, value: DraftFields[keyof DraftFields], change: (value: string) => void, multiline = false) => {
    const inputClass = "mt-2 w-full border border-white/20 bg-transparent px-3 py-3 text-white outline-none focus:border-primary";
    return <label className="block text-sm text-white/80">{label}{multiline
      ? <textarea disabled={busy} rows={4} maxLength={4000} value={value || ""} onChange={event => change(event.target.value)} className={`${inputClass} resize-y`} />
      : <input disabled={busy} value={value || ""} onChange={event => change(event.target.value)} className={inputClass} maxLength={key === "title" ? 160 : 120} />}</label>;
  };

  return <div className="mx-auto max-w-4xl px-5 py-16 text-white">
    <p className="text-sm uppercase tracking-[0.2em] text-primary">Artist Studio</p>
    <h1 className="mt-5 font-serif text-4xl">Your artwork</h1>
    <p className="mt-3 text-white/70">Save drafts for your portfolio. You control your work while Artfolio manages the exhibition.</p>
    {notice && <p role="status" className="mt-6 border border-white/20 p-4">{notice}</p>}
    {signedIn === null ? notice && !busy
      ? <button onClick={() => void refresh()} className="py-4 text-primary underline">Try again</button>
      : <p className="mt-8 text-white/65" role="status">Opening Studio…</p>
    : !signedIn ? <section className="mt-8 border border-white/15 p-6">
      <p>Sign in with your confirmed artist account to open Studio.</p>
      <Link href="/apply" className="mt-4 inline-block text-primary">Sign in or apply</Link>
    </section> : <>
      <ArtistProfileEditor />
      {!draftsEnabled ? <section className="mt-8 border border-white/15 p-6"><h2 className="font-serif text-xl">Artwork drafts are opening soon</h2>
        <p className="mt-2 text-sm text-white/60">You can finish your artist profile now. Artwork uploads will open here soon.</p>
      </section> : <>
      <form onSubmit={event => void save(event)} className="mt-10 grid gap-5 border border-white/15 p-6">
        <h2 className="font-serif text-2xl">New draft</h2>
        {field("Title", "title", newDraft.title, title => setNewDraft(current => ({ ...current, title })))}
        {field("Description", "description", newDraft.description, description => setNewDraft(current => ({ ...current, description })), true)}
        {field("Medium", "medium", newDraft.medium, medium => setNewDraft(current => ({ ...current, medium })))}
        {field("Dimensions", "dimensions", newDraft.dimensions, dimensions => setNewDraft(current => ({ ...current, dimensions })))}
        {field("Category", "category", newDraft.category, category => setNewDraft(current => ({ ...current, category })))}
        <button disabled={busy || !newDraft.title.trim()} className="w-fit border border-primary px-5 py-3 text-primary disabled:opacity-50">Save draft</button>
      </form>
      <section className="mt-12 space-y-6">
        <h2 className="font-serif text-2xl">Saved drafts</h2>
        {!loaded ? busy ? <p role="status">Loading drafts…</p> : <button type="button" onClick={() => void refresh()} className="py-3 text-primary underline">Retry loading drafts</button>
          : drafts.length === 0 && !nextAfter && <p className="text-white/60">No drafts yet.</p>}
        {drafts.map(draft => <article key={draft.id} className="grid gap-5 border border-white/15 p-6">
          <p className="text-sm text-white/55">Draft · updated {new Date(draft.updated_at).toLocaleDateString()}</p>
          <form onSubmit={event => void save(event, draft.id)} className="grid gap-5">
          {field("Title", "title", values[draft.id]?.title || "", title => setValues(current => ({ ...current, [draft.id]: { ...current[draft.id], title } })))}
          {field("Description", "description", values[draft.id]?.description || "", description => setValues(current => ({ ...current, [draft.id]: { ...current[draft.id], description } })), true)}
          {field("Medium", "medium", values[draft.id]?.medium || "", medium => setValues(current => ({ ...current, [draft.id]: { ...current[draft.id], medium } })))}
          {field("Dimensions", "dimensions", values[draft.id]?.dimensions || "", dimensions => setValues(current => ({ ...current, [draft.id]: { ...current[draft.id], dimensions } })))}
          {field("Category", "category", values[draft.id]?.category || "", category => setValues(current => ({ ...current, [draft.id]: { ...current[draft.id], category } })))}
          <button disabled={busy || !values[draft.id]?.title.trim()} className="w-fit border border-white/30 px-5 py-3 disabled:opacity-50">Save changes</button>
          </form>
          <div className="border-t border-white/10 pt-5">
            <h3 className="font-serif text-lg">Artwork image</h3>
            {!mediaEnabled ? <p className="mt-1 text-sm text-white/55">Private image upload is opening soon.</p> : <>
            <p className="mt-1 text-sm text-white/55">JPEG, PNG or WebP, up to 4 MB. The image is processed into a private WebP preview.</p>
            {draft.previewUnavailable && <p className="mt-3 text-sm text-primary">Your image is saved. Its preview is temporarily unavailable.</p>}
            {draft.previewUrl && <Image unoptimized src={draft.previewUrl} alt={`Private preview of ${draft.title}`} width={800} height={600} className="mt-4 max-h-64 w-auto object-contain" />}
            <form onSubmit={event => void uploadImage(event, draft.id)} className="mt-4 flex flex-wrap items-center gap-3">
              <input name="artworkImage" type="file" accept="image/jpeg,image/png,image/webp" required className="max-w-full text-sm text-white/75 file:mr-3 file:border file:border-white/25 file:bg-transparent file:px-3 file:py-2 file:text-white" />
              <button disabled={busy} className="border border-white/30 px-4 py-2 disabled:opacity-50">Upload image</button>
            </form>
            {publishingEnabled && hasChanges(draft, values[draft.id]) && <p className="mt-4 text-sm text-primary">Save your changes before publishing.</p>}
            {publishingEnabled ? <button type="button" onClick={() => void publish(draft.id)} disabled={busy || !draft.previewUrl || hasChanges(draft, values[draft.id]) || !values[draft.id]?.title.trim()}
              className="mt-4 border border-primary px-5 py-3 text-primary disabled:opacity-40">Publish artwork</button>
              : <p className="mt-4 text-sm text-white/55">Your draft stays private until publishing opens and you choose to share it.</p>}
            </>}
          </div>
        </article>)}
        {nextAfter && <button type="button" disabled={busy} onClick={() => void refresh(nextAfter)} className="border-b border-primary py-3 text-primary disabled:opacity-50">Load more drafts</button>}
      </section>
      </>}
    </>}
  </div>;
}
