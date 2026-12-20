const form = document.getElementById("audit-form");
const urlInput = document.getElementById("url-input");
const botSelect = document.getElementById("bot-select");
const submitBtn = document.getElementById("submit-btn");
const statusBanner = document.getElementById("status-banner");
const resultsEl = document.getElementById("results");
const themeToggle = document.getElementById("theme-toggle");

const DEFAULT_SAMPLE_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const SOCIAL_PLATFORMS = new Set(["x", "linkedin", "meta", "bluesky", "mastodon", "pinterest"]);
const MESSAGING_PLATFORMS = new Set(["slack", "discord", "whatsapp", "telegram", "imessage"]);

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
  document.querySelectorAll(".example-btn").forEach((btn) => {
    const target = String(btn.dataset.url || "").replace(/\/+$/, "").toLowerCase();
    btn.classList.toggle("active", target === norm);
  });
}

function showLoading(url, bot) {
  statusBanner.className = "notice";
  statusBanner.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>Checking <code>${esc(url)}</code>${bot ? ` as ${esc(bot)}` : ""}…</span>`;
  submitBtn.disabled = true;
}

function showError(message) {
  statusBanner.className = "notice error";
  statusBanner.innerHTML = `<span><strong>Could not check URL:</strong> ${esc(message)}</span>`;
  submitBtn.disabled = false;
}

function clearStatus() {
  statusBanner.className = "notice hidden";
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
    const prev = button.textContent;
    button.textContent = "Copied";
    setTimeout(() => {
      button.textContent = prev;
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
    showError(err instanceof Error ? err.message : "Network error while contacting API.");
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
    document.title = `${host} (${summary.score}/100) — shipcard`;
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
    ? `${image.width}×${image.height} ${(image.format || "img").toUpperCase()} (${formatBytes(image.sizeBytes)})`
    : "Missing";

  const missingImage = !image?.found || warnings.some((w) => w.code === "missing-og-image" || w.code === "og-image-too-small");
  const missingLlms = discoverability && !discoverability.llmsTxt.found;
  const warnPlatformCount = data.platforms.filter((p) => p.warnings.length > 0).length;

  resultsEl.innerHTML = `
    <section class="summary-card" aria-label="Score summary">
      <div class="summary-top">
        <div class="summary-main">
          <div class="score-badge ${summary.status}">
            <span class="score-num">${summary.score}</span>
            <span class="score-label">${esc(summary.status)}</span>
          </div>
          <div class="summary-info">
            <div class="summary-url">${esc(shareSource)}${data.bot ? ` · as ${esc(data.bot.label)}` : ""}</div>
            ${redirected ? `<div class="summary-redirect">Redirected to ${esc(data.finalUrl)}</div>` : ""}
            <h2 class="summary-title">${esc(meta.title || "(No title tag or og:title found)")}</h2>
            ${summary.potentialGain > 0 ? `<div class="summary-gain">+${summary.potentialGain} points fixable from the list below</div>` : ""}
          </div>
        </div>

        <div class="summary-actions">
          <button type="button" class="btn-secondary" data-copy="${esc(shareUrl)}">Copy link</button>
          <button type="button" class="btn-secondary" data-copy="${esc(badgeMarkdown)}">README badge</button>
          <a class="btn-secondary" href="${esc(xShareUrl)}" target="_blank" rel="noreferrer">Share</a>
        </div>
      </div>

      <div class="facts-grid">
        <div class="fact">
          <span class="fact-key">og:image</span>
          <span class="fact-val ${imageTone}">${esc(imageSummary)}</span>
        </div>
        <div class="fact">
          <span class="fact-key">robots.txt</span>
          <span class="fact-val ${discoverability?.robotsTxt.found ? "tone-pass" : "tone-info"}">${discoverability?.robotsTxt.found ? "Found" : "Missing"}</span>
        </div>
        <div class="fact">
          <span class="fact-key">Sitemap / llms.txt</span>
          <span class="fact-val ${discoverability?.sitemap.found && discoverability?.llmsTxt.found ? "tone-pass" : "tone-warn"}">${discoverability?.sitemap.found ? "Sitemap" : "No sitemap"} · ${discoverability?.llmsTxt.found ? "llms.txt" : "No llms.txt"}</span>
        </div>
        <div class="fact">
          <span class="fact-key">AI search crawlers</span>
          <span class="fact-val ${blockedSearchCount === 0 ? "tone-pass" : "tone-fail"}">${blockedSearchCount === 0 ? "All allowed" : `${blockedSearchCount} blocked`}</span>
        </div>
      </div>
    </section>

    <section aria-label="Platform previews">
      <div class="section-head">
        <div>
          <h2>Platform previews</h2>
          <p class="section-sub">Approximate link cards rendered from live tags and fetched image dimensions.</p>
        </div>
        <div class="tabs" id="platform-tabs" role="tablist">
          <button type="button" class="tab-btn active" data-filter="all" role="tab" aria-selected="true">All (${data.platforms.length})</button>
          <button type="button" class="tab-btn" data-filter="social" role="tab" aria-selected="false">Social</button>
          <button type="button" class="tab-btn" data-filter="messaging" role="tab" aria-selected="false">Messaging</button>
          <button type="button" class="tab-btn" data-filter="warnings" role="tab" aria-selected="false">Warnings (${warnPlatformCount})</button>
        </div>
      </div>
      <div id="preview-grid" class="preview-grid"></div>
    </section>

    <section aria-label="Search and AI crawlers">
      <div class="section-head">
        <div>
          <h2>Search &amp; AI crawlers</h2>
          <p class="section-sub">Evaluated against <code>robots.txt</code>, <code>X-Robots-Tag</code> headers, and page metadata.</p>
        </div>
      </div>

      <div class="signals-row">
        <div class="signal-pill"><span>lang</span><strong class="${data.signals?.lang ? "tone-pass" : "tone-warn"}">${esc(data.signals?.lang || "missing")}</strong></div>
        <div class="signal-pill"><span>JSON-LD</span><strong class="${data.signals?.structuredData?.length ? "tone-pass" : "tone-info"}">${esc(data.signals?.structuredData?.length ? data.signals.structuredData.join(", ") : "none")}</strong></div>
        <div class="signal-pill"><span>robots</span><strong class="${data.signals?.robots?.length ? "tone-warn" : "tone-pass"}">${esc(data.signals?.robots?.length ? data.signals.robots.join(", ") : "indexable")}</strong></div>
        <div class="signal-pill"><span>WhatsApp (&le;600 KB)</span><strong class="${image?.whatsappSafe === false ? "tone-fail" : image?.whatsappSafe === true ? "tone-pass" : "tone-info"}">${image?.whatsappSafe === true ? "ok" : image?.whatsappSafe === false ? "too large" : "n/a"}</strong></div>
      </div>

      ${renderDiscoveryWarnings(discoverability, warnings)}

      <div class="crawler-grid">
        <div class="table-card">
          <div class="table-card-head">
            <span>Search &amp; AI citations</span>
            <span>${searchCrawlers.filter((c) => c.allowed).length}/${searchCrawlers.length} allowed</span>
          </div>
          <table class="crawler-table">
            <tbody>
              ${searchCrawlers
                .map(
                  (c) => `
                <tr>
                  <td class="crawler-token">${esc(c.token)}</td>
                  <td class="crawler-role">${esc(c.role)}</td>
                  <td class="crawler-status"><span class="pill ${c.allowed ? "pill-pass" : "pill-fail"}">${c.allowed ? "Allowed" : "Blocked"}</span></td>
                </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>

        <div class="table-card">
          <div class="table-card-head">
            <span>AI training (optional)</span>
            <span>${trainingCrawlers.filter((c) => c.allowed).length}/${trainingCrawlers.length} allowed</span>
          </div>
          <table class="crawler-table">
            <tbody>
              ${trainingCrawlers
                .map(
                  (c) => `
                <tr>
                  <td class="crawler-token">${esc(c.token)}</td>
                  <td class="crawler-role">${esc(c.role)}</td>
                  <td class="crawler-status"><span class="pill ${c.allowed ? "pill-pass" : "pill-warn"}">${c.allowed ? "Allowed" : "Blocked"}</span></td>
                </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section aria-label="Fixes and CLI commands">
      <div class="section-head">
        <div>
          <h2>Fixes &amp; CLI</h2>
          <p class="section-sub">${fixes.length > 0 ? `${fixes.length} suggested fix${fixes.length === 1 ? "" : "es"}, sorted by score impact.` : "All core card checks passed. Run shipcard locally or in CI to keep it that way."}</p>
        </div>
      </div>

      ${
        fixes.length > 0
          ? `<div class="fixes-list">
              ${fixes
                .map(
                  (f) => `
                <div class="fix-card">
                  <div class="fix-pts ${f.weight ? "" : "tip"}">${f.weight ? `+${f.weight}` : "tip"}</div>
                  <div class="fix-body">
                    <div class="fix-title">${esc(f.label)}</div>
                    ${f.explain ? `<p class="fix-desc">${esc(f.explain)}</p>` : ""}
                    ${f.how ? `<p class="fix-desc">${esc(f.how)}</p>` : ""}
                    ${
                      f.snippet
                        ? `<div class="code-line"><span>${esc(f.snippet)}</span><button type="button" class="copy-btn" data-copy="${esc(f.snippet)}">Copy</button></div>`
                        : ""
                    }
                  </div>
                </div>`,
                )
                .join("")}
            </div>`
          : ""
      }

      <div class="cli-grid">
        ${
          missingImage
            ? `<div class="cli-card">
                <h3>Generate a 1200×630 og:image</h3>
                <p>Creates a PNG under 600 KB in <code>public/og.png</code> or <code>app/opengraph-image.png</code>.</p>
                <div class="code-line"><span>npx @otterolie/shipcard og-image --site ${esc(host)}</span><button type="button" class="copy-btn" data-copy="npx @otterolie/shipcard og-image --site ${esc(host)}">Copy</button></div>
              </div>`
            : ""
        }
        ${
          missingLlms
            ? `<div class="cli-card">
                <h3>Generate /llms.txt</h3>
                <p>Scans your built site or sitemap and writes a valid <code>/llms.txt</code>.</p>
                <div class="code-line"><span>npx @otterolie/shipcard llms init --site-url ${esc(origin)}</span><button type="button" class="copy-btn" data-copy="npx @otterolie/shipcard llms init --site-url ${esc(origin)}">Copy</button></div>
              </div>`
            : ""
        }
        <div class="cli-card">
          <h3>Run locally before deploy</h3>
          <p>Checks built HTML folders offline in milliseconds, or plugs into Astro, Vite, and GitHub Actions.</p>
          <div class="code-line"><span>npx @otterolie/shipcard . --offline</span><button type="button" class="copy-btn" data-copy="npx @otterolie/shipcard . --offline">Copy</button></div>
        </div>
        <div class="cli-card">
          <h3>Add MCP server &amp; agent skill</h3>
          <p>Lets Claude Code, Cursor, or other coding agents audit builds and fix your source files.</p>
          <div class="code-line"><span>npx @otterolie/shipcard init --all</span><button type="button" class="copy-btn" data-copy="npx @otterolie/shipcard init --all">Copy</button></div>
        </div>
      </div>

      <div class="refresh-row">
        <span>Refresh cached previews:</span>
        <a href="https://developers.facebook.com/tools/debug/?q=${encodeURIComponent(data.finalUrl)}" target="_blank" rel="noreferrer">Facebook Sharing Debugger</a>
        <a href="https://www.linkedin.com/post-inspector/inspect/${encodeURIComponent(data.finalUrl)}" target="_blank" rel="noreferrer">LinkedIn Post Inspector</a>
      </div>
    </section>
  `;

  renderPlatformCards(data);

  document.querySelectorAll("#platform-tabs .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter || "all";
      document.querySelectorAll("#platform-tabs .tab-btn").forEach((b) => {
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
      .map(
        (w) =>
          `<div class="note-item sev-${esc(w.severity)}"><strong>${esc(w.code)}</strong>: ${esc(w.message)}${w.hint ? ` — ${esc(w.hint)}` : ""}</div>`,
      )
      .join("")}
  </div>`;
}

function renderPlatformCards(data) {
  const grid = document.getElementById("preview-grid");
  if (!grid) return;

  const filtered = data.platforms.filter((p) => {
    if (activeFilter === "social") return SOCIAL_PLATFORMS.has(p.platform);
    if (activeFilter === "messaging") return MESSAGING_PLATFORMS.has(p.platform);
    if (activeFilter === "warnings") return p.warnings.length > 0;
    return true;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<p class="section-sub">No platforms match this filter.</p>`;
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
          : `<div class="card-media">
              ${
                renderedSrc
                  ? `<img src="${esc(renderedSrc)}" data-proxy="${esc(proxyUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
                  : `<div class="card-empty"><strong>No og:image tag</strong><span>This page has no social image — platforms show text only</span></div>`
              }
            </div>`;

      const warningsHtml =
        p.warnings.length > 0
          ? `<ul class="notes-list">${p.warnings
              .map((w) => `<li class="note-item sev-${esc(w.severity)}">${esc(w.message)}</li>`)
              .join("")}</ul>`
          : "";

      return `
        <article class="platform-item">
          <div class="platform-head">
            <span class="platform-name">${esc(p.label)}</span>
            <span class="platform-layout">${esc(p.cardLayout)}</span>
          </div>
          <div class="card-mock platform-${esc(p.platform)} ${layoutClass}">
            ${mediaHtml}
            <div class="card-body">
              <div class="card-host">${esc(p.siteName || domain)}</div>
              <h3 class="card-title">${esc(p.title?.value || "(No title)")}</h3>
              ${p.description?.value ? `<p class="card-desc">${esc(p.description.value)}</p>` : ""}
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
      fallback.className = "card-empty";
      fallback.innerHTML = "<strong>Image failed to load</strong><span>Host blocked or did not return an image</span>";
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
  if (metaTheme) metaTheme.setAttribute("content", next === "dark" ? "#0d0e11" : "#ffffff");
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  runAudit(urlInput.value, botSelect.value, true);
});

document.querySelectorAll(".example-btn").forEach((chip) => {
  chip.addEventListener("click", () => {
    runAudit(chip.dataset.url || "", botSelect.value, true);
  });
});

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
