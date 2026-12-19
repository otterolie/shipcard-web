import { createSafeFetch, normalizeTargetUrl, UnsafeUrlError } from "../lib/safe-fetch.js";

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = /^image\/(png|jpeg|jpg|webp|gif|avif|svg\+xml)$/i;

/**
 * SSRF-safe image proxy so http:// (mixed-content) and CORP/hotlink-restricted
 * og:image assets still render accurately inside the 11-platform preview grid.
 */
export default async function handler(req, res) {
  const rawUrl = Array.isArray(req.query?.url) ? req.query.url[0] : req.query?.url;
  if (!rawUrl) {
    return res.status(400).send("Missing url");
  }

  let targetUrl;
  try {
    targetUrl = normalizeTargetUrl(rawUrl);
  } catch (err) {
    return res.status(400).send(err instanceof UnsafeUrlError ? err.message : "Invalid URL");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const safeFetch = createSafeFetch();
    const upstream = await safeFetch(targetUrl, {
      signal: controller.signal,
      headers: {
        "user-agent": "shipcard-preview/0.8",
        accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
      },
    });
    if (!upstream.ok) {
      return res.status(502).send(`Upstream HTTP ${upstream.status}`);
    }

    const contentType = upstream.headers.get("content-type")?.split(";")[0]?.trim() || "";
    if (!ALLOWED_IMAGE_MIME.test(contentType)) {
      return res.status(415).send("Upstream resource is not a supported image");
    }

    const declaredLen = Number(upstream.headers.get("content-length"));
    if (Number.isFinite(declaredLen) && declaredLen > MAX_IMAGE_BYTES) {
      controller.abort();
      return res.status(413).send("Image exceeds 6 MB limit");
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.byteLength > MAX_IMAGE_BYTES) {
      return res.status(413).send("Image exceeds 6 MB limit");
    }

    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=600, s-maxage=600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).send(buf);
  } catch {
    return res.status(502).send("Could not fetch image");
  } finally {
    clearTimeout(timer);
  }
}
