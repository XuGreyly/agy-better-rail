// Context menu injection & floating bilingual Lucide picker + Recent settings popover.

import {
  collectSidebarProjects,
  detectUiIsZh,
  lookupProjectEntry,
  PROJECT_CONTAINER_SELECTOR,
  PROJECT_MENU_ITEM_SELECTOR,
  resolveProjectFromContainer,
  SIDEBAR_SELECTOR,
} from "./anchors.js";
import { applyGlobalCssVars, createLucideSvg, resolveIconBody } from "./icons.js";

const COLOR_PRESETS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#6366f1",
  "#a855f7",
  "#ec4899",
  "#94a3b8",
];

const PROJECT_ICON_DEFAULTS = {
  size: 16,
  strokeWidth: 2.25,
};

const RECENT_ICON_DEFAULTS = {
  iconSize: 10,
  iconStrokeWidth: 2.75,
  iconOpacity: 0.6,
  iconSaturation: 1,
  iconBrightness: 1,
};

const RECENT_TONE_PRESETS = [
  {
    id: "default",
    labelZh: "标准",
    labelEn: "Default",
    iconOpacity: 0.6,
    iconSaturation: 1,
    iconBrightness: 1,
  },
  {
    id: "soft",
    labelZh: "柔和",
    labelEn: "Soft",
    iconOpacity: 0.65,
    iconSaturation: 0.45,
    iconBrightness: 0.95,
  },
  {
    id: "mono",
    labelZh: "单色",
    labelEn: "Mono",
    iconOpacity: 0.55,
    iconSaturation: 0,
    iconBrightness: 1,
  },
  {
    id: "vivid",
    labelZh: "鲜明",
    labelEn: "Vivid",
    iconOpacity: 0.9,
    iconSaturation: 1.3,
    iconBrightness: 1.05,
  },
];

const PREVIEW_FALLBACK_SAMPLES = [
  { icon: "rocket", color: "#3b82f6" },
  { icon: "terminal", color: "#22c55e" },
  { icon: "sparkles", color: "#f97316" },
  { icon: "folder", color: "#a855f7" },
  { icon: "message-square", color: "" },
];

const POPOVER_ID = "agy-rail-popover-root";
const BACKDROP_ID = "agy-rail-popover-backdrop";

function approxEqual(a, b, eps = 0.005) {
  return Math.abs(Number(a) - Number(b)) <= eps;
}

function mergePendingPatch(target, incoming) {
  if (!incoming || typeof incoming !== "object") return target;
  const out = target ? { ...target } : {};
  for (const [k, v] of Object.entries(incoming)) {
    if (
      (k === "projectIcon" || k === "recent") &&
      v &&
      typeof v === "object" &&
      !Array.isArray(v)
    ) {
      out[k] = { ...(out[k] || {}), ...v };
    } else {
      out[k] = v;
    }
  }
  return out;
}

function formatStrokeVal(v) {
  return `${Number(v).toFixed(2).replace(/\.00$/, "")}`;
}

function formatPercentVal(v) {
  return `${Math.round(Number(v) * 100)}%`;
}

function collectPreviewSamples(cfg) {
  const defaultIcon = cfg?.projectIcon?.defaultIcon || "folder";
  const projects = cfg?.projects && typeof cfg.projects === "object" ? Object.values(cfg.projects) : [];
  const samples = [];
  const seen = new Set();

  for (const entry of projects) {
    if (!entry) continue;
    const icon = entry.icon || defaultIcon;
    const color = entry.color || "";
    const key = `${icon}|${color}`;
    if (seen.has(key)) continue;
    seen.add(key);
    samples.push({ icon, color });
    if (samples.length >= 4) break;
  }

  for (const fb of PREVIEW_FALLBACK_SAMPLES) {
    if (samples.length >= 5) break;
    const key = `${fb.icon}|${fb.color}`;
    if (seen.has(key)) continue;
    // Ensure at least one theme-default (uncolored) sample if we have room
    if (samples.length === 4 && samples.every((s) => s.color)) {
      samples.push({ icon: "message-square", color: "" });
      break;
    }
    seen.add(key);
    samples.push(fb);
  }

  return samples;
}

