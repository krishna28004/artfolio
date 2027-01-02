import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import React, { act, createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const require = createRequire(import.meta.url);
const tick = () => new Promise(resolve => setTimeout(resolve, 15));
const rootNode = document.querySelector("#root");

// Run the actual TSX with isolated provider and framework adapters. No network calls.
function component(file, adapters) {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    fileName: file, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, name => adapters[name] ?? require(name));
  return exports;
}
function type(input, value) {
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set.call(input, value);
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
}
const button = (label, container = rootNode) => Array.from(container.querySelectorAll("button")).find(b => b.textContent === label);

test("guest profile keeps one email, hides unavailable Google, and verifies eight-digit codes", async () => {
  let token;
  const auth = {
    getUser: async () => ({ data: { user: null } }),
    signInWithOtp: async () => ({error:null}),
    verifyOtp: async input => { token = input.token; return { error: new Error("expired") }; }
  };
  const { MemberProfile } = component("src/features/members/components/MemberProfile.tsx", {
    "./ArtAvatar": component("src/features/members/components/ArtAvatar.tsx", {}),
    "../schema/destination": { artistReturn: () => "" },
    "./StudioGuide": {}, "./MemberCommissions": {},
    "@/features/members/components/Conversation": {}, "next/link": { default:"a" },
    "@/utils/supabase/client": { createClient: () => ({ auth }) },
  });
  const root = createRoot(rootNode);
  try {
    await act(async () => root.render(h(MemberProfile, { enabled:true, commission:false })));
    assert.equal(rootNode.querySelectorAll("input[type=email]").length,1);
    assert.ok(!button("Continue with Google"));
    await act(async () => button("Create account").click());
    assert.ok(rootNode.querySelector('input[autocomplete="new-password"]'));
    await act(async () => button("Use email link").click());
    await act(async () => type(rootNode.querySelector("input"), "reader@example.com"));
    await act(async () => button("Send sign-in link").click());
    await act(async () => type(rootNode.querySelector("input"), "01234567"));
    await act(async () => button("Verify and continue").click());
    assert.equal(token,"01234567");
    assert.match(rootNode.textContent,/invalid or expired/);
  } finally { await act(async () => root.unmount()); }
});

test("activity displays private updates and preserves older pages on failure", async t => {
  const { ActivityList } = component("src/features/members/components/ActivityList.tsx", { "next/link": { default: "a" } });
  const item = { activity_key:"commission:1", kind:"commission", target:"order", label:"AF-1", occurred_at:"2026-12-01T10:00:00Z", read:false };
  t.mock.method(globalThis, "fetch", async url => String(url).includes("?") ?
    Response.json({}, {status:503}) : Response.json({items:[item],more:true}));
  const root = createRoot(rootNode);
  await act(async () => root.render(h(ActivityList)));
  await act(tick);
  assert.equal(rootNode.querySelector("a").getAttribute("href"),"/commission/track/order");
  await act(async () => button("Older activity").click());
  assert.match(rootNode.textContent,/temporarily unavailable/);
  assert.match(rootNode.textContent,/AF-1/);
  await act(async () => root.unmount());
});

test("search matches accents, artist and medium, and resets pagination", async () => {
  const { CollectionBrowser } = component("src/components/gallery/CollectionBrowser.tsx", {
    "./ArtGrid": { ArtGrid: ({ children }) => h("div", null, children) },
    "./ArtCard": { ArtCard: ({ artwork }) => h("article", null, artwork.title) },
  });
  const artworks = Array.from({ length: 26 }, (_, id) => ({ id, title: "Study " + id,
    artist: id === 25 ? "Renée" : "Alex", medium: "Ink" }));
  const root = createRoot(rootNode);
  await act(async () => root.render(h(CollectionBrowser, { artworks })));
  const count = () => rootNode.querySelectorAll("article").length;
  assert.equal(count(), 24);
  await act(async () => button("Show more works").click());
  assert.equal(count(), 26);
  await act(async () => type(rootNode.querySelector("input"), "renee INK"));
  assert.equal(count(), 1);
  assert.equal(rootNode.querySelector("article").textContent, "Study 25");
  await act(async () => type(rootNode.querySelector("input"), "no such work"));
  assert.equal(count(), 0);
  await act(async () => button("Show all works").click());
  assert.equal(count(), 24);
  await act(async () => root.unmount());
});

