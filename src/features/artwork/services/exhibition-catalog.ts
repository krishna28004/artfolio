import { getArtworkCatalog } from "@/features/artwork/services/artwork-service";
import { getMuseumSlot } from "@/features/artwork/data/museum-slots";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";

import { isValid3DPosition } from "@/features/artwork/utils/exhibition-validation";

export async function getExhibitionCatalog() {
  const catalog = await getArtworkCatalog();
  if (catalog.status === "unavailable") return null;
  const placed = catalog.artworks.filter(art => !!getMuseumSlot(art.wallIdentifier) || (catalog.schema === "legacy_public" && isValid3DPosition(art.position3D)));
  let published = placed.length > 0;
  if (catalog.schema === "publication" && !(process.env.NODE_ENV === "development" && !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    try {
      const { data, error } = await getSupabaseAdmin().from("exhibition_settings")
        .select("is_published").eq("id", "main").maybeSingle();
      if (error || !data) {
        console.error("[EXHIBITION_STATE_ERROR]", { code: error?.code || "SETTING_MISSING" });
        return null;
      }
      published = data.is_published;
    } catch {
      console.error("[EXHIBITION_STATE_ERROR]", { code: "CONFIGURATION_UNAVAILABLE" });
      return null;
    }
  }
  return { ...catalog, artworks: published ? placed : [], exhibitionPublished: published };
}
