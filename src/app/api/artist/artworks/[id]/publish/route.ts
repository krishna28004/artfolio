import { randomUUID } from "node:crypto";
import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { artistPublishingEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { isSameOriginRequest } from "@/shared/utils/request-origin";

const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number, message: string) => NextResponse.json({ success: false, message }, { status, headers });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!artistPublishingEnabled()) return fail(503, "Artist publishing is not open yet.");
  if (!isSameOriginRequest(request)) return fail(403, "Invalid request origin.");
  try {
    const member = await getVerifiedMember();
    if (!member) return fail(401, "Sign in with a confirmed account.");
    const { id } = await params;
    const revision = z.iso.datetime({ offset: true }).safeParse(request.headers.get("x-draft-revision"));
    if (!revision.success) return fail(400, "Refresh your draft before publishing.");
    if (!/^artist-[0-9a-f-]{36}$/i.test(id)) return fail(400, "Invalid artwork draft.");
    const { data: access, error: accessError } = await member.supabase.from("artist_access").select("status")
      .eq("user_id", member.user.id).maybeSingle();
    if (accessError) return fail(503, "Artist access is unavailable.");
    if (access?.status !== "active") return fail(403, "Active artist access is required.");
    const admin = getSupabaseAdmin();
    const { data: profile, error: profileError } = await admin.from("artist_profiles").select("is_public")
      .eq("user_id", member.user.id).maybeSingle();
    if (profileError) return fail(503, "Artist profile could not be checked.");
    if (!profile?.is_public) return fail(409, "Publish your artist profile before publishing artwork.");
    const { data: artwork, error: artworkError } = await admin.from("artworks")
      .select("id,title,publication_status,owner_user_id")
      .eq("id", id).eq("owner_user_id", member.user.id).eq("updated_at", revision.data).maybeSingle();
    if (artworkError) return fail(503, "Artwork could not be checked.");
    if (!artwork || artwork.publication_status !== "draft") return fail(409, "This draft changed. Refresh and review the latest version before publishing.");
    const { data: media, error: mediaError } = await admin.from("artist_artwork_media")
      .select("private_path,public_path").eq("artwork_id", id).eq("owner_user_id", member.user.id).maybeSingle();
    if (mediaError) return fail(503, "Artwork image could not be checked.");
    if (!media?.private_path) return fail(409, "Upload an artwork image before publishing.");
    const { data: image, error: downloadError } = await admin.storage.from("artist-artwork-private").download(media.private_path);
    if (downloadError || !image) return fail(503, "Private artwork image is unavailable.");

    const publicPath = `artists/${member.user.id}/${id}/${randomUUID()}.webp`;
    const { error: uploadError } = await admin.storage.from("artist-artwork-public").upload(publicPath, image, {
      contentType: "image/webp", cacheControl: "3600", upsert: false,
    });
    if (uploadError) return fail(503, "Public artwork image could not be prepared.");
    const publicUrl = admin.storage.from("artist-artwork-public").getPublicUrl(publicPath).data.publicUrl;
    const { data: published, error: publishError } = await admin.rpc("publish_artist_draft", {
      p_user_id: member.user.id, p_artwork_id: id, p_revision: revision.data,
      p_private_path: media.private_path, p_public_path: publicPath, p_public_url: publicUrl,
    });
    if (publishError || published !== id) {
      if (publishError && ["42501", "22023", "P0002"].includes(publishError.code)) {
        await admin.storage.from("artist-artwork-public").remove([publicPath]);
        return fail(409, "Publishing stopped. Refresh and check your profile and draft before trying again.");
      }
      return fail(503, "Publication could not be confirmed. Check your profile before retrying.");
    }
    return NextResponse.json({ success: true, artwork: { id, title: artwork.title, publication_status: "published", image_url: publicUrl } }, { headers });
  } catch { return fail(503, "Artwork could not be published."); }
}
