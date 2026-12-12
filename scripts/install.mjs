#!/usr/bin/env node
/**
 * Install / sync / uninstall helper for AGY Better Rail.
 *
 * Antigravity on Windows skips directory Junctions when scanning `~/.gemini/config/plugins/`,
 * so this script deploys a clean real-directory copy of runtime files (never touching
 * `~/.gemini/config/config.json`).
 */
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  rmdirSync,
  rmSync,
  unlinkSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PLUGIN_ROOT = resolve(__dirname, "..");
export const PLUGIN_NAME = "agy-better-rail";

export const RUNTIME_ENTRIES = [
  "plugin.json",
  "package.json",
  "README.md",
  "assets",
  "data",
  "lib",
  "client-src",
  "sidecars",
];

export function getDefaultInstallDir(home = homedir()) {
  return join(home, ".gemini", "config", "plugins", PLUGIN_NAME);
}

function removeExistingDestSafely(destDir, sourceRoot = PLUGIN_ROOT) {
  let stat;
  try {
    stat = lstatSync(destDir);
  } catch {
    return;
  }

  // Never recursively delete through a symlink or Windows Junction
  if (stat.isSymbolicLink()) {
    try {
      rmdirSync(destDir);
    } catch {
      unlinkSync(destDir);
    }
    return;
  }

  const realDest = realpathSync(destDir);
  const realSrc = realpathSync(sourceRoot);
  if (realDest.toLowerCase() === realSrc.toLowerCase()) {
    throw new Error(`Refusing to delete source directory: ${destDir}`);
  }

  rmSync(destDir, { recursive: true, force: true });
}

export function installPlugin({ destDir = getDefaultInstallDir(), sourceRoot = PLUGIN_ROOT } = {}) {
  // If destDir is a symlink/junction, remove the link itself before creating a real directory.
  // If destDir is already a real directory, overwrite files in place so Windows does not throw
  // EPERM when the running sidecar holds sidecars/daemon as its current working directory.
  try {
    const st = lstatSync(destDir);
    if (st.isSymbolicLink()) {
      removeExistingDestSafely(destDir, sourceRoot);
    } else {
      const realDest = realpathSync(destDir);
      const realSrc = realpathSync(sourceRoot);
      if (realDest.toLowerCase() === realSrc.toLowerCase()) {
        throw new Error(`Refusing to install onto source directory: ${destDir}`);
      }
    }
  } catch (err) {
    if (err?.code !== "ENOENT") throw err;
  }

  mkdirSync(destDir, { recursive: true });

  for (const entry of RUNTIME_ENTRIES) {
    const src = join(sourceRoot, entry);
    if (!existsSync(src)) continue;
    cpSync(src, join(destDir, entry), { recursive: true, force: true });
  }

  return destDir;
}

export function uninstallPlugin({ destDir = getDefaultInstallDir(), sourceRoot = PLUGIN_ROOT } = {}) {
  let existed = false;
  try {
    lstatSync(destDir);
    existed = true;
  } catch {
    existed = false;
  }
  if (!existed) return false;
  removeExistingDestSafely(destDir, sourceRoot);
  return true;
}

export function inspectInstallStatus({ destDir = getDefaultInstallDir() } = {}) {
  try {
    const st = lstatSync(destDir);
    const isLink = st.isSymbolicLink();
    const hasManifest = existsSync(join(destDir, "plugin.json"));
    const hasSidecar = existsSync(join(destDir, "sidecars", "daemon", "sidecar.json"));
    return {
      installed: true,
      destDir,
      isSymbolicLink: isLink,
      hasManifest,
      hasSidecar,
    };
  } catch {
    return {
      installed: false,
      destDir,
      isSymbolicLink: false,
      hasManifest: false,
      hasSidecar: false,
    };
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const cmd = (process.argv[2] || "install").toLowerCase();
  if (cmd === "install" || cmd === "sync") {
    const dest = installPlugin();
    console.log(`[agy-better-rail] Installed to ${dest}`);
    console.log("[agy-better-rail] Open Antigravity Customizations -> Plugins to enable/verify AGY Better Rail.");
  } else if (cmd === "uninstall" || cmd === "remove") {
    const removed = uninstallPlugin();
    console.log(
      removed
        ? `[agy-better-rail] Removed ${getDefaultInstallDir()}`
        : `[agy-better-rail] Not installed at ${getDefaultInstallDir()}`
    );
  } else if (cmd === "status") {
    console.log(JSON.stringify(inspectInstallStatus(), null, 2));
  } else {
    console.error(`Unknown command: ${cmd}. Use: install | uninstall | status`);
    process.exit(1);
  }
}
