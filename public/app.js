const form = document.getElementById("audit-form");
const urlInput = document.getElementById("url-input");
const botSelect = document.getElementById("bot-select");
const submitBtn = document.getElementById("submit-btn");
const statusBanner = document.getElementById("status-banner");
const resultsEl = document.getElementById("results");
const landingFeatures = document.getElementById("landing-features");

const SOCIAL_PLATFORMS = new Set(["x", "linkedin", "meta", "bluesky", "mastodon", "pinterest"]);
const MESSAGING_PLATFORMS = new Set(["slack", "discord", "whatsapp", "telegram", "imessage"]);

let lastAudit = null;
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

function showLoading(url, bot) {
  statusBanner.className = "status-banner";
  statusBanner.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>Auditing <code>${esc(url)}</code>${bot ? ` as <strong>${esc(bot)}</strong>` : ""} — checking 11 platforms, og:image bytes, robots.txt, sitemap, and llms.txt…</span>`;
  submitBtn.disabled = true;
}

function showError(message) {
  statusBanner.className = "status-banner error";
  statusBanner.innerHTML = `<strong>Audit failed:</strong> <span>${esc(message)}</span>`;
  submitBtn.disabled = false;
}

function clearStatus() {
  statusBanner.className = "status-banner hidden";
  statusBanner.innerHTML = "";
  submitBtn.disabled = false;
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    const prev = button.textContent;
    button.textContent = "Copied!";
    setTimeout(() => {
      button.textContent = prev;
    }, 1500);
  } catch {
    // fallback ignored
  }
}

async function runAudit(rawUrl, asBot, pushHistory = true) {
  const cleaned = rawUrl.trim();
  if (!cleaned) return;

  urlInput.value = cleaned;
  botSelect.value = asBot || "";
  showLoading(cleaned, asBot);

  if (pushHistory) {
    const next = new URL(window.location.href);
    next.searchParams.set("url", cleaned);
    if (asBot) next.searchParams.set("as", asBot);
    else next.searchParams.delete("as");
    window.history.replaceState({}, "", next.toString());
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

    lastAudit = data;
    activeFilter = "all";
    clearStatus();
    landingFeatures.classList.add("hidden");
    renderResults(data);
  } catch (err) {
    showError(err instanceof Error ? err.message : "Network error while contacting audit API.");
  }
}

function renderResults(data) {
  const { summary, meta, image, discoverability, crawlers, fixes, warnings } = data;
  const scoreColor = summary.status === "pass" ? "#059669" : summary.status === "warn" ? "#d97706" : "#dc2626";
  const dashOffset = 226.2 * (1 - Math.max(0, Math.min(100, summary.score)) / 100);

  const searchCrawlers = crawlers.filter((c) => c.purpose === "search");
  const trainingCrawlers = crawlers.filter((c) => c.purpose === "training");
  const blockedSearchCount = searchCrawlers.filter((c) => !c.allowed).length;

  const host = hostnameOf(data.finalUrl);
  const origin = originOf(data.finalUrl);
  const shareUrl = window.location.href;
  const badgeMarkdown = `![shipcard score](${window.location.origin}/api/badge?url=${encodeURIComponent(data.finalUrl)})`;

  const imagePill = image?.found
    ? `<span class="pill ${image.width >= 1200 && image.height >= 630 && image.whatsappSafe !== false ? "pass" : "warn"}">${image.width}×${image.height} ${(image.format || "img").toUpperCase()} · ${formatBytes(image.sizeBytes)}${image.whatsappSafe === false ? " · >600 KB WhatsApp" : ""}</span>`
    : `<span class="pill fail">No valid og:image</span>`;

  const discoveryPills = discoverability
    ? [
        `<span class="pill ${discoverability.robotsTxt.found ? "pass" : "info"}">${discoverability.robotsTxt.found ? "✓" : "·"} robots.txt</span>`,
        `<span class="pill ${discoverability.sitemap.found ? "pass" : "warn"}">${discoverability.sitemap.found ? "✓" : "✕"} sitemap</span>`,
        `<span class="pill ${discoverability.llmsTxt.found ? "pass" : "info"}">${discoverability.llmsTxt.found ? "✓" : "·"} llms.txt</span>`,
        `<span class="pill ${blockedSearchCount === 0 ? "pass" : "fail"}">${blockedSearchCount === 0 ? "✓ AI search allowed" : `✕ ${blockedSearchCount} AI/search bot(s) blocked`}</span>`,
      ].join("")
    : "";

  const missingImage = !image?.found || warnings.some((w) => w.code === "missing-og-image" || w.code === "og-image-too-small");
  const missingLlms = discoverability && !discoverability.llmsTxt.found;

  resultsEl.classList.remove("hidden");
  resultsEl.innerHTML = `
    <section class="panel">
      <div class="summary-grid">
        <div class="score-ring" aria-label="Score ${summary.score} out of 100">
          <svg width="84" height="84" viewBox="0 0 84 84">
            <circle cx="42" cy="42" r="36" fill="none" stroke="#e4e4e7" stroke-width="7"></circle>
            <circle cx="42" cy="42" r="36" fill="none" stroke="${scoreColor}" stroke-width="7" stroke-linecap="round" stroke-dasharray="226.2" stroke-dashoffset="${dashOffset.toFixed(1)}"></circle>
          </svg>
          <div>
            <span class="score-num">${summary.score}</span>
            <span class="score-denom">/ 100</span>
          </div>
        </div>

        <div>
          <div class="summary-url">${esc(data.finalUrl)}${data.bot ? ` · simulated as <strong>${esc(data.bot.label)}</strong>` : ""}</div>
          <h2 class="summary-title">${esc(meta.title || "(No title found)")}</h2>
          <div class="pill-row">
            <span class="pill ${summary.status}">${summary.status.toUpperCase()}</span>
            ${imagePill}
            ${discoveryPills}
            ${summary.potentialGain > 0 ? `<span class="pill info">+${summary.potentialGain} pts fixable</span>` : ""}
          </div>
        </div>

        <div class="summary-actions">
          <button type="button" class="btn-ghost" data-copy="${esc(shareUrl)}">Copy report link</button>
          <button type="button" class="btn-ghost" data-copy="${esc(badgeMarkdown)}">Copy README badge</button>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">11-Platform Link Previews</h2>
          <p class="panel-sub">Simulated card layout, truncation, and image checks using the real fetched page.</p>
        </div>
        <div class="tabs" id="platform-tabs">
          <button type="button" class="tab-btn active" data-filter="all">All (${data.platforms.length})</button>
          <button type="button" class="tab-btn" data-filter="social">Social</button>
          <button type="button" class="tab-btn" data-filter="messaging">Messaging</button>
          <button type="button" class="tab-btn" data-filter="warnings">With warnings (${data.platforms.filter((p) => p.warnings.length > 0).length})</button>
        </div>
      </div>
      <div id="preview-grid" class="preview-grid"></div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">Search &amp; AI Discoverability</h2>
          <p class="panel-sub">Can Google, ChatGPT Search, Claude, and Perplexity read and cite this page?</p>
        </div>
        <div class="pill-row">
          ${data.signals?.lang ? `<span class="pill pass">lang="${esc(data.signals.lang)}"</span>` : `<span class="pill warn">Missing &lt;html lang&gt;</span>`}
          ${data.signals?.structuredData?.length ? `<span class="pill pass">JSON-LD: ${esc(data.signals.structuredData.join(", "))}</span>` : `<span class="pill info">No JSON-LD</span>`}
          ${data.signals?.robots?.length ? `<span class="pill warn">robots: ${esc(data.signals.robots.join(", "))}</span>` : ""}
        </div>
      </div>

      ${renderDiscoveryWarnings(discoverability, warnings)}

      <div class="crawler-groups">
        <div class="crawler-group">
          <h3>Search &amp; AI Citation Crawlers</h3>
          <div class="crawler-list">
            ${searchCrawlers
              .map(
                (c) => `
              <div class="crawler-item" title="${esc(c.role)}">
                <span class="dot ${c.allowed ? "ok" : "blocked"}"></span>
                <div class="crawler-meta">
                  <span class="crawler-token">${esc(c.token)}</span>
                  <span class="crawler-owner">${esc(c.owner)} · ${c.allowed ? "Allowed" : "Blocked"}</span>
                </div>
              </div>`,
              )
              .join("")}
          </div>
        </div>

        <div class="crawler-group">
          <h3>AI Training Crawlers (optional)</h3>
          <div class="crawler-list">
            ${trainingCrawlers
              .map(
                (c) => `
              <div class="crawler-item" title="${esc(c.role)}">
                <span class="dot ${c.allowed ? "ok" : "muted"}"></span>
                <div class="crawler-meta">
                  <span class="crawler-token">${esc(c.token)}</span>
                  <span class="crawler-owner">${esc(c.owner)} · ${c.allowed ? "Allowed" : "Blocked"}</span>
                </div>
              </div>`,
              )
              .join("")}
          </div>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">Fix Everything in One Command</h2>
          <p class="panel-sub">${fixes.length > 0 ? `${fixes.length} prioritized fix(es) to raise this page's score.` : "All core social card checks passed — wire shipcard into CI or your AI agent to keep it at 100."}</p>
        </div>
      </div>

      ${
        fixes.length > 0
          ? `<div class="fix-list">
              ${fixes
                .map(
                  (f) => `
                <div class="fix-row">
                  <div class="fix-top">
                    ${f.points ? `<span class="fix-pts">+${f.points}</span>` : ""}
                    <span class="fix-label">${esc(f.label)}</span>
                  </div>
                  ${f.reason ? `<p class="fix-reason">${esc(f.reason)}</p>` : ""}
                  ${
                    f.snippet
                      ? `<div class="code-block"><span>${esc(f.snippet)}</span><button type="button" class="copy-btn" data-copy="${esc(f.snippet)}">Copy</button></div>`
                      : ""
                  }
                </div>`,
                )
                .join("")}
            </div>`
          : ""
      }

      <div class="cta-grid">
        ${
          missingImage
            ? `<div class="cta-card highlight">
                <h3>Generate a 1200×630 OG image</h3>
                <p>Writes a crisp PNG under 600 KB straight into <code>public/og.png</code> or Next.js <code>app/opengraph-image.png</code>.</p>
                <div class="code-block"><span>npx @otterolie/shipcard og-image --site ${esc(host)}</span><button type="button" class="copy-btn" data-copy="npx @otterolie/shipcard og-image --site ${esc(host)}">Copy</button></div>
              </div>`
            : ""
        }
        ${
          missingLlms
            ? `<div class="cta-card highlight">
                <h3>Generate /llms.txt automatically</h3>
                <p>Builds a valid <code>/llms.txt</code> from your site so ChatGPT, Claude, and Perplexity index key pages.</p>
                <div class="code-block"><span>npx @otterolie/shipcard llms init --site-url ${esc(origin)}</span><button type="button" class="copy-btn" data-copy="npx @otterolie/shipcard llms init --site-url ${esc(origin)}">Copy</button></div>
              </div>`
            : ""
        }
        <div class="cta-card">
          <h3>Auto-fix with Claude Code / Cursor</h3>
          <p>Install the MCP server + Agent Skill so your coding agent audits, generates assets, and edits source files.</p>
          <div class="code-block"><span>npx @otterolie/shipcard init --all</span><button type="button" class="copy-btn" data-copy="npx @otterolie/shipcard init --all">Copy</button></div>
        </div>
        <div class="cta-card">
          <h3>Catch regressions before deploy</h3>
          <p>Audit your local build folder offline in milliseconds, or add to GitHub Actions, Astro, or Vite.</p>
          <div class="code-block"><span>npx @otterolie/shipcard . --offline</span><button type="button" class="copy-btn" data-copy="npx @otterolie/shipcard . --offline">Copy</button></div>
        </div>
      </div>

      <div class="debugger-links">
        <span>Refresh platform caches after updating tags:</span>
        <a href="https://developers.facebook.com/tools/debug/?q=${encodeURIComponent(data.finalUrl)}" target="_blank" rel="noreferrer">Facebook Sharing Debugger</a>
        <a href="https://www.linkedin.com/post-inspector/inspect/${encodeURIComponent(data.finalUrl)}" target="_blank" rel="noreferrer">LinkedIn Post Inspector</a>
      </div>
    </section>
  `;

  renderPlatformCards(data);

  document.querySelectorAll("#platform-tabs .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter || "all";
      document.querySelectorAll("#platform-tabs .tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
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
  if (combined.length === 0) {
    return `<p class="panel-sub" style="color: var(--pass); font-weight: 600;">✓ No search or AI discoverability warnings found.</p>`;
  }
  return `<ul class="pcard-warnings" style="margin-bottom: 6px;">
    ${combined
      .map(
        (w) =>
          `<li class="sev-${esc(w.severity)}"><strong>[${esc(w.code)}]</strong> ${esc(w.message)}${w.hint ? ` — <em>${esc(w.hint)}</em>` : ""}</li>`,
      )
      .join("")}
  </ul>`;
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
    grid.innerHTML = `<p class="panel-sub">No platforms match this filter.</p>`;
    return;
  }

  const fallbackDomain = hostnameOf(data.finalUrl);

  grid.innerHTML = filtered
    .map((p) => {
      const imgUrl = p.image?.url;
      const layoutClass = p.cardLayout === "summary" ? "layout-summary" : "";
      const domain = p.url ? hostnameOf(p.url) : fallbackDomain;

      const mediaHtml =
        p.cardLayout === "none"
          ? ""
          : `<div class="mock-img-wrap">
              ${
                imgUrl
                  ? `<img src="${esc(imgUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='<div class=&quot;mock-no-img&quot;>Image blocked or unreachable</div>'" />`
                  : `<div class="mock-no-img">No card image</div>`
              }
            </div>`;

      const warningsHtml =
        p.warnings.length > 0
          ? `<ul class="pcard-warnings">${p.warnings
              .map((w) => `<li class="sev-${esc(w.severity)}">${esc(w.message)}</li>`)
              .join("")}</ul>`
          : "";

      return `
        <article class="pcard">
          <div class="pcard-head">
            <span class="pcard-name">${esc(p.label)}</span>
            <span class="pcard-layout">${esc(p.cardLayout)}</span>
          </div>
          <div class="mock platform-${esc(p.platform)} ${layoutClass}">
            ${mediaHtml}
            <div class="mock-body">
              <div class="mock-domain">${esc(p.siteName || domain)}</div>
              <h3 class="mock-title">${esc(p.title?.value || "(No title)")}</h3>
              ${p.description?.value ? `<p class="mock-desc">${esc(p.description.value)}</p>` : ""}
            </div>
          </div>
          ${warningsHtml}
        </article>
      `;
    })
    .join("");
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  runAudit(urlInput.value, botSelect.value);
});

document.querySelectorAll(".sample-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    runAudit(chip.dataset.url || "", botSelect.value);
  });
});

// Auto-run if ?url= is present in the shareable link
const initialParams = new URLSearchParams(window.location.search);
const initialUrl = initialParams.get("url");
const initialBot = initialParams.get("as") || "";
if (initialUrl) {
  runAudit(initialUrl, initialBot, false);
}
