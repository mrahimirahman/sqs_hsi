---
name: "SQS HSI — Hospital Sultan Ismail Queue System"
description: "Calm, clinical, high-contrast design system for Hospital Sultan Ismail's patient queue PWA, staff consoles, kiosks, and TV/door displays."
---

## Overview

SQS HSI is the patient queue management system for Hospital Sultan Ismail, a Malaysian government hospital serving patients of all ages—including elderly visitors and OKU/priority patients—alongside counter staff, doctors, and pharmacists. The visual direction is **Calm Clinical Modern**: warm, trustworthy, uncluttered, and legible at arm's length or across a waiting hall.

- **Audience:** Elderly and general outpatients, priority-series patients (elderly, OKU, government pensioners, blood donors), registration counter staff, clinic doctors, and pharmacy teams.
- **Emotional Tone:** Calm, reassuring, clinical, and respectful. Never playful or cartoonish.
- **Visual Restraint:** No stock photography and no illustrations of people. Clarity comes from generous whitespace, crisp 1px borders, high-contrast typography, and unambiguous status badges.
- **Primary Context:** Responsive, installable Progressive Web App (PWA) in Bahasa Melayu first (with a top-right `BM | EN` toggle), plus a dedicated dark-mode variant exclusively for waiting-area TV monitors and clinic door displays.

## Colors

The palette anchors on clinical **Primary Teal** (`#0F766E`) for primary actions and live status, paired with **Deep Navy** (`#0B1F33`) for dark display headers and TV/door backgrounds. Light surfaces use a soft clinical off-white (`#F6F8F7`) and pure white cards (`#FFFFFF`) with deep slate ink (`#10283A`) to ensure every text element clears WCAG AA (4.5:1 minimum).

- **Primary & Live:** `primary-teal` (`#0F766E`) drives primary buttons, active focus rings, and the live `"Langsung"` indicator.
- **Dark Displays:** `deep-navy` (`#0B1F33`) serves as the canvas for TV waiting-room monitors and clinic door displays, never for patient mobile screens.
- **Queue Series ("Pangkal") Badges:**
  - **Series A (`series-a`):** `#0F766E` (Teal) — General outpatient & standard clinic queues.
  - **Series B (`series-b`):** `#4F46E5` (Indigo) — Specialist, laboratory, or diagnostic queues.
  - **Series C (`series-c`):** `#B45309` (Gold) — Priority series for the elderly, OKU, pensioners, and blood donors.
- **Status & Offline:** `attention-amber` (`#F59E0B`) on `attention-bg` (`#FEF3C7`) signals `"Mod terhad"` (offline/limited mode) and approaching turns; `success` (`#16A34A`) confirms completed steps; `danger` (`#B42318`) marks errors and urgent alerts.

```yaml
colors:
  primary-teal: "#0F766E"
  deep-navy: "#0B1F33"
  clinical-bg: "#F6F8F7"
  surface-white: "#FFFFFF"
  ink: "#10283A"
  muted-text: "#5B6B78"
  border-line: "#D7DFE2"
  attention-amber: "#F59E0B"
  on-attention-amber: "#10283A"
  attention-bg: "#FEF3C7"
  on-attention-bg: "#653E00"
  success: "#16A34A"
  on-success: "#002109"
  success-bg: "#C5FFC8"
  on-success-bg: "#003914"
  danger: "#B42318"
  on-danger: "#FFFFFF"
  danger-bg: "#FFEDEA"
  on-danger-bg: "#930303"
  series-a: "#0F766E"
  on-series-a: "#FFFFFF"
  series-a-bg: "#E8F3F0"
  on-series-a-bg: "#003733"
  series-b: "#4F46E5"
  on-series-b: "#FFFFFF"
  series-b-bg: "#E2DFFF"
  on-series-b-bg: "#1D00A5"
  series-c: "#B45309"
  on-series-c: "#FFFFFF"
  series-c-bg: "#FFEDE5"
  on-series-c-bg: "#532200"
  light:
    primary: "#0F766E"
    on-primary: "#FFFFFF"
    primary-hover: "#00504A"
    primary-tint: "#E8F3F0"
    on-primary-tint: "#003733"
    surface: "#F6F8F7"
    surface-card: "#FFFFFF"
    on-surface: "#10283A"
    on-surface-muted: "#5B6B78"
    outline: "#D7DFE2"
    outline-strong: "#889391"
  dark:
    primary: "#64BAB0"
    on-primary: "#00201D"
    surface: "#0B1F33"
    surface-card: "#1F3246"
    on-surface: "#FFFFFF"
    on-surface-muted: "#B5C8E3"
    outline: "#36485E"
    outline-strong: "#667990"
```

