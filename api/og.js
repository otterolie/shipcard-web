import { renderOgImageSvg, renderSvgToPng } from "@otterolie/shipcard";
import { runLiveAudit } from "../lib/run-audit.js";

const pngCache = new Map();
const CACHE_TTL_MS = 10 * 60_000;

function hostnameOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return String(url || "");
  }
}

export default async function handler(req, res) {
  const rawUrl = Array.isArray(req.query?.url) ? req.query.url[0] : req.query?.url;
  const rawAs = Array.isArray(req.query?.as) ? req.query.as[0] : req.query?.as;

  if (!rawUrl) {
    return res.status(400).send("Missing ?url= parameter");
  }

  const cacheKey = `${rawUrl}::${rawAs || ""}`;
  const hit = pngCache.get(cacheKey);
  if (hit && Date.now() < hit.expiresAt) {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=600, s-maxage=600");
    return res.status(200).send(hit.png);
  }

  try {
    const data = await runLiveAudit(rawUrl, { as: rawAs, timeoutMs: 7500 });
    const host = hostnameOf(data.finalUrl);
    const { score, status, potentialGain } = data.summary;
    const accent = status === "pass" ? "#10b981" : status === "warn" ? "#f59e0b" : "#ef4444";
    const blockedSearch = data.crawlers.filter((c) => c.purpose === "search" && !c.allowed).length;

    const subtitleParts = [
      data.fixes.length > 0
        ? `${data.fixes.length} fix${data.fixes.length === 1 ? "" : "es"}${potentialGain > 0 ? ` (+${potentialGain} pts)` : ""}`
        : "All core social card checks passed",
      blockedSearch === 0 ? "AI & search bots allowed" : `${blockedSearch} AI/search bot(s) blocked`,
    ];

    const svg = renderOgImageSvg({
      title: `${host} scored ${score}/100`,
      subtitle: subtitleParts.join(" · "),
      site: "shipcard.blendlines.com",
      eyebrow: status === "pass" ? "PASS" : status === "warn" ? "WARN" : "FAIL",
      theme: "dark",
      accent,
    });

    const png = await renderSvgToPng(svg);
    pngCache.set(cacheKey, { png, expiresAt: Date.now() + CACHE_TTL_MS });
    if (pngCache.size > 150) {
      const oldest = pngCache.keys().next().value;
      if (oldest) pngCache.delete(oldest);
    }

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=600, s-maxage=600");
    return res.status(200).send(png);
  } catch {
    res.setHeader("Cache-Control", "public, max-age=60");
    return res.status(404).send("Could not render OG scorecard");
  }
}
