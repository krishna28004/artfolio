import { MetadataRoute } from "next";
import { getArtworkCatalog } from "@/features/artwork/services/artwork-service";
import { artistProfilesEnabled } from "@/features/members/server/gates";

// Artwork publication changes independently of deployments. Generate routes at
// request time so a temporary catalog outage cannot fail the production build.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://artfolio.luxury";

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}`,
      changeFrequency: "weekly",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/artworks`,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/exhibition`,
      changeFrequency: "monthly",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/exhibition/accessible`,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/commission`,
      changeFrequency: "monthly",
      priority: 0.8,
    },
  ];

  if (artistProfilesEnabled()) staticRoutes.push({ url: `${baseUrl}/artists`, changeFrequency: "weekly", priority: 0.8 });
  const catalog = await getArtworkCatalog();
  if (catalog.status === "unavailable") throw new Error("Catalog temporarily unavailable");
  const artworkRoutes: MetadataRoute.Sitemap = catalog.artworks.map((art) => ({
    url: `${baseUrl}/artwork/${encodeURIComponent(art.id)}`,
    lastModified: art.updatedAt,
    changeFrequency: "monthly",
    priority: 0.85,
  }));

  return [...staticRoutes, ...artworkRoutes];
}
