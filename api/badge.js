import { runLiveAudit } from "../lib/run-audit.js";

function renderBadgeSvg(label, value, color) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const labelW = label.length * 6.8 + 16;
  const valueW = value.length * 7.2 + 16;
  const totalW = Math.round(labelW + valueW);
  const lx = Math.round(labelW / 2);
  const vx = Math.round(labelW + valueW / 2);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="20" role="img" aria-label="${esc(label)}: ${esc(value)}">
  <linearGradient id="g" x2="0" y2="100%">
    <stop offset="0" stop-color="#fff" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r"><rect width="${totalW}" height="20" rx="4" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${Math.round(labelW)}" height="20" fill="#18181b"/>
    <rect x="${Math.round(labelW)}" width="${Math.round(valueW)}" height="20" fill="${color}"/>
    <rect width="${totalW}" height="20" fill="url(#g)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
    <text x="${lx}" y="14">${esc(label)}</text>
    <text x="${vx}" y="14" font-weight="bold">${esc(value)}</text>
  </g>
</svg>`;
}

export default async function handler(req, res) {
  const rawUrl = Array.isArray(req.query?.url) ? req.query.url[0] : req.query?.url;
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");

  if (!rawUrl) {
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.status(400).send(renderBadgeSvg("shipcard", "missing url", "#71717a"));
  }

  try {
    const result = await runLiveAudit(rawUrl, { timeoutMs: 7000 });
    const { score, status } = result.summary;
    const color = status === "pass" ? "#059669" : status === "warn" ? "#d97706" : "#dc2626";
    res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=3600");
    return res.status(200).send(renderBadgeSvg("shipcard", `${score}/100`, color));
  } catch {
    res.setHeader("Cache-Control", "public, max-age=120");
    return res.status(200).send(renderBadgeSvg("shipcard", "unreachable", "#71717a"));
  }
}
