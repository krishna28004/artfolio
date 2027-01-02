import type { Metadata } from "next";
import Link from "next/link";
import { Section } from "@/components/layout/Section";
import { CollectionBrowser } from "@/components/gallery/CollectionBrowser";
import { CatalogUnavailable } from "@/components/gallery/CatalogUnavailable";
import { getArtworkCatalog } from "@/features/artwork/services/artwork-service";
import { artistProfilesEnabled } from "@/features/members/server/gates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "All Artworks | ARTfolio",
  description: "Explore original artwork by title, artist or medium.",
};

export default async function ArtworksPage() {
  const catalog = await getArtworkCatalog();

  return (
    <div className="flex-1 bg-background">
      <Section className="min-h-[70vh] pt-12 md:pt-20">
        <header className="mb-14 md:mb-20">
          <p className="mb-5 flex items-center gap-3 font-sans text-[10px] uppercase tracking-[0.3em] text-primary">
            <span className="h-px w-8 bg-primary/60" aria-hidden="true" />
            The collection
          </p>
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="font-serif text-[42px] leading-tight text-text md:text-[64px]">All Artworks</h1>
              <p className="mt-4 max-w-xl font-sans text-sm leading-7 text-muted">
                Explore the collection by title, artist or medium.
              </p>
              {artistProfilesEnabled() && <Link href="/artists" className="mt-3 inline-block py-2 text-sm text-primary underline underline-offset-4">Browse artists →</Link>}
            </div>
            {catalog.status !== "unavailable" && (
              <p className="font-sans text-[10px] uppercase tracking-[0.22em] text-muted/70">
                {catalog.artworks.length} {catalog.artworks.length === 1 ? "artwork" : "artworks"}
              </p>
            )}
          </div>
        </header>

        {catalog.status === "unavailable" ? (
          <CatalogUnavailable href="/artworks" />
        ) : catalog.status === "empty" ? (
          <div className="border-y border-white/10 py-20 text-center">
            <h2 className="font-serif text-2xl text-text">The collection is being prepared</h2>
            <p className="mx-auto mt-4 max-w-md text-sm leading-7 text-muted">New works will appear here as they are released.</p>
            <Link href="/" className="mt-8 inline-flex min-h-11 items-center border-b border-primary px-2 text-xs uppercase tracking-widest text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
              Return to the studio
            </Link>
          </div>
        ) : (
          <CollectionBrowser artworks={catalog.artworks} />
        )}
      </Section>
    </div>
  );
}
