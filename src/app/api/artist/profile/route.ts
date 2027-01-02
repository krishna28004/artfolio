import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { artistProfilesEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { readBoundedJson } from "@/features/members/server/request-json";
import { isSameOriginRequest } from "@/shared/utils/request-origin";

const privateHeaders = { "Cache-Control": "private, no-store" };
const fail = (status: number, message: string) => NextResponse.json({ success: false, message }, { status, headers: privateHeaders });
const profileFields = "user_id,slug,display_name,bio,website_url,instagram_handle,is_public,moderation_hidden,updated_at";
const profileSchema = z.strictObject({
  revision: z.iso.datetime({ offset: true }).nullable(),
  slug: z.string().trim().min(3).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  displayName: z.string().trim().min(2).max(80),
  bio: z.string().max(2000),
  websiteUrl: z.union([z.literal(""), z.string().url().max(500).refine(value => value.startsWith("https://"))]),
  instagramHandle: z.union([z.literal(""), z.string().regex(/^@?[A-Za-z0-9._]{1,30}$/)]),
  isPublic: z.boolean(),
});

async function activeArtist() {
  const member = await getVerifiedMember();
  if (!member) return { response: fail(401, "Sign in with a confirmed account.") };
  const { data, error } = await member.supabase.from("artist_access").select("status")
    .eq("user_id", member.user.id).maybeSingle();
  if (error) return { response: fail(503, "Artist access is unavailable.") };
  if (data?.status !== "active") return { response: fail(403, "Active artist access is required.") };
  return { member };
}

export async function GET() {
  if (!artistProfilesEnabled()) return fail(503, "Artist profiles are not open yet.");
  try {
    const artist = await activeArtist();
    if (artist.response) return artist.response;
    const { data, error } = await artist.member.supabase.from("artist_profiles")
      .select(profileFields).eq("user_id", artist.member.user.id).maybeSingle();
    if (error) return fail(503, "Artist profile is unavailable.");
    const { data: memberProfile } = await artist.member.supabase.from("member_profiles")
      .select("display_name").eq("user_id", artist.member.user.id).maybeSingle();
    return NextResponse.json({ success: true, profile: data, suggestedName: memberProfile?.display_name || "" }, { headers: privateHeaders });
  } catch { return fail(503, "Artist profile is unavailable."); }
}

export async function PUT(request: NextRequest) {
  if (!artistProfilesEnabled()) return fail(503, "Artist profiles are not open yet.");
  if (!isSameOriginRequest(request)) return fail(403, "Invalid request origin.");
  try {
    const artist = await activeArtist();
    if (artist.response) return artist.response;
    const body = await readBoundedJson(request, 16_000);
    if (!body.ok) return fail(body.status, "Provide valid profile details.");
    const parsed = profileSchema.safeParse(body.value);
    if (!parsed.success) return fail(400, "Check your name, profile URL and links.");
    const value = parsed.data;
    const fields = {
      slug: value.slug,
      display_name: value.displayName,
      bio: value.bio,
      website_url: value.websiteUrl || null,
      instagram_handle: value.instagramHandle || null,
      is_public: value.isPublic,
    };
    const profiles = artist.member.supabase.from("artist_profiles");
    const mutation = value.revision === null
      ? profiles.insert({ user_id: artist.member.user.id, ...fields })
      : profiles.update(fields).eq("user_id", artist.member.user.id).eq("updated_at", value.revision);
    const { data, error } = await mutation.select(profileFields).maybeSingle();
    if (error?.code === "23505") return fail(409, "This profile or address already exists. Check the current profile or choose a different address.");
    if (error?.code === "23514" && error.message.includes("artist_profile_moderation_hold")) {
      return fail(409, "Your profile is under review. Turn off public visibility to save private changes.");
    }
    if (error) return fail(error.code === "42501" ? 403 : 503, "Profile could not be saved.");
    if (!data) return fail(409, "Your profile changed elsewhere. Copy your edits before refreshing to see the latest version.");
    return NextResponse.json({ success: true, profile: data }, { headers: privateHeaders });
  } catch { return fail(503, "Profile could not be saved."); }
}