export function createPopoverController(deps) {
  let lastProjectTarget = null;
  let activePopover = null;
  let searchTimer = null;
  let saveTimer = null;
  let pendingPatch = null;

  function captureProjectFromEvent(ev) {
    const target = ev?.target;
    if (!target || typeof target.closest !== "function") return;
    const container = target.closest(PROJECT_CONTAINER_SELECTOR);
    if (!container) return;
    const info = resolveProjectFromContainer(container);
    if (info) {
      lastProjectTarget = {
        id: info.id,
        rawProjectId: info.rawProjectId,
        label: info.label,
        x: ev.clientX || 0,
        y: ev.clientY || 0,
        ts: Date.now(),
      };
    }
  }

  function flushPendingPatch() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (pendingPatch) {
      const toSend = pendingPatch;
      pendingPatch = null;
      deps.saveConfigPatch(toSend);
    }
  }

  function commitPatchNow(patch) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const toSend = mergePendingPatch(pendingPatch, patch);
    pendingPatch = null;
    return deps.saveConfigPatch(toSend);
  }

  function scheduleSavePatch(patch) {
    pendingPatch = mergePendingPatch(pendingPatch, patch);
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const toSend = pendingPatch;
      pendingPatch = null;
      if (toSend) deps.saveConfigPatch(toSend);
    }, 140);
  }

  function closePopover() {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    flushPendingPatch();

    if (activePopover?.cleanupDrag) {
      activePopover.cleanupDrag();
    }
    if (activePopover?.onKeyDown) {
      window.removeEventListener("keydown", activePopover.onKeyDown, true);
    }
    if (activePopover?.onResize) {
      window.removeEventListener("resize", activePopover.onResize);
    }

    const pop = document.getElementById(POPOVER_ID);
    if (pop) pop.remove();
    const bd = document.getElementById(BACKDROP_ID);
    if (bd) bd.remove();
    activePopover = null;
  }

  function injectProjectMenus() {
    const menuItems = document.querySelectorAll(PROJECT_MENU_ITEM_SELECTOR);
    if (!menuItems.length) return;

    const visitedMenus = new Set();
    for (let i = 0; i < menuItems.length; i++) {
      const item = menuItems[i];
      const menu = item.closest('[role="menu"]');
      if (!menu || visitedMenus.has(menu)) continue;
      visitedMenus.add(menu);

      if (menu.getAttribute("data-agy-rail-menu-injected") === "1") continue;
      menu.setAttribute("data-agy-rail-menu-injected", "1");

      const isZh = detectUiIsZh(document);
      const sep = document.createElement("div");
      sep.className = "agy-rail-menu-sep";
      sep.setAttribute("data-agy-rail-own", "1");

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "agy-rail-menu-item";
      btn.setAttribute("data-agy-rail-own", "1");
      btn.appendChild(createLucideSvg(resolveIconBody("palette", deps.getIconBodies())));

      const label = document.createElement("span");
      label.setAttribute("data-agy-rail-own", "1");
      label.textContent = isZh ? "图标与外观…" : "Icon & Appearance…";
      btn.appendChild(label);

      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const rect = btn.getBoundingClientRect();
        // Close host menu smoothly
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        const target =
          lastProjectTarget && Date.now() - lastProjectTarget.ts < 30_000
            ? lastProjectTarget
            : null;
        openPopover({
          tab: "project",
          targetProject: target,
          x: rect.right + 8,
          y: rect.top - 40,
        });
      });

      menu.appendChild(sep);
      menu.appendChild(btn);
    }
  }

  function clampPopoverPosition(pop, preferredX = null, preferredY = null) {
    if (!pop) return;
    const margin = 12;
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;
    const rect = pop.isConnected ? pop.getBoundingClientRect() : null;
    const width = rect && rect.width > 0 ? rect.width : 376;
    const height = rect && rect.height > 0 ? rect.height : 460;

    let left =
      preferredX !== null && Number.isFinite(preferredX) && preferredX > 0
        ? preferredX
        : parseFloat(pop.style.left);
    let top =
      preferredY !== null && Number.isFinite(preferredY) && preferredY > 0
        ? preferredY
        : parseFloat(pop.style.top);

    if (!Number.isFinite(left)) left = 272;
    if (!Number.isFinite(top)) top = 96;

    if (left + width > vw - margin) left = Math.max(margin, vw - width - margin);
    if (top + height > vh - margin) top = Math.max(margin, vh - height - margin);
    if (left < margin) left = margin;
    if (top < margin) top = margin;

    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function openPopover({ tab = "project", targetProject = null, x = 272, y = 96 } = {}) {
    closePopover();

    const isZh = detectUiIsZh(document);
    const sidebar = document.querySelector(SIDEBAR_SELECTOR);
    const sidebarProjects = collectSidebarProjects(sidebar).list;

    let currentTab = tab === "recent" ? "recent" : "project";
    let selectedProject =
      targetProject ||
      (sidebarProjects.length > 0
        ? {
            id: sidebarProjects[0].id,
            rawProjectId: sidebarProjects[0].rawProjectId,
            label: sidebarProjects[0].label,
          }
        : null);

    const backdrop = document.createElement("div");
    backdrop.id = BACKDROP_ID;
    backdrop.className = "agy-rail-backdrop";
    backdrop.setAttribute("data-agy-rail-own", "1");
    backdrop.addEventListener("mousedown", (ev) => {
      if (ev.target === backdrop) closePopover();
    });

    const pop = document.createElement("div");
    pop.id = POPOVER_ID;
    pop.className = "agy-rail-popover";
    pop.setAttribute("data-agy-rail-own", "1");
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "AGY Better Rail Settings");
    clampPopoverPosition(pop, x, y);

    const scheduleReclamp = () => {
      window.requestAnimationFrame(() => clampPopoverPosition(pop));
    };

    // Header + tabs (draggable on empty space)
    const head = document.createElement("div");
    head.className = "agy-rail-pop-head";
    head.setAttribute("data-agy-rail-own", "1");

    const tabs = document.createElement("div");
    tabs.className = "agy-rail-tabs";
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("data-agy-rail-own", "1");

    const projectTabBtn = document.createElement("button");
    projectTabBtn.type = "button";
    projectTabBtn.className = "agy-rail-tab";
    projectTabBtn.setAttribute("role", "tab");
    projectTabBtn.setAttribute("data-agy-rail-own", "1");
    projectTabBtn.textContent = isZh ? "项目图标" : "Project Icons";

    const recentTabBtn = document.createElement("button");
    recentTabBtn.type = "button";
    recentTabBtn.className = "agy-rail-tab";
    recentTabBtn.setAttribute("role", "tab");
    recentTabBtn.setAttribute("data-agy-rail-own", "1");
    recentTabBtn.textContent = isZh ? "最近栏" : "Recent";

    tabs.appendChild(projectTabBtn);
    tabs.appendChild(recentTabBtn);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "agy-rail-close-btn";
    closeBtn.setAttribute("data-agy-rail-own", "1");
    closeBtn.setAttribute("aria-label", isZh ? "关闭" : "Close");
    closeBtn.title = isZh ? "关闭 (Esc)" : "Close (Esc)";
    closeBtn.appendChild(createLucideSvg(resolveIconBody("x", deps.getIconBodies())));
    closeBtn.addEventListener("click", closePopover);

    head.appendChild(tabs);
    head.appendChild(closeBtn);

    // Smooth header dragging so users can inspect the rail while tuning sliders
    let dragMove = null;
    let dragUp = null;
    function cleanupDrag() {
      head.removeAttribute("data-dragging");
      if (dragMove) {
        window.removeEventListener("mousemove", dragMove);
        dragMove = null;
      }
      if (dragUp) {
        window.removeEventListener("mouseup", dragUp);
        dragUp = null;
      }
    }

    head.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0) return;
      if (ev.target.closest("button, input, select, .agy-rail-tabs")) return;
      ev.preventDefault();
      const rect = pop.getBoundingClientRect();
      const startX = ev.clientX;
      const startY = ev.clientY;
      const origLeft = rect.left;
      const origTop = rect.top;
      head.setAttribute("data-dragging", "true");

      dragMove = (moveEv) => {
        const margin = 12;
        const vw = window.innerWidth || 1200;
        const vh = window.innerHeight || 800;
        const nextLeft = Math.min(
          Math.max(margin, origLeft + (moveEv.clientX - startX)),
          Math.max(margin, vw - rect.width - margin)
        );
        const nextTop = Math.min(
          Math.max(margin, origTop + (moveEv.clientY - startY)),
          Math.max(margin, vh - rect.height - margin)
        );
        pop.style.left = `${Math.round(nextLeft)}px`;
        pop.style.top = `${Math.round(nextTop)}px`;
      };

      dragUp = () => cleanupDrag();
      window.addEventListener("mousemove", dragMove);
      window.addEventListener("mouseup", dragUp);
    });

    const body = document.createElement("div");
    body.className = "agy-rail-pop-body";
    body.setAttribute("data-agy-rail-own", "1");

    pop.appendChild(head);
    pop.appendChild(body);

    const onKeyDown = (ev) => {
      if (ev.key === "Escape") {
        // If search input is focused and has text, let Escape clear search first
        const activeEl = document.activeElement;
        if (
          activeEl &&
          activeEl.classList?.contains("agy-rail-search-input") &&
          activeEl.value
        ) {
          return;
        }
        ev.preventDefault();
        ev.stopPropagation();
        closePopover();
      }
    };
    const onResize = () => clampPopoverPosition(pop);

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onResize);
    activePopover = { pop, backdrop, onKeyDown, onResize, cleanupDrag };

    function renderBody() {
      const isProject = currentTab === "project";
      projectTabBtn.setAttribute("data-active", isProject ? "true" : "false");
      projectTabBtn.setAttribute("aria-selected", isProject ? "true" : "false");
      recentTabBtn.setAttribute("data-active", !isProject ? "true" : "false");
      recentTabBtn.setAttribute("aria-selected", !isProject ? "true" : "false");
      body.replaceChildren();

      if (isProject) {
        renderProjectTab(body, isZh, sidebarProjects);
      } else {
        renderRecentTab(body, isZh);
      }
      scheduleReclamp();
    }

    function getSelectedEntry() {
      if (!selectedProject) return null;
      const cfg = deps.getConfig();
      return lookupProjectEntry(cfg.projects, selectedProject);
    }

    function renderProjectTab(container, zh, projectsList) {
      const cfg = deps.getConfig();
      const entry = getSelectedEntry();
      const activeIcon = entry?.icon || "";
      const activeColor = entry?.color || "";

      let colorRowRef = null;
      let colorPickerRef = null;
      let hexInputRef = null;
      let gridRef = null;
      let statusNameRef = null;
      let statusMetaRef = null;
      let resetBtnRef = null;

      function updateInspectorStatus(hoverItem = null) {
        if (!statusNameRef || !statusMetaRef) return;
        if (hoverItem) {
          statusNameRef.textContent = hoverItem.n;
          statusMetaRef.textContent = hoverItem.z || "";
          return;
        }
        const latestCfg = deps.getConfig();
        const latestEntry = getSelectedEntry();
        const curIcon = latestEntry?.icon || "";
        const defIcon = latestCfg.projectIcon?.defaultIcon || "folder";
        if (curIcon) {
          statusNameRef.textContent = curIcon;
          statusMetaRef.textContent = zh ? "当前已选" : "Selected";
        } else {
          statusNameRef.textContent = defIcon;
          statusMetaRef.textContent = zh ? "默认图标" : "Default";
        }
      }

      function syncProjectSelectionUi() {
        const latestCfg = deps.getConfig();
        const latestEntry = getSelectedEntry();
        const curIcon = latestEntry?.icon || "";
        const curColor = latestEntry?.color || "";

        previewBox.style.color = curColor || "";
        const nextPreviewName = curIcon || latestCfg.projectIcon?.defaultIcon || "folder";
        const nextBody = resolveIconBody(nextPreviewName, deps.getIconBodies());
        previewBox.replaceChildren();
        if (nextBody) {
          previewBox.appendChild(createLucideSvg(nextBody, "agy-rail-project-svg"));
        }

        if (resetBtnRef) {
          const hasCustom = Boolean(curIcon || curColor);
          resetBtnRef.disabled = !selectedProject || !hasCustom;
        }

        if (colorRowRef) {
          const swatches = colorRowRef.querySelectorAll(".agy-rail-swatch");
          for (let i = 0; i < swatches.length; i++) {
            const sw = swatches[i];
            const swColor = sw.getAttribute("data-color") || "";
            sw.setAttribute("data-selected", swColor === curColor ? "true" : "false");
          }
        }
        if (colorPickerRef) colorPickerRef.value = curColor || "#60a5fa";
        if (hexInputRef) {
          hexInputRef.value = curColor || "";
          hexInputRef.removeAttribute("data-invalid");
        }

        if (gridRef) {
          const cells = gridRef.querySelectorAll(".agy-rail-icon-cell");
          for (let i = 0; i < cells.length; i++) {
            const cell = cells[i];
            const cellName = cell.getAttribute("data-icon-name") || "";
            cell.setAttribute("data-selected", cellName === curIcon ? "true" : "false");
            cell.style.color = curColor || "";
          }
        }
        updateInspectorStatus(null);
      }

      // Target project bar (supports switching projects inline when > 1 project exists)
      const targetBar = document.createElement("div");
      targetBar.className = "agy-rail-target-bar";
      targetBar.setAttribute("data-agy-rail-own", "1");

      const targetInfo = document.createElement("div");
      targetInfo.className = "agy-rail-target-info";
      targetInfo.setAttribute("data-agy-rail-own", "1");

      const previewBox = document.createElement("span");
      previewBox.className = "agy-rail-target-preview";
      previewBox.setAttribute("data-agy-rail-own", "1");
      if (activeColor) previewBox.style.color = activeColor;
      const previewIconName = activeIcon || cfg.projectIcon?.defaultIcon || "folder";
      const previewBody = resolveIconBody(previewIconName, deps.getIconBodies());
      if (previewBody) {
        previewBox.appendChild(createLucideSvg(previewBody, "agy-rail-project-svg"));
      }
      targetInfo.appendChild(previewBox);

      const switcherOptions = [...projectsList];
      if (selectedProject && !switcherOptions.some((p) => p.id === selectedProject.id)) {
        switcherOptions.unshift(selectedProject);
      }

      if (switcherOptions.length > 1) {
        const select = document.createElement("select");
        select.className = "agy-rail-project-select";
        select.setAttribute("aria-label", zh ? "选择项目" : "Select project");
        select.setAttribute("data-agy-rail-own", "1");
        for (const p of switcherOptions) {
          const opt = document.createElement("option");
          opt.value = p.id;
          opt.textContent = p.label || p.id;
          if (selectedProject && p.id === selectedProject.id) opt.selected = true;
          select.appendChild(opt);
        }
        select.addEventListener("change", () => {
          const found = switcherOptions.find((p) => p.id === select.value);
          if (found) {
            selectedProject = {
              id: found.id,
              rawProjectId: found.rawProjectId,
              label: found.label,
            };
            syncProjectSelectionUi();
          }
        });
        targetInfo.appendChild(select);
      } else {
        const nameEl = document.createElement("span");
        nameEl.className = "agy-rail-target-name";
        nameEl.setAttribute("data-agy-rail-own", "1");
        nameEl.textContent = selectedProject?.label || (zh ? "未选择项目" : "No project");
        targetInfo.appendChild(nameEl);
      }

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "agy-rail-btn-ghost";
      resetBtn.setAttribute("data-agy-rail-own", "1");
      resetBtn.appendChild(createLucideSvg(resolveIconBody("rotate-ccw", deps.getIconBodies())));
      const resetTxt = document.createElement("span");
      resetTxt.textContent = zh ? "还原" : "Reset";
      resetBtn.appendChild(resetTxt);
      resetBtn.disabled = !selectedProject || (!activeIcon && !activeColor);
      resetBtnRef = resetBtn;
      resetBtn.addEventListener("click", async () => {
        if (!selectedProject) return;
        await commitPatchNow({
          projectPatch: { key: selectedProject.id, icon: null, color: null },
        });
        syncProjectSelectionUi();
      });

      targetBar.appendChild(targetInfo);
      targetBar.appendChild(resetBtn);
      container.appendChild(targetBar);

      // Color picker & icon browser
      if (selectedProject) {
        const colorRow = document.createElement("div");
        colorRow.className = "agy-rail-color-row";
        colorRow.setAttribute("data-agy-rail-own", "1");
        colorRowRef = colorRow;

        const defaultSwatch = document.createElement("button");
        defaultSwatch.type = "button";
        defaultSwatch.className = "agy-rail-swatch agy-rail-swatch-none";
        defaultSwatch.setAttribute("data-agy-rail-own", "1");
        defaultSwatch.setAttribute("data-color", "");
        defaultSwatch.setAttribute("data-selected", !activeColor ? "true" : "false");
        defaultSwatch.title = zh ? "跟随主题默认色" : "Default theme color";
        defaultSwatch.addEventListener("click", async () => {
          await commitPatchNow({
            projectPatch: { key: selectedProject.id, color: null },
          });
          syncProjectSelectionUi();
        });
        colorRow.appendChild(defaultSwatch);

        for (const hex of COLOR_PRESETS) {
          const sw = document.createElement("button");
          sw.type = "button";
          sw.className = "agy-rail-swatch";
          sw.style.backgroundColor = hex;
          sw.setAttribute("data-agy-rail-own", "1");
          sw.setAttribute("data-color", hex);
          sw.setAttribute("data-selected", activeColor === hex ? "true" : "false");
          sw.title = hex;
          sw.addEventListener("click", async () => {
            await commitPatchNow({
              projectPatch: { key: selectedProject.id, color: hex },
            });
            syncProjectSelectionUi();
          });
          colorRow.appendChild(sw);
        }

        const colorPicker = document.createElement("input");
        colorPicker.type = "color";
        colorPicker.className = "agy-rail-color-native";
        colorPicker.value = activeColor || "#60a5fa";
        colorPicker.title = zh ? "自定义颜色" : "Custom color";
        colorPicker.setAttribute("data-agy-rail-own", "1");
        colorPickerRef = colorPicker;
        colorPicker.addEventListener("input", () => {
          const val = colorPicker.value;
          previewBox.style.color = val;
          if (hexInputRef) {
            hexInputRef.value = val;
            hexInputRef.removeAttribute("data-invalid");
          }
          if (gridRef) {
            const cells = gridRef.querySelectorAll(".agy-rail-icon-cell");
            for (let i = 0; i < cells.length; i++) cells[i].style.color = val;
          }
        });
        colorPicker.addEventListener("change", async () => {
          await commitPatchNow({
            projectPatch: { key: selectedProject.id, color: colorPicker.value },
          });
          syncProjectSelectionUi();
        });
        colorRow.appendChild(colorPicker);

        const hexInput = document.createElement("input");
        hexInput.type = "text";
        hexInput.className = "agy-rail-hex-input";
        hexInput.placeholder = "#60a5fa";
        hexInput.value = activeColor || "";
        hexInput.maxLength = 7;
        hexInput.setAttribute("aria-label", zh ? "HEX 色值" : "HEX color");
        hexInput.setAttribute("data-agy-rail-own", "1");
        hexInputRef = hexInput;

        hexInput.addEventListener("input", () => {
          hexInput.removeAttribute("data-invalid");
          const raw = hexInput.value.trim();
          if (!raw) return;
          const normalized = raw.startsWith("#") ? raw : `#${raw}`;
          if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(normalized)) {
            previewBox.style.color = normalized;
            if (normalized.length === 7 && colorPickerRef) colorPickerRef.value = normalized;
          }
        });

        const applyHexValue = async () => {
          const val = hexInput.value.trim();
          if (!val) {
            hexInput.removeAttribute("data-invalid");
            await commitPatchNow({
              projectPatch: { key: selectedProject.id, color: null },
            });
            syncProjectSelectionUi();
            return;
          }
          const normalized = val.startsWith("#") ? val : `#${val}`;
          if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(normalized)) {
            hexInput.removeAttribute("data-invalid");
            await commitPatchNow({
              projectPatch: { key: selectedProject.id, color: normalized },
            });
            syncProjectSelectionUi();
          } else {
            hexInput.setAttribute("data-invalid", "true");
          }
        };

        hexInput.addEventListener("change", applyHexValue);
        hexInput.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") {
            ev.preventDefault();
            applyHexValue();
          }
        });
        colorRow.appendChild(hexInput);

        container.appendChild(colorRow);

        // Lucide bilingual search input with inline clear button
        const searchWrap = document.createElement("div");
        searchWrap.className = "agy-rail-search-wrap";
        searchWrap.setAttribute("data-agy-rail-own", "1");

        const searchIcon = document.createElement("span");
        searchIcon.className = "agy-rail-search-icon";
        searchIcon.setAttribute("data-agy-rail-own", "1");
        searchIcon.appendChild(createLucideSvg(resolveIconBody("search", deps.getIconBodies())));

        const searchInput = document.createElement("input");
        searchInput.type = "text";
        searchInput.className = "agy-rail-search-input";
        searchInput.setAttribute("data-agy-rail-own", "1");
        searchInput.placeholder = zh
          ? "搜索 Lucide 图标（中文/英文：火箭、代码、cloud）"
          : "Search Lucide icons (EN / 中文)…";

        const searchTrail = document.createElement("div");
        searchTrail.className = "agy-rail-search-trail";
        searchTrail.setAttribute("data-agy-rail-own", "1");

        const clearSearchBtn = document.createElement("button");
        clearSearchBtn.type = "button";
        clearSearchBtn.className = "agy-rail-search-clear";
        clearSearchBtn.setAttribute("data-agy-rail-own", "1");
        clearSearchBtn.setAttribute("data-hidden", "true");
        clearSearchBtn.setAttribute("aria-label", zh ? "清空搜索" : "Clear search");
        clearSearchBtn.appendChild(createLucideSvg(resolveIconBody("x", deps.getIconBodies())));

        const searchCount = document.createElement("span");
        searchCount.className = "agy-rail-search-count";
        searchCount.setAttribute("data-agy-rail-own", "1");

        searchTrail.appendChild(clearSearchBtn);
        searchTrail.appendChild(searchCount);

        searchWrap.appendChild(searchIcon);
        searchWrap.appendChild(searchInput);
        searchWrap.appendChild(searchTrail);
        container.appendChild(searchWrap);

        const grid = document.createElement("div");
        grid.className = "agy-rail-icon-grid";
        grid.setAttribute("data-agy-rail-own", "1");
        gridRef = grid;
        container.appendChild(grid);

        // Instant hover/selected icon inspector bar
        const statusBar = document.createElement("div");
        statusBar.className = "agy-rail-icon-status";
        statusBar.setAttribute("data-agy-rail-own", "1");

        const statusName = document.createElement("span");
        statusName.className = "agy-rail-icon-status-name";
        statusName.setAttribute("data-agy-rail-own", "1");
        statusNameRef = statusName;

        const statusMeta = document.createElement("span");
        statusMeta.className = "agy-rail-icon-status-meta";
        statusMeta.setAttribute("data-agy-rail-own", "1");
        statusMetaRef = statusMeta;

        statusBar.appendChild(statusName);
        statusBar.appendChild(statusMeta);
        container.appendChild(statusBar);
        updateInspectorStatus(null);

        let currentQuery = "";
        let currentOffset = 0;
        let currentItems = [];
        let currentTotal = 0;
        let querySeq = 0;

        async function loadIcons(query, append = false) {
          const seq = ++querySeq;
          const offset = append ? currentOffset : 0;
          try {
            const res = await deps.searchIcons(query, { limit: 96, offset });
            if (seq !== querySeq) return;
            currentQuery = query;
            currentTotal = res.total || 0;
            const list = Array.isArray(res.items) ? res.items : [];
            currentItems = append ? [...currentItems, ...list] : list;
            currentOffset = currentItems.length;
            searchCount.textContent = `${currentTotal}`;
            renderGrid();
          } catch {
            if (seq !== querySeq) return;
            grid.replaceChildren();
            const errEl = document.createElement("div");
            errEl.className = "agy-rail-grid-empty";
            errEl.textContent = zh ? "图标加载失败" : "Failed to load icons";
            grid.appendChild(errEl);
          }
        }

        function renderGrid() {
          const frag = document.createDocumentFragment();
          const selEntry = getSelectedEntry();
          const curIcon = selEntry?.icon || "";
          const curColor = selEntry?.color || "";

          if (currentItems.length === 0) {
            const empty = document.createElement("div");
            empty.className = "agy-rail-grid-empty";
            empty.textContent = zh ? "未找到匹配的 Lucide 图标" : "No matching Lucide icons";
            frag.appendChild(empty);
          } else {
            for (const item of currentItems) {
              const cell = document.createElement("button");
              cell.type = "button";
              cell.className = "agy-rail-icon-cell";
              cell.setAttribute("data-agy-rail-own", "1");
              cell.setAttribute("data-icon-name", item.n);
              cell.setAttribute("data-selected", curIcon === item.n ? "true" : "false");
              cell.title = item.z ? `${item.n} · ${item.z}` : item.n;
              if (curColor) cell.style.color = curColor;
              cell.appendChild(createLucideSvg(item.b));

              cell.addEventListener("mouseenter", () => updateInspectorStatus(item));
              cell.addEventListener("focus", () => updateInspectorStatus(item));
              cell.addEventListener("click", async () => {
                deps.cacheIconBody(item.n, item.b);
                await commitPatchNow({
                  projectPatch: { key: selectedProject.id, icon: item.n },
                });
                syncProjectSelectionUi();
              });
              frag.appendChild(cell);
            }

            if (currentItems.length < currentTotal) {
              const moreBtn = document.createElement("button");
              moreBtn.type = "button";
              moreBtn.className = "agy-rail-load-more";
              moreBtn.setAttribute("data-agy-rail-own", "1");
              moreBtn.textContent = zh
                ? `加载更多 (${currentItems.length}/${currentTotal})`
                : `Load more (${currentItems.length}/${currentTotal})`;
              moreBtn.addEventListener("click", () => loadIcons(currentQuery, true));
              frag.appendChild(moreBtn);
            }
          }

          grid.replaceChildren(frag);
        }

        grid.addEventListener("mouseleave", () => updateInspectorStatus(null));

        const syncClearVisibility = () => {
          clearSearchBtn.setAttribute("data-hidden", searchInput.value ? "false" : "true");
        };

        clearSearchBtn.addEventListener("click", () => {
          if (searchTimer) {
            clearTimeout(searchTimer);
            searchTimer = null;
          }
          searchInput.value = "";
          syncClearVisibility();
          loadIcons("", false);
          searchInput.focus();
        });

        searchInput.addEventListener("input", () => {
          syncClearVisibility();
          if (searchTimer) clearTimeout(searchTimer);
          searchTimer = setTimeout(() => {
            loadIcons(searchInput.value, false);
          }, 110);
        });

        searchInput.addEventListener("keydown", (ev) => {
          if (ev.key === "Escape" && searchInput.value) {
            ev.preventDefault();
            ev.stopPropagation();
            if (searchTimer) {
              clearTimeout(searchTimer);
              searchTimer = null;
            }
            searchInput.value = "";
            syncClearVisibility();
            loadIcons("", false);
          }
        });

        loadIcons("", false);
        setTimeout(() => searchInput.focus(), 20);
      }

      // Global Project Icon controls (collapsed by default for compact picker UX)
      const globalBox = document.createElement("div");
      globalBox.className = "agy-rail-section-box";
      globalBox.setAttribute("data-agy-rail-own", "1");
      globalBox.setAttribute("data-collapsed", "true");

      const collapseBtn = document.createElement("button");
      collapseBtn.type = "button";
      collapseBtn.className = "agy-rail-collapse-trigger";
      collapseBtn.setAttribute("data-agy-rail-own", "1");
      collapseBtn.setAttribute("aria-expanded", "false");

      const collapseTitle = document.createElement("span");
      collapseTitle.textContent = zh
        ? "全局图标样式（尺寸 / 描边）"
        : "Global Icon Style (Size / Stroke)";

      const collapseChev = document.createElement("span");
      collapseChev.className = "agy-rail-collapse-chev";
      collapseChev.appendChild(createLucideSvg(resolveIconBody("chevron-right", deps.getIconBodies())));

      collapseBtn.appendChild(collapseTitle);
      collapseBtn.appendChild(collapseChev);
      collapseBtn.addEventListener("click", () => {
        const nextCollapsed = globalBox.getAttribute("data-collapsed") !== "true";
        globalBox.setAttribute("data-collapsed", nextCollapsed ? "true" : "false");
        collapseBtn.setAttribute("aria-expanded", nextCollapsed ? "false" : "true");
        scheduleReclamp();
      });
      globalBox.appendChild(collapseBtn);

      const collapseBody = document.createElement("div");
      collapseBody.className = "agy-rail-collapse-body";
      collapseBody.setAttribute("data-agy-rail-own", "1");

      const projectSizeSlider = createSliderRow({
        label: zh ? "图标尺寸" : "Icon Size",
        min: 10,
        max: 24,
        step: 1,
        value: cfg.projectIcon.size,
        defaultValue: PROJECT_ICON_DEFAULTS.size,
        isZh: zh,
        format: (v) => `${v}px`,
        onInput: (val) => {
          const next = deps.getConfig();
          next.projectIcon.size = val;
          applyGlobalCssVars(next, document);
          syncGlobalResetState();
          scheduleSavePatch({ projectIcon: { size: val } });
        },
      });
      collapseBody.appendChild(projectSizeSlider.el);

      const projectStrokeSlider = createSliderRow({
        label: zh ? "描边宽度" : "Stroke Width",
        min: 0.75,
        max: 3,
        step: 0.25,
        value: cfg.projectIcon.strokeWidth,
        defaultValue: PROJECT_ICON_DEFAULTS.strokeWidth,
        isZh: zh,
        format: formatStrokeVal,
        onInput: (val) => {
          const next = deps.getConfig();
          next.projectIcon.strokeWidth = val;
          applyGlobalCssVars(next, document);
          syncGlobalResetState();
          scheduleSavePatch({ projectIcon: { strokeWidth: val } });
        },
      });
      collapseBody.appendChild(projectStrokeSlider.el);

      collapseBody.appendChild(
        createToggleRow({
          label: zh ? "统一替换默认项目图标" : "Unify default project icons",
          checked: cfg.projectIcon.replaceDefaultIcon !== false,
          onChange: (checked) => {
            commitPatchNow({ projectIcon: { replaceDefaultIcon: checked } });
          },
        })
      );

      const globalFooter = document.createElement("div");
      globalFooter.className = "agy-rail-section-footer";
      globalFooter.setAttribute("data-agy-rail-own", "1");

      const globalHint = document.createElement("span");
      globalHint.className = "agy-rail-hint-text";
      globalHint.textContent = zh ? "双击滑块可恢复单项默认" : "Double-click slider to reset";

      const globalResetBtn = document.createElement("button");
      globalResetBtn.type = "button";
      globalResetBtn.className = "agy-rail-btn-ghost";
      globalResetBtn.setAttribute("data-agy-rail-own", "1");
      globalResetBtn.appendChild(
        createLucideSvg(resolveIconBody("rotate-ccw", deps.getIconBodies()))
      );
      const globalResetTxt = document.createElement("span");
      globalResetTxt.textContent = zh ? "恢复默认" : "Reset";
      globalResetBtn.appendChild(globalResetTxt);

      function syncGlobalResetState() {
        const pi = deps.getConfig().projectIcon;
        const isModified =
          !approxEqual(pi.size, PROJECT_ICON_DEFAULTS.size) ||
          !approxEqual(pi.strokeWidth, PROJECT_ICON_DEFAULTS.strokeWidth);
        globalResetBtn.disabled = !isModified;
      }
      syncGlobalResetState();

      globalResetBtn.addEventListener("click", () => {
        const next = deps.getConfig();
        next.projectIcon.size = PROJECT_ICON_DEFAULTS.size;
        next.projectIcon.strokeWidth = PROJECT_ICON_DEFAULTS.strokeWidth;
        projectSizeSlider.setValue(PROJECT_ICON_DEFAULTS.size);
        projectStrokeSlider.setValue(PROJECT_ICON_DEFAULTS.strokeWidth);
        applyGlobalCssVars(next, document);
        syncGlobalResetState();
        commitPatchNow({
          projectIcon: {
            size: PROJECT_ICON_DEFAULTS.size,
            strokeWidth: PROJECT_ICON_DEFAULTS.strokeWidth,
          },
        });
      });

      globalFooter.appendChild(globalHint);
      globalFooter.appendChild(globalResetBtn);
      collapseBody.appendChild(globalFooter);

      globalBox.appendChild(collapseBody);
      container.appendChild(globalBox);
    }

    function renderRecentTab(container, zh) {
      const cfg = deps.getConfig();
      const rc = cfg.recent;
      const isEnabled = rc.enabled !== false;

      // Section 1: General Recent Bar controls
      const generalBox = document.createElement("div");
      generalBox.className = "agy-rail-section-box";
      generalBox.setAttribute("data-agy-rail-own", "1");

      const generalHead = document.createElement("div");
      generalHead.className = "agy-rail-section-head";
      generalHead.setAttribute("data-agy-rail-own", "1");

      const title = document.createElement("div");
      title.className = "agy-rail-section-title";
      title.textContent = zh ? "「最近」对话栏" : "Recent Section";
      generalHead.appendChild(title);
      generalBox.appendChild(generalHead);

      const limitRow = createSliderWithNumberRow({
        label: zh ? "显示条数" : "Max items",
        min: 1,
        max: 100,
        step: 1,
        value: rc.limit,
        defaultValue: 50,
        disabled: !isEnabled,
        isZh: zh,
        onInput: (val) => {
          const next = deps.getConfig();
          next.recent.limit = val;
          deps.repaint();
          scheduleSavePatch({ recent: { limit: val } });
        },
      });

      // Section 2: Recent Conversation Icon Appearance
      const iconBox = document.createElement("div");
      iconBox.className = "agy-rail-section-box";
      iconBox.setAttribute("data-agy-rail-own", "1");
      iconBox.setAttribute("data-disabled", isEnabled ? "false" : "true");
      if ("inert" in iconBox) iconBox.inert = !isEnabled;
      if ("inert" in limitRow.el) limitRow.el.inert = !isEnabled;

      generalBox.appendChild(
        createToggleRow({
          label: zh ? "启用「最近」栏" : "Show Recent section",
          checked: isEnabled,
          onChange: (checked) => {
            const next = deps.getConfig();
            next.recent.enabled = checked;
            limitRow.el.setAttribute("data-disabled", checked ? "false" : "true");
            iconBox.setAttribute("data-disabled", checked ? "false" : "true");
            if ("inert" in limitRow.el) limitRow.el.inert = !checked;
            if ("inert" in iconBox) iconBox.inert = !checked;
            deps.repaint();
            commitPatchNow({ recent: { enabled: checked } });
          },
        })
      );

      generalBox.appendChild(limitRow.el);
      container.appendChild(generalBox);

      // Header row for Icon Appearance card: label + Reset button + toggle switch
      const iconHeader = document.createElement("div");
      iconHeader.className = "agy-rail-section-head";
      iconHeader.setAttribute("data-agy-rail-own", "1");

      const iconHeadTitle = document.createElement("label");
      iconHeadTitle.className = "agy-rail-section-title agy-rail-section-title-toggle";
      iconHeadTitle.textContent = zh ? "对话图标外观" : "Conversation Icons";

      const iconHeadActions = document.createElement("div");
      iconHeadActions.className = "agy-rail-section-head-actions";
      iconHeadActions.setAttribute("data-agy-rail-own", "1");

      const iconResetBtn = document.createElement("button");
      iconResetBtn.type = "button";
      iconResetBtn.className = "agy-rail-btn-ghost agy-rail-btn-compact";
      iconResetBtn.setAttribute("data-agy-rail-own", "1");
      iconResetBtn.setAttribute("data-hidden", rc.showIcon === true ? "false" : "true");
      iconResetBtn.title = zh ? "恢复图标外观默认值" : "Reset icon appearance defaults";
      iconResetBtn.appendChild(createLucideSvg(resolveIconBody("rotate-ccw", deps.getIconBodies())));
      const iconResetTxt = document.createElement("span");
      iconResetTxt.textContent = zh ? "还原" : "Reset";
      iconResetBtn.appendChild(iconResetTxt);

      const showIconSwitch = document.createElement("input");
      showIconSwitch.type = "checkbox";
      showIconSwitch.className = "agy-rail-switch";
      showIconSwitch.id = "agy-rail-show-icon-switch";
      showIconSwitch.checked = rc.showIcon === true;
      showIconSwitch.setAttribute("aria-label", zh ? "显示对话图标" : "Show conversation icons");
      iconHeadTitle.htmlFor = showIconSwitch.id;

      iconHeadActions.appendChild(iconResetBtn);
      iconHeadActions.appendChild(showIconSwitch);
      iconHeader.appendChild(iconHeadTitle);
      iconHeader.appendChild(iconHeadActions);
      iconBox.appendChild(iconHeader);

      const iconSubWrap = document.createElement("div");
      iconSubWrap.className = "agy-rail-icon-subrows";
      iconSubWrap.setAttribute("data-agy-rail-own", "1");
      iconSubWrap.setAttribute("data-hidden", rc.showIcon === true ? "false" : "true");

      // Live Preview Card (uses exact .agy-rail-recent-icon + .agy-rail-recent-svg CSS vars)
      const previewCard = document.createElement("div");
      previewCard.className = "agy-rail-preview-card";
      previewCard.setAttribute("data-agy-rail-own", "1");

      const samples = collectPreviewSamples(cfg);
      const bodies = deps.getIconBodies();

      const previewRow = document.createElement("div");
      previewRow.className = "agy-rail-recent-item agy-rail-preview-row";
      previewRow.setAttribute("data-agy-rail-own", "1");

      const leadSample = samples[0] || { icon: "rocket", color: "#3b82f6" };
      const leadIconWrap = document.createElement("span");
      leadIconWrap.className = "agy-rail-recent-icon";
      leadIconWrap.setAttribute("data-agy-rail-own", "1");
      if (leadSample.color) leadIconWrap.style.color = leadSample.color;
      const leadBody =
        resolveIconBody(leadSample.icon, bodies) || resolveIconBody("folder", bodies);
      if (leadBody) {
        leadIconWrap.appendChild(createLucideSvg(leadBody, "agy-rail-recent-svg"));
      }

      const leadTitle = document.createElement("span");
      leadTitle.className = "agy-rail-recent-title";
      leadTitle.textContent = zh ? "实时预览 · 最近对话条目" : "Live preview · Recent chat";

      const leadTime = document.createElement("span");
      leadTime.className = "agy-rail-recent-time";
      leadTime.textContent = "2m";

      previewRow.appendChild(leadIconWrap);
      previewRow.appendChild(leadTitle);
      previewRow.appendChild(leadTime);

      const swatchStrip = document.createElement("div");
      swatchStrip.className = "agy-rail-preview-strip";
      swatchStrip.setAttribute("data-agy-rail-own", "1");

      const stripLabel = document.createElement("span");
      stripLabel.className = "agy-rail-preview-label";
      stripLabel.textContent = zh ? "多色对比" : "Palette";

      const stripIcons = document.createElement("div");
      stripIcons.className = "agy-rail-preview-icons";
      stripIcons.setAttribute("data-agy-rail-own", "1");

      for (const s of samples) {
        const chip = document.createElement("span");
        chip.className = "agy-rail-preview-chip";
        chip.setAttribute("data-agy-rail-own", "1");

        const iconEl = document.createElement("span");
        iconEl.className = "agy-rail-recent-icon";
        iconEl.setAttribute("data-agy-rail-own", "1");
        if (s.color) iconEl.style.color = s.color;
        const b = resolveIconBody(s.icon, bodies) || resolveIconBody("folder", bodies);
        if (b) {
          iconEl.appendChild(createLucideSvg(b, "agy-rail-recent-svg"));
        }
        chip.appendChild(iconEl);
        stripIcons.appendChild(chip);
      }

      swatchStrip.appendChild(stripLabel);
      swatchStrip.appendChild(stripIcons);

      previewCard.appendChild(previewRow);
      previewCard.appendChild(swatchStrip);
      iconSubWrap.appendChild(previewCard);

      // Quick Tone Preset Pills
      const presetRow = document.createElement("div");
      presetRow.className = "agy-rail-preset-row";
      presetRow.setAttribute("data-agy-rail-own", "1");

      const presetButtons = [];
      for (const preset of RECENT_TONE_PRESETS) {
        const pBtn = document.createElement("button");
        pBtn.type = "button";
        pBtn.className = "agy-rail-preset-pill";
        pBtn.setAttribute("data-agy-rail-own", "1");
        pBtn.setAttribute("data-preset-id", preset.id);
        pBtn.textContent = zh ? preset.labelZh : preset.labelEn;
        pBtn.title = zh
          ? `饱和度 ${Math.round(preset.iconSaturation * 100)}% · 亮度 ${Math.round(preset.iconBrightness * 100)}% · 透明度 ${Math.round(preset.iconOpacity * 100)}%`
          : `Sat ${Math.round(preset.iconSaturation * 100)}% · Bri ${Math.round(preset.iconBrightness * 100)}% · Opacity ${Math.round(preset.iconOpacity * 100)}%`;
        pBtn.addEventListener("click", () => {
          const next = deps.getConfig();
          next.recent.iconOpacity = preset.iconOpacity;
          next.recent.iconSaturation = preset.iconSaturation;
          next.recent.iconBrightness = preset.iconBrightness;
          saturationSlider.setValue(preset.iconSaturation);
          brightnessSlider.setValue(preset.iconBrightness);
          opacitySlider.setValue(preset.iconOpacity);
          applyGlobalCssVars(next, document);
          syncRecentIconControlsState();
          commitPatchNow({
            recent: {
              iconOpacity: preset.iconOpacity,
              iconSaturation: preset.iconSaturation,
              iconBrightness: preset.iconBrightness,
            },
          });
        });
        presetButtons.push({ btn: pBtn, preset });
        presetRow.appendChild(pBtn);
      }
      iconSubWrap.appendChild(presetRow);

      // Tone & Color Sliders: Saturation, Brightness, Opacity
      const saturationVal =
        typeof rc.iconSaturation === "number" && Number.isFinite(rc.iconSaturation)
          ? rc.iconSaturation
          : RECENT_ICON_DEFAULTS.iconSaturation;
      const brightnessVal =
        typeof rc.iconBrightness === "number" && Number.isFinite(rc.iconBrightness)
          ? rc.iconBrightness
          : RECENT_ICON_DEFAULTS.iconBrightness;

      const saturationSlider = createSliderRow({
        label: zh ? "图标饱和度" : "Saturation",
        min: 0,
        max: 2,
        step: 0.05,
        value: saturationVal,
        defaultValue: RECENT_ICON_DEFAULTS.iconSaturation,
        isZh: zh,
        format: formatPercentVal,
        onInput: (val) => {
          const next = deps.getConfig();
          next.recent.iconSaturation = val;
          applyGlobalCssVars(next, document);
          syncRecentIconControlsState();
          scheduleSavePatch({ recent: { iconSaturation: val } });
        },
      });
      iconSubWrap.appendChild(saturationSlider.el);

      const brightnessSlider = createSliderRow({
        label: zh ? "图标亮度" : "Brightness",
        min: 0.2,
        max: 2,
        step: 0.05,
        value: brightnessVal,
        defaultValue: RECENT_ICON_DEFAULTS.iconBrightness,
        isZh: zh,
        format: formatPercentVal,
        onInput: (val) => {
          const next = deps.getConfig();
          next.recent.iconBrightness = val;
          applyGlobalCssVars(next, document);
          syncRecentIconControlsState();
          scheduleSavePatch({ recent: { iconBrightness: val } });
        },
      });
      iconSubWrap.appendChild(brightnessSlider.el);

      const opacitySlider = createSliderRow({
        label: zh ? "图标透明度" : "Opacity",
        min: 0.1,
        max: 1,
        step: 0.05,
        value: rc.iconOpacity,
        defaultValue: RECENT_ICON_DEFAULTS.iconOpacity,
        isZh: zh,
        format: formatPercentVal,
        onInput: (val) => {
          const next = deps.getConfig();
          next.recent.iconOpacity = val;
          applyGlobalCssVars(next, document);
          syncRecentIconControlsState();
          scheduleSavePatch({ recent: { iconOpacity: val } });
        },
      });
      iconSubWrap.appendChild(opacitySlider.el);

      const divider = document.createElement("div");
      divider.className = "agy-rail-divider";
      divider.setAttribute("data-agy-rail-own", "1");
      iconSubWrap.appendChild(divider);

      // Geometry Sliders: Size & Stroke Width
      const sizeSlider = createSliderRow({
        label: zh ? "图标大小" : "Icon Size",
        min: 8,
        max: 20,
        step: 1,
        value: rc.iconSize,
        defaultValue: RECENT_ICON_DEFAULTS.iconSize,
        isZh: zh,
        format: (v) => `${v}px`,
        onInput: (val) => {
          const next = deps.getConfig();
          next.recent.iconSize = val;
          applyGlobalCssVars(next, document);
          syncRecentIconControlsState();
          scheduleSavePatch({ recent: { iconSize: val } });
        },
      });
      iconSubWrap.appendChild(sizeSlider.el);

      const strokeSlider = createSliderRow({
        label: zh ? "图标粗细" : "Stroke Width",
        min: 0.75,
        max: 3,
        step: 0.25,
        value: rc.iconStrokeWidth,
        defaultValue: RECENT_ICON_DEFAULTS.iconStrokeWidth,
        isZh: zh,
        format: formatStrokeVal,
        onInput: (val) => {
          const next = deps.getConfig();
          next.recent.iconStrokeWidth = val;
          applyGlobalCssVars(next, document);
          syncRecentIconControlsState();
          scheduleSavePatch({ recent: { iconStrokeWidth: val } });
        },
      });
      iconSubWrap.appendChild(strokeSlider.el);

      const hintFooter = document.createElement("div");
      hintFooter.className = "agy-rail-hint-text agy-rail-hint-right";
      hintFooter.textContent = zh
        ? "提示：双击任意滑块或数值可恢复单项默认"
        : "Tip: double-click any slider or value to reset";
      iconSubWrap.appendChild(hintFooter);

      function syncRecentIconControlsState() {
        const cur = deps.getConfig().recent;
        const curSat =
          typeof cur.iconSaturation === "number" && Number.isFinite(cur.iconSaturation)
            ? cur.iconSaturation
            : RECENT_ICON_DEFAULTS.iconSaturation;
        const curBri =
          typeof cur.iconBrightness === "number" && Number.isFinite(cur.iconBrightness)
            ? cur.iconBrightness
            : RECENT_ICON_DEFAULTS.iconBrightness;

        for (const { btn, preset } of presetButtons) {
          const matched =
            approxEqual(cur.iconOpacity, preset.iconOpacity) &&
            approxEqual(curSat, preset.iconSaturation) &&
            approxEqual(curBri, preset.iconBrightness);
          btn.setAttribute("data-active", matched ? "true" : "false");
        }

        const isAnyModified =
          !approxEqual(cur.iconOpacity, RECENT_ICON_DEFAULTS.iconOpacity) ||
          !approxEqual(curSat, RECENT_ICON_DEFAULTS.iconSaturation) ||
          !approxEqual(curBri, RECENT_ICON_DEFAULTS.iconBrightness) ||
          !approxEqual(cur.iconSize, RECENT_ICON_DEFAULTS.iconSize) ||
          !approxEqual(cur.iconStrokeWidth, RECENT_ICON_DEFAULTS.iconStrokeWidth);
        iconResetBtn.disabled = !isAnyModified;
      }

      syncRecentIconControlsState();

      showIconSwitch.addEventListener("change", () => {
        const checked = showIconSwitch.checked;
        const next = deps.getConfig();
        next.recent.showIcon = checked;
        iconSubWrap.setAttribute("data-hidden", checked ? "false" : "true");
        iconResetBtn.setAttribute("data-hidden", checked ? "false" : "true");
        deps.repaint();
        scheduleReclamp();
        commitPatchNow({ recent: { showIcon: checked } });
      });

      iconResetBtn.addEventListener("click", () => {
        const next = deps.getConfig();
        Object.assign(next.recent, RECENT_ICON_DEFAULTS);
        saturationSlider.setValue(RECENT_ICON_DEFAULTS.iconSaturation);
        brightnessSlider.setValue(RECENT_ICON_DEFAULTS.iconBrightness);
        opacitySlider.setValue(RECENT_ICON_DEFAULTS.iconOpacity);
        sizeSlider.setValue(RECENT_ICON_DEFAULTS.iconSize);
        strokeSlider.setValue(RECENT_ICON_DEFAULTS.iconStrokeWidth);
        applyGlobalCssVars(next, document);
        syncRecentIconControlsState();
        commitPatchNow({ recent: { ...RECENT_ICON_DEFAULTS } });
      });

      iconBox.appendChild(iconSubWrap);
      container.appendChild(iconBox);
    }

    projectTabBtn.addEventListener("click", () => {
      if (currentTab !== "project") {
        currentTab = "project";
        renderBody();
      }
    });

    recentTabBtn.addEventListener("click", () => {
      if (currentTab !== "recent") {
        currentTab = "recent";
        renderBody();
      }
    });

    renderBody();
    document.body.appendChild(backdrop);
    document.body.appendChild(pop);
    scheduleReclamp();
  }

  return {
    captureProjectFromEvent,
    injectProjectMenus,
    openPopover,
    closePopover,
  };
}

