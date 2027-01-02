import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";

const env = parseEnv(readFileSync(new URL("../.env.m2.local",import.meta.url),"utf8"));
const target = "https://lusshzmyivdwnailwalv.supabase.co";
if (env.NEXT_PUBLIC_SUPABASE_URL !== target) throw Error("Unexpected test project");
const db = createClient(target,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
for (const [table,column] of Object.entries({
  member_profiles:"sticker", artist_profiles:"moderation_hidden", commissions:"customer_user_id",
  studio_messages:"seen_at", artist_follows:"artist_id", member_marks:"kind", artwork_comments:"status"
})) {
  const {error,status} = await db.from(table).select(column,{head:true}).limit(0);
  console.log(table,status,error ? "unavailable" : "ready");
  if (error) process.exitCode=1;
  if (!status || status===401 || status===403) break;
}
