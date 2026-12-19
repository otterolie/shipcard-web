const form = document.getElementById("audit-form");
const urlInput = document.getElementById("url-input");
const botSelect = document.getElementById("bot-select");
const submitBtn = document.getElementById("submit-btn");
const statusBanner = document.getElementById("status-banner");
const resultsEl = document.getElementById("results");
const themeToggle = document.getElementById("theme-toggle");

const DEFAULT_SAMPLE_URL = "https://otterolie.github.io/shipcard/";
const SOCIAL_PLATFORMS = new Set(["x", "linkedin", "meta", "bluesky", "mastodon", "pinterest"]);
const MESSAGING_PLATFORMS = new Set(["slack", "discord", "whatsapp", "telegram", "imessage"]);

const ICONS = {
  check: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true"><path d="M4 12.5 9.5 18 20 6" /></svg>`,
  x: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg>`,
  warn: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M12 3 2 20h20L12 3Zm0 6v5m0 3.5v.5" /></svg>`,
  info: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 10v6m0-9v.5" /></svg>`,
  copy: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><rect x="9" y="9" width="11" height="11" /><path d="M5 15H4V4h11v1" /></svg>`,
  ext: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M14 4h6v6M20 4 10 14M18 13v7H4V6h7" /></svg>`,
};

let activeFilter = "all";

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return "unknown";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function hostnameOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url || "";
  }
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return "https://your-domain.com";
  }
}