test("a save and pagination preserve other edits, publishing requires saved metadata", async t => {
  const { ArtistStudio } = component("src/features/members/components/ArtistStudio.tsx", {
    "@/utils/supabase/client": { createClient: () => ({ auth: { getUser: async () => ({ data: { user: { email_confirmed_at: "confirmed" } } }) } }) },
    "@/features/members/components/ArtistProfileEditor": { ArtistProfileEditor: () => null },
    "next/link": { default: "a" }, "next/image": { default: () => null },
  });
  const draft = id => ({ id, title: "Study " + id, previewUrl: "/preview", updated_at: "2026-12-01" });
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(url);
    if (options.method === "PATCH") return Response.json({ artwork: JSON.parse(options.body) });
    if (url.endsWith("?after=b")) return Response.json({ artworks: [draft("c")] });
    return Response.json({ artworks: [draft("a"), draft("b")], nextAfter: "b" });
  });
  const root = createRoot(rootNode);
  await act(async () => root.render(h(ArtistStudio, { draftsEnabled: true, mediaEnabled: true, publishingEnabled: true })));
  await act(tick);
  const cards = () => rootNode.querySelectorAll("article");
  const title = i => cards()[i].querySelector("input");
  assert.equal(cards().length, 2);
  await act(async () => type(title(1), "Still editing"));
  assert.ok(button("Publish artwork", cards()[1]).disabled);
  await act(async () => type(title(0), "Ready"));
  await act(async () => button("Save changes", cards()[0]).click());
  assert.equal(title(1).value, "Still editing");
  assert.equal(button("Publish artwork", cards()[0]).disabled, false);
  await act(async () => button("Load more drafts").click());
  assert.equal(cards().length, 3);
  assert.equal(title(1).value, "Still editing");
  assert.equal(requests.length, 3);
  await act(async () => root.unmount());
});

test("profile load failure never exposes a blank save form and retry restores the saved profile", async t => {
  const { ArtistProfileEditor } = component("src/features/members/components/ArtistProfileEditor.tsx", { "next/link": { default: "a" } });
  let attempt = 0;
  t.mock.method(globalThis, "fetch", async () => ++attempt === 1 ? Response.json({}, { status: 503 })
    : Response.json({ profile: { slug: "studio", display_name: "Studio", bio: "", is_public: true } }));
  const root = createRoot(rootNode);
  await act(async () => root.render(h(ArtistProfileEditor)));
  assert.equal(rootNode.querySelector("form"), null);
  await act(async () => button("Try loading profile again").click());
  assert.equal(rootNode.querySelector("input").value, "Studio");
  await act(async () => type(rootNode.querySelectorAll("input")[1], "unsaved"));
  assert.equal(rootNode.querySelector("a").getAttribute("href"), "/artists/studio");
  await act(async () => root.unmount());
});

test("draft previews are signed in one batch and matched by path even out of order", async () => {
  const drafts = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const calls = [];
  const query = {
    select() { return this; }, eq() { return this; }, order() { return this; },
    limit() { return { data: drafts }; }, maybeSingle() { return { data: { status: "active" } }; },
  };
  let unavailable = false;
  const media = {
    select() { return this; }, eq() { return this; },
    in() { return unavailable ? { error: true } : { data: [
      { artwork_id: "a", private_path: "path-a" },
      { artwork_id: "b", private_path: "path-b" },
    ] }; },
  };
  const admin = {
    from: () => media,
    storage: { from: () => ({ createSignedUrls(paths) {
      calls.push(paths);
      return { data: [{ path: "path-b", error: "unavailable" }, { path: "path-a", signedUrl: "/preview-a" }] };
    } }) },
  };
  const { GET } = component("src/app/api/artist/artworks/route.ts", {
    "@/features/members/server/gates": { artistMediaEnabled: () => true, artistDraftsEnabled: () => true },
    "@/features/members/server/member-auth": { getVerifiedMember: async () => ({ user: { id: "artist" }, supabase: { from: () => query } }) },
    "@/shared/services/supabase-admin": { getSupabaseAdmin: () => admin },
    "@/features/members/server/request-json": {}, "@/shared/utils/request-origin": {},
  });
  const request = { nextUrl: new URL("http://localhost/api/artist/artworks") };
  const result = await GET(request);
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).artworks, [
    { id: "a", previewUrl: "/preview-a", previewUnavailable: false },
    { id: "b", previewUrl: null, previewUnavailable: true },
    { id: "c", previewUrl: null, previewUnavailable: false },
  ]);
  unavailable = true;
  assert.equal((await GET(request)).status, 503);
  assert.deepEqual(calls, [["path-a", "path-b"]]);
});

