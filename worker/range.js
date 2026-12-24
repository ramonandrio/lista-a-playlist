// Entrega un audio admitiendo peticiones por trozos (Range) y HEAD.
// Sin esto, el iPhone no reproduce ni deja avanzar, y la app Podcasts rechaza el episodio.
export function audioResponse(request, bytes, { type = "audio/mpeg", etag = "", cache = "private, max-age=31536000, immutable" } = {}){
  const size = bytes.byteLength, headers = new Headers({ "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": cache });
  if (etag) headers.set("ETag", `"${etag}"`);
  if (etag && request.headers.get("If-None-Match") === `"${etag}"`) return new Response(null, { status: 304, headers });
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
  let start = 0, end = size - 1, status = 200;
  if (m && (m[1] || m[2])){
    if (m[1]){ start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])) }
    else start = Math.max(0, size - Number(m[2])); // «bytes=-500»: los últimos 500
    if (start > end || start >= size){ headers.set("Content-Range", `bytes */${size}`); return new Response(null, { status: 416, headers }) }
    status = 206; headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  headers.set("Content-Length", String(end - start + 1));
  return new Response(request.method === "HEAD" ? null : new Uint8Array(bytes.buffer ?? bytes, (bytes.byteOffset ?? 0) + start, end - start + 1), { status, headers });
}
