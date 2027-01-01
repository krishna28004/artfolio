import { NextRequest, NextResponse } from "next/server";
import { getArtworkCatalog } from "@/features/artwork/services/artwork-service";
import { getExhibitionCatalog } from "@/features/artwork/services/exhibition-catalog";

export const dynamic = "force-dynamic";
const unavailable = () => NextResponse.json(
  { success: false, code: "CATALOG_UNAVAILABLE", message: "The artwork collection is temporarily unavailable." },
  { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } },
);

export async function GET(req: NextRequest) {
  const catalog = req.nextUrl.searchParams.get("exhibition") === "1" ? await getExhibitionCatalog() : await getArtworkCatalog();
  if (!catalog || catalog.status === "unavailable") return unavailable();
  return NextResponse.json({ success: true, count: catalog.artworks.length, data: catalog.artworks, schema: catalog.schema,
    exhibitionPublished: "exhibitionPublished" in catalog ? catalog.exhibitionPublished : true });
}
