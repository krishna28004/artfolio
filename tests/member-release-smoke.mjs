// Run after a production build with member, artist profile and following flags enabled.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "node:net";

const listener = createServer();
await new Promise(resolve => listener.listen(0,"127.0.0.1",resolve));
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const origin = "http://127.0.0.1:" + port;
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p",String(port)], {
  windowsHide:true, stdio:"ignore", env:{...process.env, ARTFOLIO_MEMBERS_ENABLED:"true",
    ARTFOLIO_ARTIST_PROFILES_ENABLED:"true", ARTFOLIO_FOLLOWING_ENABLED:"true", ARTFOLIO_ARTIST_MODERATION_ENABLED:"true", ARTFOLIO_COMMENTS_ENABLED:"true",
    NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:1", NEXT_PUBLIC_SUPABASE_ANON_KEY:"offline",
    SUPABASE_SERVICE_ROLE_KEY:"offline", NEXT_TELEMETRY_DISABLED:"1"}
});
try {
  for (let i=0;i<60;i++) {
    if (await fetch(origin+"/profile").then(r=>r.ok).catch(()=>false)) break;
    await delay(250);
  }
  for (const [path,next] of [["/feed","feed"],["/collection","collection"],["/commission?ref=Study%202","commission"]]) {
    const res = await fetch(origin+path,{redirect:"manual"});
    // Once the shared layout streams, Next can encode redirect() as a refresh.
    assert.ok([200,307].includes(res.status),path);
    const html = res.status === 200 ? await res.text() : "";
    const location = res.status === 307 ? res.headers.get("location") :
      html.match(/http-equiv="refresh" content="\d+;url=([^"]+)"/)?.[1]?.replaceAll("&amp;","&");
    assert.ok(location,path);
    const target = new URL(location, origin);
    assert.equal(target.origin,origin);
    assert.equal(target.pathname,"/profile");
    assert.equal(target.searchParams.get("next"),next);
    if (next==="commission") assert.equal(target.searchParams.get("ref"),"Study 2");
  }
  for (const [path,method,expected] of [["/profile","GET",200],["/artworks","GET",200],["/api/member/marks","GET",401],
      ["/api/member/follow","PUT",401],["/api/member/marks","PUT",401],["/api/member/commissions","GET",401]]) {
    const r = await fetch(origin+path,{method,headers:{Origin:origin},redirect:"manual"});
    assert.equal(r.status,expected,path);
  }
  for (const path of ["/api/member/follow","/api/member/marks","/api/member/comments"]) {
    assert.equal((await fetch(origin+path,{method:path.endsWith("comments") ? "POST" : "PUT",headers:{Origin:"https://other.invalid"}})).status,403);
  }
  console.log("Signed-out member redirects, protected routes, origin checks and public pages passed.");
} finally { app.kill(); }
