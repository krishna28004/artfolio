import "server-only";
import type { NextRequest } from "next/server";
import { verifyAdminAuth } from "@/features/admin/utils/auth";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";

/** Admission decisions require a human owner session and a provisioned immutable grant. */
export async function getAdmissionAdmin(request: NextRequest): Promise<string | null> {
  const owner = await verifyAdminAuth(request);
  if (!owner.authorized || owner.source !== "session" || !owner.userId) return null;
  const { data, error } = await getSupabaseAdmin().from("platform_admin_grants")
    .select("user_id").eq("user_id", owner.userId).eq("role", "super_admin")
    .eq("active", true).maybeSingle();
  return !error && data?.user_id === owner.userId ? owner.userId : null;
}

