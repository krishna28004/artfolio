import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { FollowButton } from "@/features/members/components/FollowButton";
import { followingEnabled, artistProfilesEnabled, artistModerationEnabled } from "@/features/members/server/gates";
import { createClient } from "@/utils/supabase/server";
import { ArtistProfileReportButton } from "@/features/members/components/ArtistProfileReportButton";

type Profile = { user_id: string; slug: string; display_name: string; bio: string; website_url: string | null; instagram_handle: string | null };
type Artwork = { id: string; title: string; description: string | null; image_url: string; category: string | null; medium: string | null; created_at: string };

const getProfile = cache(async (slug: string): Promise<Profile | null> => {
  if (!artistProfilesEnabled()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("artist_profiles")
    .select("user_id,slug,display_name,bio,website_url,instagram_handle")
    .eq("slug", slug).eq("is_public", true).maybeSingle();
  if (error) throw new Error("Artist profiles are temporarily unavailable.");
  if (!data) return null;
  // The public profile RLS policy requires active artist access.
  return data;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const profile = await getProfile(slug);
  return profile ? { title: `${profile.display_name} | Artfolio`, description: profile.bio || `Discover artwork by ${profile.display_name} on Artfolio.` }
    : { title: "Artist | Artfolio" };
}

export default async function ArtistPublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const profile = await getProfile(slug);
  if (!profile) notFound();
  const supabase = await createClient();
  const viewer = followingEnabled() ? (await supabase.auth.getUser()).data.user : null;
  const state = viewer?.email_confirmed_at ? await supabase.rpc("followed_artists").eq("artist_id", profile.user_id).maybeSingle() : null;
  const { data: artworks, error } = await supabase.rpc("get_artist_published_artworks", { p_artist_user_id: profile.user_id });
  if (error) throw new Error("Artist works are temporarily unavailable.");
  return <div className="mx-auto max-w-6xl px-5 py-16 text-white">
    <Link href="/artists" className="text-sm text-primary">← All artists</Link>
    <header className="mt-10 border-b border-white/15 pb-10">
      <p className="text-xs uppercase tracking-[0.2em] text-primary">Artfolio artist</p>
      <h1 className="mt-4 font-serif text-5xl [overflow-wrap:anywhere]">{profile.display_name}</h1>
      {followingEnabled() && viewer?.id !== profile.user_id && <div className="mt-6 flex flex-wrap items-center gap-5">
        {!viewer?.email_confirmed_at ? <Link className="border border-primary px-5 py-3" href={"/profile?next=artist&slug=" + encodeURIComponent(slug)}>Sign in to follow</Link>
          : state?.error ? <p role="status">Following unavailable. Refresh to retry.</p>
          : <FollowButton key={profile.user_id} artist={profile.user_id} initial={!!state?.data} name={profile.display_name} />}
        <Link className="text-sm text-muted underline underline-offset-4" href="/feed">Following feed</Link>
      </div>}
      {profile.bio && <p className="mt-6 max-w-3xl whitespace-pre-wrap text-lg leading-relaxed text-white/70">{profile.bio}</p>}
      <div className="mt-5 flex flex-wrap gap-5 text-sm text-white/60">
        {profile.website_url && <a href={profile.website_url} target="_blank" rel="noopener noreferrer" className="underline">Website ↗</a>}
        {profile.instagram_handle && <a href={`https://www.instagram.com/${profile.instagram_handle.replace(/^@/, "")}/`} target="_blank" rel="noopener noreferrer" className="underline">Instagram ↗</a>}
      </div>
    </header>
    <section className="mt-10"><h2 className="font-serif text-3xl">Published work</h2>
      {artworks?.length ? <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{(artworks as Artwork[]).map(artwork => <article key={artwork.id} className="overflow-hidden border border-white/10">
        <Link href={`/artwork/${encodeURIComponent(artwork.id)}`} className="block">
          <div className="relative aspect-[4/3] bg-white/5"><Image src={artwork.image_url} alt={artwork.title} fill sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw" className="object-contain" /></div>
          <div className="p-4"><h3 className="font-serif text-xl">{artwork.title}</h3><p className="mt-2 text-xs text-white/50">{[artwork.medium, artwork.category].filter(Boolean).join(" · ")}</p></div>
        </Link>
      </article>)}</div> : <p className="mt-5 text-white/55">This artist has not published any artwork yet.</p>}
    </section>
    {artistModerationEnabled() && <ArtistProfileReportButton slug={profile.slug} />}
  </div>;
}
