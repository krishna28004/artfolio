import { NextRequest, NextResponse } from "next/server";
import { getAdmissionAdmin } from "@/features/members/server/admin-admission";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { membersEnabled } from "@/features/members/server/gates";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  if (!membersEnabled()) return NextResponse.json({ success: false }, { status: 503, headers });
  try {
    if (!await getAdmissionAdmin(request)) return NextResponse.json({ success: false }, { status: 403, headers });
    const { data, error } = await getSupabaseAdmin().from("artist_applications")
      .select("id,user_id,display_name,portfolio_url,statement,submitted_at")
      .eq("status", "submitted").order("submitted_at", { ascending: true }).limit(50);
    if (error) return NextResponse.json({ success: false }, { status: 503, headers });
    return NextResponse.json({ success: true, applications: data || [] }, { headers });
  } catch { return NextResponse.json({ success: false }, { status: 503, headers }); }
}
