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

const POPOVER_ID = "agy-rail-popover-root";
const BACKDROP_ID = "agy-rail-popover-backdrop";

export function createPopoverController(deps) {
  let lastProjectTarget = null;
  let activePopover = null;
  let searchTimer = null;
  let saveTimer = null;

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

  function closePopover() {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const pop = document.getElementById(POPOVER_ID);
    if (pop) pop.remove();
    const bd = document.getElementById(BACKDROP_ID);
    if (bd) bd.remove();
    if (activePopover?.onKeyDown) {
      window.removeEventListener("keydown", activePopover.onKeyDown, true);
    }
    activePopover = null;
  }

  function scheduleSavePatch(patch) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      deps.saveConfigPatch(patch);
    }, 180);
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

  function positionPopover(pop, x, y) {
    const margin = 12;
    const width = 368;
    const approxH = 540;
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;

    let left = Number.isFinite(x) && x > 0 ? x : 272;
    let top = Number.isFinite(y) && y > 0 ? y : 96;

    if (left + width > vw - margin) left = Math.max(margin, vw - width - margin);
    if (top + approxH > vh - margin) top = Math.max(margin, vh - approxH - margin);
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
    positionPopover(pop, x, y);

    // Header + tabs
    const head = document.createElement("div");
    head.className = "agy-rail-pop-head";
    head.setAttribute("data-agy-rail-own", "1");

    const tabs = document.createElement("div");
    tabs.className = "agy-rail-tabs";
    tabs.setAttribute("data-agy-rail-own", "1");

    const projectTabBtn = document.createElement("button");
    projectTabBtn.type = "button";
    projectTabBtn.className = "agy-rail-tab";
    projectTabBtn.setAttribute("data-agy-rail-own", "1");
    projectTabBtn.textContent = isZh ? "项目图标" : "Project Icons";

    const recentTabBtn = document.createElement("button");
    recentTabBtn.type = "button";
    recentTabBtn.className = "agy-rail-tab";
    recentTabBtn.setAttribute("data-agy-rail-own", "1");
    recentTabBtn.textContent = isZh ? "最近栏" : "Recent";

    tabs.appendChild(projectTabBtn);
    tabs.appendChild(recentTabBtn);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "agy-rail-close-btn";
    closeBtn.setAttribute("data-agy-rail-own", "1");
    closeBtn.setAttribute("aria-label", isZh ? "关闭" : "Close");
    closeBtn.appendChild(createLucideSvg(resolveIconBody("x", deps.getIconBodies())));
    closeBtn.addEventListener("click", closePopover);

    head.appendChild(tabs);
    head.appendChild(closeBtn);

    const body = document.createElement("div");
    body.className = "agy-rail-pop-body";
    body.setAttribute("data-agy-rail-own", "1");

    pop.appendChild(head);
    pop.appendChild(body);

    const onKeyDown = (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        closePopover();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    activePopover = { pop, backdrop, onKeyDown };

    function renderBody() {
      projectTabBtn.setAttribute("data-active", currentTab === "project" ? "true" : "false");
      recentTabBtn.setAttribute("data-active", currentTab === "recent" ? "true" : "false");
      body.replaceChildren();

      if (currentTab === "project") {
        renderProjectTab(body, isZh, sidebarProjects);
      } else {
        renderRecentTab(body, isZh);
      }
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

        if (colorRowRef) {
          const swatches = colorRowRef.querySelectorAll(".agy-rail-swatch");
          for (let i = 0; i < swatches.length; i++) {
            const sw = swatches[i];
            const swColor = sw.getAttribute("data-color") || "";
            sw.setAttribute("data-selected", swColor === curColor ? "true" : "false");
          }
        }
        if (colorPickerRef) colorPickerRef.value = curColor || "#60a5fa";
        if (hexInputRef) hexInputRef.value = curColor || "";

        if (gridRef) {
          const cells = gridRef.querySelectorAll(".agy-rail-icon-cell");
          for (let i = 0; i < cells.length; i++) {
            const cell = cells[i];
            const cellName = cell.getAttribute("data-icon-name") || "";
            cell.setAttribute("data-selected", cellName === curIcon ? "true" : "false");
            cell.style.color = curColor || "";
          }
        }
      }

      // Target project bar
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

      if (!targetProject && projectsList.length > 1) {
        const select = document.createElement("select");
        select.className = "agy-rail-hex-input";
        select.style.width = "168px";
        select.setAttribute("data-agy-rail-own", "1");
        for (const p of projectsList) {
          const opt = document.createElement("option");
          opt.value = p.id;
          opt.textContent = p.label || p.id;
          if (selectedProject && p.id === selectedProject.id) opt.selected = true;
          select.appendChild(opt);
        }
        select.addEventListener("change", () => {
          const found = projectsList.find((p) => p.id === select.value);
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
      resetBtn.disabled = !selectedProject;
      resetBtn.addEventListener("click", async () => {
        if (!selectedProject) return;
        await deps.saveConfigPatch({
          projectPatch: { key: selectedProject.id, icon: null, color: null },
        });
        syncProjectSelectionUi();
      });

      targetBar.appendChild(targetInfo);
      targetBar.appendChild(resetBtn);
      container.appendChild(targetBar);

      // Color picker row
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
          await deps.saveConfigPatch({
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
            await deps.saveConfigPatch({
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
          previewBox.style.color = colorPicker.value;
          if (hexInputRef) hexInputRef.value = colorPicker.value;
        });
        colorPicker.addEventListener("change", async () => {
          await deps.saveConfigPatch({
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
        hexInput.setAttribute("data-agy-rail-own", "1");
        hexInputRef = hexInput;
        hexInput.addEventListener("change", async () => {
          const val = hexInput.value.trim();
          if (!val) {
            await deps.saveConfigPatch({
              projectPatch: { key: selectedProject.id, color: null },
            });
            syncProjectSelectionUi();
            return;
          }
          const normalized = val.startsWith("#") ? val : `#${val}`;
          if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(normalized)) {
            await deps.saveConfigPatch({
              projectPatch: { key: selectedProject.id, color: normalized },
            });
            syncProjectSelectionUi();
          }
        });
        colorRow.appendChild(hexInput);

        container.appendChild(colorRow);

        // Lucide bilingual search input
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
          ? "搜索 Lucide 图标（支持中文/英文：火箭、代码、cloud）"
          : "Search Lucide icons (EN / 中文)…";

        const searchCount = document.createElement("span");
        searchCount.className = "agy-rail-search-count";
        searchCount.setAttribute("data-agy-rail-own", "1");

        searchWrap.appendChild(searchIcon);
        searchWrap.appendChild(searchInput);
        searchWrap.appendChild(searchCount);
        container.appendChild(searchWrap);

        const grid = document.createElement("div");
        grid.className = "agy-rail-icon-grid";
        grid.setAttribute("data-agy-rail-own", "1");
        gridRef = grid;
        container.appendChild(grid);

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

              cell.addEventListener("click", async () => {
                deps.cacheIconBody(item.n, item.b);
                await deps.saveConfigPatch({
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

        searchInput.addEventListener("input", () => {
          if (searchTimer) clearTimeout(searchTimer);
          searchTimer = setTimeout(() => {
            loadIcons(searchInput.value, false);
          }, 110);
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
      collapseTitle.textContent = zh ? "全局图标样式（尺寸 / 描边）" : "Global Icon Style (Size / Stroke)";

      const collapseChev = document.createElement("span");
      collapseChev.className = "agy-rail-collapse-chev";
      collapseChev.appendChild(createLucideSvg(resolveIconBody("chevron-right", deps.getIconBodies())));

      collapseBtn.appendChild(collapseTitle);
      collapseBtn.appendChild(collapseChev);
      collapseBtn.addEventListener("click", () => {
        const nextCollapsed = globalBox.getAttribute("data-collapsed") !== "true";
        globalBox.setAttribute("data-collapsed", nextCollapsed ? "true" : "false");
        collapseBtn.setAttribute("aria-expanded", nextCollapsed ? "false" : "true");
      });
      globalBox.appendChild(collapseBtn);

      const collapseBody = document.createElement("div");
      collapseBody.className = "agy-rail-collapse-body";
      collapseBody.setAttribute("data-agy-rail-own", "1");

      collapseBody.appendChild(
        createSliderRow({
          label: zh ? "图标尺寸" : "Icon Size",
          min: 10,
          max: 24,
          step: 1,
          value: cfg.projectIcon.size,
          format: (v) => `${v}px`,
          onInput: (val) => {
            const next = deps.getConfig();
            next.projectIcon.size = val;
            applyGlobalCssVars(next, document);
            scheduleSavePatch({ projectIcon: { size: val } });
          },
        })
      );

      collapseBody.appendChild(
        createSliderRow({
          label: zh ? "描边宽度" : "Stroke Width",
          min: 0.75,
          max: 3,
          step: 0.25,
          value: cfg.projectIcon.strokeWidth,
          format: (v) => `${Number(v).toFixed(2).replace(/\.00$/, "")}`,
          onInput: (val) => {
            const next = deps.getConfig();
            next.projectIcon.strokeWidth = val;
            applyGlobalCssVars(next, document);
            scheduleSavePatch({ projectIcon: { strokeWidth: val } });
          },
        })
      );

      collapseBody.appendChild(
        createToggleRow({
          label: zh ? "统一替换默认项目图标" : "Unify default project icons",
          checked: cfg.projectIcon.replaceDefaultIcon !== false,
          onChange: (checked) => {
            deps.saveConfigPatch({ projectIcon: { replaceDefaultIcon: checked } });
          },
        })
      );

      globalBox.appendChild(collapseBody);
      container.appendChild(globalBox);
    }

    function renderRecentTab(container, zh) {
      const cfg = deps.getConfig();
      const rc = cfg.recent;

      const box = document.createElement("div");
      box.className = "agy-rail-section-box";
      box.setAttribute("data-agy-rail-own", "1");

      const title = document.createElement("div");
      title.className = "agy-rail-section-title";
      title.textContent = zh ? "「最近」对话栏设置" : "Recent Section Settings";
      box.appendChild(title);

      box.appendChild(
        createToggleRow({
          label: zh ? "启用「最近」栏" : "Show Recent section",
          checked: rc.enabled !== false,
          onChange: (checked) => {
            deps.saveConfigPatch({ recent: { enabled: checked } });
          },
        })
      );

      box.appendChild(
        createSliderRow({
          label: zh ? "显示条数" : "Max items",
          min: 3,
          max: 20,
          step: 1,
          value: rc.limit,
          format: (v) => (zh ? `${v} 条` : `${v}`),
          onInput: (val) => {
            const next = deps.getConfig();
            next.recent.limit = val;
            deps.repaint();
            scheduleSavePatch({ recent: { limit: val } });
          },
        })
      );

      const iconSubWrap = document.createElement("div");
      iconSubWrap.className = "agy-rail-icon-subrows";
      iconSubWrap.setAttribute("data-agy-rail-own", "1");
      iconSubWrap.setAttribute("data-hidden", rc.showIcon === true ? "false" : "true");

      box.appendChild(
        createToggleRow({
          label: zh ? "显示对话图标" : "Show conversation icons",
          checked: rc.showIcon === true,
          onChange: (checked) => {
            const next = deps.getConfig();
            next.recent.showIcon = checked;
            iconSubWrap.setAttribute("data-hidden", checked ? "false" : "true");
            deps.repaint();
            deps.saveConfigPatch({ recent: { showIcon: checked } });
          },
        })
      );

      iconSubWrap.appendChild(
        createSliderRow({
          label: zh ? "图标透明度" : "Icon Opacity",
          min: 0.1,
          max: 1,
          step: 0.05,
          value: rc.iconOpacity,
          format: (v) => `${Math.round(Number(v) * 100)}%`,
          onInput: (val) => {
            const next = deps.getConfig();
            next.recent.iconOpacity = val;
            applyGlobalCssVars(next, document);
            scheduleSavePatch({ recent: { iconOpacity: val } });
          },
        })
      );

      iconSubWrap.appendChild(
        createSliderRow({
          label: zh ? "图标大小" : "Icon Size",
          min: 8,
          max: 20,
          step: 1,
          value: rc.iconSize,
          format: (v) => `${v}px`,
          onInput: (val) => {
            const next = deps.getConfig();
            next.recent.iconSize = val;
            applyGlobalCssVars(next, document);
            scheduleSavePatch({ recent: { iconSize: val } });
          },
        })
      );

      iconSubWrap.appendChild(
        createSliderRow({
          label: zh ? "图标粗细" : "Stroke Width",
          min: 0.75,
          max: 3,
          step: 0.25,
          value: rc.iconStrokeWidth,
          format: (v) => `${Number(v).toFixed(2).replace(/\.00$/, "")}`,
          onInput: (val) => {
            const next = deps.getConfig();
            next.recent.iconStrokeWidth = val;
            applyGlobalCssVars(next, document);
            scheduleSavePatch({ recent: { iconStrokeWidth: val } });
          },
        })
      );

      box.appendChild(iconSubWrap);

      container.appendChild(box);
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
  }

  return {
    captureProjectFromEvent,
    injectProjectMenus,
    openPopover,
    closePopover,
  };
}

function createSliderRow({ label, min, max, step, value, format, disabled = false, onInput }) {
  const row = document.createElement("div");
  row.className = "agy-rail-control-row";
  row.setAttribute("data-agy-rail-own", "1");
  row.setAttribute("data-disabled", disabled ? "true" : "false");

  const labelEl = document.createElement("span");
  labelEl.className = "agy-rail-control-label";
  labelEl.textContent = label;

  const group = document.createElement("div");
  group.className = "agy-rail-slider-group";

  const input = document.createElement("input");
  input.type = "range";
  input.className = "agy-rail-slider";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);

  const valEl = document.createElement("span");
  valEl.className = "agy-rail-val";
  valEl.textContent = format(value);

  input.addEventListener("input", () => {
    const num = Number(input.value);
    valEl.textContent = format(num);
    if (typeof onInput === "function") onInput(num);
  });

  group.appendChild(input);
  group.appendChild(valEl);
  row.appendChild(labelEl);
  row.appendChild(group);
  return row;
}

function createToggleRow({ label, checked, onChange }) {
  const row = document.createElement("label");
  row.className = "agy-rail-control-row";
  row.style.cursor = "pointer";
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
