// Main client orchestrator for AGY Better Rail (assembled into browser IIFE by cdp-injector.js).

import {
  CHAT_ROW_SELECTOR,
  collectSidebarProjects,
  collectVisibleSidebarChats,
  extractConversationIdFromUrl,
  extractProjectIdFromHref,
  isExcludedSectionId,
  SIDEBAR_SELECTOR,
} from "./anchors.js";
import { applyGlobalCssVars, paintProjectIcons } from "./icons.js";
import { createRailObserver } from "./observer.js";
import { createPopoverController } from "./popover.js";
import { RECENT_PAGE_STEP, RECENT_SECTION_ID, renderRecentSection } from "./recent.js";
import { ensureStylesheet, STYLE_ELEMENT_ID } from "./styles.js";

const DEFAULT_CLIENT_CONFIG = {
  version: 3,
  projects: {},
  projectIcon: {
    size: 16,
    strokeWidth: 2.25,
    replaceDefaultIcon: true,
    defaultIcon: "folder",
  },
  recent: {
    enabled: true,
    collapsed: false,
    limit: 50,
    showIcon: false,
    iconOpacity: 0.6,
    iconSaturation: 1,
    iconBrightness: 1,
    iconSize: 10,
    iconStrokeWidth: 2.75,
  },
};

function clearLegacyVirtualizerShifts(doc = document) {
  const attrs = [
    ["data-agy-rail-trimmed", null],
    ["data-agy-rail-shift", "--agy-rail-shift"],
    ["data-agy-rail-track-shift", "--agy-rail-track-shift"],
    ["data-agy-rail-more-bound", null],
  ];
  for (const [attr, cssVar] of attrs) {
    const els = doc.querySelectorAll(`[${attr}]`);
    for (let i = 0; i < els.length; i++) {
      els[i].removeAttribute(attr);
      if (cssVar) els[i].style.removeProperty(cssVar);
    }
  }
}