function updateSliderTrackFill(input, min, max, value) {
  const span = max - min;
  const ratio = span > 0 ? Math.min(1, Math.max(0, (Number(value) - min) / span)) : 0;
  input.style.setProperty("--agy-rail-slider-pct", `${(ratio * 100).toFixed(2)}%`);
}

function createSliderRow({
  label,
  min,
  max,
  step,
  value,
  defaultValue,
  format,
  disabled = false,
  isZh = true,
  onInput,
}) {
  const row = document.createElement("div");
  row.className = "agy-rail-control-row";
  row.setAttribute("data-agy-rail-own", "1");
  row.setAttribute("data-disabled", disabled ? "true" : "false");

  const labelEl = document.createElement("span");
  labelEl.className = "agy-rail-control-label";
  labelEl.textContent = label;

  const group = document.createElement("div");
  group.className = "agy-rail-slider-group";

  const trackWrap = document.createElement("div");
  trackWrap.className = "agy-rail-slider-track-wrap";
  trackWrap.setAttribute("data-agy-rail-own", "1");

  const input = document.createElement("input");
  input.type = "range";
  input.className = "agy-rail-slider";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);

  if (typeof defaultValue === "number" && Number.isFinite(defaultValue) && max > min) {
    const defRatio = Math.min(1, Math.max(0, (defaultValue - min) / (max - min)));
    const mark = document.createElement("span");
    mark.className = "agy-rail-slider-mark";
    mark.setAttribute("data-agy-rail-own", "1");
    mark.style.left = `calc(6.5px + (100% - 13px) * ${defRatio.toFixed(4)})`;
    trackWrap.appendChild(mark);
  }

  const valBtn = document.createElement("button");
  valBtn.type = "button";
  valBtn.className = "agy-rail-val-btn";
  valBtn.setAttribute("data-agy-rail-own", "1");

  function syncVisual(num) {
    input.value = String(num);
    updateSliderTrackFill(input, min, max, num);
    valBtn.textContent = format(num);
    const hasDef = typeof defaultValue === "number" && Number.isFinite(defaultValue);
    const modified = hasDef && !approxEqual(num, defaultValue);
    valBtn.setAttribute("data-modified", modified ? "true" : "false");
    if (hasDef) {
      valBtn.title = modified
        ? isZh
          ? `双击恢复默认 (${format(defaultValue)})`
          : `Double-click to reset (${format(defaultValue)})`
        : isZh
          ? `默认值 (${format(defaultValue)})`
          : `Default (${format(defaultValue)})`;
    }
  }

  syncVisual(value);

  const resetToDefault = () => {
    if (typeof defaultValue !== "number" || !Number.isFinite(defaultValue)) return;
    if (approxEqual(Number(input.value), defaultValue)) return;
    syncVisual(defaultValue);
    if (typeof onInput === "function") onInput(defaultValue);
  };

  input.addEventListener("input", () => {
    const num = Number(input.value);
    syncVisual(num);
    if (typeof onInput === "function") onInput(num);
  });
  input.addEventListener("dblclick", resetToDefault);
  valBtn.addEventListener("dblclick", resetToDefault);

  trackWrap.appendChild(input);
  group.appendChild(trackWrap);
  group.appendChild(valBtn);
  row.appendChild(labelEl);
  row.appendChild(group);

  return {
    el: row,
    setValue: (nextVal) => syncVisual(nextVal),
  };
}

