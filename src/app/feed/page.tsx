import type { Database } from "@/types/supabase";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { followingEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { FollowButton } from "@/features/members/components/FollowButton";

export const metadata = { title: "Following | Artfolio", robots: { index: false } };
const cursor = z.object({ before: z.iso.datetime({ offset: true }), id: z.string().min(1).max(256) });
const pageSize = 12;

export default async function Feed({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!followingEnabled()) notFound();
  const member = await getVerifiedMember();
  if (!member) redirect("/profile?next=feed");
  const params = await searchParams;
  const after = cursor.safeParse(params);
  const managing = params.view === "artists";
  const page = typeof params.page === "string" && /^[1-9]\d{0,4}$/.test(params.page) ? Number(params.page) : 1;
  const start = (page - 1) * pageSize;
  const result = managing ? null : await member.supabase.rpc("following_feed", after.success ?
    { p_before: after.data.before, p_id: after.data.id } : {});
  const artists = managing ? await member.supabase.rpc("followed_artists")
    .order("followed_at", { ascending: false }).order("artist_id").range(start, start + pageSize) : null;
  const works: Database["public"]["Functions"]["following_feed"]["Returns"] = result?.data || [];
  const rows: Database["public"]["Functions"]["followed_artists"]["Returns"] = artists?.data || [];
  const last = works[pageSize - 1];
  return <div className="mx-auto w-full max-w-6xl px-5 pb-28 pt-12 text-text md:px-10 md:pt-20">
    <header className="border-b border-white/20 pb-6">
      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <Link href="/profile" className="py-3 hover:text-primary">← My profile</Link>
        <Link href="/artists" className="py-3 text-[#e2bf84]">Discover artists ↗</Link>
      </div>
      <h1 className="my-5 font-serif text-5xl tracking-tight md:text-7xl">Following</h1>
      <p className="text-sm leading-6 text-muted">New work from the artists you follow, most recent first.</p>
      <nav aria-label="Following" className="mt-7 flex gap-7 text-sm">
        <Link aria-current={!managing ? "page" : undefined} className="border-b border-transparent pb-2 text-muted aria-[current=page]:border-[#e2bf84] aria-[current=page]:text-primary" href="/feed">Latest work</Link>
        <Link aria-current={managing ? "page" : undefined} className="border-b border-transparent pb-2 text-muted aria-[current=page]:border-[#e2bf84] aria-[current=page]:text-primary" href="/feed?view=artists">Artists you follow</Link>
      </nav>
    </header>
    {result?.error || artists?.error ? <p role="alert" className="py-12">Your feed is temporarily unavailable. Refresh to retry.</p>
      : managing && rows.length ? <section aria-label="Followed artists">
        {rows.slice(0, pageSize).map(a => <div key={a.artist_id} className="flex flex-wrap items-center justify-between gap-5 border-b border-white/10 py-6">
          {a.slug ? <Link href={"/artists/" + a.slug} className="font-serif text-2xl [overflow-wrap:anywhere]">{a.display_name} ↗</Link> : <span>Unavailable artist</span>}
          <FollowButton artist={a.artist_id} name={a.display_name || "unavailable artist"} initial />
        </div>)}
        <div className="flex justify-between py-6">
          {page > 1 && <Link href={"/feed?view=artists&page=" + (page-1)}>← Previous</Link>}
          {rows.length > pageSize && <Link href={"/feed?view=artists&page=" + (page+1)}>Next →</Link>}
        </div>
      </section> : works.length ? <>
        <div className="mt-10 grid gap-x-9 gap-y-14 md:grid-cols-2 lg:grid-cols-3">
          {works.slice(0, pageSize).map((work, i) => <article key={work.id} className="min-w-0">
            <Link href={"/artwork/" + encodeURIComponent(work.id)} className="group block">
              <div className="relative aspect-[4/5] overflow-hidden border border-white/10 bg-[#151411]">
                <Image fill priority={i === 0} src={work.image_url} alt={work.title} sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 340px"
                  className="object-contain p-4 motion-safe:transition-transform motion-safe:duration-700 motion-safe:group-hover:scale-[1.025]"/>
              </div>
              <h2 className="mt-5 font-serif text-2xl [overflow-wrap:anywhere]">{work.title}</h2>
            </Link>
            <Link href={"/artists/" + work.slug} className="mt-2 inline-block text-sm text-[#e2bf84] [overflow-wrap:anywhere]">{work.display_name} ↗</Link>
            <p className="mt-2 text-xs text-muted [overflow-wrap:anywhere]">{work.medium && work.medium + " · "}<time dateTime={work.published_at}>{new Date(work.published_at).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" })}</time></p>
          </article>)}
        </div>
        {works.length > pageSize && <Link className="mt-12 inline-block border-b border-primary py-3" href={"/feed?" + new URLSearchParams({ before: last.published_at, id: last.id })}>Older work →</Link>}
      </> : <section className="max-w-lg py-16">
        <h2 className="font-serif text-3xl">{after.success || page > 1 ? "You’ve reached the end." : managing ? "Find an artist to follow" : "No published work here yet"}</h2>
        <p className="my-5 leading-7 text-muted">Follow an artist from their profile to see their published collection here, newest first.</p>
        <Link className="inline-block border border-[#cbb68f] px-6 py-3" href={page > 1 ? "/feed?view=artists" : "/artists"}>{page > 1 ? "Back to artists" : "Explore artists"}</Link>
      </section>}
  </div>;
}