function startClient() {
  let config = JSON.parse(JSON.stringify(DEFAULT_CLIENT_CONFIG));
  let configMtime = 0;
  let iconBodies = { ...(typeof BOOTSTRAP_ICONS !== "undefined" ? BOOTSTRAP_ICONS : {}) };
  let recentItems = [];
  let recentSource = "init";
  let recentVisibleCap = RECENT_PAGE_STEP;
  let lastCollapsedState = null;
  let rendererApiFailed = false;
  let lastPathname = "";
  let lastSyncedChatSig = "";
  let saveSeq = 0;
  let inFlightSaves = 0;
  let disposed = false;

  clearLegacyVirtualizerShifts(document);
  ensureStylesheet(document);
  applyGlobalCssVars(config, document);

  async function apiFetch(path, options = {}) {
    const headers = {
      "X-AGY-Rail-Token": API_TOKEN,
      ...(options.headers || {}),
    };
    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
    if (res.status === 304) return { notModified: true };
    if (!res.ok) {
      throw new Error(`API ${path} HTTP ${res.status}`);
    }
    return await res.json();
  }

  function applyStatePayload(data) {
    if (!data || data.notModified) return false;
    if (data.config) {
      const nextCollapsed = Boolean(data.config.recent?.collapsed);
      if (lastCollapsedState !== null && lastCollapsedState !== nextCollapsed) {
        recentVisibleCap = RECENT_PAGE_STEP;
      }
      lastCollapsedState = nextCollapsed;
      if ((Number(data.config.recent?.limit) || 50) <= RECENT_PAGE_STEP) {
        recentVisibleCap = RECENT_PAGE_STEP;
      }
      config = data.config;
    }
    if (typeof data.mtime === "number") configMtime = data.mtime;
    if (data.iconBodies && typeof data.iconBodies === "object") {
      iconBodies = { ...iconBodies, ...data.iconBodies };
    }
    applyGlobalCssVars(config, document);
    return true;
  }

  async function loadState(incremental = false) {
    if (disposed) return;
    if (incremental && inFlightSaves > 0) return;
    const seqBefore = saveSeq;
    try {
      const suffix = incremental && configMtime > 0 ? `?since=${configMtime}` : "";
      const data = await apiFetch(`/state${suffix}`);
      if (disposed || seqBefore !== saveSeq || inFlightSaves > 0) return;
      if (applyStatePayload(data)) {
        paintAll();
      }
    } catch {
      // Sidecar temporarily unreachable; keep current state
    }
  }

  async function saveConfigPatch(patch) {
    if (disposed) return;
    const mySeq = ++saveSeq;
    inFlightSaves++;
    try {
      const data = await apiFetch("/config", {
        method: "PUT",
        body: JSON.stringify(patch),
      });
      if (disposed) return;
      if (data?.iconBodies && typeof data.iconBodies === "object") {
        iconBodies = { ...iconBodies, ...data.iconBodies };
      }
      if (mySeq === saveSeq) {
        applyStatePayload(data);
        paintAll();
      } else if (typeof data?.mtime === "number" && data.mtime > configMtime) {
        configMtime = data.mtime;
      }
      if (patch?.recent && "limit" in patch.recent) {
        loadRecent(false);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      inFlightSaves = Math.max(0, inFlightSaves - 1);
    }
  }

  async function searchIcons(q, { limit = 96, offset = 0 } = {}) {
    const params = new URLSearchParams({
      q: String(q || ""),
      limit: String(limit),
      offset: String(offset),
    });
    return await apiFetch(`/icons/search?${params.toString()}`);
  }

  async function trySameOriginConversationList(limit) {
    if (rendererApiFailed || disposed) return null;
    try {
      const res = await fetch("/product.v1.ConversationService/ListConversations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Connect-Protocol-Version": "1",
        },
        body: JSON.stringify({
          pageSize: Math.max(20, Math.min(100, Number(limit) || 50)),
          includeArchived: false,
        }),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403 || res.status === 404) {
          rendererApiFailed = true;
        }
        return null;
      }
      const data = await res.json();
      return Array.isArray(data?.conversations) ? data.conversations : null;
    } catch {
      rendererApiFailed = true;
      return null;
    }
  }

  async function loadRecent(force = false) {
    if (disposed || config?.recent?.enabled === false) return;
    try {
      const limit = Math.max(1, Math.min(100, Number(config?.recent?.limit) || 50));
      const query = `?limit=${limit}${force ? "&refresh=1" : ""}`;
      const data = await apiFetch(`/recent${query}`);
      recentSource = data?.source || "local-tracker";

      // If Sidecar didn't have LS env, try same-origin official ConversationService
      const shouldPollRendererApi =
        !rendererApiFailed &&
        (recentSource === "local-tracker" || (recentSource === "renderer-api" && force));
      if (shouldPollRendererApi) {
        const sameOrigin = await trySameOriginConversationList(limit);
        if (sameOrigin && sameOrigin.length > 0) {
          await apiFetch("/recent/sync", {
            method: "POST",
            body: JSON.stringify({ source: "renderer-api", items: sameOrigin }),
          }).catch(() => {});
          const refreshed = await apiFetch(`/recent?limit=${limit}`);
          recentItems = Array.isArray(refreshed?.items) ? refreshed.items : [];
          recentSource = refreshed?.source || "renderer-api";
          paintAll();
          return;
        }
      }

      if (Array.isArray(data?.items)) {
        recentItems = data.items;
        paintAll();
      }
    } catch {
      // Keep previous recentItems
    }
  }

  function touchConversation(item) {
    if (disposed || !item?.id) return;
    const nowIso = new Date().toISOString();
    const nextItem = {
      id: item.id,
      title: item.title || "Untitled",
      projectId: item.projectId || "",
      projectLabel: item.projectLabel || "",
      updateTime: nowIso,
      runState: item.runState || "RUN_STATE_IDLE",
      pinned: Boolean(item.pinned),
    };

    // Optimistically bubble in memory for instant feedback
    const filtered = recentItems.filter((x) => x.id !== nextItem.id);
    const prev = recentItems.find((x) => x.id === nextItem.id);
    recentItems = [
      {
        ...prev,
        ...nextItem,
        title: nextItem.title !== "Untitled" ? nextItem.title : prev?.title || "Untitled",
        projectId: nextItem.projectId || prev?.projectId || "",
        projectLabel: nextItem.projectLabel || prev?.projectLabel || "",
      },
      ...filtered,
    ];
    paintAll();

    apiFetch("/recent/touch", {
      method: "POST",
      body: JSON.stringify(nextItem),
    }).catch(() => {});
  }

  function syncVisibleChatsFromSidebar(sidebar, projectIndex) {
    if (disposed || !sidebar) return;
    const visible = collectVisibleSidebarChats(sidebar, projectIndex);
    if (visible.length === 0) return;

    const sig = visible.map((c) => `${c.id}:${c.title}:${c.projectId}`).join("|");
    if (sig === lastSyncedChatSig) return;
    lastSyncedChatSig = sig;

    // Seed Sidecar local tracker with visible chats (non-destructive if LS API is active)
    apiFetch("/recent/sync", {
      method: "POST",
      body: JSON.stringify({ source: "dom", items: visible }),
    })
      .then(() => {
        if (recentItems.length === 0) loadRecent(false);
      })
      .catch(() => {});
  }

  function trackCurrentLocation(sidebar, projectIndex) {
    const curPath = `${window.location.pathname}${window.location.search}`;
    if (curPath === lastPathname) return;
    lastPathname = curPath;

    const convId = extractConversationIdFromUrl(window.location.pathname);
    if (!convId) return;

    const projectId = extractProjectIdFromHref(window.location.search) || "";
    let title = "";
    let resolvedProjectId = projectId;

    if (sidebar) {
      const row = sidebar.querySelector(`[data-cascade-id="${CSS.escape(convId)}"]`);
      if (row) {
        const link = row.querySelector("a[aria-label]");
        const span = row.querySelector(".truncate");
        title = (link?.getAttribute("aria-label") || span?.textContent || "").trim();
        if (!resolvedProjectId) {
          const listItem = row.closest("[data-index]");
          const sec =
            listItem?.getAttribute("data-sidebar-row-folder-id") ||
            listItem?.getAttribute("data-sidebar-section-id") ||
            "";
          if (sec && !isExcludedSectionId(sec)) resolvedProjectId = sec.trim();
        }
      }
    }

    const projectLabel = resolvedProjectId
      ? projectIndex?.byRawId?.get(resolvedProjectId)?.label || ""
      : "";

    touchConversation({
      id: convId,
      title: title || document.title?.replace(/\s*[-–|]\s*Antigravity.*$/i, "").trim() || "Untitled",
      projectId: resolvedProjectId,
      projectLabel,
    });
  }

  const popover = createPopoverController({
    getConfig: () => config,
    getIconBodies: () => iconBodies,
    cacheIconBody: (name, body) => {
      if (name && body) iconBodies[name] = body;
    },
    searchIcons,
    saveConfigPatch,
    repaint: () => paintAll(),
  });

  function paintAll() {
    if (disposed) return;
    const sidebar = document.querySelector(SIDEBAR_SELECTOR);
    if (!sidebar) return;

    const projectIndex = paintProjectIcons(sidebar, config, iconBodies);

    renderRecentSection({
      sidebar,
      config,
      iconBodies,
      recentItems,
      visibleCap: recentVisibleCap,
      projectIndex,
      onToggleCollapse: () => {
        const nextCollapsed = !config.recent.collapsed;
        config.recent.collapsed = nextCollapsed;
        lastCollapsedState = nextCollapsed;
        // Collapsing or re-expanding always resets visible count back to default page step (20)
        recentVisibleCap = RECENT_PAGE_STEP;
        paintAll();
        saveConfigPatch({ recent: { collapsed: nextCollapsed } });
      },
      onShowMore: () => {
        const maxLimit = Math.max(1, Math.min(100, Number(config.recent?.limit) || 50));
        recentVisibleCap = Math.min(maxLimit, recentVisibleCap + RECENT_PAGE_STEP);
        paintAll();
      },
      onOpenSettings: ({ x, y }) => {
        popover.openPopover({ tab: "recent", x, y });
      },
      onVisitConversation: (item) => {
        touchConversation(item);
      },
    });

    syncVisibleChatsFromSidebar(sidebar, projectIndex);
    trackCurrentLocation(sidebar, projectIndex);
  }

  function handleContextOrPointer(ev) {
    popover.captureProjectFromEvent(ev);
  }

  function handleSidebarClick(ev) {
    const target = ev?.target;
    if (!target || typeof target.closest !== "function") return;
    if (target.closest("[data-agy-rail-own]")) return;
    const row = target.closest(CHAT_ROW_SELECTOR);
    if (!row) return;
    const id = (row.getAttribute("data-cascade-id") || "").trim();
    if (!id) return;

    const link = row.querySelector("a[aria-label]");
    const span = row.querySelector(".truncate");
    const title = (link?.getAttribute("aria-label") || span?.textContent || "").trim();
    const listItem = row.closest("[data-index]");
    const sec =
      listItem?.getAttribute("data-sidebar-row-folder-id") ||
      listItem?.getAttribute("data-sidebar-section-id") ||
      "";
    const projectId = sec && !isExcludedSectionId(sec) ? sec.trim() : "";
    const sidebar = document.querySelector(SIDEBAR_SELECTOR);
    const projectIndex = collectSidebarProjects(sidebar);
    const projectLabel = projectId ? projectIndex.byRawId.get(projectId)?.label || "" : "";

    touchConversation({ id, title: title || "Untitled", projectId, projectLabel });
  }

  function handleVisibilityChange() {
    if (document.visibilityState === "visible") {
      loadState(true);
      loadRecent(true);
    }
  }

  function handlePopState() {
    paintAll();
  }

  const observer = createRailObserver({
    onPaint: paintAll,
    onMenuCheck: () => popover.injectProjectMenus(),
    onSidebarMounted: () => {
      paintAll();
      loadRecent(false);
    },
  });

  document.addEventListener("contextmenu", handleContextOrPointer, true);
  document.addEventListener("pointerdown", handleContextOrPointer, true);
  document.addEventListener("click", handleSidebarClick, true);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("popstate", handlePopState);

  observer.start();
  loadState(false).then(() => loadRecent(true));

  const statePollTimer = window.setInterval(() => {
    if (document.visibilityState === "visible") loadState(true);
  }, 10_000);

  const routeWatchTimer = window.setInterval(() => {
    if (document.visibilityState !== "visible") return;
    const curPath = `${window.location.pathname}${window.location.search}`;
    if (curPath !== lastPathname) {
      const sidebar = document.querySelector(SIDEBAR_SELECTOR);
      if (sidebar) trackCurrentLocation(sidebar, collectSidebarProjects(sidebar));
    }
  }, 2_000);

  const recentPollTimer = window.setInterval(() => {
    if (document.visibilityState === "visible") {
      const sidebar = document.querySelector(SIDEBAR_SELECTOR);
      if (sidebar) trackCurrentLocation(sidebar, collectSidebarProjects(sidebar));
      loadRecent(false);
    }
  }, 12_000);

  function dispose() {
    if (disposed) return;
    disposed = true;
    popover.closePopover();
    observer.disconnect();
    clearLegacyVirtualizerShifts(document);
    window.clearInterval(statePollTimer);
    window.clearInterval(routeWatchTimer);
    window.clearInterval(recentPollTimer);
    document.removeEventListener("contextmenu", handleContextOrPointer, true);
    document.removeEventListener("pointerdown", handleContextOrPointer, true);
    document.removeEventListener("click", handleSidebarClick, true);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("popstate", handlePopState);

    // Clean all owned nodes
    const owned = document.querySelectorAll("[data-agy-rail-own]");
    for (let i = 0; i < owned.length; i++) {
      owned[i].remove();
    }

    const recentEl = document.getElementById(RECENT_SECTION_ID);
    if (recentEl) recentEl.remove();

    const styleEl = document.getElementById(STYLE_ELEMENT_ID);
    if (styleEl) styleEl.remove();

    // Clear inline color applied on color-only host slots before removing attributes
    const sigEls = document.querySelectorAll("[data-agy-rail-sig]");
    for (let i = 0; i < sigEls.length; i++) {
      if ((sigEls[i].getAttribute("data-agy-rail-sig") || "").startsWith("color-only:")) {
        sigEls[i].style.removeProperty("color");
      }
    }

    // Clean all custom attributes on host nodes
    const attrs = [
      "data-agy-rail-hide-native",
      "data-agy-rail-project-outer",
      "data-agy-rail-sig",
      "data-agy-rail-menu-injected",
    ];
    for (const attr of attrs) {
      const els = document.querySelectorAll(`[${attr}]`);
      for (let i = 0; i < els.length; i++) {
        els[i].removeAttribute(attr);
      }
    }

    // Clear CSS custom properties on :root
    const root = document.documentElement;
    if (root) {
      const vars = [
        "--agy-rail-project-icon-size",
        "--agy-rail-project-icon-stroke",
        "--agy-rail-recent-icon-size",
        "--agy-rail-recent-icon-stroke",
        "--agy-rail-recent-icon-opacity",
        "--agy-rail-recent-icon-saturation",
        "--agy-rail-recent-icon-brightness",
        "--agy-rail-sec-size",
        "--agy-rail-sec-weight",
        "--agy-rail-sec-color",
        "--agy-rail-sec-px",
      ];
      for (const v of vars) root.style.removeProperty(v);
    }

    try {
      delete window.__AGY_RAIL__;
    } catch {
      window.__AGY_RAIL__ = undefined;
    }
  }

  window.__AGY_RAIL__ = {
    version: BUNDLE_VERSION,
    dispose,
    openSettings: (tab = "recent") => popover.openPopover({ tab }),
    refresh: () => {
      loadState(false);
      loadRecent(true);
    },
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startClient, { once: true });
} else {
  startClient();
}
