# Changelog

## v0.2.0 (2026-12-13)

### Features
- **Recent Section Pagination & Higher Limit**: Expanded `recent.limit` from `3–20` (default `8`) to **`1–100` (default `50`)** with a combined slider + numeric input control. When the configured limit exceeds 20, the list initially shows 20 conversations with a **Show more (+20)** / **显示更多 (+20)** button incrementing by 20 up to the limit, and resets back to 20 on collapse/re-expand.
- **Recent Icon Tone Controls (`iconSaturation` & `iconBrightness`)**: Added `recent.iconSaturation` (`0%–200%`, default `100%`, preserving `0` grayscale) and `recent.iconBrightness` (`20%–200%`, default `100%`), applied via CSS variables and `filter: saturate() brightness()`.
- **Settings Popover Overhaul**:
  - Added a live preview card in the Recent tab (simulated Recent row + multi-color swatch strip reflecting configured project icons).
  - Added 4 one-click tone presets (**Default / 标准**, **Soft / 柔和**, **Mono / 单色**, **Vivid / 鲜明**).
  - Upgraded sliders with default-value tick marks, filled progress tracks, double-click slider/value reset for individual controls, and section-level Reset buttons.
  - Added draggable popover header, viewport auto-clamping, inline project switcher dropdown, instant hover/selected icon inspector bar, and search clear button (`Esc` clears search first).
- **Calibrated Defaults & Core Icons**: Tuned default icon styling (`projectIcon.strokeWidth: 2.25`, `recent.iconOpacity: 0.6`, `recent.iconSize: 10`, `recent.iconStrokeWidth: 2.75`) and added `rocket`, `terminal`, and `sparkles` to `CORE_UI_ICONS`.

### Fixes & Reliability
- **Save Concurrency Protection**: Added sequence tracking (`saveSeq` / `inFlightSaves`), pending patch coalescing, and flush-on-close so rapid slider dragging never drops updates or regresses from stale `/state` polls.

## v0.1.0 (2026-12-13)

Initial public release of **AGY Better Rail** (`agy-better-rail`) for Google Antigravity.

### Features
- **Full Offline Lucide Project Icons**: Bundled all 2,275 Lucide icons with 2,251 Chinese keyword mappings, official aliases, and instant CN/EN multi-keyword search.
- **Per-Project Color & Global Icon Controls**: Pick custom project icon colors (presets, native picker, `#HEX`, or theme default) and adjust global project icon size (`10–24px`), stroke width (`0.75–3.0`), and default project icon unification from a collapsible settings group.
- **Codex-Style Collapsible Recent Section**: Appends a native-matching collapsible `最近 >` / `Recent >` section inside Antigravity's left rail without modifying `app.asar` or disturbing virtualized list layout.
- **Optional Recent Conversation Icons**: Left-aligned conversation icons (off by default) synced with project icons/colors, with global controls for visibility, opacity (`10%–100%`), size (`8–20px`), and stroke width (`0.75–3.0`).
- **Zero-ASAR Sidecar + CDP Architecture**: Token-authenticated localhost API, reload-proof short-lived CDP injection, Obsidian Prism coexistence, one-command cross-platform installer (`scripts/install.mjs`), and `window.__AGY_RAIL__.dispose()` clean teardown.
