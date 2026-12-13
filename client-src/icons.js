// Safe Lucide SVG rendering + global CSS variable updates + React-safe project icon painting.

import {
  collectSidebarProjects,
  findProjectIconSlots,
  lookupProjectEntry,
} from "./anchors.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const UNSAFE_SVG_RE = /<script|<style|<foreignobject|on[a-z]+\s*=|javascript:/i;

export function createLucideSvg(bodyMarkup, extraClass = "") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", extraClass ? `agy-rail-svg ${extraClass}` : "agy-rail-svg");
  svg.setAttribute("data-agy-rail-own", "1");

  if (typeof bodyMarkup === "string" && bodyMarkup && !UNSAFE_SVG_RE.test(bodyMarkup)) {
    svg.innerHTML = bodyMarkup;
  }
  return svg;
}

export function resolveIconBody(iconName, iconBodies) {
  if (!iconName) return "";
  if (iconBodies && typeof iconBodies[iconName] === "string") {
    return iconBodies[iconName];
  }
  if (typeof BOOTSTRAP_ICONS !== "undefined" && BOOTSTRAP_ICONS?.[iconName]) {
    return BOOTSTRAP_ICONS[iconName];
  }
  return "";
}

export function applyGlobalCssVars(config, doc = document) {
  const root = doc.documentElement;
  if (!root || !config) return;
  const pi = config.projectIcon || {};
  const rc = config.recent || {};

  const projectSize = Number.isFinite(Number(pi.size)) ? Number(pi.size) : 16;
  const projectStroke = Number.isFinite(Number(pi.strokeWidth)) ? Number(pi.strokeWidth) : 2.25;
  const recentSize = Number.isFinite(Number(rc.iconSize)) ? Number(rc.iconSize) : 10;
  const recentStroke = Number.isFinite(Number(rc.iconStrokeWidth))
    ? Number(rc.iconStrokeWidth)
    : 2.75;
  const recentOpacity =
    typeof rc.iconOpacity === "number" && Number.isFinite(rc.iconOpacity) ? rc.iconOpacity : 0.6;
  const recentSaturation =
    typeof rc.iconSaturation === "number" && Number.isFinite(rc.iconSaturation)
      ? rc.iconSaturation
      : 1;
  const recentBrightness =
    typeof rc.iconBrightness === "number" && Number.isFinite(rc.iconBrightness)
      ? rc.iconBrightness
      : 1;

  root.style.setProperty("--agy-rail-project-icon-size", `${projectSize}px`);
  root.style.setProperty("--agy-rail-project-icon-stroke", String(projectStroke));
  root.style.setProperty("--agy-rail-recent-icon-size", `${recentSize}px`);
  root.style.setProperty("--agy-rail-recent-icon-stroke", String(recentStroke));
  root.style.setProperty("--agy-rail-recent-icon-opacity", String(recentOpacity));
  root.style.setProperty("--agy-rail-recent-icon-saturation", String(recentSaturation));
  root.style.setProperty("--agy-rail-recent-icon-brightness", String(recentBrightness));
}

function clearProjectSlot(outer, inner) {
  if (outer) outer.removeAttribute("data-agy-rail-project-outer");
  if (!inner) return;
  inner.removeAttribute("data-agy-rail-hide-native");
  inner.removeAttribute("data-agy-rail-sig");
  inner.style.removeProperty("color");
  const existing = inner.querySelector(":scope > .agy-rail-project-icon[data-agy-rail-own]");
  if (existing) existing.remove();
}

