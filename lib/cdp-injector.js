import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { discoverCdpPort } from "./cdp-port.js";
import { LucideCatalog } from "./lucide.js";
import { CORE_UI_ICONS } from "./server.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const EXCLUDED_URL_PREFIXES = [
  "devtools://",
  "data:",
  "about:",
  "chrome:",
  "chrome-extension:",
  "edge:",
  "blob:",
  "plugin:",
];

const CLIENT_FILES = [
  "styles.js",
  "anchors.js",
  "icons.js",
  "recent.js",
  "popover.js",
  "observer.js",
  "agy-rail-client.js",
];

const REVERIFY_INTERVAL_MS = 5000;

export function isEligiblePageTarget(target) {
  if (!target || target.type !== "page") return false;
  if (typeof target.webSocketDebuggerUrl !== "string" || !target.webSocketDebuggerUrl) {
    return false;
  }
  const url = String(target.url || "").trim().toLowerCase();
  if (!url) return false;
  return !EXCLUDED_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

export function stripModuleSyntax(source) {
  return source
    .replace(/^import\s+[\s\S]*?from\s+["']\.\/[^"']+["'];?\r?\n?/gm, "")
    .replace(/^export\s+(?=(?:const|let|var|function|async\s+function|class)\b)/gm, "");
}

export async function buildClientBundleWithMeta(options = {}) {
  const apiBase = options.apiBase || "http://127.0.0.1:47896";
  const token = options.token || "";
  const catalog = options.catalog || new LucideCatalog(options.catalogPath);
  const coreIcons = catalog.getIconBodies(CORE_UI_ICONS);

  const clientDir = join(__dirname, "..", "client-src");
  const rawParts = await Promise.all(
    CLIENT_FILES.map((file) => readFile(join(clientDir, file), "utf8"))
  );
  const assembledParts = rawParts.map(stripModuleSyntax);

  const hash = createHash("sha1")
    .update(apiBase)
    .update(token)
    .update(JSON.stringify(coreIcons));
  for (const part of assembledParts) hash.update(part);
  const version = options.version || `0.2.0-${hash.digest("hex").slice(0, 10)}`;

  const code = `(() => {
  const BUNDLE_VERSION = ${JSON.stringify(version)};
  if (window.__AGY_RAIL__?.version === BUNDLE_VERSION) return;
  if (typeof window.__AGY_RAIL__?.dispose === "function") {
    try { window.__AGY_RAIL__.dispose(); } catch {}
  }
  const API_BASE = ${JSON.stringify(apiBase)};
  const API_TOKEN = ${JSON.stringify(token)};
  const BOOTSTRAP_ICONS = ${JSON.stringify(coreIcons)};
${assembledParts.join("\n\n")}
})();`;

  return { version, code };
}

export async function buildClientBundle(options = {}) {
  const { code } = await buildClientBundleWithMeta(options);
  return code;
}

export async function listCdpTargets(cdpPort, fetchImpl = globalThis.fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetchImpl(`http://127.0.0.1:${cdpPort}/json`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`CDP /json HTTP ${res.status}`);
    }
    const list = await res.json();
    return Array.isArray(list) ? list : [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks whether the target already has `version` injected; if not, evaluates `bundle`.
 * Uses a short-lived WebSocket connection and never calls Page.reload, staying polite
 * to other CDP clients such as Obsidian Prism.
 *
 * Returns `true` if the bundle was freshly injected, `false` if already present.
 */
export async function injectPage(wsUrl, bundle, options = {}) {
  const timeoutMs = typeof options === "number" ? options : options.timeoutMs || 4000;
  const version = typeof options === "object" && options?.version ? options.version : null;

  return await new Promise((resolvePromise, rejectPromise) => {
    const ws = new WebSocket(wsUrl);
    let settled = false;
    let awaitingInject = false;

    const finish = (err, didInject = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {}
      if (err) rejectPromise(err);
      else resolvePromise(didInject);
    };

    const sendInject = () => {
      awaitingInject = true;
      ws.send(
        JSON.stringify({
          id: 2,
          method: "Runtime.evaluate",
          params: {
            expression: bundle,
            returnByValue: false,
          },
        })
      );
    };

    const timer = setTimeout(() => finish(new Error("CDP injection timeout")), timeoutMs);

    ws.addEventListener("open", () => {
      try {
        if (version) {
          // Fast probe first: skip resending full bundle if already active at exact version
          ws.send(
            JSON.stringify({
              id: 1,
              method: "Runtime.evaluate",
              params: {
                expression: `Boolean(window.__AGY_RAIL__ && window.__AGY_RAIL__.version === ${JSON.stringify(version)})`,
                returnByValue: true,
              },
            })
          );
        } else {
          sendInject();
        }
      } catch (err) {
        finish(err);
      }
    });

    ws.addEventListener("message", (event) => {
      try {
        const msg = JSON.parse(String(event.data || "{}"));
        if (msg.id === 1 && !awaitingInject) {
          if (msg.error) {
            finish(new Error(msg.error.message || "CDP probe error"));
            return;
          }
          const alreadyActive = Boolean(msg.result?.result?.value === true);
          if (alreadyActive) {
            finish(null, false);
          } else {
            sendInject();
          }
          return;
        }
        if (msg.id === 2) {
          if (msg.error) {
            finish(new Error(msg.error.message || "CDP evaluate error"));
            return;
          }
          finish(null, true);
        }
      } catch {
        // ignore non-JSON frames
      }
    });

    ws.addEventListener("error", () => {
      finish(new Error("CDP WebSocket error"));
    });

    ws.addEventListener("close", () => {
      if (!settled) {
        finish(new Error("CDP WebSocket closed before injection completed"));
      }
    });
  });
}

export async function pollAndInject({
  cdpPort = discoverCdpPort(),
  apiBase,
  token,
  targetStates = new Map(),
  bundle = null,
  bundleVersion = null,
  nowMs = Date.now(),
  reverifyIntervalMs = REVERIFY_INTERVAL_MS,
  fetchImpl = globalThis.fetch,
  injectImpl = injectPage,
} = {}) {
  if (!cdpPort) {
    return { port: null, total: 0, injected: 0, verified: 0 };
  }

  const targets = await listCdpTargets(cdpPort, fetchImpl);
  const eligible = targets.filter(isEligiblePageTarget);
  const liveIds = new Set(eligible.map((t) => t.id));

  for (const prevId of [...targetStates.keys()]) {
    if (!liveIds.has(prevId)) {
      targetStates.delete(prevId);
    }
  }

  let script = bundle;
  let version = bundleVersion;
  if (!script) {
    const built = await buildClientBundleWithMeta({ apiBase, token });
    script = built.code;
    version = built.version;
  }

  let injected = 0;
  let verified = 0;

  for (const target of eligible) {
    const prev = targetStates.get(target.id);
    const urlChanged = !prev || prev.url !== target.url;
    const stale = !prev || nowMs - prev.checkedAt >= reverifyIntervalMs;

    if (!urlChanged && !stale) continue;

    const didInject = await injectImpl(target.webSocketDebuggerUrl, script, { version });
    targetStates.set(target.id, { url: target.url, checkedAt: nowMs });
    verified++;
    if (didInject) injected++;
  }

  return {
    port: cdpPort,
    total: eligible.length,
    injected,
    verified,
  };
}