function toCleanShareUrl(rawUrl, asBot) {
  const cleaned = String(rawUrl || "").trim();
  const normalized = /^[a-z][a-z0-9+.-]*:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  if (normalized.includes("?")) {
    const qs = new URLSearchParams({ url: normalized });
    if (asBot) qs.set("as", asBot);
    return `${window.location.origin}/?${qs.toString()}`;
  }
  const pathPart = normalized.replace(/^https:\/\//i, "").replace(/\/$/, "");
  const qs = asBot ? `?as=${encodeURIComponent(asBot)}` : "";
  return `${window.location.origin}/check/${pathPart}${qs}`;
}

function previewImageSrc(rawImgUrl) {
  if (!rawImgUrl) return "";
  if (/^http:\/\//i.test(rawImgUrl)) {
    return `/api/image?url=${encodeURIComponent(rawImgUrl)}`;
  }
  return rawImgUrl;
}

function setActiveSample(url) {
  const norm = String(url || "").replace(/\/+$/, "").toLowerCase();
  document.querySelectorAll(".sample-btn").forEach((btn) => {
    const target = String(btn.dataset.url || "").replace(/\/+$/, "").toLowerCase();
    btn.classList.toggle("active", target === norm);
  });
}

function showLoading(url, bot) {
  statusBanner.className = "status-strip";
  statusBanner.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>Auditing <code>${esc(url)}</code>${bot ? ` as ${esc(bot)}` : ""} — 11 platforms, real image bytes, robots.txt, sitemap, llms.txt…</span>`;
  submitBtn.disabled = true;
}

function showError(message) {
  statusBanner.className = "status-strip error";
  statusBanner.innerHTML = `${ICONS.x}<span><strong>Audit failed:</strong> ${esc(message)}</span>`;
  submitBtn.disabled = false;
}

function clearStatus() {
  statusBanner.className = "status-strip hidden";
  statusBanner.innerHTML = "";
  submitBtn.disabled = false;
}

async function copyText(text, button) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand("copy");
      ta.remove();
    } catch {
      ok = false;
    }
  }
  if (ok && button) {
    const labelEl = button.querySelector(".btn-label") || button;
    const prev = labelEl.textContent;
    labelEl.textContent = "COPIED";
    setTimeout(() => {
      labelEl.textContent = prev;
    }, 1400);
  }
}

async function runAudit(rawUrl, asBot, updateHistory = true) {
  const cleaned = rawUrl.trim();
  if (!cleaned) return;

  urlInput.value = cleaned;
  botSelect.value = asBot || "";
  setActiveSample(cleaned);
  showLoading(cleaned, asBot);

  if (updateHistory) {
    window.history.replaceState({}, "", toCleanShareUrl(cleaned, asBot));
  }

  try {
    const endpoint = new URL("/api/audit", window.location.origin);
    endpoint.searchParams.set("url", cleaned);
    if (asBot) endpoint.searchParams.set("as", asBot);

    const res = await fetch(endpoint.toString());
    const data = await res.json().catch(() => ({ error: `Unexpected HTTP ${res.status}` }));
    if (!res.ok) {
      showError(data.error || `Request failed with HTTP ${res.status}`);
      return;
    }

    activeFilter = "all";
    clearStatus();
    renderResults(data, updateHistory);
  } catch (err) {
    showError(err instanceof Error ? err.message : "Network error while contacting audit API.");
  }
}

function renderResults(data, updateHistory) {
  const { summary, meta, image, discoverability, crawlers, fixes, warnings } = data;
  const searchCrawlers = crawlers.filter((c) => c.purpose === "search");
  const trainingCrawlers = crawlers.filter((c) => c.purpose === "training");
  const blockedSearchCount = searchCrawlers.filter((c) => !c.allowed).length;

  const host = hostnameOf(data.inputUrl || data.finalUrl);
  const origin = originOf(data.finalUrl);
  const shareSource = data.inputUrl || data.finalUrl;
  const shareUrl = toCleanShareUrl(shareSource, data.bot?.id || "");
  const redirected =
    data.inputUrl &&
    data.finalUrl &&
    data.inputUrl.replace(/\/+$/, "") !== data.finalUrl.replace(/\/+$/, "");
  if (updateHistory && window.location.href !== shareUrl) {
    window.history.replaceState({}, "", shareUrl);
  }
  if (updateHistory) {
    document.title = `${host} scored ${summary.score}/100 — shipcard`;
  }

  const badgeMarkdown = `![shipcard score](${window.location.origin}/api/badge?url=${encodeURIComponent(shareSource)})`;
  const xShareUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(`${host} scored ${summary.score}/100 on shipcard`)}&url=${encodeURIComponent(shareUrl)}`;

  const imageTone =
    image?.found && image.width >= 1200 && image.height >= 630 && image.whatsappSafe !== false
      ? "tone-pass"
      : image?.found
        ? "tone-warn"
        : "tone-fail";
  const imageSummary = image?.found
    ? `${image.width}×${image.height} ${(image.format || "img").toUpperCase()} · ${formatBytes(image.sizeBytes)}`
    : "Missing";

  const missingImage = !image?.found || warnings.some((w) => w.code === "missing-og-image" || w.code === "og-image-too-small");
  const missingLlms = discoverability && !discoverability.llmsTxt.found;
  const warnPlatformCount = data.platforms.filter((p) => p.warnings.length > 0).length;

  resultsEl.innerHTML = `
    <section class="summary-band" aria-label="Audit score summary">
      <div class="score-cell">
        <div class="score-readout">
          <span class="score-value ${summary.status}">${summary.score}</span>
          <span class="score-max">/100</span>
        </div>
        <div class="meter">
          <div class="meter-track" role="progressbar" aria-valuenow="${summary.score}" aria-valuemin="0" aria-valuemax="100">
            <div class="meter-fill ${summary.status}" style="width: ${Math.max(0, Math.min(100, summary.score))}%"></div>
          </div>
          <div class="meter-ticks">
            <span>0</span>
            <span>${summary.status.toUpperCase()}${summary.potentialGain > 0 ? ` · +${summary.potentialGain} FIXABLE` : ""}</span>
            <span>100</span>
          </div>
        </div>
      </div>

      <div class="verdict-cell">
        <div>
          <div class="verdict-url">${esc(shareSource)}${data.bot ? ` · AS ${esc(data.bot.label.toUpperCase())}` : ""}</div>
          ${redirected ? `<div class="verdict-redirect">Redirected → ${esc(data.finalUrl)}</div>` : ""}
          <h2 class="verdict-title">${esc(meta.title || "(No title tag or og:title found)")}</h2>
        </div>

        <div class="spec-row">
          <div class="spec-item">
            <span class="spec-key">OG Image</span>
            <span class="spec-val ${imageTone}">${esc(imageSummary)}</span>
          </div>
          <div class="spec-item">
            <span class="spec-key">robots.txt</span>
            <span class="spec-val ${discoverability?.robotsTxt.found ? "tone-pass" : "tone-info"}">${discoverability?.robotsTxt.found ? `${ICONS.check} Present` : "Absent"}</span>
          </div>
          <div class="spec-item">
            <span class="spec-key">Sitemap / llms.txt</span>
            <span class="spec-val ${discoverability?.sitemap.found && discoverability?.llmsTxt.found ? "tone-pass" : "tone-warn"}">${discoverability?.sitemap.found ? "XML" : "No XML"} · ${discoverability?.llmsTxt.found ? "llms" : "No llms"}</span>
          </div>
          <div class="spec-item">
            <span class="spec-key">AI Search Bots</span>
            <span class="spec-val ${blockedSearchCount === 0 ? "tone-pass" : "tone-fail"}">${blockedSearchCount === 0 ? `${ICONS.check} All allowed` : `${ICONS.x} ${blockedSearchCount} blocked`}</span>
          </div>
        </div>
      </div>

      <div class="action-cell">
        <button type="button" class="action-row-btn" data-copy="${esc(shareUrl)}">
          <span class="btn-label">Copy share link</span>
          ${ICONS.copy}
        </button>
        <button type="button" class="action-row-btn" data-copy="${esc(badgeMarkdown)}">
          <span class="btn-label">Copy README badge</span>
          ${ICONS.copy}
        </button>
        <a class="action-row-btn" href="${esc(xShareUrl)}" target="_blank" rel="noreferrer">
          <span class="btn-label">Share on X</span>
          ${ICONS.ext}
        </a>
      </div>
    </section>

    <section class="band" aria-label="Platform card previews">
      <div class="band-header">
        <div>
          <h2 class="band-title">11-PLATFORM CARD PROOFS</h2>
          <span class="band-meta">Rendered from live metadata &amp; fetched image geometry</span>
        </div>
        <div class="filter-bar" id="platform-tabs" role="tablist">
          <button type="button" class="filter-btn active" data-filter="all" role="tab" aria-selected="true">All (${data.platforms.length})</button>
          <button type="button" class="filter-btn" data-filter="social" role="tab" aria-selected="false">Social</button>
          <button type="button" class="filter-btn" data-filter="messaging" role="tab" aria-selected="false">Messaging</button>
          <button type="button" class="filter-btn" data-filter="warnings" role="tab" aria-selected="false">Warnings (${warnPlatformCount})</button>
        </div>
      </div>
      <div id="preview-matrix" class="preview-matrix"></div>
    </section>

    <section class="band" aria-label="Search and AI crawler ledger">
      <div class="band-header">
        <div>
          <h2 class="band-title">SEARCH &amp; AI CRAWLER LEDGER</h2>
          <span class="band-meta">RFC 9309 robots.txt evaluation, X-Robots-Tag headers, and structured data</span>
        </div>
      </div>

      <div class="signals-strip">
        <div class="signal-cell">
          <span class="spec-key" style="margin:0">LANG</span>
          <strong class="${data.signals?.lang ? "tone-pass" : "tone-warn"}">${esc(data.signals?.lang || "missing")}</strong>
        </div>
        <div class="signal-cell">
          <span class="spec-key" style="margin:0">JSON-LD</span>
          <strong class="${data.signals?.structuredData?.length ? "tone-pass" : "tone-info"}">${esc(data.signals?.structuredData?.length ? data.signals.structuredData.join(", ") : "none")}</strong>
        </div>
        <div class="signal-cell">
          <span class="spec-key" style="margin:0">ROBOTS / X-ROBOTS</span>
          <strong class="${data.signals?.robots?.length ? "tone-warn" : "tone-pass"}">${esc(data.signals?.robots?.length ? data.signals.robots.join(", ") : "indexable")}</strong>
        </div>
        <div class="signal-cell">
          <span class="spec-key" style="margin:0">WHATSAPP 600 KB</span>
          <strong class="${image?.whatsappSafe === false ? "tone-fail" : image?.whatsappSafe === true ? "tone-pass" : "tone-info"}">${image?.whatsappSafe === true ? "safe" : image?.whatsappSafe === false ? "too large" : "n/a"}</strong>
        </div>
      </div>

      ${renderDiscoveryWarnings(discoverability, warnings)}

      <div class="ledger-split">
        <div class="ledger-col">
          <div class="ledger-head">
            <span>Search &amp; AI Citation</span>
            <span>${searchCrawlers.filter((c) => c.allowed).length}/${searchCrawlers.length} allowed</span>
          </div>
          <table class="ledger-table">
            <tbody>
              ${searchCrawlers
                .map(
                  (c) => `
                <tr>
                  <td class="ledger-token">${esc(c.token)}</td>
                  <td class="ledger-role">${esc(c.role)}</td>
                  <td class="ledger-state ${c.allowed ? "tone-pass" : "tone-fail"}">${c.allowed ? "ALLOWED" : "BLOCKED"}</td>
                </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>

        <div class="ledger-col">
          <div class="ledger-head">
            <span>AI Training (Optional)</span>
            <span>${trainingCrawlers.filter((c) => c.allowed).length}/${trainingCrawlers.length} allowed</span>
          </div>
          <table class="ledger-table">
            <tbody>
              ${trainingCrawlers
                .map(
                  (c) => `
                <tr>
                  <td class="ledger-token">${esc(c.token)}</td>
                  <td class="ledger-role">${esc(c.role)}</td>
                  <td class="ledger-state ${c.allowed ? "tone-pass" : "tone-warn"}">${c.allowed ? "ALLOWED" : "BLOCKED"}</td>
                </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="band" aria-label="Prioritized fixes and CLI commands">
      <div class="band-header">
        <div>
          <h2 class="band-title">FIXES &amp; ONE-COMMAND REMEDIES</h2>
          <span class="band-meta">${fixes.length > 0 ? `${fixes.length} action(s) ordered by score gain` : "All core card checks pass — wire shipcard into builds or your AI agent"}</span>
        </div>
      </div>

      ${
        fixes.length > 0
          ? `<div class="fix-sheet">
              ${fixes
                .map(
                  (f) => `
                <div class="fix-item">
                  <div class="fix-gain ${f.weight ? "" : "zero"}">${f.weight ? `+${f.weight}` : "TIP"}</div>
                  <div class="fix-detail">
                    <div class="fix-heading">${esc(f.label)}</div>
                    ${f.explain ? `<p class="fix-copy">${esc(f.explain)}</p>` : ""}
                    ${f.how ? `<p class="fix-copy">${esc(f.how)}</p>` : ""}
                    ${
                      f.snippet
                        ? `<div class="cmd-box"><span>${esc(f.snippet)}</span><button type="button" class="copy-cmd" data-copy="${esc(f.snippet)}">Copy</button></div>`
                        : ""
                    }
                  </div>
                </div>`,
                )
                .join("")}
            </div>`
          : ""
      }

      <div class="cli-matrix">
        ${
          missingImage
            ? `<div class="cli-cell priority">
                <h3>Generate 1200×630 OG PNG</h3>
                <p>Writes a sub-600 KB PNG into <code>public/og.png</code> or Next.js <code>app/opengraph-image.png</code>.</p>
                <div class="cmd-box"><span>npx @otterolie/shipcard og-image --site ${esc(host)}</span><button type="button" class="copy-cmd" data-copy="npx @otterolie/shipcard og-image --site ${esc(host)}">Copy</button></div>
              </div>`
            : ""
        }
        ${
          missingLlms
            ? `<div class="cli-cell priority">
                <h3>Generate /llms.txt</h3>
                <p>Builds a valid <code>/llms.txt</code> from your site so ChatGPT, Claude, and Perplexity index key routes.</p>
                <div class="cmd-box"><span>npx @otterolie/shipcard llms init --site-url ${esc(origin)}</span><button type="button" class="copy-cmd" data-copy="npx @otterolie/shipcard llms init --site-url ${esc(origin)}">Copy</button></div>
              </div>`
            : ""
        }
        <div class="cli-cell">
          <h3>Wire MCP + Agent Skill</h3>
          <p>Let Claude Code, Cursor, or Antigravity audit builds, generate OG images, and edit framework source files.</p>
          <div class="cmd-box"><span>npx @otterolie/shipcard init --all</span><button type="button" class="copy-cmd" data-copy="npx @otterolie/shipcard init --all">Copy</button></div>
        </div>
        <div class="cli-cell">
          <h3>Audit local builds offline</h3>
          <p>Checks 1,000 pages in ~160 ms, or runs automatically in Astro, Vite, and GitHub Actions.</p>
          <div class="cmd-box"><span>npx @otterolie/shipcard . --offline</span><button type="button" class="copy-cmd" data-copy="npx @otterolie/shipcard . --offline">Copy</button></div>
        </div>
      </div>

      <div class="refresh-strip">
        <span>REFRESH PLATFORM CACHES:</span>
        <a href="https://developers.facebook.com/tools/debug/?q=${encodeURIComponent(data.finalUrl)}" target="_blank" rel="noreferrer">Facebook Sharing Debugger</a>
        <a href="https://www.linkedin.com/post-inspector/inspect/${encodeURIComponent(data.finalUrl)}" target="_blank" rel="noreferrer">LinkedIn Post Inspector</a>
      </div>
    </section>
  `;

  renderPlatformCards(data);

  document.querySelectorAll("#platform-tabs .filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter || "all";
      document.querySelectorAll("#platform-tabs .filter-btn").forEach((b) => {
        const isCurrent = b === btn;
        b.classList.toggle("active", isCurrent);
        b.setAttribute("aria-selected", String(isCurrent));
      });
      renderPlatformCards(data);
    });
  });

  resultsEl.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", () => copyText(btn.dataset.copy || "", btn));
  });
}

