export function artistReturn(query: URLSearchParams) {
  const slug = query.get("slug") || "";
  return query.get("next") === "artist" && slug.length >= 3 && slug.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
    ? slug : "";
}
