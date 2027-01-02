/** Compare a browser Origin with the request URL or its forwarded Host. */
export function isSameOriginRequest(request: { url: string; headers: Headers }): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const requestUrl = new URL(request.url);
  if (origin === requestUrl.origin) return true;
  const host = request.headers.get("host")?.toLowerCase();
  if (!host) return false;
  try {
    const originUrl = new URL(origin);
    return originUrl.origin === origin && originUrl.protocol === requestUrl.protocol &&
      originUrl.host.toLowerCase() === host;
  } catch {
    return false;
  }
}
