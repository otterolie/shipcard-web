import crypto from "node:crypto";
import fsp from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import auditHandler from "./api/audit.js";
import badgeHandler from "./api/badge.js";
import imageHandler from "./api/image.js";
import ogHandler from "./api/og.js";
import { getCachedAudit, runLiveAudit } from "./lib/run-audit.js";
import { normalizeTargetUrl } from "./lib/safe-fetch.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, "public");
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "127.0.0.1";
const SITE_ORIGIN = (process.env.SITE_ORIGIN ?? "https://shipcard.blendlines.com").replace(/\/+$/, "");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

const CRAWLER_UA_RE =
  /facebookexternalhit|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|telegrambot|bluesky|cardyb|applebot|imessage|googlebot|bingbot|oai-searchbot|chatgpt-user|claude-searchbot|perplexitybot|shipcard|bot|crawler|spider|preview|unfurl/i;

const [rawIndexTemplate, stylesBuf, appBuf] = await Promise.all([
  fsp.readFile(path.join(PUBLIC_DIR, "index.html"), "utf8"),
  fsp.readFile(path.join(PUBLIC_DIR, "styles.css")),
  fsp.readFile(path.join(PUBLIC_DIR, "app.js")),
]);
const stylesHash = crypto.createHash("sha256").update(stylesBuf).digest("hex").slice(0, 8);
const appHash = crypto.createHash("sha256").update(appBuf).digest("hex").slice(0, 8);
const indexTemplate = rawIndexTemplate
  .replace(/href="\/styles\.css(?:\?[^"]*)?"/, `href="/styles.css?v=${stylesHash}"`)
  .replace(/src="\/app\.js(?:\?[^"]*)?"/, `src="/app.js?v=${appHash}"`);

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractCheckTarget(url) {
  if (url.pathname.startsWith("/check/")) {
    const rest = decodeURIComponent(url.pathname.slice("/check/".length)).trim();
    if (rest) return rest;
  }
  const q = url.searchParams.get("url");
  return q ? q.trim() : null;
}

function toCleanShareUrl(targetUrl, asBot) {
  if (targetUrl.includes("?")) {
    const qs = new URLSearchParams({ url: targetUrl });
    if (asBot) qs.set("as", asBot);
    return `${SITE_ORIGIN}/?${qs.toString()}`;
  }
  let pathPart = targetUrl.replace(/^https:\/\//i, "").replace(/\/$/, "");
  if (!pathPart) return `${SITE_ORIGIN}/`;
  const qs = asBot ? `?as=${encodeURIComponent(asBot)}` : "";
  return `${SITE_ORIGIN}/check/${pathPart}${qs}`;
}

async function renderShareHtml(rawTarget, asBot, userAgent) {
  let normalized;
  try {
    normalized = normalizeTargetUrl(rawTarget);
  } catch {
    return indexTemplate;
  }

  const host = new URL(normalized).hostname;
  const shareUrl = toCleanShareUrl(normalized, asBot);
  const ogImageUrl = `${SITE_ORIGIN}/api/og?url=${encodeURIComponent(normalized)}${asBot ? `&as=${encodeURIComponent(asBot)}` : ""}`;

  let data = getCachedAudit(normalized, asBot);
  if (!data && CRAWLER_UA_RE.test(userAgent || "")) {
    data = await runLiveAudit(normalized, { as: asBot, timeoutMs: 6000 }).catch(() => null);
  }

  const title = data
    ? `${host} scored ${data.summary.score}/100 on shipcard`
    : `${host} — Social Card & AI Search Report | shipcard`;
  const description = data
    ? `${data.fixes.length > 0 ? `${data.fixes.length} fix${data.fixes.length === 1 ? "" : "es"} (+${data.summary.potentialGain} pts). ` : "All core social card checks passed. "}Live 11-platform preview & ChatGPT/Claude/Google crawler report for ${host}.`
    : `Live 11-platform link preview, og:image check, and AI search discoverability report for ${host}.`;

  return indexTemplate
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escHtml(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/, `<meta name="description" content="${escHtml(description)}" />`)
    .replace(/<meta property="og:title" content="[^"]*"\s*\/>/, `<meta property="og:title" content="${escHtml(title)}" />`)
    .replace(/<meta property="og:description" content="[^"]*"\s*\/>/, `<meta property="og:description" content="${escHtml(description)}" />`)
    .replace(/<meta property="og:url" content="[^"]*"\s*\/>/, `<meta property="og:url" content="${escHtml(shareUrl)}" />`)
    .replace(/<meta property="og:image" content="[^"]*"\s*\/>/, `<meta property="og:image" content="${escHtml(ogImageUrl)}" />`)
    .replace(/<meta property="og:image:alt" content="[^"]*"\s*\/>/, `<meta property="og:image:alt" content="${escHtml(title)}" />`)
    .replace(/<meta name="twitter:title" content="[^"]*"\s*\/>/, `<meta name="twitter:title" content="${escHtml(title)}" />`)
    .replace(/<meta name="twitter:description" content="[^"]*"\s*\/>/, `<meta name="twitter:description" content="${escHtml(description)}" />`)
    .replace(/<meta name="twitter:image" content="[^"]*"\s*\/>/, `<meta name="twitter:image" content="${escHtml(ogImageUrl)}" />`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/>/, `<link rel="canonical" href="${escHtml(shareUrl)}" />`);
}

function wrapResponse(res) {
  let code = 200;
  return {
    setHeader: (k, v) => res.setHeader(k, v),
    status(c) {
      code = c;
      return this;
    },
    json(body) {
      res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    },
    send(body) {
      res.writeHead(code);
      res.end(body);
    },
  };
}

const API_ROUTES = {
  "/api/audit": auditHandler,
  "/api/badge": badgeHandler,
  "/api/og": ogHandler,
  "/api/image": imageHandler,
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (url.pathname in API_ROUTES) {
    const query = Object.fromEntries(url.searchParams.entries());
    const vercelReq = Object.assign(req, { query });
    const vercelRes = wrapResponse(res);
    try {
      await API_ROUTES[url.pathname](vercelReq, vercelRes);
    } catch (err) {
      res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
    }
    return;
  }

  // Pretty shareable report URLs (/check/example.com or /?url=...) with dynamic OG/Twitter meta tags
  const checkTarget = extractCheckTarget(url);
  if (url.pathname === "/" || url.pathname.startsWith("/check/")) {
    if (checkTarget) {
      const asBot = url.searchParams.get("as") || "";
      // Redirect ugly /?url=https%3A%2F%2Fexample.com links to clean /check/example.com when target has no query string
      if (url.pathname === "/") {
        try {
          const norm = normalizeTargetUrl(checkTarget);
          if (!norm.includes("?")) {
            const cleanPath = toCleanShareUrl(norm, asBot).slice(SITE_ORIGIN.length);
            res.writeHead(302, { location: cleanPath });
            res.end();
            return;
          }
        } catch {
          // fall through to render page which shows inline validation error
        }
      }
      const html = await renderShareHtml(checkTarget, asBot, req.headers["user-agent"]);
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
      res.end(html);
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" });
    res.end(indexTemplate);
    return;
  }

  const relPath = url.pathname.replace(/^\/+/, "");
  const filePath = path.resolve(PUBLIC_DIR, relPath);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    const data = await fsp.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const cacheHeader = url.searchParams.has("v")
      ? "public, max-age=31536000, immutable"
      : "public, max-age=60";
    res.writeHead(200, {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "cache-control": cacheHeader,
    });
    res.end(data);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`shipcard-web listening on http://${HOST}:${PORT}`);
});