function createSliderWithNumberRow({
  label,
  min,
  max,
  step,
  value,
  defaultValue,
  disabled = false,
  isZh = true,
  onInput,
}) {
  const row = document.createElement("div");
  row.className = "agy-rail-control-row";
  row.setAttribute("data-agy-rail-own", "1");
  row.setAttribute("data-disabled", disabled ? "true" : "false");

  const labelEl = document.createElement("span");
  labelEl.className = "agy-rail-control-label";
  labelEl.textContent = label;

  const group = document.createElement("div");
  group.className = "agy-rail-slider-group";

  const trackWrap = document.createElement("div");
  trackWrap.className = "agy-rail-slider-track-wrap";
  trackWrap.setAttribute("data-agy-rail-own", "1");

  const range = document.createElement("input");
  range.type = "range";
  range.className = "agy-rail-slider";
  range.min = String(min);
  range.max = String(max);
  range.step = String(step);
  range.value = String(value);

  if (typeof defaultValue === "number" && Number.isFinite(defaultValue) && max > min) {
    const defRatio = Math.min(1, Math.max(0, (defaultValue - min) / (max - min)));
    const mark = document.createElement("span");
    mark.className = "agy-rail-slider-mark";
    mark.setAttribute("data-agy-rail-own", "1");
    mark.style.left = `calc(6.5px + (100% - 13px) * ${defRatio.toFixed(4)})`;
    trackWrap.appendChild(mark);
  }

  const numInput = document.createElement("input");
  numInput.type = "number";
  numInput.className = "agy-rail-num-input";
  numInput.min = String(min);
  numInput.max = String(max);
  numInput.step = String(step);
  numInput.value = String(value);
  numInput.title = isZh ? `范围 ${min}–${max}` : `Range ${min}–${max}`;

  let lastValid = Number(value);
  updateSliderTrackFill(range, min, max, lastValid);

  const applyValue = (raw, emit = true) => {
    const parsed = Number.parseInt(String(raw), 10);
    if (!Number.isFinite(parsed)) {
      numInput.value = String(lastValid);
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    lastValid = clamped;
    range.value = String(clamped);
    numInput.value = String(clamped);
    updateSliderTrackFill(range, min, max, clamped);
    if (emit && typeof onInput === "function") onInput(clamped);
  };

  range.addEventListener("input", () => applyValue(range.value, true));
  range.addEventListener("dblclick", () => {
    if (typeof defaultValue === "number" && Number.isFinite(defaultValue)) {
      applyValue(defaultValue, true);
    }
  });
  numInput.addEventListener("change", () => applyValue(numInput.value, true));
  numInput.addEventListener("blur", () => applyValue(numInput.value, false));
  numInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      applyValue(numInput.value, true);
    }
  });

  trackWrap.appendChild(range);
  group.appendChild(trackWrap);
  group.appendChild(numInput);
  row.appendChild(labelEl);
  row.appendChild(group);

  return {
    el: row,
    setValue: (nextVal) => applyValue(nextVal, false),
  };
}

function createToggleRow({ label, checked, onChange }) {
  const row = document.createElement("label");
  row.className = "agy-rail-control-row agy-rail-toggle-row";
  row.setAttribute("data-agy-rail-own", "1");

  const labelEl = document.createElement("span");
  labelEl.className = "agy-rail-control-label";
  labelEl.textContent = label;

  const input = document.createElement("input");
  input.type = "checkbox";
  input.className = "agy-rail-switch";
  input.checked = Boolean(checked);
  input.addEventListener("change", () => {
    if (typeof onChange === "function") onChange(input.checked);
  });

  row.appendChild(labelEl);
  row.appendChild(input);
  return row;
}
