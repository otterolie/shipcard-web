import { describeFetchError, NotHtmlError } from "@otterolie/shipcard";
import { createRateLimiter, runLiveAudit } from "../lib/run-audit.js";
import { UnsafeUrlError } from "../lib/safe-fetch.js";

const checkLimit = createRateLimiter({ max: 30, windowMs: 60_000 });

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed. Use GET /api/audit?url=..." });
  }

  const cfIp = req.headers["cf-connecting-ip"];
  const forwarded = req.headers["x-forwarded-for"];
  const ip =
    (typeof cfIp === "string" && cfIp.trim()) ||
    (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : req.socket?.remoteAddress);
  const limit = checkLimit(ip);
  if (!limit.allowed) {
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    return res.status(429).json({
      error: "Too many checks right now. Try again in a moment, or run npx @otterolie/shipcard locally with no limits.",
    });
  }

  const rawUrl = Array.isArray(req.query?.url) ? req.query.url[0] : req.query?.url;
  const rawAs = Array.isArray(req.query?.as) ? req.query.as[0] : req.query?.as;

  try {
    const data = await runLiveAudit(rawUrl, { as: rawAs });
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json(data);
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      return res.status(400).json({ error: err.message });
    }
    if (err instanceof NotHtmlError) {
      return res.status(422).json({ error: err.message });
    }
    const message = describeFetchError(err);
    const status = message.startsWith("Unknown bot") ? 400 : 502;
    return res.status(status).json({ error: message });
  }
}