## Typography

**Plus Jakarta Sans** is used for all interface copy, labels, navigation, and bilingual toggles. **Sora** (ExtraBold, 800 weight) with strict tabular lining figures (`"tnum" 1, "lnum" 1`) is reserved exclusively for queue numbers so digits never jitter when numbers update.

- **Minimum Legibility:** Body copy is never smaller than `16px` on mobile phones and `24px` on self-service kiosks and waiting-hall displays.
- **Contrast:** All text maintains at least `4.5:1` contrast against its background; large queue numbers maintain `>= 7:1` on both light cards and deep-navy TV displays.
- **Icons:** Material Symbols Outlined is used for clinical status icons, offline indicators, and navigation controls, always paired with a text label.

```yaml
typography:
  tv-call-xl:
    fontFamily: "Sora"
    fontSize: 240px
    fontWeight: 800
    lineHeight: 240px
    letterSpacing: -4px
    fontFeature: '"tnum" 1, "lnum" 1'
  tv-call-xl-mobile:
    fontFamily: "Sora"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 36px
    letterSpacing: -0.5px
    fontFeature: '"tnum" 1, "lnum" 1'
  tv-call-md:
    fontFamily: "Sora"
    fontSize: 120px
    fontWeight: 800
    lineHeight: 124px
    letterSpacing: -2px
    fontFeature: '"tnum" 1, "lnum" 1'
  tv-call-md-mobile:
    fontFamily: "Sora"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 36px
    letterSpacing: -0.5px
    fontFeature: '"tnum" 1, "lnum" 1'
  queue-display:
    fontFamily: "Sora"
    fontSize: 96px
    fontWeight: 800
    lineHeight: 104px
    letterSpacing: -2px
    fontFeature: '"tnum" 1, "lnum" 1'
  queue-display-mobile:
    fontFamily: "Sora"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 36px
    letterSpacing: -0.5px
    fontFeature: '"tnum" 1, "lnum" 1'
  queue-hero:
    fontFamily: "Sora"
    fontSize: 56px
    fontWeight: 800
    lineHeight: 64px
    letterSpacing: -1.5px
    fontFeature: '"tnum" 1, "lnum" 1'
  queue-hero-mobile:
    fontFamily: "Sora"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 38px
    letterSpacing: -0.5px
    fontFeature: '"tnum" 1, "lnum" 1'
  kiosk-title:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  kiosk-title-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  kiosk-body:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 24px
    fontWeight: 500
    lineHeight: 34px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 30px
  title-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
  body-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 28px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
```

## Layout & Spacing

SQS HSI is designed as a responsive, installable PWA across three primary breakpoints using an `8px` base grid (with `4px` micro-steps):

- **Phone (`360px–430px`):** Single-column fluid layout with `16px` horizontal page margins, `env(safe-area-inset-*)` padding, a compact top bar (square hospital logo placeholder top-left, `BM | EN` toggle and `"Langsung"` status top-right), and a single full-width primary action pinned in a sticky bottom bar. Minimum touch target height: `48px`.
- **Tablet & Kiosk (`768px–1024px`):** Two-column balanced grid with `24px` margins. Self-service kiosk screens enforce a `64px` minimum touch target height and `24px` minimum body copy.
- **Desktop (`1280px+`):** Persistent left side rail (`240px`) for staff/doctor/pharmacist workflows paired with a `12-column` fluid workspace (`24px` gutters, max content width `1280px`).
- **TV & Door Displays:** Full-bleed `deep-navy` (`#0B1F33`) dark-mode layout with zero interactive chrome and high-contrast `queue-display` typography.

