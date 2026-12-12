// Filtered MutationObserver + requestAnimationFrame batch scheduler for left rail.

import { SIDEBAR_SELECTOR } from "./anchors.js";

function isOwnNode(node) {
  if (!node || node.nodeType !== 1) return false;
  return node.hasAttribute("data-agy-rail-own") || Boolean(node.closest?.("[data-agy-rail-own]"));
}

function isIrrelevantMutation(mutation) {
  if (mutation.type === "attributes") {
    if (
      typeof mutation.attributeName === "string" &&
      mutation.attributeName.startsWith("data-agy-rail-")
    ) {
      return true;
    }
    if (isOwnNode(mutation.target)) return true;
    return false;
  }

  if (mutation.type === "childList") {
    if (isOwnNode(mutation.target)) return true;
    const added = mutation.addedNodes || [];
    const removed = mutation.removedNodes || [];
    let hasForeign = false;
    for (let i = 0; i < added.length; i++) {
      if (!isOwnNode(added[i])) {
        hasForeign = true;
        break;
      }
    }
    if (!hasForeign) {
      for (let i = 0; i < removed.length; i++) {
        if (!isOwnNode(removed[i])) {
          hasForeign = true;
          break;
        }
      }
    }
    return !hasForeign;
  }

  return true;
}

export function createRailObserver({ onPaint, onMenuCheck, onSidebarMounted }) {
  let sidebarObserver = null;
  let bodyObserver = null;
  let htmlObserver = null;
  let currentSidebar = null;
  let rafId = null;
  let mountRetryTimer = null;
  let disposed = false;

  function schedulePaint() {
    if (disposed || rafId !== null) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      if (disposed) return;
      if (!currentSidebar || !currentSidebar.isConnected) {
        attachSidebarObserver();
      }
      onPaint();
    });
  }

  function stopMountRetry() {
    if (mountRetryTimer !== null) {
      window.clearInterval(mountRetryTimer);
      mountRetryTimer = null;
    }
  }

  function ensureMountRetry() {
    if (disposed || mountRetryTimer !== null) return;
    // Fast poll while waiting for React to mount/remount the left sidebar inside #root
    mountRetryTimer = window.setInterval(() => {
      if (disposed) {
        stopMountRetry();
        return;
      }
      if (currentSidebar && currentSidebar.isConnected) {
        stopMountRetry();
        return;
      }
      attachSidebarObserver();
    }, 250);
  }

  function attachSidebarObserver() {
    if (disposed) return;
    const sidebar = document.querySelector(SIDEBAR_SELECTOR);
    if (sidebar && sidebar === currentSidebar && sidebarObserver && sidebar.isConnected) {
      stopMountRetry();
      return;
    }

    if (sidebarObserver) {
      sidebarObserver.disconnect();
      sidebarObserver = null;
    }
    currentSidebar = sidebar;

    if (!sidebar) {
      ensureMountRetry();
      return;
    }

    stopMountRetry();

    sidebarObserver = new MutationObserver((mutations) => {
      if (!currentSidebar || !currentSidebar.isConnected) {
        ensureMountRetry();
        attachSidebarObserver();
        return;
      }
      for (let i = 0; i < mutations.length; i++) {
        if (!isIrrelevantMutation(mutations[i])) {
          schedulePaint();
          return;
        }
      }
    });

    sidebarObserver.observe(sidebar, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "aria-expanded",
        "data-project-label",
        "data-cascade-id",
        "data-selected",
        "data-sidebar-section-collapsed",
        "data-sidebar-section-id",
        "data-sidebar-section-drop-id",
        "data-index",
      ],
    });

    if (typeof onSidebarMounted === "function") {
      onSidebarMounted(sidebar);
    }
    schedulePaint();
  }

  function start() {
    attachSidebarObserver();

    if (document.body) {
      bodyObserver = new MutationObserver((mutations) => {
        let shouldCheckMenu = false;
        const sidebarMissing = !currentSidebar || !currentSidebar.isConnected;

        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (isIrrelevantMutation(m)) continue;
          shouldCheckMenu = true;
        }

        if (sidebarMissing) {
          attachSidebarObserver();
        }
        if (shouldCheckMenu && typeof onMenuCheck === "function") {
          onMenuCheck();
        }
      });

      bodyObserver.observe(document.body, {
        childList: true,
        subtree: false,
      });
    }

    if (document.documentElement) {
      htmlObserver = new MutationObserver(() => {
        schedulePaint();
      });
      htmlObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }
  }

  function disconnect() {
    disposed = true;
    stopMountRetry();
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (sidebarObserver) {
      sidebarObserver.disconnect();
      sidebarObserver = null;
    }
    if (bodyObserver) {
      bodyObserver.disconnect();
      bodyObserver = null;
    }
    if (htmlObserver) {
      htmlObserver.disconnect();
      htmlObserver = null;
    }
    currentSidebar = null;
  }

  return {
    start,
    disconnect,
    schedulePaint,
    attachSidebarObserver,
  };
}
