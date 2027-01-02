import { NextRequest, NextResponse } from "next/server";
import { getAdmissionAdmin } from "@/features/members/server/admin-admission";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { membersEnabled } from "@/features/members/server/gates";

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!membersEnabled()) return NextResponse.json({ success: false }, { status: 503, headers });
  try {
    if (!await getAdmissionAdmin(request)) return NextResponse.json({ success: false }, { status: 403, headers });
    const { data, error } = await getSupabaseAdmin().from("artist_access")
      .select("user_id,status,granted_at,updated_at,status_reason")
      .order("granted_at", { ascending: false }).limit(100);
    if (error) return NextResponse.json({ success: false }, { status: 503, headers });
    return NextResponse.json({ success: true, artists: data || [] }, { headers });
  } catch { return NextResponse.json({ success: false }, { status: 503, headers }); }
}
