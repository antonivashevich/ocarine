---
name: Ocarine
description: "The Midnight Listening Room — a dark-only, violet-accented music server and Pulse discovery interface."
colors:
  canvas: "#000000"
  surface: "#0B0B0F"
  card: "#15151C"
  selected: "#211B30"
  accent: "#8B5CF6"
  lavender: "#A78BFA"
  text: "#FAFAFA"
  muted: "#A1A1AA"
  dislike: "#FB7185"
typography:
  display:
    fontFamily: "system-ui, sans-serif"
    fontSize: "clamp(64px, 9cqw, 116px)"
    fontWeight: 750
    lineHeight: 1.05
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "system-ui, sans-serif"
    fontSize: "clamp(18px, 2vw, 26px)"
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: "-0.04em"
  title:
    fontFamily: "system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.8px"
  body:
    fontFamily: "system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 750
    lineHeight: 1.2
    letterSpacing: "0.19em"
rounded:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  hero: "24px"
  pill: "32px"
  full: "50%"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "38px"
components:
  button-primary:
    backgroundColor: "#f7f3ff"
    textColor: "#160c28"
    rounded: "{rounded.pill}"
    height: "48px"
    padding: "0 25px 0 18px"
  button-primary-accent:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.canvas}"
    rounded: "{rounded.pill}"
    height: "40px"
    padding: "0 18px"
  button-play:
    backgroundColor: "{colors.lavender}"
    textColor: "#15151b"
    rounded: "{rounded.full}"
    size: "39px"
  button-secondary:
    backgroundColor: "#141319"
    textColor: "#e4ddfa"
    rounded: "{rounded.pill}"
    padding: "9px 15px"
  input-search:
    backgroundColor: "#24242e"
    textColor: "{colors.text}"
    rounded: "22px"
    height: "40px"
    padding: "0 15px"
  nav-item-active:
    backgroundColor: "{colors.selected}"
    textColor: "{colors.lavender}"
    rounded: "9px"
    padding: "8px 14px"
  card-hero:
    backgroundColor: "{colors.card}"
    textColor: "{colors.text}"
    rounded: "{rounded.hero}"
    padding: "clamp(30px, 4cqw, 65px) 5%"
---

# Design System: Ocarine

## Overview
**Creative North Star: "The Midnight Listening Room"**

Ocarine is a quiet, dark-only listening space designed so album artwork, typography, and the animated Pulse sphere carry the emotional weight of the room. Every structural surface steps down into obsidian and night-slate layers (`--oc-canvas` through `--oc-card`), keeping chrome calm and unintrusive while reserving violet energy strictly for active selection, listening state, and atmospheric Pulse moments.

Visual restraint is paired with unmistakable identity. Unlike generic streaming clones or legacy light-and-grey admin skins, Ocarine refuses bright white splashes, teal or orange browser chrome, and electric-blue vinyl placeholders. Its brand mark is a single canonical abstract resonator — a violet-on-obsidian sphere crossed by a continuous acoustic wave echoing `PulseSphere` — used identically across favicon, PWA icons, Login, and the top bar.

**Key Characteristics:**
- Dark-only obsidian foundation with tonal layering instead of heavy drop shadows.
- Single violet-lavender accent family dedicated to active states, primary actions, and Pulse.
- Atmospheric ambient glow reserved strictly for Pulse hero and authentication canvases.
- Color always paired with shape, accessible names, and explicit pressed/expanded states.
- Motion honors `prefers-reduced-motion` while keeping playback and navigation immediately responsive.

## Colors
Ocarine speaks in one cool nocturnal palette anchored on pure black and illuminated by electric violet and soft lavender, with a single rose semantic tone reserved for active dislikes.

### Primary
- **Resonator Violet** (`#8B5CF6`, `--oc-accent`): Primary interactive fills, focus accents, and form accent controls. Use Obsidian Canvas (`#000000`) text on `#8B5CF6` fills (`4.96:1` WCAG AA), never pure white (`4.23:1`).
- **Stage Lavender** (`#A78BFA`, `--oc-lavender`): Primary play button fill, hover tints, active navigation text, active hearts, progress track fill, and global `:focus-visible` outlines.

### Neutral
- **Obsidian Canvas** (`#000000`, `--oc-canvas`): Root page background, PWA `background_color` and `theme_color`, and high-contrast ink on violet pills.
- **Nocturne Surface** (`#0B0B0F`, `--oc-surface`): Header bar, sidebar rail, and secondary framing surfaces.
- **Velvet Card** (`#15151C`, `--oc-card`): Elevated cards, shelf items, modals, and default missing-artwork backdrop.
- **Indigo Selection** (`#211B30`, `--oc-selected`): Active navigation item fill and subtle hover elevation on dark buttons.
- **Chalk White** (`#FAFAFA`, `--oc-text`): Primary headings, track titles, and active copy.
- **Zinc Dusk** (`#A1A1AA`, `--oc-muted`): Secondary metadata, artist subtitles, section headers, and inactive chrome.

