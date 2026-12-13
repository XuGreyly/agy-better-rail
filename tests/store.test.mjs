import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  configPath,
  defaultConfig,
  loadConfig,
  mergeConfigPatch,
  normalizeConfig,
  normalizeHexColor,
  saveConfig,
} from "../lib/store.js";

test("normalizeHexColor normalizes #rgb and #rrggbb and rejects invalid values", () => {
  assert.equal(normalizeHexColor("#3B82F6"), "#3b82f6");
  assert.equal(normalizeHexColor("#f0a"), "#ff00aa");
  assert.equal(normalizeHexColor("blue"), null);
  assert.equal(normalizeHexColor("#12345"), null);
  assert.equal(normalizeHexColor(""), null);
});

test("normalizeConfig clamps sizes, strokeWidth, opacity, and recent limit", () => {
  const cfg = normalizeConfig({
    projects: {
      "id:p1": { icon: "Rocket", color: "#ABC" },
      "id:empty": { icon: "", color: "not-a-color" },
    },
    projectIcon: {
      size: 99,
      strokeWidth: 0.1,
      replaceDefaultIcon: false,
      defaultIcon: "folder-code",
    },
    recent: {
      enabled: true,
      collapsed: true,
      limit: 500,
      showIcon: false,
      iconOpacity: 5,
      iconSaturation: 9,
      iconBrightness: 0.05,
      iconSize: 4,
      iconStrokeWidth: 9,
    },
  });

  assert.deepEqual(cfg.projects, {
    "id:p1": { icon: "rocket", color: "#aabbcc" },
  });
  assert.equal(cfg.projectIcon.size, 28);
  assert.equal(cfg.projectIcon.strokeWidth, 0.75);
  assert.equal(cfg.projectIcon.replaceDefaultIcon, false);
  assert.equal(cfg.projectIcon.defaultIcon, "folder-code");

  assert.equal(cfg.recent.collapsed, true);
  assert.equal(cfg.recent.limit, 100);
  assert.equal(cfg.recent.showIcon, false);
  assert.equal(cfg.recent.iconOpacity, 1);
  assert.equal(cfg.recent.iconSaturation, 2);
  assert.equal(cfg.recent.iconBrightness, 0.2);
  assert.equal(cfg.recent.iconSize, 8);
  assert.equal(cfg.recent.iconStrokeWidth, 3);

  // Zero saturation (grayscale) is preserved and not treated as falsy fallback
  const grayCfg = normalizeConfig({
    version: 3,
    recent: { iconSaturation: 0, iconBrightness: 1.35 },
  });
  assert.equal(grayCfg.recent.iconSaturation, 0);
  assert.equal(grayCfg.recent.iconBrightness, 1.35);
});

test("defaultConfig aligns with calibrated defaults (limit 50, max 100)", () => {
  const def = defaultConfig();
  assert.equal(def.projectIcon.size, 16);
  assert.equal(def.projectIcon.strokeWidth, 2.25);
  assert.equal(def.projectIcon.replaceDefaultIcon, true);
  assert.equal(def.projectIcon.defaultIcon, "folder");
  assert.equal(def.recent.enabled, true);
  assert.equal(def.recent.collapsed, false);
  assert.equal(def.recent.limit, 50);
  assert.equal(def.recent.showIcon, false);
  assert.equal(def.recent.iconOpacity, 0.6);
  assert.equal(def.recent.iconSaturation, 1);
  assert.equal(def.recent.iconBrightness, 1);
  assert.equal(def.recent.iconSize, 10);
  assert.equal(def.recent.iconStrokeWidth, 2.75);
});

test("normalizeConfig migrates v1/v2 defaults cleanly to v3 (recent icon off by default)", () => {
  const migratedV1 = normalizeConfig({
    version: 1,
    projects: { "id:p1": { icon: "rocket", color: "#3b82f6" } },
    recent: { showIcon: true, iconSize: 14, iconOpacity: 0.8, limit: 10 },
  });
  assert.equal(migratedV1.version, 3);
  assert.equal(migratedV1.recent.showIcon, false);
  assert.equal(migratedV1.recent.iconSize, 10);
  assert.equal(migratedV1.recent.iconOpacity, 0.6);
  assert.equal(migratedV1.recent.limit, 10);
  assert.deepEqual(migratedV1.projects["id:p1"], { icon: "rocket", color: "#3b82f6" });

  // Explicit v3 showIcon: true is preserved
  const explicitV3 = normalizeConfig({
    version: 3,
    recent: { showIcon: true, iconSize: 16, iconOpacity: 0.6 },
  });
  assert.equal(explicitV3.recent.showIcon, true);
  assert.equal(explicitV3.recent.iconSize, 16);
  assert.equal(explicitV3.recent.iconOpacity, 0.6);
});

test("mergeConfigPatch supports single projectPatch updates and reset", () => {
  let cfg = defaultConfig();
  cfg = mergeConfigPatch(cfg, {
    projectPatch: { key: "id:abc", icon: "rocket", color: "#60a5fa" },
  });
  assert.deepEqual(cfg.projects["id:abc"], { icon: "rocket", color: "#60a5fa" });

  // Update only color, preserve icon
  cfg = mergeConfigPatch(cfg, {
    projectPatch: { key: "id:abc", color: "#22c55e" },
  });
  assert.deepEqual(cfg.projects["id:abc"], { icon: "rocket", color: "#22c55e" });

  // Clear both -> entry pruned
  cfg = mergeConfigPatch(cfg, {
    projectPatch: { key: "id:abc", icon: null, color: null },
  });
  assert.equal("id:abc" in cfg.projects, false);
});

test("saveConfig writes atomically and corrupted config.json is never overwritten on load", () => {
  const dir = mkdtempSync(join(tmpdir(), "agy-rail-store-"));
  try {
    const saved = saveConfig(dir, {
      ...defaultConfig(),
      projectIcon: { size: 18, strokeWidth: 2, replaceDefaultIcon: true, defaultIcon: "folder" },
    });
    assert.ok(saved.mtime > 0);

    const loaded = loadConfig(dir);
    assert.equal(loaded.corrupted, false);
    assert.equal(loaded.config.projectIcon.size, 18);

    // Corrupt the file and ensure loadConfig returns defaults without clobbering disk
    const rawCorrupt = "{ broken json";
    writeFileSync(configPath(dir), rawCorrupt, "utf8");
    const afterCorrupt = loadConfig(dir);
    assert.equal(afterCorrupt.corrupted, true);
    assert.equal(afterCorrupt.config.projectIcon.size, 16);
    assert.equal(readFileSync(configPath(dir), "utf8"), rawCorrupt);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
