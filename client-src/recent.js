// Codex-style collapsible Recent conversations section appended after the virtualizer track.

import {
  detectUiIsZh,
  extractConversationIdFromUrl,
  lookupProjectEntry,
  SECTION_HEADER_SELECTOR,
} from "./anchors.js";
import { createLucideSvg, resolveIconBody } from "./icons.js";

export const RECENT_SECTION_ID = "agy-rail-recent-section";
export const RECENT_PAGE_STEP = 20;

export function computeRecentDisplaySlice(
  totalAvailable,
  configLimit,
  visibleCap = RECENT_PAGE_STEP
) {
  const maxAllowed = Math.max(1, Math.min(100, Number(configLimit) || 50));
  const cappedTotal = Math.min(Math.max(0, Number(totalAvailable) || 0), maxAllowed);
  const effectiveCap =
    maxAllowed > RECENT_PAGE_STEP
      ? Math.max(RECENT_PAGE_STEP, Math.min(maxAllowed, Number(visibleCap) || RECENT_PAGE_STEP))
      : maxAllowed;
  const shown = Math.min(cappedTotal, effectiveCap);
  const remaining = Math.max(0, cappedTotal - shown);
  const nextStep = Math.min(RECENT_PAGE_STEP, remaining);
  return {
    shown,
    cappedTotal,
    remaining,
    nextStep,
    hasMore: remaining > 0,
  };
}

