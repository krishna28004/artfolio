import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { membersEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { isSameOriginRequest } from "@/shared/utils/request-origin";
import { readBoundedJson } from "@/features/members/server/request-json";

const schema = z.object({
  display_name: z.string().trim().min(2).max(80),
  sticker: z.enum(["palette", "pencil", "sun", "flower", "frame"]),
});
const reply = (data: unknown, status = 200) => NextResponse.json(data, {
  status, headers: { "Cache-Control": "private, no-store" },
});

async function profile() {
  const member = await getVerifiedMember();
  if (!member) return null;
  const { data: existing, error } = await member.supabase.from("member_profiles")
    .select("display_name,sticker").eq("user_id", member.user.id).maybeSingle();
  if (error) throw error;
  if (!existing) throw new Error("Profile provisioning pending");
  return { member, data: existing };
}

export async function GET() {
  if (!membersEnabled()) return reply({ message: "Profiles are not open yet." }, 503);
  try {
    const result = await profile();
    return result ? reply({ profile: result.data, email: result.member.user.email })
      : reply({ message: "Sign in with a confirmed account." }, 401);
  } catch { return reply({ message: "Profile temporarily unavailable." }, 503); }
}

export async function PATCH(request: NextRequest) {
  if (!membersEnabled()) return reply({ message: "Profiles are not open yet." }, 503);
  if (!isSameOriginRequest(request)) return reply({ message: "Invalid origin." }, 403);
  const body = await readBoundedJson(request, 1024);
  if (!body.ok) return reply({ message: "Invalid request." }, body.status);
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return reply({ message: "Check your name and sticker." }, 400);
  try {
    const result = await profile();
    if (!result) return reply({ message: "Sign in with a confirmed account." }, 401);
    const { error } = await result.member.supabase.from("member_profiles")
      .update(parsed.data).eq("user_id", result.member.user.id);
    return error ? reply({ message: "Could not save profile." }, 503) : reply({ success: true });
  } catch { return reply({ message: "Could not save profile." }, 503); }
}