test("the artist directory is gated, filters public rows and preserves searches across pages", async () => {
  let enabled = false;
  let outage = false;
  const calls = [];
  const query = {
    select(columns) { calls.push(columns); return this; },
    eq(column, value) { calls.push([column, value]); return this; },
    order(column) { calls.push(column); return this; },
    ilike(column, value) { calls.push([column, value]); return this; },
    range(start, end) {
      calls.push([start, end]);
      return outage ? { error: true } : { data: Array.from({ length: 25 }, (_, id) => ({
        display_name: "Name " + id, slug: "artist-" + id, bio: "Artist biography",
      })) };
    },
  };
  const { default: directory } = component("src/app/artists/page.tsx", {
    "@/features/members/server/gates": { followingEnabled: () => false, artistProfilesEnabled: () => enabled },
    "@/utils/supabase/server": { createClient: () => ({ from: () => query }) },
    "next/link": { default: ({ children, href }) => h("a", { href }, children) },
    "next/navigation": { notFound() { throw new Error("closed"); } },
  });
  const params = { searchParams: Promise.resolve({ q: " Ana & Co ", page: "2" }) };
  await assert.rejects(directory(params), /closed/);
  assert.equal(calls.length, 0);
  enabled = true;
  const html = renderToStaticMarkup(await directory(params));
  assert.deepEqual(calls, ["display_name,slug,bio", ["is_public", true], ["display_name", "%Ana & Co%"], "display_name", "slug", [24, 48]]);
  assert.match(html, /artist-23/);
  assert.doesNotMatch(html, /artist-24/);
  assert.match(html, /q=Ana\+%26\+Co&amp;page=3/);
  outage = true;
  await assert.rejects(directory(params), /temporarily unavailable/);
});

test("publication checks the displayed draft version and only removes a confirmed failed upload", async () => {
  const id = "artist-00000000-0000-4000-8000-000000000012";
  const revision = "2026-12-12T10:31:00.123456+00:00";
  const params = Promise.resolve({ id });
  const removed = [];
  const attempts = [];
  let code = "P0002";
  const rows = {
    artist_access: { status: "active" }, artist_profiles: { is_public: true },
    artworks: { id, title: "Ink", publication_status: "draft" }, artist_artwork_media: { private_path: "private" },
  };
  const admin = {
    from: table => ({
      select() { return this; },
      eq(column, value) { if (column === "updated_at") assert.equal(value, revision); return this; },
      maybeSingle: () => ({ data: rows[table] }),
    }),
    storage: { from: () => ({
      download: () => ({ data: new Blob(["image"]) }), upload: () => ({}),
      remove: paths => removed.push(...paths), getPublicUrl: path => ({ data: { publicUrl: "https://example.invalid/" + path } }),
    }) },
    rpc(name, args) { attempts.push([name, args]); return code ? { error: { code } } : { data: id }; },
  };
  const { POST } = component("src/app/api/artist/artworks/[id]/publish/route.ts", {
    "@/features/members/server/gates": { artistPublishingEnabled: () => true },
    "@/features/members/server/member-auth": { getVerifiedMember: () => ({ user: { id: "artist" }, supabase: admin }) },
    "@/shared/services/supabase-admin": { getSupabaseAdmin: () => admin },
    "@/shared/utils/request-origin": { isSameOriginRequest: () => true },
  });
  const publish = headers => POST({ headers: new Headers(headers) }, { params });
  assert.equal((await publish({})).status, 400);
  assert.equal(attempts.length, 0);
  const headers = { "X-Draft-Revision": revision };
  assert.equal((await publish(headers)).status, 409);
  assert.equal(attempts[0][0], "publish_artist_draft");
  assert.equal(attempts[0][1].p_revision, revision);
  assert.deepEqual(removed, [attempts[0][1].p_public_path]);
  code = "NETWORK";
  assert.equal((await publish(headers)).status, 503);
  code = null;
  assert.equal((await publish(headers)).status, 200);
  assert.equal(removed.length, 1);
});