function renderDiscoveryWarnings(discoverability, pageWarnings) {
  const combined = [
    ...(discoverability?.warnings ?? []),
    ...pageWarnings.filter((w) => /^(meta-robots-|x-robots-tag-|robots-|jsonld-|html-lang-)/.test(w.code)),
  ];
  if (combined.length === 0) return "";

  return `<div class="discovery-notes">
    ${combined
      .map((w) => {
        const icon = w.severity === "error" ? ICONS.x : w.severity === "warning" ? ICONS.warn : ICONS.info;
        return `<div class="proof-note sev-${esc(w.severity)}">${icon}<span><strong>[${esc(w.code)}]</strong> ${esc(w.message)}${w.hint ? ` — ${esc(w.hint)}` : ""}</span></div>`;
      })
      .join("")}
  </div>`;
}

function renderPlatformCards(data) {
  const grid = document.getElementById("preview-matrix");
  if (!grid) return;

  const filtered = data.platforms.filter((p) => {
    if (activeFilter === "social") return SOCIAL_PLATFORMS.has(p.platform);
    if (activeFilter === "messaging") return MESSAGING_PLATFORMS.has(p.platform);
    if (activeFilter === "warnings") return p.warnings.length > 0;
    return true;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="proof-cell"><p class="band-meta">No platforms match this filter.</p></div>`;
    return;
  }

  const fallbackDomain = hostnameOf(data.finalUrl);

  grid.innerHTML = filtered
    .map((p) => {
      const imgUrl = p.image?.url;
      const renderedSrc = previewImageSrc(imgUrl);
      const proxyUrl = imgUrl ? `/api/image?url=${encodeURIComponent(imgUrl)}` : "";
      const layoutClass = p.cardLayout === "summary" ? "layout-summary" : "";
      const domain = p.url ? hostnameOf(p.url) : fallbackDomain;

      const mediaHtml =
        p.cardLayout === "none"
          ? ""
          : `<div class="specimen-media">
              ${
                renderedSrc
                  ? `<img src="${esc(renderedSrc)}" data-proxy="${esc(proxyUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
                  : `<div class="specimen-empty"><strong>NO og:image TAG</strong><span>This page publishes no social image — platforms show text only</span></div>`
              }
            </div>`;

      const warningsHtml =
        p.warnings.length > 0
          ? `<ul class="proof-notes">${p.warnings
              .map((w) => {
                const icon = w.severity === "error" ? ICONS.x : w.severity === "warning" ? ICONS.warn : ICONS.info;
                return `<li class="proof-note sev-${esc(w.severity)}">${icon}<span>${esc(w.message)}</span></li>`;
              })
              .join("")}</ul>`
          : "";

      return `
        <article class="proof-cell">
          <div class="proof-cell-head">
            <span class="proof-platform">${esc(p.label)}</span>
            <span class="proof-layout">${esc(p.cardLayout)}</span>
          </div>
          <div class="specimen platform-${esc(p.platform)} ${layoutClass}">
            ${mediaHtml}
            <div class="specimen-body">
              <div class="specimen-host">${esc(p.siteName || domain)}</div>
              <h3 class="specimen-title">${esc(p.title?.value || "(No title)")}</h3>
              ${p.description?.value ? `<p class="specimen-desc">${esc(p.description.value)}</p>` : ""}
            </div>
          </div>
          ${warningsHtml}
        </article>
      `;
    })
    .join("");

  grid.querySelectorAll("img[data-proxy]").forEach((img) => {
    img.addEventListener("error", () => {
      const proxy = img.getAttribute("data-proxy");
      if (proxy && !img.dataset.retried && !img.src.includes("/api/image?")) {
        img.dataset.retried = "1";
        img.src = proxy;
        return;
      }
      const fallback = document.createElement("div");
      fallback.className = "specimen-empty";
      fallback.innerHTML = "<strong>IMAGE UNREACHABLE</strong><span>Remote host blocked or failed to return image bytes</span>";
      img.replaceWith(fallback);
    });
  });
}

themeToggle?.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem("shipcard-theme", next);
  } catch {
    // ignore storage errors
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", next === "dark" ? "#0b0b09" : "#f1ece0");
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  runAudit(urlInput.value, botSelect.value, true);
});

document.querySelectorAll(".sample-btn").forEach((chip) => {
  chip.addEventListener("click", () => {
    runAudit(chip.dataset.url || "", botSelect.value, true);
  });
});

// Boot: honor /check/<target> or ?url=, else pre-load a live sample inspection immediately
const initialParams = new URLSearchParams(window.location.search);
const pathMatch = window.location.pathname.startsWith("/check/")
  ? decodeURIComponent(window.location.pathname.slice("/check/".length)).trim()
  : "";
const explicitUrl = pathMatch || initialParams.get("url") || "";
const initialBot = initialParams.get("as") || "";

if (explicitUrl) {
  runAudit(explicitUrl, initialBot, !pathMatch);
} else {
  runAudit(DEFAULT_SAMPLE_URL, "", false);
}
