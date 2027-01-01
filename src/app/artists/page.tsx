import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { followingEnabled, artistProfilesEnabled } from "@/features/members/server/gates";
import { createClient } from "@/utils/supabase/server";

export const metadata: Metadata = {
  title: "Artists | Artfolio",
  description: "Meet the artists who share their work on Artfolio.",
};

const pageSize = 24;
const href = (q: string, page: number) => {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  return params.size ? "/artists?" + params : "/artists";
};

export default async function Artists({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
}) {
  if (!artistProfilesEnabled()) notFound();
  const params = await searchParams;
  const q = typeof params.q === "string" ? Array.from(params.q.trim()).slice(0, 80).join("") : "";
  const page = typeof params.page === "string" && /^[1-9]\d{0,4}$/.test(params.page) ? Number(params.page) : 1;
  const start = (page - 1) * pageSize;
  const supabase = await createClient();
  let query = supabase.from("artist_profiles").select("display_name,slug,bio").eq("is_public", true);
  if (q) query = query.ilike("display_name", "%" + q.replace(/[\\%_]/g, "\\$&") + "%");
  const { data, error } = await query.order("display_name").order("slug").range(start, start + pageSize);
  if (error || !data) throw new Error("The artist directory is temporarily unavailable.");

  return <div className="mx-auto min-h-[70vh] w-full max-w-5xl px-6 py-14 sm:py-24">
    <div className="flex items-center justify-between gap-4"><Link href="/artworks" className="text-xs uppercase tracking-[0.2em] text-primary">← The collection</Link>{followingEnabled() && <Link href="/feed" className="text-sm text-primary">Following feed →</Link>}</div>
    <header className="mb-12 mt-8 flex flex-wrap items-end justify-between gap-8">
      <h1 className="font-serif text-5xl text-text sm:text-7xl">Artists</h1>
      <form action="/artists" method="get" role="search" className="flex w-full max-w-sm items-center border-b border-white/25 focus-within:border-primary">
        <input key={q} name="q" type="search" maxLength={80} defaultValue={q} aria-label="Artist name"
          className="min-w-0 flex-1 bg-transparent py-4 text-text outline-none placeholder:text-muted" placeholder="Artist name" />
        <button className="min-h-11 px-2 text-sm text-primary">Search</button>
      </form>
    </header>
    {q && <Link href="/artists" className="mb-6 inline-block text-sm text-primary underline underline-offset-4">Clear search</Link>}
    {data.length ? <ul className="divide-y divide-white/15 border-y border-white/15">
      {data.slice(0, pageSize).map(artist => <li key={artist.slug}>
        <Link href={"/artists/" + encodeURIComponent(artist.slug)} prefetch={false}
          className="group grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 py-8 focus-visible:outline-primary sm:grid-cols-[2fr_3fr_auto]">
          <span className="break-words font-serif text-3xl text-text transition-colors group-hover:text-primary [overflow-wrap:anywhere]">{artist.display_name}</span>
          <span className="col-start-1 row-start-2 line-clamp-2 text-sm leading-6 text-muted [overflow-wrap:anywhere] sm:col-start-2 sm:row-start-1">{artist.bio}</span>
          <span aria-hidden className="col-start-2 row-start-1 text-2xl text-primary sm:col-start-3">→</span>
        </Link>
      </li>)}
    </ul> : <p role="status" className="border-t border-white/15 py-12 font-serif text-2xl text-text">
      {page > 1 ? "There are no more artists on this page." : q ? "No artist matched that name." : "The first public profiles will appear here."}
    </p>}
    {(page > 1 || data.length > pageSize) && <nav aria-label="Artist pages" className="mt-8 flex items-center justify-between text-sm text-primary">
      {page > 1 && <Link className="py-3" href={href(q, page - 1)}>← Previous</Link>}
      <span className="text-muted">Page {page}</span>
      {data.length > pageSize && <Link className="py-3" href={href(q, page + 1)}>Next →</Link>}
    </nav>}
  </div>;
}