```yaml
spacing:
  micro: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px
  touch-mobile: 48px
  touch-kiosk: 64px
```

## Elevation & Depth

Depth is conveyed through **crisp 1px outlines and tonal surface contrast**, never heavy drop shadows. Cards sit in `surface-white` (`#FFFFFF`) on the `clinical-bg` (`#F6F8F7`) canvas with a `1px solid #D7DFE2` border. Floating feedback (toasts, sticky bottom action bars, and PWA update/install bars) may use a subtle `1px` border and a whisper-soft tint (`0 2px 8px rgba(16, 40, 58, 0.06)`) purely to separate from scrolling content beneath.

## Shapes

All containers use calm, approachable radii that avoid sharp clinical harshness while remaining structured:

- **Cards & Panels:** `16px` corner radius (`rounded-card`) with a `1px` `#D7DFE2` border.
- **Buttons & Inputs:** `12px` corner radius (`rounded-control`) for clear tap affordance.
- **Chips, Pangkal Badges & Status Indicators:** Full pill (`9999px`, `rounded-pill`) so queue series (`A`, `B`, `C`) and live status (`Langsung` / `Mod terhad`) read immediately as compact tags.
- **Hospital Logo Placeholder:** Square (`40px × 40px` on phone, `48px × 48px` on tablet/desktop) with `12px` radius top-left.

```yaml
rounded:
  sm: 8px
  control: 12px
  card: 16px
  pill: 9999px
```

## Motion & Micro-interaction

Motion is short (`150ms–250ms`), purposeful, and strictly honours `@media (prefers-reduced-motion: reduce)` by disabling transforms and pulses when reduced motion is enabled.

- **Queue Number Update (`number-slide`):** When a queue number increments, the new digits slide up `12px` and fade in over `200ms`.
- **Your Turn Pulse (`turn-pulse`):** Only the active `"Giliran Anda"` (Your Turn) card applies a gentle, low-amplitude border/ring pulse (`2000ms` ease-in-out) to draw attention without startling elderly patients.
- **Interactive Feedback (`state-change`):** Buttons and toggles respond within `150ms` (`scale(0.98)` on press); loading states show an inline spinner inside the button without shifting width.
- **Toasts & Banners (`surface-enter`):** Slide/fade in over `220ms` with a decelerating curve.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  number-slide:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Bahasa Melayu First:** All screens default to Bahasa Melayu, with a `BM | EN` segmented pill toggle in the top-right header. Keep all specified Bahasa Melayu copy verbatim:
  - Live status: `"Langsung"` (teal dot) → turns amber `"Mod terhad"` when offline.
  - Toast notification: `"Nombor giliran dikemas kini"`.
  - PWA install banner: `"Pasang aplikasi"`.
  - PWA update bar: `"Versi baharu tersedia · Muat semula"`.
  - Queue series label: `"Pangkal"` (`A`, `B`, `C`).
- **Patient Privacy (Masking):** Never display a full patient name anywhere in the UI, kiosks, or TV/door displays. Always mask names in the format `"R******** A** M****"`.
- **Primary Action Discipline:** Every screen has at most **one** primary teal button (`#0F766E`), rendered full-width and sticky at the bottom on mobile phones. Secondary actions use outlined or ghost buttons.
- **Tone & Clarity:** Direct, respectful, sentence-case copy. Error messages state what happened and the immediate next step (e.g., `"Nombor rujukan tidak sah. Sila semak slip anda."`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Toast** → `@components/toast.html` — `toast-success`
