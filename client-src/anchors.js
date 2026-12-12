// Pure DOM anchor selectors & ID resolution helpers for Antigravity 2.37+ / 2.40+ left rail.
// Safe to import directly in Node unit tests AND concatenate into the injected browser bundle.

export const SIDEBAR_SELECTOR = '[data-testid="conversation-list-sidebar"]';
export const PROJECT_CONTAINER_SELECTOR = '[data-testid="project-header-container"]';
export const PROJECT_HEADER_SELECTOR = '[data-testid="project-header"]';
export const PROJECT_ICON_SELECTOR = '[data-testid="project-header-icon"]';
export const CHAT_ROW_SELECTOR = "[data-cascade-id]";
export const SECTION_HEADER_SELECTOR = '[data-testid="section-header"]';

export const PROJECT_MENU_ITEM_SELECTOR = [
  '[data-testid^="group-header-"][data-testid$="-item"]',
  '[data-testid="group-header-pin-item"]',
  '[data-testid="group-header-copy-item"]',
  '[data-testid="group-header-settings-item"]',
  '[data-testid="group-header-reveal-item"]',
  '[data-testid="group-header-archive-item"]',
].join(",");

export const NON_PROJECT_SECTION_IDS = new Set([
  "all",
  "outside-of-project",
  "pinned",
  "main-section-header",
  "standalone",
  "section-coordinator",
  "inbox-main",
  "inbox-resolved",
]);

const PROJECT_HREF_RE = /[?&]project=([^&]+)/;
const CONVERSATION_PATH_RE = /\/c\/([0-9a-f-]{8,64})/i;

export function isExcludedSectionId(value) {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (NON_PROJECT_SECTION_IDS.has(trimmed)) return true;
  if (trimmed.startsWith("convgroup:") || trimmed.startsWith("location-")) return true;
  return false;
}

export function extractProjectIdFromHref(href) {
  if (typeof href !== "string" || !href) return null;
  const hashIdx = href.indexOf("#");
  const queryPart = hashIdx === -1 ? href : href.slice(0, hashIdx);
  if (!queryPart.includes("?")) return null;
  const match = PROJECT_HREF_RE.exec(queryPart);
  if (!match) return null;
  const raw = match[1];
  if (!raw) return null;
  let decoded = raw;
  if (raw.includes("%") || raw.includes("+")) {
    try {
      decoded = decodeURIComponent(raw.replace(/\+/g, " "));
    } catch {
      decoded = raw;
    }
  }
  const clean = decoded.trim();
  return clean || null;
}

export function extractConversationIdFromUrl(urlOrPath) {
  if (typeof urlOrPath !== "string" || !urlOrPath) return null;
  const match = CONVERSATION_PATH_RE.exec(urlOrPath);
  return match ? match[1].trim() : null;
}

/**
 * Pure three-tier stable project ID resolution:
 * 1. `href` query param `project=` -> `id:<projectId>`
 * 2. `dropId` (excluding non-project sections) -> `id:<dropId>`
 * 3. `label` -> `label:<label>`
 */
export function resolveProjectId({ href = "", dropId = "", label = "" } = {}) {
  const fromHref = extractProjectIdFromHref(href);
  if (fromHref) return `id:${fromHref}`;

  const cleanDrop = typeof dropId === "string" ? dropId.trim() : "";
  if (cleanDrop && !isExcludedSectionId(cleanDrop)) {
    return `id:${cleanDrop}`;
  }

  const cleanLabel = typeof label === "string" ? label.trim() : "";
  if (cleanLabel) {
    return `label:${cleanLabel}`;
  }

  return null;
}

export function extractRawProjectUuid(projectKey) {
  if (typeof projectKey !== "string") return "";
  return projectKey.startsWith("id:") ? projectKey.slice(3) : "";
}

export function lookupProjectEntry(projects, { id = null, rawProjectId = "", label = "" } = {}) {
  if (!projects || typeof projects !== "object") return null;
  if (id && projects[id]) return projects[id];
  if (rawProjectId) {
    const idKey = rawProjectId.startsWith("id:") ? rawProjectId : `id:${rawProjectId}`;
    if (projects[idKey]) return projects[idKey];
  }
  const cleanLabel = typeof label === "string" ? label.trim() : "";
  if (cleanLabel) {
    const labelKey = `label:${cleanLabel}`;
    if (projects[labelKey]) return projects[labelKey];
  }
  return null;
}

