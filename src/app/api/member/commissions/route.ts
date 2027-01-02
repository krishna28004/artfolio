import { NextResponse } from "next/server";
import { membersEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";

export async function GET() {
  const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  if (!membersEnabled()) return reply({ message: "Member access is closed." }, 503);
  try {
    const member = await getVerifiedMember();
    if (!member) return reply({ message: "Sign in first." }, 401);
    const { data, error } = await getSupabaseAdmin().from("commissions")
      .select("id,request_reference,status,created_at").eq("customer_user_id", member.user.id)
      .order("created_at", { ascending: false }).limit(100);
    return error ? reply({ message: "Requests unavailable." }, 503) : reply({ commissions: data || [] });
  } catch { return reply({ message: "Requests unavailable." }, 503); }
}
