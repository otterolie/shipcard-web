# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Web developers, indie makers, and coding-agent users (Claude Code, Cursor, Antigravity) who just deployed or are about to share a website and need to verify why link previews break or whether search engines and AI assistants can crawl and cite their pages.

## Product Purpose

Provide a free, zero-signup live web inspector at `https://shipcard.blendlines.com` backed by `@otterolie/shipcard` that audits any public URL across 11 social/messaging platforms, real `og:image` bytes, `robots.txt` per crawler, `X-Robots-Tag`, sitemaps, `llms.txt`, and JSON-LD — producing shareable per-site report links (`/check/<domain>`) and converting visitors into `@otterolie/shipcard` CLI, MCP server, and CI users.

## Positioning

Combines real 11-platform social card simulation (including WhatsApp's 600 KB cutoff, LinkedIn's 1200×627 threshold, and live bot User-Agent simulation) with search-vs-training AI crawler inspection (`OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `Googlebot`) and one-command local fixes (`og-image`, `llms init`, MCP server) in one fast instrument.

## Operating Context

Developers paste a URL mid-launch or click a shared `/check/<domain>` link from Slack, X, GitHub, or Hacker News. They scan the score, inspect broken platform cards or blocked AI crawlers, copy the fix snippet or CLI/MCP command, and share the verified report link or README score badge.

## Capabilities and Constraints

- Plain HTML/CSS/JS frontend served by Node 22 (`server.mjs`) behind Nginx + Cloudflare on `ponky`, with Vercel-compatible `/api/audit`, `/api/badge`, `/api/og`, and `/api/image` endpoints.
- Default landing state opens with a real working live inspection loaded below the URL instrument (plus one-click example switchers) rather than empty marketing blurbs.
- SSRF-safe fetching, per-IP rate limiting, dynamic 1200×630 PNG scorecards on `/api/og`, and clean `/check/<domain>` share URLs must remain intact.
- Strictly anonymous to `@otterolie` — no personal references to Ollie Míček.

## Brand Commitments

- Name: `shipcard` (`@otterolie/shipcard`).
- Pinned visual borrowing: warm archival paper (`#f1ece0`) default with dark carbon (`#0b0b09`) toggle, vermilion signal accent, architectural hairline grid/rail, and condensed display + monospace data typography inspired by `olliemicek.com`, adapted to an Operate developer tool without SaaS card clutter.

## Evidence on Hand

- Live `@otterolie/shipcard@0.8.0` engine auditing 11 platforms, 18 crawlers, and 75 warning codes.
- Working live endpoints (`/api/audit`, `/api/badge`, `/api/og`, `/api/image`) and real sample URLs (`otterolie.github.io/shipcard`, `github.com`, `stripe.com`, `www.plasticiet.com`).
- No fabricated testimonials, logos, or customer counts.

## Product Principles

- Show the instrument working immediately; prove with real inspection data instead of feature blurbs.
- Every detected issue pairs directly with a concrete fix, score gain, or one-command CLI/MCP remedy.
- Precision and scannability outrank ornament: dense, crisp, hairline-structured technical reporting.
- Keep the web app fast, lightweight, dependency-free on the client, and 100/100 self-audited by `shipcard`.
