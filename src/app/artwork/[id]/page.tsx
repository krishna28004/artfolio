import { Discussion } from "@/features/members/components/Discussion";
import { discussionsEnabled, followingEnabled } from "@/features/members/server/gates";
import { ArtworkMarks } from "@/features/members/components/ArtworkMarks";
import { Metadata } from "next";
import { Section } from "@/components/layout/Section";
import { ArtworkDisplay } from "@/components/artwork/ArtworkDisplay";
import { ArtworkInfo } from "@/components/artwork/ArtworkInfo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CatalogUnavailable } from "@/components/gallery/CatalogUnavailable";
import { getArtworkById, ArtworkCatalogError } from "@/features/artwork/services/artwork-service";
import { serializeJsonLd } from "@/shared/utils/html";
import { formatArtworkDimensions } from "@/features/artwork/utils/format-artwork";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const params = await Promise.resolve(props.params);
  let artwork;
  try { artwork = await getArtworkById(params.id); } catch (error) {
    if (!(error instanceof ArtworkCatalogError)) throw error;
    return { title: "Artwork temporarily unavailable | ARTfolio", robots: { index: false } };
  }

  if (!artwork) {
    return {
      title: "Artwork Not Found | ARTfolio",
      description: "The requested original artwork could not be found.",
    };
  }

  const dimensions = formatArtworkDimensions(artwork.dimensions);

  return {
    title: `${artwork.title} by ${artwork.artist} | ARTfolio`,
    description: artwork.description || `Artwork by ${artwork.artist}.${dimensions ? ` Dimensions: ${dimensions}.` : ""}`,
    openGraph: {
      title: `${artwork.title} | ARTfolio`,
      description: artwork.description || `Original artwork by ${artwork.artist}.`,
      images: [{ url: artwork.imageUrl, alt: artwork.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${artwork.title} | ARTfolio`,
      description: artwork.description || `Original artwork by ${artwork.artist}.`,
      images: [artwork.imageUrl],
    },
  };
}

export default async function ArtworkPage(props: PageProps) {
  const params = await Promise.resolve(props.params);
  let artwork;
  try { artwork = await getArtworkById(params.id); } catch (error) {
    if (!(error instanceof ArtworkCatalogError)) throw error;
    return <Section><CatalogUnavailable href={"/artwork/" + encodeURIComponent(params.id)} /></Section>;
  }

  if (!artwork) {
    notFound();
  }

  const dimensions = formatArtworkDimensions(artwork.dimensions);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "VisualArtwork",
    name: artwork.title,
    image: artwork.imageUrls?.length ? artwork.imageUrls : artwork.imageUrl,
    description: artwork.description || undefined,
    artMedium: artwork.medium || "Pencil on Paper",
    artform: "Drawing",
    creator: {
      "@type": "Person",
      name: artwork.artist,
    },
    dateCreated: artwork.year ? String(artwork.year) : undefined,
    offers: artwork.price && artwork.saleStatus !== "not_for_sale"
      ? {
          "@type": "Offer",
          price: (artwork.price / 100).toFixed(2),
          priceCurrency: "INR",
          availability: artwork.saleStatus === "sold" ? "https://schema.org/SoldOut" : artwork.isAvailable ? "https://schema.org/InStock" : "https://schema.org/PreOrder",
        }
      : undefined,
  };
  // JSON.stringify alone leaves HTML closing tags intact inside script elements.
  const safeJsonLd = serializeJsonLd(jsonLd);

  return (
    <div className="flex-1 flex flex-col bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd }}
      />
      <Section className="pt-8 pb-32">
        {/* Navigation Return & Action block */}
        <div className="mb-10 flex flex-col sm:flex-row justify-between sm:items-center gap-4">
          <Link
            href="/"
            className="group font-sans text-[13px] text-muted hover:text-text uppercase tracking-widest transition-colors duration-[600ms] flex items-center gap-2 w-fit"
          >
            <span className="transition-transform duration-[600ms] ease-[cubic-bezier(0.25,1,0.5,1)] group-hover:-translate-x-1">
              &larr;
            </span>
            <span>Return to Exhibition</span>
          </Link>

        </div>

        {/* The Exhibition Layout (Asymmetrical) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-y-16 lg:gap-x-20">
          {/* ARTWORK (Domination: 7 Columns) */}
          <div className="lg:col-span-7">
            <ArtworkDisplay title={artwork.title} imageUrl={artwork.imageUrl} imageUrls={artwork.imageUrls} thumbnailUrl={artwork.thumbnailUrl} />
          </div>

          {/* INFORMATION (Restraint: 5 Columns) */}
          <div className="lg:col-span-5 lg:py-12">
            <ArtworkInfo
              id={artwork.id}
              title={artwork.title}
              artist={artwork.artist}
              year={artwork.year?.toString() || ""}
              medium={artwork.medium}
              dimensions={dimensions}
              description={artwork.description}
            />
            {followingEnabled() && <ArtworkMarks key={artwork.id} id={artwork.id} />}
          </div>
        </div>
        {discussionsEnabled() && <Discussion key={artwork.id} artwork={artwork.id} />}
      </Section>
    </div>
  );
}