### Semantic
- **Broken-Heart Rose** (`#FB7185`, `--oc-dislike`): Active dislike state only, always paired with the broken-heart icon shape and accessible pressed label.

### Named Rules
**The Quiet Stage Rule.** Keep structural chrome inside Canvas, Surface, and Card tones; reserve Resonator Violet and Stage Lavender for active state, focus, and primary intent so listening feels calm rather than neon.

**The Single Mark Rule.** Every Ocarine entry point (favicon, Apple/Android PWA icons, Login, Header, and missing-artwork fallback) uses the same violet-on-obsidian resonator palette — never teal (`#70edcd`), orange (`#da532c`), white splash screens, or legacy blue vinyl placeholders.

**The Contrast Lock Rule.** On `#8B5CF6` button fills, text must be `#000000` (`4.96:1`) or the fill must deepen to `#7C3AED` for white ink; never ship low-contrast blue-on-grey legacy links (`#0085ff` on `#424242`).

## Typography
**Display / Body / Label Fonts:** System UI stack (`system-ui, sans-serif`) for crisp zero-latency rendering across desktop, mobile web, and PWA installs.

### Hierarchy
- **Display** (`750`, `clamp(64px, 9cqw, 116px)`, `line-height: 1.05`, `letter-spacing: -0.035em`): Reserved exclusively for the `Pulse` hero title; avoid tighter negative tracking that fuses letters (`-0.065em`).
- **Headline** (`650`, `clamp(18px, 2vw, 26px)`, `line-height: 1.2`, `letter-spacing: -0.04em`): Page greetings, shelf headings, and edit-view headers.
- **Title** (`800`, `21px`, `line-height: 1.2`, `letter-spacing: -0.8px`): Wordmark (`Ocarine`) and key panel headers (`Queue`, `Lyrics`).
- **Body** (`400–600`, `14px–15px`, `line-height: 1.5`): Track rows, descriptions, settings copy, and search results.
- **Label** (`700–750`, `11px`, `line-height: 1.2`, `letter-spacing: 0.14em–0.19em`, uppercase): Sidebar group headers (`MY LIBRARY`, `EXPLORE`) and hero eyebrow (`YOUR DAILY MIX`).
- **Tabular Timestamps** (`11px–13px`, `font-variant-numeric: tabular-nums`): Elapsed/remaining playback timers and duration columns so counters never jitter.

## Layout
The authenticated shell anchors a persistent `64px` top header, a collapsible left navigation rail (`MY LIBRARY` and `EXPLORE` grouped distinctly), a scrollable main stage (`max-width: 1750px`, horizontal padding `clamp(12px, 2.1vw, 38px)`), and a persistent `90px` bottom player dock.

- **Shelves & Grids:** Desktop shelf rows maintain balanced column counts with no orphan trailing cards (multiples of column count or responsive `auto-fit` grid).
- **Mobile (`<=800px`):** Single-column flow with compact header (`Menu`, `Search`, `Avatar` priority), bottom dock respecting `env(safe-area-inset-bottom)`, and touch targets sized `40–44px` inside player controls.
- **Expanded Player:** Full-viewport two-column stage on desktop (cover art + controls) collapsing cleanly to centered vertical stack on phones (`<=800px`).
- **Container Queries:** Home hero and customization controls adapt via `container-type: inline-size` at `570px` so collapsed vs expanded sidebars stay balanced.

## Elevation & Depth
Ocarine uses **layered dark surfaces with local ambient glow**, not heavy material drop shadows. Hierarchy comes primarily from tonal step (`#000000` → `#0B0B0F` → `#15151C` → `#211B30`) and whisper-thin hairline borders (`rgba(255, 255, 255, 0.08–0.15)`).

- **Ambient Glow Vocabulary:**
  - `hero-inset`: `inset 0 0 0 1px #cfb8ff25` framing the Pulse hero card over its violet radial aura.
  - `orb-glow`: `drop-shadow(0 0 14px #bc66ffab) drop-shadow(0 0 40px #753aff99)` on `PulseSphere` only.
  - `dock-lift`: `0 -10px 38px #0004` separating the sticky dock from scrolling content.
  - `floating-menu`: `0 18px 65px #0008` on search autocomplete (`#oc-results`) and side panels (`-12px 0 42px #0005`).

**The Local Glow Rule.** Confine soft radial gradients and drop-shadow glows to the Pulse hero sphere, expanded Now Playing backdrop, and authentication canvas. Catalog cards, tables, and settings panels remain calm, matte, and flat.