export function formatRelativeTime(isoString, isZh = true, nowMs = Date.now()) {
  if (!isoString) return "";
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts) || ts <= 0) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return isZh ? "刚刚" : "now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d`;
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}/${dd}`;
}

function syncNativeSectionTypography(sidebar) {
  if (!sidebar) return;
  const sample = sidebar.querySelector(
    `${SECTION_HEADER_SELECTOR}, [data-testid="pinned-section-header"], [data-sidebar-section-drop-id="main-section-header"] button`
  );
  if (!sample) return;
  try {
    const cs = window.getComputedStyle(sample);
    const root = document.documentElement;
    if (cs.fontSize) root.style.setProperty("--agy-rail-sec-size", cs.fontSize);
    if (cs.fontWeight) root.style.setProperty("--agy-rail-sec-weight", cs.fontWeight);
    if (cs.color) root.style.setProperty("--agy-rail-sec-color", cs.color);
    if (cs.paddingLeft && cs.paddingLeft !== "0px") {
      root.style.setProperty("--agy-rail-sec-px", cs.paddingLeft);
    }
  } catch {
    // ignore computedStyle failures
  }
}

function navigateToConversation(sidebar, item, href, onVisit) {
  if (!item?.id) return false;

  const currentId = extractConversationIdFromUrl(window.location.pathname) || "";
  if (currentId === item.id) {
    // Already viewing this conversation; avoid triggering a hard reload
    if (typeof onVisit === "function") {
      queueMicrotask(() => onVisit(item));
    }
    return true;
  }

  // 1. Prefer clicking native sidebar link if currently mounted (instant React Router transition)
  if (sidebar) {
    const nativeLink = sidebar.querySelector(
      `[data-cascade-id="${CSS.escape(item.id)}"] a[href]`
    );
    if (nativeLink) {
      nativeLink.click();
      if (typeof onVisit === "function") {
        queueMicrotask(() => onVisit(item));
      }
      return true;
    }
  }

  // 2. Zero-reload SPA navigation via History API + popstate
  try {
    const prevViewId =
      document.querySelector('[data-testid="conversation-view"]')?.getAttribute("data-cascade-id") ||
      "";
    window.history.pushState({}, "", href);
    window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
    if (typeof onVisit === "function") {
      queueMicrotask(() => onVisit(item));
    }

    // 3. Fallback verification: if the SPA router ignored popstate and didn't switch views,
    // fall back to full navigation (the daemon's reload-proof CDP watcher immediately re-injects).
    window.setTimeout(() => {
      const nowPathId = extractConversationIdFromUrl(window.location.pathname) || "";
      if (nowPathId !== item.id) return;
      const escapedId = CSS.escape(item.id);
      if (document.querySelector(`[data-cascade-id="${escapedId}"][data-selected="true"]`)) return;
      if (document.querySelector(`main [data-cascade-id="${escapedId}"]`)) return;
      const view = document.querySelector('[data-testid="conversation-view"]');
      const nowViewId = view?.getAttribute("data-cascade-id") || "";
      if (nowViewId === item.id) return;
      if (prevViewId && nowViewId && nowViewId !== prevViewId) return;
      window.location.assign(href);
    }, 400);

    return true;
  } catch {
    return false;
  }
}

export function renderRecentSection({
  sidebar,
  config,
  iconBodies,
  recentItems,
  visibleCap = RECENT_PAGE_STEP,
  projectIndex,
  onToggleCollapse,
  onShowMore,
  onOpenSettings,
  onVisitConversation,
}) {
  if (!sidebar || !config) return;
  const rc = config.recent || {};
  let section = sidebar.querySelector(`#${RECENT_SECTION_ID}`);

  if (rc.enabled === false) {
    if (section) section.remove();
    return;
  }

  syncNativeSectionTypography(sidebar);
  const isZh = detectUiIsZh(document);

  if (!section) {
    section = document.createElement("section");
    section.id = RECENT_SECTION_ID;
    section.className = "agy-rail-recent";
    section.setAttribute("data-agy-rail-own", "1");

    const headerWrap = document.createElement("div");
    headerWrap.className = "agy-rail-recent-header-wrap";
    headerWrap.setAttribute("data-agy-rail-own", "1");

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "agy-rail-recent-toggle";
    toggleBtn.setAttribute("data-agy-rail-own", "1");

    const labelSpan = document.createElement("span");
    labelSpan.className = "agy-rail-recent-label";
    labelSpan.setAttribute("data-agy-rail-own", "1");

    const chevSpan = document.createElement("span");
    chevSpan.className = "agy-rail-recent-chevron";
    chevSpan.setAttribute("data-agy-rail-own", "1");
    chevSpan.appendChild(createLucideSvg(resolveIconBody("chevron-right", iconBodies)));

    toggleBtn.appendChild(labelSpan);
    toggleBtn.appendChild(chevSpan);

    const gearBtn = document.createElement("button");
    gearBtn.type = "button";
    gearBtn.className = "agy-rail-recent-gear";
    gearBtn.setAttribute("data-agy-rail-own", "1");
    gearBtn.appendChild(createLucideSvg(resolveIconBody("settings", iconBodies)));

    toggleBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof onToggleCollapse === "function") onToggleCollapse();
    });

    gearBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const rect = gearBtn.getBoundingClientRect();
      if (typeof onOpenSettings === "function") {
        onOpenSettings({ x: rect.right + 8, y: rect.top });
      }
    });

    headerWrap.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (typeof onOpenSettings === "function") {
        onOpenSettings({ x: ev.clientX, y: ev.clientY });
      }
    });

    headerWrap.appendChild(toggleBtn);
    headerWrap.appendChild(gearBtn);

    const listEl = document.createElement("div");
    listEl.className = "agy-rail-recent-list";
    listEl.setAttribute("data-agy-rail-own", "1");

    section.appendChild(headerWrap);
    section.appendChild(listEl);

    // Append directly as last child of scroll container (after virtualizer track)
    sidebar.appendChild(section);
  } else if (sidebar.lastElementChild !== section) {
    // Keep section cleanly positioned right after the virtualizer track
    sidebar.appendChild(section);
  }

  const collapsed = Boolean(rc.collapsed);
  const showIcon = rc.showIcon === true;
  section.setAttribute("data-collapsed", collapsed ? "true" : "false");
  section.setAttribute("data-show-icon", showIcon ? "true" : "false");

  const labelEl = section.querySelector(".agy-rail-recent-label");
  if (labelEl) {
    const labelText = isZh ? "最近" : "Recent";
    if (labelEl.textContent !== labelText) labelEl.textContent = labelText;
  }

  const gearEl = section.querySelector(".agy-rail-recent-gear");
  if (gearEl) {
    gearEl.title = isZh ? "最近栏设置" : "Recent Settings";
    gearEl.setAttribute("aria-label", gearEl.title);
  }

  const toggleEl = section.querySelector(".agy-rail-recent-toggle");
  if (toggleEl) {
    toggleEl.setAttribute("aria-expanded", collapsed ? "false" : "true");
  }

  if (collapsed) {
    return;
  }

  const listEl = section.querySelector(".agy-rail-recent-list");
  if (!listEl) return;

  const limit = Math.max(1, Math.min(100, Number(rc.limit) || 50));
  const allItems = Array.isArray(recentItems) ? recentItems : [];
  const slice = computeRecentDisplaySlice(allItems.length, limit, visibleCap);
  const items = allItems.slice(0, slice.shown);
  const activeConvId = extractConversationIdFromUrl(window.location.pathname) || "";
  const projectsMap = config.projects || {};
  const defaultProjectIcon = config.projectIcon?.defaultIcon || "folder";

  // Build render signature to avoid redundant DOM rebuilds
  const sigParts = [
    isZh ? "zh" : "en",
    activeConvId,
    showIcon ? "1" : "0",
    defaultProjectIcon,
    `${slice.shown}/${slice.cappedTotal}`,
  ];
  const resolvedRows = items.map((item) => {
    const projInfo = item.projectId ? projectIndex?.byRawId?.get(item.projectId) : null;
    const projLabel = item.projectLabel || projInfo?.label || "";
    const projEntry = lookupProjectEntry(projectsMap, {
      rawProjectId: item.projectId,
      label: projLabel,
    });
    const iconName =
      projEntry?.icon || (item.projectId ? defaultProjectIcon : "message-square");
    const color = projEntry?.color || "";
    const relTime = formatRelativeTime(item.updateTime, isZh);
    sigParts.push(
      `${item.id}|${item.title}|${iconName}|${color}|${relTime}|${item.runState || ""}`
    );
    return { item, projLabel, iconName, color, relTime };
  });

  const nextSig = sigParts.join(";;");
  if (listEl.getAttribute("data-agy-rail-sig") === nextSig) {
    return;
  }
  listEl.setAttribute("data-agy-rail-sig", nextSig);

  const frag = document.createDocumentFragment();
  if (resolvedRows.length === 0) {
    const empty = document.createElement("div");
    empty.className = "agy-rail-recent-empty";
    empty.setAttribute("data-agy-rail-own", "1");
    empty.textContent = isZh ? "暂无最近对话" : "No recent conversations";
    frag.appendChild(empty);
  } else {
    for (let i = 0; i < resolvedRows.length; i++) {
      const { item, projLabel, iconName, color, relTime } = resolvedRows[i];
      const href = item.projectId
        ? `/c/${encodeURIComponent(item.id)}?project=${encodeURIComponent(item.projectId)}`
        : `/c/${encodeURIComponent(item.id)}`;

      const row = document.createElement("a");
      row.className = "agy-rail-recent-item";
      row.href = href;
      row.setAttribute("data-agy-rail-own", "1");
      row.setAttribute("data-agy-rail-conv-id", item.id);
      if (item.id === activeConvId) {
        row.setAttribute("data-active", "true");
      }
      row.title = projLabel ? `${item.title} (${projLabel})` : item.title;

      const iconWrap = document.createElement("span");
      iconWrap.className = "agy-rail-recent-icon";
      iconWrap.setAttribute("data-agy-rail-own", "1");
      if (color) iconWrap.style.color = color;
      const body = resolveIconBody(iconName, iconBodies) || resolveIconBody("message-square", iconBodies);
      if (body) {
        iconWrap.appendChild(createLucideSvg(body, "agy-rail-recent-svg"));
      }

      const titleSpan = document.createElement("span");
      titleSpan.className = "agy-rail-recent-title";
      titleSpan.setAttribute("data-agy-rail-own", "1");
      titleSpan.textContent = item.title || "Untitled";

      const metaSpan = document.createElement("span");
      metaSpan.className = "agy-rail-recent-meta";
      metaSpan.setAttribute("data-agy-rail-own", "1");

      if (item.runState === "RUN_STATE_RUNNING") {
        const dot = document.createElement("span");
        dot.className = "agy-rail-recent-running";
        dot.setAttribute("data-agy-rail-own", "1");
        metaSpan.appendChild(dot);
      }

      if (relTime) {
        const timeSpan = document.createElement("span");
        timeSpan.className = "agy-rail-recent-time";
        timeSpan.setAttribute("data-agy-rail-own", "1");
        timeSpan.textContent = relTime;
        metaSpan.appendChild(timeSpan);
      }

      row.appendChild(iconWrap);
      row.appendChild(titleSpan);
      row.appendChild(metaSpan);

      row.addEventListener("click", (ev) => {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        const handled = navigateToConversation(sidebar, item, href, onVisitConversation);
        if (handled) {
          ev.preventDefault();
        }
      });

      frag.appendChild(row);
    }

    if (slice.hasMore) {
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "agy-rail-recent-more";
      moreBtn.setAttribute("data-agy-rail-own", "1");
      moreBtn.textContent = isZh
        ? `显示更多 (+${slice.nextStep})`
        : `Show more (+${slice.nextStep})`;
      moreBtn.title = isZh
        ? `点击再展开 ${slice.nextStep} 条（剩余 ${slice.remaining} 条）`
        : `Show ${slice.nextStep} more (${slice.remaining} remaining)`;
      moreBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof onShowMore === "function") onShowMore();
      });
      frag.appendChild(moreBtn);
    }
  }

  listEl.replaceChildren(frag);
}
