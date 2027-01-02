import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { artistMediaEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { getSupabaseAdmin } from "@/shared/services/supabase-admin";
import { isSameOriginRequest } from "@/shared/utils/request-origin";

const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number, message: string) => NextResponse.json({ success: false, message }, { status, headers });
const bucket = "artist-artwork-private";
const maxUploadBytes = 4 * 1024 * 1024;

async function boundedForm(request: NextRequest): Promise<FormData | null> {
  const type = request.headers.get("content-type") || "";
  if (!type.toLowerCase().startsWith("multipart/form-data; boundary=")) return null;
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxUploadBytes + 256_000) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxUploadBytes + 256_000) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
    return await new Request(request.url, { method: "POST", headers: { "content-type": type }, body }).formData();
  } catch { return null; }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!artistMediaEnabled()) return fail(503, "Artist image uploads are not open yet.");
  if (!isSameOriginRequest(request)) return fail(403, "Invalid request origin.");
  try {
    const { id } = await params;
    if (!/^artist-[0-9a-f-]{36}$/i.test(id)) return fail(400, "Invalid artwork draft.");
    const member = await getVerifiedMember();
    if (!member) return fail(401, "Sign in with a confirmed account.");
    const user = member.user;
    const admin = getSupabaseAdmin();
    const { data: access, error: accessError } = await member.supabase.from("artist_access").select("status")
      .eq("user_id", user.id).maybeSingle();
    if (accessError) return fail(503, "Artist access is unavailable.");
    if (access?.status !== "active") return fail(403, "Active artist access is required.");
    const { data: allowed, error: policyError } = await admin.rpc("can_manage_artist_media", { p_user_id: user.id, p_artwork_id: id });
    if (policyError) return fail(503, "Artist media access is unavailable.");
    if (!allowed) return fail(403, "This artwork is not an editable draft.");
    const form = await boundedForm(request);
    if (!form) return fail(413, "Use one image smaller than 4 MB.");
    const file = form.get("file");
    const revision = z.iso.datetime({ offset: true }).safeParse(form.get("revision"));
    if (!revision.success) return fail(400, "Refresh the draft before uploading.");
    if (!(file instanceof File) || file.size < 1 || file.size > maxUploadBytes) return fail(400, "Choose one image smaller than 4 MB.");
    const acceptedTypes: Record<string, string> = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };
    const expectedFormat = acceptedTypes[file.type];
    if (!expectedFormat) return fail(415, "Use a JPEG, PNG or WebP image.");
    const input = Buffer.from(await file.arrayBuffer());
    let output: Buffer;
    try {
      const image = sharp(input, { failOn: "error", limitInputPixels: 40_000_000, animated: false });
      const metadata = await image.metadata();
      if (metadata.format !== expectedFormat || (metadata.pages || 1) > 1 || !metadata.width || !metadata.height ||
          metadata.width > 8000 || metadata.height > 8000) return fail(415, "The file contents do not match a supported still image.");
      output = await image.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 88, effort: 4 }).toBuffer();
    } catch { return fail(415, "Image could not be decoded safely."); }
    if (output.length > maxUploadBytes) return fail(413, "Processed image is too large.");

    const old = await admin.from("artist_artwork_media").select("private_path")
      .eq("artwork_id", id).eq("owner_user_id", user.id).maybeSingle();
    if (old.error) return fail(503, "Current artwork image could not be checked.");
    const privatePath = `${user.id}/${id}/${randomUUID()}.webp`;
    const { error: uploadError } = await admin.storage.from(bucket).upload(privatePath, output, {
      contentType: "image/webp", cacheControl: "3600", upsert: false,
    });
    if (uploadError) return fail(503, "Image upload failed.");
    const { data: updatedAt, error: recordError } = await admin.rpc("attach_artist_image", {
      p_user_id: user.id, p_artwork_id: id, p_revision: revision.data, p_path: privatePath,
    });
    if (recordError || !updatedAt) {
      // A transport error may follow a successful commit. Never delete the image in that case.
      if (recordError && ["42501", "22023", "P0002"].includes(recordError.code)) {
        await admin.storage.from(bucket).remove([privatePath]);
        return fail(409, "The draft changed or is no longer editable. Check the latest version before uploading.");
      }
      return fail(503, "We couldn’t confirm the upload. Check the draft before retrying.");
    }
    if (old.data?.private_path && old.data.private_path !== privatePath) {
      await admin.storage.from(bucket).remove([old.data.private_path]);
    }
    const { data: signed, error: signedError } = await admin.storage.from(bucket).createSignedUrl(privatePath, 3600);
    return NextResponse.json({ success: true, updatedAt, previewUrl: signedError ? null : signed.signedUrl }, { status: 201, headers });
  } catch { return fail(503, "Image upload failed."); }
}