## Shapes
Corners soften proportionally to element scale:
- **Inputs & small badges (`4px`):** Auth inputs, inline key badges, quality tags.
- **Thumbnails & rows (`6px–12px`):** Album/track covers (`8px`), sidebar nav items (`9px`), queue entries (`12px`).
- **Panels & overlays (`16px`):** Search dropdown, dialogs, and modal surfaces.
- **Hero stage (`24px`):** The `Pulse` hero card container.
- **Interactive pills (`22px–32px`):** Search pill, primary CTA buttons (`Play Pulse`, `Continue`), secondary chip buttons (`Customize Home`), and quality pill.
- **Circular transport (`50%`):** Play/pause button, icon buttons, avatars, and the canonical sphere emblem.

## Components
- **Canonical Brand Mark (Signature):** Compact circular obsidian field containing a violet-to-lavender resonator sphere crossed by a single smooth acoustic wave. Rendered identically in `ui/public/ocarine.svg`, PNG app icons, `AuthPanel` (paired with the `"Ocarine"` wordmark), and `Header`.
- **Pulse Sphere Hero (Signature):** Full-width `24px`-radius card combining the `Pulse` display headline, concise subtitle, luminous `Play Pulse` pill (`#f7f3ff` fill, `#160c28` ink), secondary icon button, and quiet text actions (`Tune Pulse`, `Pulse history`) opposite the animated 72-latitude `PulseSphere`.
- **Primary Pill Button:** `48px` height (`32px` radius) for high-intent actions (`Play Pulse`, `Continue`). Uses light-tinted pill or `#8B5CF6` with `#000000` ink; hover shifts subtly brighter without jitter; disabled lowers opacity to `0.55`.
- **Play Transport Button:** `39px` circular button (`54px–62px` expanded) filled with `#A78BFA` and `#15151b` icon; hover brightens to `#FFFFFF`.
- **Search Pill:** `40px`-high rounded bar (`#24242e`, `22px` radius) with `⌘K` hint on desktop and `0 0 0 2px #ac92ff` focus ring.
- **Navigation Rail Items:** `42px` min-height, `9px` radius; active route switches to `--oc-selected` (`#211B30`) with lavender icon and label. Each item uses a unique icon even when collapsed.
- **Preference & Collection Controls:** Separate `Like` (heart), `Dislike` (broken heart, `--oc-dislike`), and `Collection` (distinct shape for unsaved vs auto-retained vs manually saved) with explicit `aria-pressed` states and never nested inside headings.
- **Missing-Artwork Fallback:** Matte `--oc-card` square displaying a subtle muted resonator/wave mark instead of legacy bright blue vinyl images.
- **Bottom Dock & Side Panel:** Persistent `90px` dock with `tabular-nums` timers, `44px`-friendly mobile touch targets, `env(safe-area-inset-bottom)` clearance, explicit `aria-label`/`aria-pressed` on every control, and focus-restoring `Queue`/`Lyrics` drawers.

## Do's and Don'ts

### Do:
- **Do** use `--oc-*` CSS variables and `ocarineColors` from `ui/src/themes/ocarine.ts` across every screen, including `FormSignUp`, album/artist detail views, and missing-artwork fallbacks.
- **Do** pair every active state (like, dislike, shuffle, repeat, saved-in-collection) with icon shape, accessible name, and `aria-pressed` or `aria-expanded`.
- **Do** apply a crisp visible focus ring (`2px solid var(--oc-lavender)`, `outline-offset: 2px`) to every custom interactive control.
- **Do** keep `Pulse` typography airy (`letter-spacing: -0.035em`) and align shelf grids without orphan trailing cards.
- **Do** reserve `env(safe-area-inset-bottom)` in the mobile dock and size mobile touch controls to `40–44px`.
- **Do** match PWA chrome (`theme-color`, `background_color`, favicons) to `#000000` / `#0B0B0F` and the canonical violet resonator mark.

### Don't:
- **Don't** place white text on `#8B5CF6` (`4.23:1` fails WCAG AA); use `#000000` (`4.96:1`) or darken the fill to `#7C3AED`.
- **Don't** ship legacy Navidrome assets or chrome colors (`#70edcd` teal icon, `#da532c` tile color, white splash screen, `blue` manifest theme, `#0085ff` on `#424242`, or bright blue vinyl placeholders).
- **Don't** use `visibility: hidden` on interactive row controls (it removes them from keyboard Tab navigation); use `opacity: 0` with `:hover` and `:focus-within`.
- **Don't** render the brand icon rotated differently between `Login` and `Header`, or omit the `"Ocarine"` wordmark on authentication screens.
- **Don't** use `1200ms` clip-path reveal animations on the persistent app shell; keep transitions fast (`180–240ms`) and honor `prefers-reduced-motion`.
- **Don't** duplicate `<link rel="manifest">` or leave interactive icon buttons unnamed.
