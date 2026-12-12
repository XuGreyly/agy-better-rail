# Changelog

## v0.1.0 (2026-12-13)

Initial public release of **AGY Better Rail** (`agy-better-rail`) for Google Antigravity.

### Features
- **Full Offline Lucide Project Icons**: Bundled all 2,275 Lucide icons with 2,251 Chinese keyword mappings, official aliases, and instant CN/EN multi-keyword search.
- **Per-Project Color & Global Icon Controls**: Pick custom project icon colors (presets, native picker, `#HEX`, or theme default) and adjust global project icon size (`10–24px`), stroke width (`0.75–3.0`), and default project icon unification from a collapsible settings group.
- **Codex-Style Collapsible Recent Section**: Appends a native-matching collapsible `最近 >` / `Recent >` section inside Antigravity's left rail without modifying `app.asar` or disturbing virtualized list layout.
- **Optional Recent Conversation Icons**: Left-aligned conversation icons (off by default) synced with project icons/colors, with global controls for visibility, opacity (`10%–100%`), size (`8–20px`), and stroke width (`0.75–3.0`).
- **Zero-ASAR Sidecar + CDP Architecture**: Token-authenticated localhost API, reload-proof short-lived CDP injection, Obsidian Prism coexistence, one-command cross-platform installer (`scripts/install.mjs`), and `window.__AGY_RAIL__.dispose()` clean teardown.