export function paintProjectIcons(sidebar, config, iconBodies) {
  const projectIndex = collectSidebarProjects(sidebar);
  if (!sidebar || !config) return projectIndex;

  const projectsMap = config.projects || {};
  const pi = config.projectIcon || {};
  const replaceDefault = pi.replaceDefaultIcon !== false;
  const defaultIconName = pi.defaultIcon || "folder";

  for (let i = 0; i < projectIndex.list.length; i++) {
    const info = projectIndex.list[i];
    const slots = findProjectIconSlots(info.headerBtn);
    if (!slots) continue;

    const { outer, inner } = slots;
    const entry = lookupProjectEntry(projectsMap, info);
    const iconName = entry?.icon || (replaceDefault ? defaultIconName : null);
    const color = entry?.color || "";

    if (!iconName && !color) {
      clearProjectSlot(outer, inner);
      continue;
    }

    if (!iconName && color) {
      // Keep native icon visible, only tint its color
      outer.removeAttribute("data-agy-rail-project-outer");
      inner.removeAttribute("data-agy-rail-hide-native");
      const oldSpan = inner.querySelector(":scope > .agy-rail-project-icon[data-agy-rail-own]");
      if (oldSpan) oldSpan.remove();
      const sig = `color-only:${color}`;
      if (inner.getAttribute("data-agy-rail-sig") !== sig) {
        inner.setAttribute("data-agy-rail-sig", sig);
        inner.style.color = color;
      }
      continue;
    }

    const body = resolveIconBody(iconName, iconBodies);
    if (!body) {
      clearProjectSlot(outer, inner);
      continue;
    }

    const sig = `lucide:${iconName}:${color}`;
    const existing = inner.querySelector(":scope > .agy-rail-project-icon[data-agy-rail-own]");
    if (existing && inner.getAttribute("data-agy-rail-sig") === sig) {
      continue;
    }

    outer.setAttribute("data-agy-rail-project-outer", "1");
    inner.setAttribute("data-agy-rail-hide-native", "1");
    inner.setAttribute("data-agy-rail-sig", sig);
    inner.style.removeProperty("color");

    const span = document.createElement("span");
    span.className = "agy-rail-project-icon";
    span.setAttribute("data-agy-rail-own", "1");
    if (color) span.style.color = color;
    span.appendChild(createLucideSvg(body, "agy-rail-project-svg"));

    if (existing) existing.replaceWith(span);
    else inner.appendChild(span);
  }

  // Also sync pinned conversation project subtitle glyphs ([data-project-glyph])
  paintPinnedProjectGlyphs(sidebar, config, iconBodies, projectIndex);

  return projectIndex;
}

function paintPinnedProjectGlyphs(sidebar, config, iconBodies, projectIndex) {
  const glyphs = sidebar.querySelectorAll("[data-project-glyph]");
  if (!glyphs.length) return;
  const projectsMap = config.projects || {};

  for (let i = 0; i < glyphs.length; i++) {
    const glyph = glyphs[i];
    const host = glyph.parentElement;
    if (!host) continue;

    const labelSpan = glyph.nextElementSibling;
    const label = (labelSpan?.textContent || "").trim();
    const rowHolder = glyph.closest("[data-sidebar-row-folder-id]");
    const rawProjectId = (rowHolder?.getAttribute("data-sidebar-row-folder-id") || "").trim();
    const entry = lookupProjectEntry(projectsMap, { rawProjectId, label });

    const existing = host.querySelector(":scope > .agy-rail-glyph-icon[data-agy-rail-own]");
    if (!entry || (!entry.icon && !entry.color)) {
      host.removeAttribute("data-agy-rail-hide-native");
      host.removeAttribute("data-agy-rail-sig");
      if (existing) existing.remove();
      continue;
    }

    const iconName = entry.icon || config.projectIcon?.defaultIcon || "folder";
    const body = resolveIconBody(iconName, iconBodies);
    if (!body) continue;

    const sig = `glyph:${iconName}:${entry.color || ""}`;
    if (existing && host.getAttribute("data-agy-rail-sig") === sig) continue;

    host.setAttribute("data-agy-rail-hide-native", "1");
    host.setAttribute("data-agy-rail-sig", sig);

    const span = document.createElement("span");
    span.className = "agy-rail-glyph-icon";
    span.setAttribute("data-agy-rail-own", "1");
    if (entry.color) span.style.color = entry.color;
    span.appendChild(createLucideSvg(body, "agy-rail-glyph-svg"));

    if (existing) existing.replaceWith(span);
    else host.insertBefore(span, glyph);
  }
}
