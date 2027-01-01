import type { NextRequest } from "next/server";

/** Bound request bodies before parsing; malformed input is a client error. */
export async function readBoundedJson(request: NextRequest, maxLength: number): Promise<
  { ok: true; value: unknown } | { ok: false; status: number }
> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return { ok: false, status: 415 };
  }
  if (Number(request.headers.get("content-length")) > maxLength) return { ok: false, status: 413 };
  const reader = request.body?.getReader();
  if (!reader) return { ok: false, status: 400 };
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let raw = "";
  let bytes = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > maxLength) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413 };
      }
      raw += decoder.decode(part.value, { stream: true });
    }
    return { ok: true, value: JSON.parse(raw + decoder.decode()) };
  } catch { return { ok: false, status: 400 }; }
  finally { reader.releaseLock(); }
}