export function resolveProjectFromContainer(container) {
  if (!container) return null;
  const headerBtn = container.matches(PROJECT_HEADER_SELECTOR)
    ? container
    : container.querySelector(PROJECT_HEADER_SELECTOR);
  if (!headerBtn) return null;

  const label = (
    headerBtn.getAttribute("data-project-label") ||
    headerBtn.querySelector(".truncate")?.textContent ||
    headerBtn.textContent ||
    ""
  ).trim();

  const addLink =
    container.querySelector('[data-testid="project-header-actions"] a[href*="project="]') ||
    container.querySelector('a[href*="project="]');
  const href = addLink?.getAttribute("href") || "";

  const dropHolder = container.closest("[data-sidebar-section-drop-id]");
  const dropId = dropHolder?.getAttribute("data-sidebar-section-drop-id") || "";

  const id = resolveProjectId({ href, dropId, label });
  if (!id) return null;

  return {
    id,
    rawProjectId: extractRawProjectUuid(id),
    label,
    container,
    headerBtn,
  };
}

export function findProjectIconSlots(headerBtn) {
  if (!headerBtn) return null;
  const outer = headerBtn.querySelector(PROJECT_ICON_SELECTOR);
  if (!outer) return null;
  const inner = outer.querySelector(":scope > span") || outer;
  return { outer, inner };
}

export function collectSidebarProjects(sidebar) {
  const byRawId = new Map();
  const byLabel = new Map();
  const list = [];
  if (!sidebar) return { byRawId, byLabel, list };

  const containers = sidebar.querySelectorAll(PROJECT_CONTAINER_SELECTOR);
  for (let i = 0; i < containers.length; i++) {
    const info = resolveProjectFromContainer(containers[i]);
    if (!info) continue;
    list.push(info);
    if (info.rawProjectId) byRawId.set(info.rawProjectId, info);
    if (info.label) byLabel.set(info.label, info);
  }
  return { byRawId, byLabel, list };
}

export function collectVisibleSidebarChats(sidebar, projectIndex) {
  const items = [];
  if (!sidebar) return items;
  const rows = sidebar.querySelectorAll(CHAT_ROW_SELECTOR);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.closest("[data-agy-rail-own]")) continue;
    const id = (row.getAttribute("data-cascade-id") || "").trim();
    if (!id) continue;

    const link = row.querySelector("a[aria-label]");
    const titleSpan = row.querySelector(".truncate");
    const title = (link?.getAttribute("aria-label") || titleSpan?.textContent || "")
      .trim()
      .slice(0, 140);

    const listItem = row.closest("[data-index]");
    const rawSecId =
      listItem?.getAttribute("data-sidebar-row-folder-id") ||
      listItem?.getAttribute("data-sidebar-section-id") ||
      "";
    const projectId = isExcludedSectionId(rawSecId) ? "" : rawSecId.trim();
    const projectLabel = projectId ? projectIndex?.byRawId?.get(projectId)?.label || "" : "";

    items.push({
      id,
      title: title || "Untitled",
      projectId,
      projectLabel,
      isSelected: row.getAttribute("data-selected") === "true",
    });
  }
  return items;
}

export function detectUiIsZh(doc = document) {
  try {
    const headers = doc.querySelectorAll(SECTION_HEADER_SELECTOR);
    for (let i = 0; i < headers.length; i++) {
      const txt = (headers[i].textContent || "").trim();
      if (/[\u4e00-\u9fff]/.test(txt)) return true;
    }
    const nav = doc.querySelector('[data-testid="sidebar-navigation-items"]');
    if (nav && /[\u4e00-\u9fff]/.test(nav.textContent || "")) return true;
    const lang = (doc.documentElement?.lang || navigator.language || "").toLowerCase();
    return lang.startsWith("zh");
  } catch {
    return true;
  }
}
