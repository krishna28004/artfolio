import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { artistDraftsEnabled, artistMediaEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { readBoundedJson } from "@/features/members/server/request-json";
import { isSameOriginRequest } from "@/shared/utils/request-origin";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";

const fields = "id,title,description,artist,medium,dimensions,category,publication_status,updated_at";
const pageSize = 50;
const artworkId = z.string().min(1).max(200);
const details = z.strictObject({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(4000).nullable().optional(),
  medium: z.string().trim().max(120).nullable().optional(),
  dimensions: z.string().trim().max(120).nullable().optional(),
  category: z.string().trim().max(120).nullable().optional(),
});
const updateDetails = details.partial().extend({ id: artworkId, revision: z.iso.datetime({ offset: true }) });
const privateHeaders = { "Cache-Control": "private, no-store" };
const fail = (status: number, message: string) => NextResponse.json({ success: false, message }, { status, headers: privateHeaders });

async function getActiveArtist() {
  const member = await getVerifiedMember();
  if (!member) return { response: fail(401, "Sign in with a confirmed account.") };
  const { data, error } = await member.supabase.from("artist_access").select("status")
    .eq("user_id", member.user.id).maybeSingle();
  if (error) return { response: fail(503, "Artist access is unavailable.") };
  if (data?.status !== "active") return { response: fail(403, "Active artist access is required.") };
  return { supabase: member.supabase, userId: member.user.id };
}

export async function GET(request: NextRequest) {
  if (!artistDraftsEnabled()) return fail(503, "Artist Studio drafts are not open yet.");
  const cursor = artworkId.nullable().safeParse(request.nextUrl.searchParams.get("after"));
  if (!cursor.success) return fail(400, "Invalid draft page.");
  try {
    const artist = await getActiveArtist();
    if (artist.response) return artist.response;
    let query = artist.supabase.from("artworks").select(fields).eq("publication_status", "draft")
      .order("id").limit(pageSize + 1);
    if (cursor.data !== null) query = query.gt("id", cursor.data);
    const { data, error } = await query;
    if (error) return fail(503, "Drafts are unavailable.");
    const artworks = data.slice(0, pageSize);
    const nextAfter = data.length > pageSize ? artworks[pageSize - 1].id : null;
    const ids = artworks.map(artwork => artwork.id);
    const { data: media, error: mediaError } = ids.length && artistMediaEnabled() ? await getSupabaseAdmin().from("artist_artwork_media")
      .select("artwork_id,private_path").eq("owner_user_id", artist.userId).in("artwork_id", ids)
      : { data: [], error: null };
    if (mediaError) return fail(503, "Draft images could not be checked. Please retry.");
    const paths = new Map<string, string>((media || []).map(item => [item.artwork_id, item.private_path]));
    const previews = new Map<string, string>();
    if (paths.size) {
      const signed = await getSupabaseAdmin().storage.from("artist-artwork-private")
        .createSignedUrls([...paths.values()], 3600);
      if (signed.error) return fail(503, "Draft previews could not be loaded. Please retry.");
      for (const item of signed.data) {
        if (item.path && item.signedUrl && !item.error) previews.set(item.path, item.signedUrl);
      }
    }
    const withPreviews = artworks.map(artwork => {
      const path = paths.get(artwork.id);
      const previewUrl = path ? previews.get(path) : null;
      return { ...artwork, previewUrl: previewUrl ?? null, previewUnavailable: Boolean(path && !previewUrl) };
    });
    return NextResponse.json({ success: true, artworks: withPreviews, nextAfter }, { headers: privateHeaders });
  } catch { return fail(503, "Drafts are unavailable."); }
}

async function saveDraft(request: NextRequest, edit: boolean) {
  if (!artistDraftsEnabled()) return fail(503, "Artist Studio drafts are not open yet.");
  if (!isSameOriginRequest(request)) return fail(403, "Invalid request origin.");
  try {
    const artist = await getActiveArtist();
    if (artist.response) return artist.response;
    const body = await readBoundedJson(request, 32_000);
    if (!body.ok) return fail(body.status, "Provide valid JSON draft details.");

    if (edit) {
      const parsed = updateDetails.safeParse(body.value);
      if (!parsed.success) return fail(400, "Check your draft details.");
      const { id, revision, ...values } = parsed.data;
      if (Object.keys(values).length === 0) return fail(400, "Provide a draft field to update.");
      const { data, error } = await artist.supabase.from("artworks").update(values)
        .eq("id", id).eq("publication_status", "draft").eq("updated_at", revision).select(fields).maybeSingle();
      if (error) return fail(error.code === "42501" ? 403 : 503, "Draft could not be updated.");
      if (!data) return fail(409, "This draft changed. Copy your edits before refreshing to see the latest version.");
      return NextResponse.json({ success: true, artwork: data }, { headers: privateHeaders });
    }

    const parsed = details.safeParse(body.value);
    if (!parsed.success) return fail(400, "Check your draft details.");
    // PostgreSQL supplies the ID, owner and other system fields for artist drafts.
    const { data, error } = await artist.supabase.rpc("create_artist_artwork_draft", {
      p_title: parsed.data.title,
      p_description: parsed.data.description ?? null,
      p_medium: parsed.data.medium ?? null,
      p_dimensions: parsed.data.dimensions ?? null,
      p_category: parsed.data.category ?? null,
    }).single();
    if (error) return fail(error.code === "42501" ? 403 : 503, "Draft could not be created.");
    return NextResponse.json({ success: true, artwork: data }, { status: 201, headers: privateHeaders });
  } catch { return fail(503, "Draft could not be saved."); }
}

export const POST = (request: NextRequest) => saveDraft(request, false);
export const PATCH = (request: NextRequest) => saveDraft(request, true);
