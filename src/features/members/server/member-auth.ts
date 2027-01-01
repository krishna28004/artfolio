import "server-only";
import { createClient } from "@/utils/supabase/server";

export async function getVerifiedMember() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.email_confirmed_at) return null;
  return { supabase, user };
}

