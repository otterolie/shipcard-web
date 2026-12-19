# shipcard-web

**Live scanner:** [shipcard.blendlines.com](https://shipcard.blendlines.com/)

Free live social card previewer (11 platforms) and AI/search discoverability checker powered by [`@otterolie/shipcard`](https://www.npmjs.com/package/@otterolie/shipcard).

## Features

- **11 live visual card previews:** X (Twitter), LinkedIn, Meta (Facebook/IG), Slack, Discord, WhatsApp (600 KB cutoff), iMessage, Telegram, Bluesky, Mastodon, and Pinterest.
- **Bot User-Agent simulation:** test live URLs as `LinkedInBot`, `facebookexternalhit`, `Twitterbot`, `Slackbot`, `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, or `Googlebot`.
- **AI & search discoverability:** inspects `robots.txt` per crawler (search/citation vs training), `X-Robots-Tag`, `sitemap.xml`, `/llms.txt`, `<html lang>`, and JSON-LD.
- **Shareable report URLs & live README score badges:** `/?url=https://...` and `/api/badge?url=https://...`.
- **SSRF-hardened fetch layer:** validates DNS and every redirect hop against private, loopback, CGNAT, and cloud metadata IP ranges.

## Local development

```bash
npm install
npm run dev
# Open http://localhost:3000
```

Run tests:

```bash
npm test
```

## Deploy to Vercel

Push this repository to GitHub and import it in [Vercel](https://vercel.com/new) (or run `npx vercel`). Zero build step or environment variables are required—Vercel serves `public/` statically and deploys `api/audit.js` and `api/badge.js` on Node 22.
