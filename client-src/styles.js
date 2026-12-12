// CSS styles for AGY Better Rail (all selectors scoped with agy-rail- / data-agy-rail-).

export const STYLE_ELEMENT_ID = "agy-rail-styles";

export function buildStylesheet() {
  return `
:root {
  --agy-rail-project-icon-size: 16px;
  --agy-rail-project-icon-stroke: 1.75;
  --agy-rail-recent-icon-size: 12px;
  --agy-rail-recent-icon-stroke: 1.75;
  --agy-rail-recent-icon-opacity: 0.45;
  --agy-rail-sec-color: rgba(255, 255, 255, 0.56);
  --agy-rail-sec-hover: rgba(255, 255, 255, 0.88);
  --agy-rail-sec-size: 12px;
  --agy-rail-sec-weight: 500;
  --agy-rail-sec-px: 12px;
  --agy-rail-sec-h: 28px;
  --agy-rail-row-hover: rgba(255, 255, 255, 0.06);
  --agy-rail-row-active: rgba(255, 255, 255, 0.1);
  --agy-rail-text: rgba(255, 255, 255, 0.88);
  --agy-rail-muted: rgba(255, 255, 255, 0.46);
  --agy-rail-pop-bg: #1c1e24;
  --agy-rail-pop-surface: rgba(255, 255, 255, 0.05);
  --agy-rail-pop-border: rgba(255, 255, 255, 0.12);
  --agy-rail-accent: #60a5fa;
  --agy-rail-shadow: 0 12px 36px rgba(0, 0, 0, 0.48), 0 2px 8px rgba(0, 0, 0, 0.28);
}

html.light {
  --agy-rail-sec-color: rgba(15, 23, 42, 0.56);
  --agy-rail-sec-hover: rgba(15, 23, 42, 0.88);
  --agy-rail-row-hover: rgba(15, 23, 42, 0.055);
  --agy-rail-row-active: rgba(15, 23, 42, 0.09);
  --agy-rail-text: rgba(15, 23, 42, 0.88);
  --agy-rail-muted: rgba(15, 23, 42, 0.48);
  --agy-rail-pop-bg: #ffffff;
  --agy-rail-pop-surface: rgba(15, 23, 42, 0.045);
  --agy-rail-pop-border: rgba(15, 23, 42, 0.12);
  --agy-rail-accent: #2563eb;
  --agy-rail-shadow: 0 12px 32px rgba(15, 23, 42, 0.16), 0 2px 8px rgba(15, 23, 42, 0.08);
}

/* React-safe hiding of native project icon when replaced by Lucide */
[data-agy-rail-hide-native="1"] > svg:not(.agy-rail-svg),
[data-agy-rail-hide-native="1"] > .google-symbols,
[data-agy-rail-hide-native="1"] > [data-project-glyph] {
  display: none !important;
}

[data-agy-rail-project-outer="1"] {
  width: var(--agy-rail-project-icon-size) !important;
  height: var(--agy-rail-project-icon-size) !important;
  min-width: var(--agy-rail-project-icon-size) !important;
  min-height: var(--agy-rail-project-icon-size) !important;
  overflow: visible !important;
}

.agy-rail-project-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--agy-rail-project-icon-size);
  height: var(--agy-rail-project-icon-size);
  flex-shrink: 0;
  line-height: 0;
  color: inherit;
}

.agy-rail-svg {
  display: block;
  flex-shrink: 0;
  overflow: visible;
}

.agy-rail-svg * {
  stroke-width: inherit;
}

.agy-rail-project-svg {
  width: var(--agy-rail-project-icon-size);
  height: var(--agy-rail-project-icon-size);
  stroke-width: var(--agy-rail-project-icon-stroke);
}

.agy-rail-glyph-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  line-height: 0;
}

.agy-rail-glyph-svg {
  width: 12px;
  height: 12px;
  stroke-width: var(--agy-rail-project-icon-stroke);
}

/* Codex-style collapsible Recent section inside left rail scroll container */
.agy-rail-recent {
  position: relative;
  z-index: 1;
  display: block;
  width: 100%;
  margin-top: 8px;
  padding: 0 0 12px 0;
  box-sizing: border-box;
  user-select: none;
}

.agy-rail-recent-header-wrap {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: var(--agy-rail-sec-h);
  padding: 2px 6px 2px var(--agy-rail-sec-px);
  box-sizing: border-box;
}

.agy-rail-recent-toggle {
  appearance: none;
  background: transparent;
  border: 0;
  padding: 4px 4px 4px 0;
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 1;
  min-width: 0;
  cursor: pointer;
  color: var(--agy-rail-sec-color);
  font-size: var(--agy-rail-sec-size);
  font-weight: var(--agy-rail-sec-weight);
  line-height: 1.3;
  text-align: left;
  transition: color 120ms ease;
}

.agy-rail-recent-toggle:hover,
.agy-rail-recent-toggle:focus-visible {
  color: var(--agy-rail-sec-hover);
  outline: none;
}

.agy-rail-recent-chevron {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 13px;
  height: 13px;
  opacity: 0.85;
  transition: transform 140ms ease;
}

.agy-rail-recent-chevron svg {
  width: 13px;
  height: 13px;
  stroke-width: 2;
}

.agy-rail-recent[data-collapsed="false"] .agy-rail-recent-chevron {
  transform: rotate(90deg);
}

.agy-rail-recent-gear {
  appearance: none;
  background: transparent;
  border: 0;
  padding: 4px;
  margin: 0;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--agy-rail-sec-color);
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
  transition: opacity 120ms ease, background-color 120ms ease, color 120ms ease;
}

.agy-rail-recent-header-wrap:hover .agy-rail-recent-gear,
.agy-rail-recent-header-wrap:focus-within .agy-rail-recent-gear {
  opacity: 1;
  pointer-events: auto;
}

.agy-rail-recent-gear:hover {
  background: var(--agy-rail-row-hover);
  color: var(--agy-rail-sec-hover);
}

.agy-rail-recent-gear svg {
  width: 13px;
  height: 13px;
  stroke-width: 1.8;
}

.agy-rail-recent-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 2px 6px 0 6px;
}

.agy-rail-recent[data-collapsed="true"] .agy-rail-recent-list {
  display: none;
}

.agy-rail-recent-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 28px;
  padding: 4px 8px;
  border-radius: 6px;
  box-sizing: border-box;
  text-decoration: none;
  color: var(--agy-rail-text);
  font-size: 12.5px;
  line-height: 1.35;
  cursor: pointer;
  transition: background-color 100ms ease;
}

.agy-rail-recent-item:hover {
  background: var(--agy-rail-row-hover);
}

.agy-rail-recent-item[data-active="true"] {
  background: var(--agy-rail-row-active);
}

.agy-rail-recent-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--agy-rail-recent-icon-size);
  height: var(--agy-rail-recent-icon-size);
  min-width: var(--agy-rail-recent-icon-size);
  flex-shrink: 0;
  line-height: 0;
  opacity: var(--agy-rail-recent-icon-opacity);
  transition: opacity 120ms ease;
}

.agy-rail-recent-item:hover .agy-rail-recent-icon {
  opacity: min(1, calc(var(--agy-rail-recent-icon-opacity) + 0.18));
}

.agy-rail-recent[data-show-icon="false"] .agy-rail-recent-icon {
  display: none;
}

.agy-rail-recent-svg {
  width: var(--agy-rail-recent-icon-size);
  height: var(--agy-rail-recent-icon-size);
  stroke-width: var(--agy-rail-recent-icon-stroke);
}

.agy-rail-recent-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agy-rail-recent-meta {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin-left: auto;
  flex-shrink: 0;
}

.agy-rail-recent-running {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--agy-rail-accent);
  animation: agy-rail-pulse 1.5s ease-in-out infinite;
}

@keyframes agy-rail-pulse {
  0%, 100% { opacity: 0.45; transform: scale(0.92); }
  50% { opacity: 1; transform: scale(1.1); }
}

.agy-rail-recent-time {
  font-size: 11px;
  color: var(--agy-rail-muted);
  font-variant-numeric: tabular-nums;
  min-width: 24px;
  text-align: right;
}

.agy-rail-recent-empty {
  padding: 6px 8px;
  font-size: 11.5px;
  color: var(--agy-rail-muted);
}

/* Native context menu injected item */
.agy-rail-menu-sep {
  height: 1px;
  margin: 4px 0;
  background: var(--agy-rail-pop-border);
}

.agy-rail-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font-size: 12.5px;
  line-height: 1.3;
  text-align: left;
  cursor: pointer;
  box-sizing: border-box;
}

.agy-rail-menu-item:hover {
  background: var(--agy-rail-row-hover);
}

.agy-rail-menu-item svg {
  width: 14px;
  height: 14px;
  stroke-width: 1.85;
  flex-shrink: 0;
  opacity: 0.85;
}

/* Floating picker & settings popover */
.agy-rail-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147483640;
  background: transparent;
}

.agy-rail-popover {
  position: fixed;
  z-index: 2147483641;
  width: 368px;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 24px);
  display: flex;
  flex-direction: column;
  background: var(--agy-rail-pop-bg);
  color: var(--agy-rail-text);
  border: 1px solid var(--agy-rail-pop-border);
  border-radius: 12px;
  box-shadow: var(--agy-rail-shadow);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 12.5px;
  overflow: hidden;
  box-sizing: border-box;
}

.agy-rail-pop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px 0 12px;
  gap: 8px;
}

.agy-rail-tabs {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border-radius: 8px;
  background: var(--agy-rail-pop-surface);
}

.agy-rail-tab {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--agy-rail-muted);
  font-size: 12px;
  font-weight: 500;
  padding: 4px 10px;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 100ms ease, color 100ms ease;
}

.agy-rail-tab[data-active="true"] {
  background: var(--agy-rail-row-active);
  color: var(--agy-rail-text);
}

.agy-rail-close-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--agy-rail-muted);
  width: 26px;
  height: 26px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.agy-rail-close-btn:hover {
  background: var(--agy-rail-row-hover);
  color: var(--agy-rail-text);
}

.agy-rail-close-btn svg {
  width: 15px;
  height: 15px;
  stroke-width: 2;
}

.agy-rail-pop-body {
  padding: 10px 12px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
}

.agy-rail-target-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--agy-rail-pop-surface);
}

.agy-rail-target-info {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.agy-rail-target-preview {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--agy-rail-row-hover);
  flex-shrink: 0;
}

.agy-rail-target-name {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agy-rail-btn-ghost {
  appearance: none;
  border: 1px solid var(--agy-rail-pop-border);
  background: transparent;
  color: var(--agy-rail-muted);
  font-size: 11.5px;
  padding: 3px 8px;
  border-radius: 6px;
  cursor: pointer;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.agy-rail-btn-ghost:hover {
  background: var(--agy-rail-row-hover);
  color: var(--agy-rail-text);
}

.agy-rail-btn-ghost svg {
  width: 12px;
  height: 12px;
  stroke-width: 2;
}

/* Color swatches row */
.agy-rail-color-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.agy-rail-swatch {
  appearance: none;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  border: 2px solid transparent;
  padding: 0;
  cursor: pointer;
  box-sizing: border-box;
  position: relative;
  transition: transform 100ms ease;
}

.agy-rail-swatch:hover {
  transform: scale(1.12);
}

.agy-rail-swatch[data-selected="true"] {
  border-color: var(--agy-rail-text);
  box-shadow: 0 0 0 1px var(--agy-rail-pop-bg) inset;
}

.agy-rail-swatch-none {
  background: transparent;
  border: 1.5px dashed var(--agy-rail-muted);
}

.agy-rail-color-native {
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid var(--agy-rail-pop-border);
  border-radius: 6px;
  background: transparent;
  cursor: pointer;
}

.agy-rail-hex-input {
  width: 72px;
  padding: 3px 6px;
  border-radius: 6px;
  border: 1px solid var(--agy-rail-pop-border);
  background: var(--agy-rail-pop-surface);
  color: var(--agy-rail-text);
  font-size: 11.5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  outline: none;
}

.agy-rail-hex-input:focus {
  border-color: var(--agy-rail-accent);
}

/* Search box */
.agy-rail-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.agy-rail-search-icon {
  position: absolute;
  left: 9px;
  color: var(--agy-rail-muted);
  pointer-events: none;
  display: inline-flex;
}

.agy-rail-search-icon svg {
  width: 14px;
  height: 14px;
  stroke-width: 2;
}

.agy-rail-search-input {
  width: 100%;
  padding: 7px 54px 7px 30px;
  border-radius: 8px;
  border: 1px solid var(--agy-rail-pop-border);
  background: var(--agy-rail-pop-surface);
  color: var(--agy-rail-text);
  font-size: 12.5px;
  outline: none;
  box-sizing: border-box;
}

.agy-rail-search-input:focus {
  border-color: var(--agy-rail-accent);
}

.agy-rail-search-count {
  position: absolute;
  right: 9px;
  font-size: 11px;
  color: var(--agy-rail-muted);
  pointer-events: none;
}

/* Icon grid */
.agy-rail-icon-grid {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 4px;
  max-height: 212px;
  overflow-y: auto;
  padding: 2px;
}

.agy-rail-icon-cell {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--agy-rail-text);
  height: 36px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  transition: background-color 80ms ease, border-color 80ms ease;
}

.agy-rail-icon-cell:hover {
  background: var(--agy-rail-row-hover);
}

.agy-rail-icon-cell[data-selected="true"] {
  background: var(--agy-rail-row-active);
  border-color: var(--agy-rail-accent);
}

.agy-rail-icon-cell svg {
  width: 18px;
  height: 18px;
  stroke-width: var(--agy-rail-project-icon-stroke);
}

.agy-rail-grid-empty {
  grid-column: 1 / -1;
  text-align: center;
  padding: 20px 8px;
  color: var(--agy-rail-muted);
  font-size: 12px;
}

.agy-rail-load-more {
  grid-column: 1 / -1;
  margin-top: 4px;
  padding: 5px;
  border-radius: 6px;
  border: 1px solid var(--agy-rail-pop-border);
  background: var(--agy-rail-pop-surface);
  color: var(--agy-rail-text);
  font-size: 11.5px;
  cursor: pointer;
}

.agy-rail-load-more:hover {
  background: var(--agy-rail-row-hover);
}

/* Sliders & toggles section */
.agy-rail-section-box {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 10px;
  border-radius: 9px;
  background: var(--agy-rail-pop-surface);
  border: 1px solid var(--agy-rail-pop-border);
}

.agy-rail-section-title {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--agy-rail-muted);
}

.agy-rail-collapse-trigger {
  appearance: none;
  border: 0;
  background: transparent;
  padding: 0;
  margin: 0;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--agy-rail-muted);
  cursor: pointer;
  text-align: left;
  transition: color 120ms ease;
}

.agy-rail-collapse-trigger:hover {
  color: var(--agy-rail-text);
}

.agy-rail-collapse-chev {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 13px;
  height: 13px;
  transition: transform 140ms ease;
}

.agy-rail-collapse-chev svg {
  width: 13px;
  height: 13px;
  stroke-width: 2;
}

.agy-rail-section-box[data-collapsed="false"] .agy-rail-collapse-chev {
  transform: rotate(90deg);
}

.agy-rail-collapse-body {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.agy-rail-section-box[data-collapsed="true"] .agy-rail-collapse-body {
  display: none;
}

.agy-rail-icon-subrows {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding-top: 2px;
}

.agy-rail-icon-subrows[data-hidden="true"] {
  display: none;
}

.agy-rail-control-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.agy-rail-control-row[data-disabled="true"] {
  opacity: 0.45;
  pointer-events: none;
}

.agy-rail-control-label {
  font-size: 12px;
  color: var(--agy-rail-text);
  flex-shrink: 0;
}

.agy-rail-slider-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  justify-content: flex-end;
}

.agy-rail-slider {
  width: 132px;
  accent-color: var(--agy-rail-accent);
  cursor: pointer;
}

.agy-rail-val {
  min-width: 40px;
  text-align: right;
  font-size: 11.5px;
  color: var(--agy-rail-muted);
  font-variant-numeric: tabular-nums;
}

.agy-rail-switch {
  appearance: none;
  width: 32px;
  height: 18px;
  border-radius: 999px;
  background: var(--agy-rail-pop-border);
  position: relative;
  cursor: pointer;
  transition: background-color 120ms ease;
  flex-shrink: 0;
}

.agy-rail-switch::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: #ffffff;
  transition: transform 120ms ease;
}

.agy-rail-switch:checked {
  background: var(--agy-rail-accent);
}

.agy-rail-switch:checked::after {
  transform: translateX(14px);
}

@media (prefers-reduced-motion: reduce) {
  .agy-rail-recent-chevron,
  .agy-rail-recent-toggle,
  .agy-rail-recent-gear,
  .agy-rail-recent-item,
  .agy-rail-recent-running,
  .agy-rail-swatch,
  .agy-rail-switch,
  .agy-rail-switch::after {
    transition: none !important;
    animation: none !important;
  }
}
`;
}

export function ensureStylesheet(doc = document) {
  let el = doc.getElementById(STYLE_ELEMENT_ID);
  if (!el) {
    el = doc.createElement("style");
    el.id = STYLE_ELEMENT_ID;
    el.setAttribute("data-agy-rail-own", "1");
    el.textContent = buildStylesheet();
    (doc.head || doc.documentElement).appendChild(el);
  }
  return el;
}
