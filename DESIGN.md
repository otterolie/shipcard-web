---
name: shipcard-web
description: Press-proof social card & AI crawler inspection sheet powered by @otterolie/shipcard.
colors:
  paper: "#f1ece0"
  sheet: "#f7f3e8"
  dim: "#e6dfd0"
  ink: "#0b0b09"
  ink-soft: "#262521"
  muted: "#524d45"
  accent: "#b82920"
  accent-deep: "#961e17"
  pass: "#146c43"
  warn: "#8c4d07"
  fail: "#b82920"
  info: "#1d4e89"
  code-bg: "#121210"
  code-fg: "#f1ece0"
typography:
  display:
    fontFamily: "\"Bebas Neue\", sans-serif"
    fontSize: "4.25rem"
    fontWeight: 400
    lineHeight: 0.92
    letterSpacing: "0.015em"
  headline:
    fontFamily: "\"Bebas Neue\", sans-serif"
    fontSize: "1.875rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "0.03em"
  title:
    fontFamily: "\"DM Sans\", -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body:
    fontFamily: "\"DM Sans\", -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "\"Space Mono\", ui-monospace, monospace"
    fontSize: "0.6875rem"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "0.08em"
rounded:
  none: "0px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "18px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.none}"
    padding: "14px 20px"
  button-primary-hover:
    backgroundColor: "{colors.accent-deep}"
  rail-nav:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    height: "46px"
  command-input:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "15px 14px"
---

# Design System: shipcard-web

## Overview

**Creative North Star: "The Press-Proof Inspection Sheet"**

`shipcard-web` treats website link-card and AI-crawler inspection like a Rotterdam/Swiss press proof: crisp `1px` architectural hairlines divide a warm archival paper sheet into structured telemetry bands with zero SaaS card bloat, zero drop shadows, and zero decorative chrome. A live working audit leads immediately below the URL command rail so visitors inspect real data on arrival.

Both light (`#f1ece0` warm paper) and dark (`#0b0b09` carbon ink) modes share identical structural rules, square `0px` geometry, and semantic ink contrast (`>= 4.5:1`).

**Key Characteristics:**
- Hairline-divided full-width structural bands (`1px solid`), never floating rounded cards or drop shadows.
- Monumental `Bebas Neue` display headings and score readouts paired with `Space Mono` tabular telemetry and `DM Sans` body copy.
- Single vermilion signal accent (`#b82920` light / `#e54d42` dark) reserved for primary action (`INSPECT`), active links, selection, and focus outlines.
- Uniform `1.5px`–`2.2px` square-cap inline SVG icons; zero Unicode checkmarks or emoji chrome.

## Colors

- **Ground & Surfaces:** Archival Paper (`#f1ece0`), Sheet (`#f7f3e8`), Recessed Dim (`#e6dfd0`); Dark mode flips to Carbon Ink (`#0b0b09`), Dark Sheet (`#131310`), Dark Dim (`#1c1b17`).
- **Ink:** Carbon Ink (`#0b0b09`), Soft Ink (`#262521`), Muted Stone (`#524d45`, `7.1:1` on paper).
- **Primary Signal:** Vermilion (`#b82920` light, `#e54d42` dark) for the `INSPECT` submit action, GitHub rail CTA, `::selection`, `caret-color`, and `:focus-visible`.
- **Semantic Status:** Forest Pass (`#146c43` / `#47d18c`), Ochre Warn (`#8c4d07` / `#f0b24a`), Vermilion Fail (`#b82920` / `#f26157`), Cobalt Info (`#1d4e89` / `#78b3f5`).

## Typography

- **Display (`Bebas Neue`):** Main tool title (`clamp(42px, 5.2vw, 68px)`), band headings (`30px`), and score numeral (`76px`, `tabular-nums`). Never preceded by an eyebrow or kicker label.
- **Data & Controls (`Space Mono`):** Rail links (`11px` uppercase), URL/bot command inputs, tabular crawler ledger, and code blocks. Functional text stays `>= 11px`.
- **Body (`DM Sans`):** Concise explanations, platform card titles/descriptions, and fix instructions (`13.5px`–`15px`, measure capped at `58–72ch`).

## Layout

- Centered `1320px` press-proof container framed by `1px` vertical hairlines, anchored below a sticky `46px` full-width structural top rail.
- Desktop (`> 1020px`): 3-column Proof Summary Strip (`240px` score cell + flexible verdict/spec cell + `236px` action column), 3-column 11-Platform Proof Matrix, 2-column Crawler Access Ledger, and 2-column CLI Remedy Matrix (odd final cell spans full width).
- Tablet (`<= 1020px`): 2-column platform grid, stacked ledger and CLI blocks.
- Mobile (`<= 720px`): Single-column sheet, compact 46px rail, horizontally scrollable sample strip, 2×2 platform filter grid, and non-overlapping flex `.cmd-box` copy rows.

## Elevation & Depth

Strictly flat tonal and hairline separation (`--paper` vs `--sheet` vs `--dim` separated by `1px` rules and a `2px` ink rule below the command instrument). Zero `box-shadow` anywhere in the interface.

## Shapes

Square architectural geometry (`0px` border radius) across all rails, inputs, buttons, specimen frames, and tables. The only circular form is the loading spinner.

## Components

### Top Rail (`.rail`)
- `46px` sticky bar with `1px` bottom rule, vertical cell dividers, brand SVG + `SHIPCARD` wordmark, `Space Mono` uppercase links, vermilion `GITHUB` cell, and square light/dark theme toggle.

### Command Bar (`.command-bar`)
- Full-width 3-cell hairline grid (`URL` input + `AS` crawler select + solid vermilion `INSPECT` submit button) above a single-row `LIVE PROOFS` sample switcher.

### Proof Summary Strip (`.summary-band`)
- Monumental `Bebas Neue` score readout (`0–100`) paired with a horizontal 100-unit calibration meter rule, 4-column telemetry spec strip (`OG Image`, `robots.txt`, `Sitemap / llms.txt`, `AI Search Bots`), and stacked share/badge/X action buttons.

### Command Copy Block (`.cmd-box`)
- Flex row (`#121210` carbon surface) where command text scrolls horizontally in its own `flex: 1` lane beside a static `COPY` button so text never collides with the button.

## Do's and Don'ts

### Do:
- **Do** use `1px solid var(--rule)` hairlines on individual cells (`margin-right: -1px; margin-bottom: -1px`) so incomplete grid rows stay warm paper.
- **Do** keep all functional UI text at `11px` or larger and `>= 4.5:1` contrast in both light and dark themes.
- **Do** use `tabular-nums` on scores, byte sizes, dimensions, and point gains.

### Don't:
- **Don't** add eyebrows/kickers above headings, circular progress rings, drop shadows, or `999px` pill badges.
- **Don't** use Unicode checkmarks (`✓`, `✕`) or emoji as icons; use the uniform inline SVG icon set.
- **Don't** use `position: absolute` copy buttons over scrolling code lines.