test("member JSON parsing enforces the byte budget on unannounced streams", async () => {
  const { readBoundedJson } = component("src/features/members/server/request-json.ts", {});
  const body = JSON.stringify({ title: "चित्र" });
  const bytes = new TextEncoder().encode(body);
  function request() {
    return { headers: new Headers({ "content-type": "application/json; charset=utf-8" }),
      body: new ReadableStream({ start(controller) {
        controller.enqueue(bytes.slice(0, 12));
        controller.enqueue(bytes.slice(12));
        controller.close();
      } }) };
  }
  assert.deepEqual(await readBoundedJson(request(), bytes.length), { ok: true, value: JSON.parse(body) });
  assert.deepEqual(await readBoundedJson(request(), bytes.length - 1), { ok: false, status: 413 });
});

test("only an owner can release the exact version reviewed and a stale decision prompts another review", async () => {
  const calls = [];
  let actor = null;
  let stale = true;
  const { POST } = component("src/app/api/admin/artist-profile-reports/route.ts", {
    "@/features/members/server/admin-admission": { getAdmissionAdmin: () => actor },
    "@/features/members/server/gates": { artistModerationEnabled: () => true },
    "@/shared/services/supabase-admin": { getSupabaseAdmin: () => ({ rpc(name, args) {
      calls.push([name, args]);
      return { error: stale ? { code: "P0002" } : null };
    } }) },
    "@/features/members/server/request-json": component("src/features/members/server/request-json.ts", {}),
    "@/shared/utils/request-origin": { isSameOriginRequest: () => true },
  });
  const input = { decision: "release", artistId: "00000000-0000-4000-8000-000000000012",
    revision: "2026-12-12T10:31:00.123456+00:00", reason: "Review completed" };
  const send = (changes = {}) => POST(new Request("http://localhost", { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...input, ...changes }) }));
  assert.equal((await send()).status, 403);
  actor = "owner";
  assert.equal((await send({ reason: "" })).status, 400);
  assert.equal((await send({ revision: null })).status, 400);
  assert.deepEqual(calls, []);
  assert.equal((await send()).status, 409);
  stale = false;
  assert.equal((await send()).status, 200);
  assert.deepEqual(calls[1], ["release_artist_profile_hold", { p_actor: "owner", p_artist: input.artistId,
    p_revision: input.revision, p_reason: input.reason }]);
});

test("a profile save uses its loaded revision and never overwrites another tab", async () => {
  const filters = [];
  const profiles = {
    update() { return this; }, eq(key, value) { filters.push([key, value]); return this; },
    select() { return this; }, maybeSingle: () => ({ data: null }),
  };
  const access = { select() { return this; }, eq() { return this; }, maybeSingle: () => ({ data: { status: "active" } }) };
  const { PUT } = component("src/app/api/artist/profile/route.ts", {
    "@/features/members/server/gates": { artistProfilesEnabled: () => true },
    "@/features/members/server/member-auth": { getVerifiedMember: () => ({
      user: { id: "artist" }, supabase: { from: table => table === "artist_access" ? access : profiles },
    }) },
    "@/features/members/server/request-json": component("src/features/members/server/request-json.ts", {}),
    "@/shared/utils/request-origin": { isSameOriginRequest: () => true },
  });
  const revision = "2026-12-12T10:31:00.123456+00:00";
  const result = await PUT(new Request("http://localhost", { method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ revision, displayName: "Artist", slug: "artist", bio: "New text",
      websiteUrl: "", instagramHandle: "", isPublic: true }) }));
  assert.equal(result.status, 409);
  assert.deepEqual(filters, [["user_id", "artist"], ["updated_at", revision]]);
});

