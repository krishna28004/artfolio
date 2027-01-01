import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { artistDraftsEnabled, artistMediaEnabled, artistProfilesEnabled, artistPublishingEnabled } from "@/features/members/server/gates";
import { ArtistStudio } from "@/features/members/components/ArtistStudio";

export const metadata: Metadata = {
  title: "Artist Studio | Artfolio",
  description: "Manage your Artfolio artwork drafts.",
};

export default async function ArtistStudioPage() {
  if (!artistProfilesEnabled()) {
    return <div className="mx-auto max-w-3xl px-5 py-16 text-white">
      <p className="text-sm uppercase tracking-[0.2em] text-primary">Artist Studio</p>
      <h1 className="mt-5 font-serif text-4xl">Studio access is opening soon</h1>
      <p className="mt-4 text-white/70">Apply to become an Artfolio artist and manage your own artwork.</p>
      <Link href="/apply" className="mt-8 inline-block border border-primary px-5 py-3 text-primary">Artist application</Link>
    </div>;
  }
  const member = await getVerifiedMember();
  if (!member) redirect("/apply");
  const { data, error } = await member.supabase.from("artist_access")
    .select("status").eq("user_id", member.user.id).maybeSingle();
  if (error) throw new Error("Studio access could not be checked.");
  if (data?.status !== "active") redirect("/apply");
  return <ArtistStudio key={member.user.id}
    draftsEnabled={artistDraftsEnabled()}
    mediaEnabled={artistMediaEnabled()}
    publishingEnabled={artistPublishingEnabled()}
  />;
}
