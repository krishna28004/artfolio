import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { followingEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { ImportSaves } from "@/features/members/components/ArtworkMarks";
import type { Database } from "@/types/supabase";

export const metadata = { title: "Private collection | Artfolio", robots: { index: false } };
export default async function Collection({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (!followingEnabled()) notFound();
  const member = await getVerifiedMember();
  if (!member) redirect("/profile?next=collection");
  const raw = (await searchParams).page;
  const page = typeof raw === "string" && /^[1-9]\d{0,4}$/.test(raw) ? Number(raw) : 1;
  const start = (page - 1) * 18;
  const { data, error } = await member.supabase.rpc("my_collection").order("saved_at", { ascending: false }).order("id").range(start, start + 18);
  const works: Database["public"]["Functions"]["my_collection"]["Returns"] = data || [];
  return <section className="mx-auto w-full max-w-6xl px-6 py-16">
    <Link className="text-sm text-muted" href="/profile">← My profile</Link>
    <h1 className="my-7 font-serif text-4xl sm:text-6xl">Private collection</h1>
    <p className="mb-8 text-muted">Only you can see these saves. Open a piece to remove it from your account.</p>
    <ImportSaves/>
    {error ? <p role="alert">Collection unavailable. Refresh to retry.</p> : !works.length ?
      <Link href="/artworks" className="text-primary underline">Explore artwork to save →</Link> :
      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">{works.slice(0,18).map(w =>
        <Link key={w.id} href={"/artwork/" + encodeURIComponent(w.id)} className="min-w-0 [overflow-wrap:anywhere]">
          <div className="relative aspect-[4/5] bg-white/5"><Image src={w.image_url} fill alt={w.title} sizes="(max-width:640px) 100vw, (max-width:1024px) 50vw, 360px" className="object-contain p-4"/></div>
          <h2 className="mt-4 font-serif text-2xl">{w.title}</h2><p className="text-sm text-muted">{w.artist}</p>
        </Link>)}</div>}
    <nav className="mt-10 flex gap-8">{page > 1 && <Link href={"/collection?page=" + (page-1)}>← Previous</Link>}
      {works.length > 18 && <Link href={"/collection?page=" + (page+1)}>Next →</Link>}</nav>
  </section>;
}