test("Saved survives a quota failure and empty collections skip the catalog", async () => {
  const storage = window.localStorage;
  storage.clear();
  const proto = window.Storage.prototype;
  const original = proto.setItem;
  const oldFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return Response.json({ success: true, data: [{ id: "a", title: "Ink" }] });
  };
  const hook = component("src/features/favorites/hooks/use-favorites.ts", {
    "./favorites-storage": component("src/features/favorites/hooks/favorites-storage.ts", {}),
  });
  const Page = component("src/app/saved/page.tsx", {
    "@/features/favorites/hooks/use-favorites": hook,
    "@/components/layout/Section": { Section: "section" },
    "@/components/gallery/ArtCard": { ArtCard: ({ artwork }) => h("article", null, artwork.title) },
    "@/components/gallery/CatalogUnavailable": { CatalogUnavailable: "aside" },
    "next/link": { default: "a" },
  }).default;
  function Heart() {
    const { toggleFavorite } = hook.useFavorites();
    return h("button", { onClick: () => toggleFavorite("a") }, "Toggle");
  }
  const root = createRoot(rootNode);
  try {
    await act(async () => root.render(h(React.Fragment, null, h(Heart), h(Page))));
    assert.equal(requests, 0);
    proto.setItem = () => { throw new Error("quota"); };
    await act(async () => button("Toggle").click());
    assert.equal(rootNode.querySelector("article")?.textContent, "Ink");
    assert.match(rootNode.textContent, /only in this tab/);
    proto.setItem = original;
    await act(async () => button("Toggle").click());
    assert.equal(storage.getItem("artfolio_favorites"), "[]");
    assert.equal(requests, 1);
  } finally {
    await act(async () => root.unmount());
    proto.setItem = original;
    globalThis.fetch = oldFetch;
    storage.clear();
  }
});

