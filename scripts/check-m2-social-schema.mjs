import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const env = parseEnv(readFileSync(new URL("../.env.m2.local", import.meta.url), "utf8"));
const url = "https://lusshzmyivdwnailwalv.supabase.co";
if (env.NEXT_PUBLIC_SUPABASE_URL !== url) throw Error("Unexpected test project");
import { createClient } from "@supabase/supabase-js";
const db = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, {auth:{persistSession:false,autoRefreshToken:false}});
for (const [table, columns] of Object.entries({
  member_profiles: ["sticker"], commissions: ["customer_user_id"],
  studio_messages: ["seen_at"], artist_follows: ["member_id"],
  artworks: ["feed_published_at"], member_marks: ["kind"], artwork_comments: ["status"]
})) {
  const { error } = await db.from(table).select(columns.join(",")).limit(0);
  console.log(table, error ? "unavailable " + (error.code || "transport") : "ready");
  if (error) process.exitCode = 1;
}
for (const rpc of ["following_feed","followed_artists","my_collection","my_artwork_marks","read_artwork_comments"]) {
  const args = rpc === "my_artwork_marks" ? {p_id:"schema-probe"} : rpc === "read_artwork_comments" ? {p_artwork:"schema-probe"} : {};
  const {error} = await db.rpc(rpc,args,{get:true});
  const present = !error;
  console.log(rpc, present ? "ready" : "unavailable " + (error.code || "transport"));
  if (!present) process.exitCode = 1;
}
