import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_DATA_DIR = join(homedir(), ".gemini", "agy-better-rail");
export const CONFIG_FILENAME = "config.json";
export const CURRENT_CONFIG_VERSION = 3;

const HEX6_RE = /^#([0-9a-f]{6})$/i;
const HEX3_RE = /^#([0-9a-f]{3})$/i;
const ICON_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function defaultConfig() {
  return {
    version: CURRENT_CONFIG_VERSION,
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
}

export function clampNumber(value, min, max, fallback, step = null) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  let clamped = Math.min(max, Math.max(min, num));
  if (typeof step === "number" && step > 0) {
    clamped = Math.round(clamped / step) * step;
    clamped = Number(clamped.toFixed(4));
  }
  return clamped;
}

export function normalizeHexColor(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (HEX6_RE.test(trimmed)) return trimmed.toLowerCase();
  const m3 = HEX3_RE.exec(trimmed);
  if (m3) {
    const [r, g, b] = m3[1].toLowerCase();
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

export function normalizeIconName(raw) {
  if (typeof raw !== "string") return null;
  const clean = raw.trim().toLowerCase();
  if (!clean || clean.length > 64) return null;
  return ICON_NAME_RE.test(clean) ? clean : null;
}

export function normalizeProjectEntry(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const icon = normalizeIconName(raw.icon);
  const color = normalizeHexColor(raw.color);
  if (!icon && !color) return null;
  const out = {};
  if (icon) out.icon = icon;
  if (color) out.color = color;
  return out;
}

export function normalizeConfig(raw) {
  const base = defaultConfig();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return base;
  }

  const rawVer = Number(raw.version) || 0;
  const isLegacyPreV3 = rawVer > 0 && rawVer < 3;

  const projects = {};
  if (raw.projects && typeof raw.projects === "object" && !Array.isArray(raw.projects)) {
    for (const [key, entry] of Object.entries(raw.projects)) {
      const cleanKey = typeof key === "string" ? key.trim() : "";
      if (!cleanKey || cleanKey.length > 256) continue;
      const normalized = normalizeProjectEntry(entry);
      if (normalized) {
        projects[cleanKey] = normalized;
      }
    }
  }

  const rawPi = raw.projectIcon && typeof raw.projectIcon === "object" ? raw.projectIcon : {};
  const projectIcon = {
    size: clampNumber(rawPi.size, 10, 28, base.projectIcon.size, 1),
    strokeWidth: clampNumber(rawPi.strokeWidth, 0.75, 3, base.projectIcon.strokeWidth, 0.05),
    replaceDefaultIcon:
      typeof rawPi.replaceDefaultIcon === "boolean"
        ? rawPi.replaceDefaultIcon
        : base.projectIcon.replaceDefaultIcon,
    defaultIcon: normalizeIconName(rawPi.defaultIcon) || base.projectIcon.defaultIcon,
  };

  const rawRecent = raw.recent && typeof raw.recent === "object" ? raw.recent : {};
  const rawShowIcon =
    isLegacyPreV3 && rawRecent.showIcon === true ? base.recent.showIcon : rawRecent.showIcon;
  const rawOpacity =
    rawVer === 1 && rawRecent.iconOpacity === 0.8
      ? base.recent.iconOpacity
      : rawRecent.iconOpacity;
  const rawIconSize =
    rawVer === 1 && rawRecent.iconSize === 14 ? base.recent.iconSize : rawRecent.iconSize;

  const recent = {
    enabled: typeof rawRecent.enabled === "boolean" ? rawRecent.enabled : base.recent.enabled,
    collapsed: typeof rawRecent.collapsed === "boolean" ? rawRecent.collapsed : base.recent.collapsed,
    limit: clampNumber(rawRecent.limit, 1, 100, base.recent.limit, 1),
    showIcon: typeof rawShowIcon === "boolean" ? rawShowIcon : base.recent.showIcon,
    iconOpacity: clampNumber(rawOpacity, 0.1, 1, base.recent.iconOpacity, 0.05),
    iconSaturation: clampNumber(
      rawRecent.iconSaturation,
      0,
      2,
      base.recent.iconSaturation,
      0.05
    ),
    iconBrightness: clampNumber(
      rawRecent.iconBrightness,
      0.2,
      2,
      base.recent.iconBrightness,
      0.05
    ),
    iconSize: clampNumber(rawIconSize, 8, 22, base.recent.iconSize, 1),
    iconStrokeWidth: clampNumber(
      rawRecent.iconStrokeWidth,
      0.75,
      3,
      base.recent.iconStrokeWidth,
      0.05
    ),
  };

  return {
    version: CURRENT_CONFIG_VERSION,
    projects,
    projectIcon,
    recent,
  };
}

export function configPath(dataDir = DEFAULT_DATA_DIR) {
  return join(dataDir, CONFIG_FILENAME);
}

export function getConfigMtime(dataDir = DEFAULT_DATA_DIR) {
  const file = configPath(dataDir);
  if (!existsSync(file)) return 0;
  try {
    return Math.floor(statSync(file).mtimeMs);
  } catch {
    return 0;
  }
}

export function loadConfig(dataDir = DEFAULT_DATA_DIR) {
  const file = configPath(dataDir);
  if (!existsSync(file)) {
    return { config: defaultConfig(), mtime: 0, corrupted: false };
  }
  try {
    const rawText = readFileSync(file, "utf8");
    const parsed = JSON.parse(rawText);
    const stat = statSync(file);
    return {
      config: normalizeConfig(parsed),
      mtime: Math.floor(stat.mtimeMs),
      corrupted: false,
    };
  } catch (err) {
    console.warn(`[agy-better-rail] Failed to parse ${file}; keeping file intact:`, err?.message || err);
    return {
      config: defaultConfig(),
      mtime: getConfigMtime(dataDir),
      corrupted: true,
    };
  }
}

export function saveConfig(dataDir = DEFAULT_DATA_DIR, nextConfig) {
  const normalized = normalizeConfig(nextConfig);
  mkdirSync(dataDir, { recursive: true });
  const file = configPath(dataDir);
  const tmpFile = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpFile, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
  renameSync(tmpFile, file);
  return {
    config: normalized,
    mtime: getConfigMtime(dataDir),
  };
}

export function mergeConfigPatch(currentConfig, patch) {
  const cur = normalizeConfig(currentConfig);
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    return cur;
  }

  const next = {
    version: CURRENT_CONFIG_VERSION,
    projects: { ...cur.projects },
    projectIcon: { ...cur.projectIcon },
    recent: { ...cur.recent },
  };

  if (patch.projects && typeof patch.projects === "object" && !Array.isArray(patch.projects)) {
    next.projects = patch.projects;
  }

  // Convenience single-project update: { projectPatch: { key, icon?, color? } }
  if (patch.projectPatch && typeof patch.projectPatch === "object") {
    const key = typeof patch.projectPatch.key === "string" ? patch.projectPatch.key.trim() : "";
    if (key) {
      const prev = next.projects[key] || {};
      const merged = { ...prev };
      if ("icon" in patch.projectPatch) {
        merged.icon = patch.projectPatch.icon;
      }
      if ("color" in patch.projectPatch) {
        merged.color = patch.projectPatch.color;
      }
      const clean = normalizeProjectEntry(merged);
      if (clean) next.projects[key] = clean;
      else delete next.projects[key];
    }
  }

  if (patch.projectIcon && typeof patch.projectIcon === "object" && !Array.isArray(patch.projectIcon)) {
    next.projectIcon = { ...next.projectIcon, ...patch.projectIcon };
  }

  if (patch.recent && typeof patch.recent === "object" && !Array.isArray(patch.recent)) {
    next.recent = { ...next.recent, ...patch.recent };
  }

  return normalizeConfig(next);
}
