"use client";
import { useEffect, useState } from "react";
import { Section } from "@/components/layout/Section";
import { CatalogUnavailable } from "@/components/gallery/CatalogUnavailable";
import { ArtCard } from "@/components/gallery/ArtCard";
import { Artwork } from "@/features/artwork/data/artworks";
import { useFavorites } from "@/features/favorites/hooks/use-favorites";
import Link from "next/link";

export default function SavedPage() {
    const { favorites, ready, temporary } = useFavorites();
    const hasSaved = favorites.length > 0;
    const [allArtworks, setAllArtworks] = useState<Artwork[]>([]);
    const [loading, setLoading] = useState(true);
    const [catalogError, setCatalogError] = useState(false);

    useEffect(() => {
        if (!hasSaved) return;
        const controller = new AbortController();
        fetch("/api/artworks", { signal: controller.signal })
            .then(async (res) => { const data = await res.json(); if (!res.ok || !data.success || !Array.isArray(data.data)) throw new Error("Catalog unavailable"); return data; })
            .then((data) => {
                if (!controller.signal.aborted && data.success && Array.isArray(data.data)) {
                    setCatalogError(false);
                    setAllArtworks(data.data);
                }
            })
            .catch(() => { if (!controller.signal.aborted) setCatalogError(true); })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });

        return () => {
            controller.abort();
        };
    }, [hasSaved]);

    const savedArtworks = allArtworks.filter((artwork) => favorites.includes(artwork.id));

    return (
        <div className="flex-1 flex flex-col bg-background">
            <Section className="py-24">
                <header className="mb-10 border-b border-white/15 pb-8 md:mb-14 animate-reveal">
                    <p className="mb-4 text-xs uppercase tracking-[0.18em] text-primary">Saved works</p>
                    <h1 className="font-serif text-4xl md:text-6xl text-text mb-4">Your collection</h1>
                    <p role="status" className="text-muted text-base max-w-md">
                        {ready && (temporary ? "Changes are kept only in this tab until you reload." : "Your selections are saved in this browser.")}
                    </p>
                </header>

                {!ready || (hasSaved && loading) ? (
                    <div className="py-32 flex flex-col items-center justify-center text-center">
                        <div className="w-8 h-8 border border-primary/30 border-t-primary rounded-full animate-spin mb-4" />
                        <p className="font-sans text-[11px] tracking-[0.2em] uppercase text-muted">Loading saved works…</p>
                    </div>
                ) : hasSaved && catalogError ? <CatalogUnavailable href="/saved" /> : savedArtworks.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-16">
                        {savedArtworks.map((artwork, index) => (
                            <ArtCard key={artwork.id} artwork={artwork} index={index} priority={index === 0} />
                        ))}
                    </div>
                ) : (
                    <div className="py-10 md:py-20 flex flex-col items-center text-center animate-reveal">
                        <h2 className="font-serif text-3xl text-text">{hasSaved ? "These works are unavailable" : "Nothing saved yet"}</h2>
                        <p className="mt-3 mb-8 max-w-sm text-muted leading-relaxed">
                            {hasSaved ? "Your selections are still here. The works may be private or no longer on display." : "Select the heart on an artwork to return to it here."}
                        </p>
                        <Link
                            href="/artworks"
                            className="px-10 py-4 border border-outline-variant/30 text-text uppercase text-[11px] tracking-[0.2em] hover:bg-surface-highest/20 transition-all duration-500"
                        >
                            Browse artworks →
                        </Link>
                    </div>
                )}
            </Section>
        </div>
    );
}
