import {
  audit,
  BOT_PRESETS,
  CRAWLERS,
  fixesForPage,
  resolveBotUserAgent,
  version as shipcardVersion,
} from "@otterolie/shipcard";
import { createSafeFetch, normalizeTargetUrl } from "./safe-fetch.js";

const DEFAULT_TIMEOUT_MS = 8500;
const AUDIT_CACHE_TTL_MS = 5 * 60_000;
const auditCache = new Map();

/** Look up a recently cached live audit result (used for fast SSR meta tags & dynamic OG cards). */
export function getCachedAudit(rawUrl, asBot) {
  try {
    const key = `${normalizeTargetUrl(rawUrl)}::${(asBot || "").trim().toLowerCase()}`;
    const hit = auditCache.get(key);
    if (!hit) return null;
    if (Date.now() > hit.expiresAt) {
      auditCache.delete(key);
      return null;
    }
    return hit.data;
  } catch {
    return null;
  }
}

/**
 * Run a full live shipcard audit (11 platforms + OG image + robots.txt + sitemap + llms.txt + JSON-LD)
 * against a public URL with SSRF protection, returning a compact dashboard payload.
 */
export async function runLiveAudit(rawUrl, options = {}) {
  const targetUrl = normalizeTargetUrl(rawUrl);
  const asBot = options.as?.trim() || undefined;
  const cacheKey = `${targetUrl}::${(asBot || "").toLowerCase()}`;

  if (!options.fetchImpl && !options.noCache) {
    const cached = getCachedAudit(targetUrl, asBot);
    if (cached) return cached;
  }

  const resolvedBot = asBot ? resolveBotUserAgent(asBot) : null;
  const fetchImpl = options.fetchImpl ?? createSafeFetch();

  const report = await audit(targetUrl, {
    as: asBot,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    fetchImpl,
  });

  const page = report.pages[0];
  if (!page) {
    throw new Error("No page data returned by shipcard.");
  }

  const fixes = fixesForPage(page, report);
  const blockedTokens = new Set((report.discoverability?.robotsTxt.blocked ?? []).map((c) => c.token));
  const robotsFound = report.discoverability?.robotsTxt.found ?? false;

  const crawlers = CRAWLERS.map((c) => ({
    token: c.token,
    owner: c.owner,
    purpose: c.purpose,
    role: c.role,
    allowed: !robotsFound || !blockedTokens.has(c.token),
  }));

  const payload = {
    tool: "shipcard",
    version: shipcardVersion,
    auditedAt: report.createdAt,
    inputUrl: targetUrl,
    finalUrl: page.source,
    bot: resolvedBot ? { id: resolvedBot.id, label: resolvedBot.label } : null,
    summary: {
      score: page.score,
      coverage: page.coverage,
      status: page.status,
      potentialGain: fixes.reduce((sum, f) => sum + (f.weight ?? 0), 0),
    },
    meta: {
      title: page.meta.title,
      description: page.meta.description,
      image: page.meta.image,
      url: page.meta.url,
      siteName: page.meta.siteName,
      canonical: page.meta.canonical,
      twitterCard: page.meta.twitterCard,
    },
    image: page.image
      ? {
          source: page.image.source,
          resolvedSource: page.image.resolvedSource,
          found: page.image.found,
          width: page.image.width,
          height: page.image.height,
          sizeBytes: page.image.sizeBytes,
          format: page.image.format,
          contentType: page.image.contentType,
          whatsappSafe: page.image.sizeBytes !== null ? page.image.sizeBytes <= 600 * 1024 : null,
        }
      : null,
    platforms: page.platforms,
    warnings: page.warnings,
    fixes,
    signals: page.signals ?? null,
    discoverability: report.discoverability ?? null,
    crawlers,
    availableBots: BOT_PRESETS.map((b) => ({ id: b.id, label: b.label })),
  };

  if (!options.fetchImpl) {
    auditCache.set(cacheKey, { data: payload, expiresAt: Date.now() + AUDIT_CACHE_TTL_MS });
    if (auditCache.size > 300) {
      const oldest = auditCache.keys().next().value;
      if (oldest) auditCache.delete(oldest);
    }
  }

  return payload;
}

/** Simple sliding-window per-IP rate limiter for serverless / Node instances. */
export function createRateLimiter({ max = 30, windowMs = 60_000 } = {}) {
  const buckets = new Map();

  return function checkRateLimit(ip) {
    const now = Date.now();
    const key = ip || "unknown";
    const cutoff = now - windowMs;
    const prev = (buckets.get(key) ?? []).filter((t) => t > cutoff);
    if (prev.length >= max) {
      buckets.set(key, prev);
      return { allowed: false, remaining: 0, retryAfterSec: Math.ceil((prev[0] + windowMs - now) / 1000) };
    }
    prev.push(now);
    buckets.set(key, prev);
    if (buckets.size > 2000) {
      for (const [k, list] of buckets) {
        if (list.every((t) => t <= cutoff)) buckets.delete(k);
      }
    }
    return { allowed: true, remaining: max - prev.length, retryAfterSec: 0 };
  };
}