const cronAdapters = {
  "@/shared/utils/security-log": { logSecurityFailure() {} },
  "@/shared/utils/crypto": { timingSafeEqualStr: (a,b) => a === b },
  "next/server": { NextResponse: Response },
};
async function runJob(handler) {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "fixture";
  try {
    return await handler(new Request("http://localhost", { headers: { authorization: "Bearer fixture" } }));
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
}

test("expiry rechecks deadline after selection and exposes audit failure", async () => {
  let renewed = true;
  const db = { from() {
    let writing = false, guarded = false;
    return {
      update() { writing = true; return this; }, in() { return this; },
      select() { return writing ? { data: guarded && renewed ? [] : [{ id: 1 }] } : this; },
      lt(key) {
        if (!writing) return { data: [{ id: 1 }] };
        guarded = key === "expires_at";
        return this;
      },
      insert() { return { error: { code: "fixture" } }; },
    };
  } };
  const { POST } = component("src/app/api/cron/cleanup-expired/route.ts", {
    ...cronAdapters, "@/shared/services/supabase-admin": { getSupabaseAdmin: () => db },
  });
  assert.equal((await (await runJob(POST)).json()).count, 0);
  renewed = false;
  assert.equal((await runJob(POST)).status, 503);
});

test("unconfigured notification worker reports unhealthy", async () => {
  const notifications = component("src/features/commission/server/notifications.ts", {
    ...cronAdapters, "server-only": {}, "@/shared/services/supabase-admin": {},
    "@/features/commission/server/tracking-token": {},
  });
  const { GET } = component("src/app/api/cron/notification-jobs/route.ts", {
    ...cronAdapters, "@/features/commission/server/notifications": notifications,
  });
  const previous = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try { assert.equal((await runJob(GET)).status, 503); }
  finally { if (previous !== undefined) process.env.RESEND_API_KEY = previous; }
});

test("studio guide and paginated conversation preserve older replies during refresh", async () => {
  const { Conversation } = component("src/features/members/components/Conversation.tsx", {});
  const { StudioGuide } = component("src/features/members/components/StudioGuide.tsx", {});
  const previousFetch = globalThis.fetch;
  const previousFrame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = fn => setTimeout(fn, 0);
  const root = createRoot(rootNode);
  const row = id => ({ id, created_at: new Date().toISOString(), sender: "studio", body: "Message " + id });
  globalThis.fetch = async url => {
    const earlier = url.includes("before=latest");
    return Response.json({ messages: [row(earlier ? "older" : "latest")], unread: 1, more: !earlier });
  };
  try {
    await act(async () => root.render(h("div", null, h(StudioGuide), h(Conversation))));
    await act(tick);
    assert.match(rootNode.textContent, /1 new/);
    await act(async () => button("Track my sketch").click());
    assert.match(rootNode.textContent, /request number/);
    await act(async () => button("Message the studio").click());
    assert.equal(document.activeElement.tagName, "TEXTAREA");
    await act(async () => button("Show earlier messages").click());
    await act(async () => button("Refresh").click());
    assert.deepEqual(Array.from(rootNode.querySelectorAll('[role=log] p'), p => p.textContent), ["Message older", "Message latest"]);
    assert.equal(button("Show earlier messages"), undefined);
  } finally {
    await act(async () => root.unmount());
    globalThis.fetch = previousFetch;
    globalThis.requestAnimationFrame = previousFrame;
  }
});

test("member dashboard renders a verified profile, private order and help entry", async () => {
  const { Conversation } = component("src/features/members/components/Conversation.tsx", {});
  const { StudioGuide } = component("src/features/members/components/StudioGuide.tsx", {});
  const link = { default: "a" };
  const { MemberCommissions } = component("src/features/members/components/MemberCommissions.tsx", { "next/link": link });
  const { MemberProfile } = component("src/features/members/components/MemberProfile.tsx", {
    "../schema/destination": { artistReturn: () => "" },
    "./ArtAvatar": component("src/features/members/components/ArtAvatar.tsx", {}),
    "./StudioGuide": { StudioGuide }, "./MemberCommissions": { MemberCommissions },
    "@/features/members/components/Conversation": { Conversation }, "next/link": link,
    "@/utils/supabase/client": { createClient: () => ({ auth: { getUser: async () => ({ data: { user: {
      email: "member@example.invalid", email_confirmed_at: "2026-01-01" } } }) } }) },
  });
  const root = createRoot(rootNode);
  const original = globalThis.fetch;
  const frame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = fn => setTimeout(fn, 0);
  globalThis.fetch = async () => Response.json({
    profile: { display_name: "Anaya Rao", sticker: "flower" },
    commissions: [{id:"example", request_reference:"AF-1084", status:"in_progress"}],
    messages: [{id:"1", body:"Your sketch is ready for review.", sender:"studio", created_at:"2026-01-01"}], unread:1
  });
  try {
    await act(async () => root.render(h(MemberProfile, { enabled:true, commission:false })));
    await act(tick);
    assert.equal(rootNode.querySelector("h1").textContent, "Anaya Rao");
    await act(async () => rootNode.querySelector('[aria-label="Change avatar"]').click());
    assert.equal(rootNode.querySelector("button[aria-pressed=true]").getAttribute("aria-label"), "Sage garden");
    assert.ok(button("Save profile"));
    assert.ok(button("Sign out"));
    await act(async () => {
      for (const details of rootNode.querySelectorAll("details")) {
        details.open = true;
        details.dispatchEvent(new dom.window.Event("toggle"));
      }
    });
    await act(tick);
    assert.match(rootNode.textContent, /AF-1084/);
    assert.match(rootNode.textContent, /Your sketch is ready/);
    if (process.env.ARTFOLIO_CAPTURE_FIXTURE === "1") require("node:fs").writeFileSync(".tmp/member-fixture.html", rootNode.innerHTML);
  } finally {
    await act(async () => root.unmount());
    globalThis.fetch = original;
    globalThis.requestAnimationFrame = frame;
  }
});

test("follow control reports failure and commits only after success", async () => {
  let refreshes = 0;
  const { FollowButton } = component("src/features/members/components/FollowButton.tsx", {
    "next/navigation": { useRouter: () => ({refresh: () => refreshes++}) }
  });
  const root = createRoot(rootNode);
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (_, init) => {
    requests.push(JSON.parse(init.body));
    return new Response(null, { status: requests.length === 1 ? 503 : 200 });
  };
  try {
    await act(async () => root.render(h(FollowButton, { artist:"artist", name:"Ink", initial:false })));
    const btn = rootNode.querySelector("button");
    await act(async () => btn.click());
    assert.equal(btn.getAttribute("aria-pressed"),"false");
    assert.ok(rootNode.querySelector("[role=alert]"));
    await act(async () => btn.click());
    assert.equal(btn.getAttribute("aria-pressed"),"true");
    await act(async () => btn.click());
    assert.deepEqual(requests.map(x=>x.follow),[true,true,false]);
    assert.equal(refreshes,2);
  } finally { await act(async () => root.unmount()); globalThis.fetch = original; }
});

test("feed handles signed-out, empty, outage and next-page states", async () => {
  const work = { slug:"ink-art", display_name:"Anaya Rao", title:"A study in graphite", medium:"Pencil on paper", image_url:"/example.png", published_at:"2026-11-09T12:32:01.123456+00:00" };
  let signed = false, result = {data:[]};
  const { default: feed } = component("src/app/feed/page.tsx", {
    "@/features/members/server/gates": { followingEnabled: () => true },
    "@/features/members/server/member-auth": { getVerifiedMember: async () => signed ? {supabase:{rpc:()=>result}} : null },
    "@/features/members/components/FollowButton": {},
    "next/navigation": {redirect: href => {throw Error(href)}},
    "next/link": {default:"a"}, "next/image": {default:({alt})=>h("span",null,alt)}
  });
  const render = async () => renderToStaticMarkup(await feed({searchParams:Promise.resolve({})}));
  await assert.rejects(render,/profile.*next=feed/);
  signed = true;
  assert.match(await render(),/No published work/);
  result = {error:true};
  assert.match(await render(),/temporarily unavailable/);
  result = {data:Array.from({length:13},(_,i)=>({...work,id:"piece-"+i}))};
  const html = await render();
  assert.equal(html.match(/<article/g).length,12);
  assert.match(html,/id=piece-11/);
  assert.match(html,/123456%2B00/);
  assert.doesNotMatch(html,/piece-12/);
  if (process.env.ARTFOLIO_CAPTURE_FIXTURE === "1") require("node:fs").writeFileSync(".tmp/feed-fixture.html",html);
});

test("discussion separates studio review actions from member controls", async () => {
  const { Discussion } = component("src/features/members/components/Discussion.tsx", {"next/link": {default:"a"}});
  const root = createRoot(rootNode);
  const original = globalThis.fetch;
  const writes = [];
  globalThis.fetch = async (url,options) => {
    if (options.method === "POST") { writes.push(JSON.parse(options.body)); return Response.json({}); }
    return Response.json({ signed:true, rows:[{id:"c",artwork_id:"w",status:"pending",body:"Fine detail",created_at:"2026-01-01",mine:true}] });
  };
  try {
    await act(async () => root.render(h(Discussion,{artwork:"w"})));
    await act(tick);
    assert.ok(button("Remove"));
    assert.equal(button("Approve"),undefined);
    assert.match(rootNode.textContent,/Awaiting review/);
    await act(async () => root.render(h(Discussion,{key:"queue"})));
    await act(tick);
    assert.equal(button("Remove"),undefined);
    await act(async () => button("Approve").click());
    assert.deepEqual(writes,[{action:"approved",id:"c",previous:"pending"}]);
  } finally {await act(async()=>root.unmount());globalThis.fetch=original;}
});
