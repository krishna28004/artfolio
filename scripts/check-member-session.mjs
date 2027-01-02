// Integration smoke test. Only the disposable M2 account is removed.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import assert from "node:assert/strict";
const env = parseEnv(readFileSync(".env.m2.local", "utf8"));
const url = "https://lusshzmyivdwnailwalv.supabase.co";
assert.equal(env.NEXT_PUBLIC_SUPABASE_URL,url);
const admin = createClient(url,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}}).auth.admin;
const email = "member-check-"+crypto.randomUUID()+"@example.com";
const jar = new Map();
const browser = () => createServerClient(url,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{
  getAll:()=>Array.from(jar,([name,value])=>({name,value})),
  setAll:items=>items.forEach(({name,value})=>value?jar.set(name,value):jar.delete(name))
}});
const origin = "http://localhost:3000";
const profile = async (body,route="profile") => fetch(origin+"/api/member/"+route,{
  redirect:"error", method:body?"PATCH":"GET", body:JSON.stringify(body),
  headers:{origin,"Content-Type":"application/json",cookie:Array.from(jar,([k,v])=>k+"="+v).join("; ")}
});
assert.equal((await profile()).status,401);
const {data,error} = await admin.generateLink({type:"magiclink",email});
if(error) throw Error(error.code || "Link generation failed");
assert.ok(data.user?.id && data.user.email===email);
try {
  const {data:login,error:failure}=await browser().auth.verifyOtp({type:"email",email,token:data.properties.email_otp});
  if(failure) throw Error(failure.code || "OTP failed");
  assert.ok(login.user?.email_confirmed_at && login.user.id===data.user.id);
  console.log("OTP verified",data.properties.email_otp.length,"digits");
  assert.equal((await profile()).status,200);
  for (const route of ["commissions","messages","activity"]) {
    const result = await profile(undefined,route);
    console.log(route,result.status);
    assert.equal(result.status,200);
    if (route === "commissions") assert.equal((await result.json()).commissions.length,0);
  }
  const edit={display_name:"Gallery Visitor",sticker:"flower"};
  assert.equal((await profile(edit)).status,200);
  assert.ok(!(await browser().auth.refreshSession()).error);
  assert.deepEqual((await (await profile()).json()).profile,edit);
  assert.ok(!(await browser().auth.signOut({scope:"local"})).error);
  assert.equal((await profile()).status,401);
  console.log("Profile created, updated, restored after session refresh and inaccessible after logout.");
} finally {
  if((await admin.deleteUser(data.user.id)).error) throw Error("Test cleanup failed");
  console.log("Disposable account removed.");
}
