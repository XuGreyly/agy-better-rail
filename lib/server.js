import { timingSafeEqual } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { LucideCatalog } from "./lucide.js";
import { RecentSource } from "./recent-source.js";
import { DEFAULT_DATA_DIR, loadConfig, mergeConfigPatch, saveConfig } from "./store.js";

export const DEFAULT_PORT = 47896;
export const TOKEN_HEADER = "x-agy-rail-token";
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

export const CORE_UI_ICONS = [
  "folder",
  "message-square",
  "chevron-right",
  "settings",
  "search",
  "x",
  "rotate-ccw",
  "clock",
  "check",
  "palette",
  "sliders-horizontal",
  "rocket",
  "terminal",
  "sparkles",
];

function constantTimeEquals(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function collectRequiredIconNames(config) {
  const names = new Set(CORE_UI_ICONS);
  if (config?.projectIcon?.defaultIcon) {
    names.add(config.projectIcon.defaultIcon);
  }
  if (config?.projects && typeof config.projects === "object") {
    for (const entry of Object.values(config.projects)) {
      if (entry?.icon) names.add(entry.icon);
    }
  }
  return [...names];
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-AGY-Rail-Token");
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        settled = true;
        const err = new Error("Request body exceeds 1 MB limit");
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error("Invalid JSON body");
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

export function createServer(options = {}) {
  const dataDir = options.dataDir || DEFAULT_DATA_DIR;
  const token = typeof options.token === "string" ? options.token : "";
  const catalog = options.catalog || new LucideCatalog(options.catalogPath);
  const recentSource =
    options.recentSource ||
    new RecentSource({
      dataDir,
      fetchImpl: options.fetchImpl,
      getEnv: options.getEnv,
    });

  const server = createHttpServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const pathname = url.pathname;
      const method = (req.method || "GET").toUpperCase();

      if (method === "OPTIONS") {
        setCorsHeaders(req, res);
        res.writeHead(204);
        res.end();
        return;
      }

      // Public read-only health endpoint
      if (method === "GET" && pathname === "/health") {
        setCorsHeaders(req, res);
        sendJson(res, 200, { ok: true, plugin: "agy-better-rail", version: "0.2.0" });
        return;
      }

      // All other routes require X-AGY-Rail-Token
      const reqToken = String(req.headers[TOKEN_HEADER] || "");
      if (!token || !constantTimeEquals(reqToken, token)) {
        sendJson(res, 401, { error: "Unauthorized" });
        return;
      }

      setCorsHeaders(req, res);

      if (method === "GET" && pathname === "/state") {
        const { config, mtime, corrupted } = loadConfig(dataDir);
        const sinceRaw = url.searchParams.get("since");
        if (sinceRaw !== null && sinceRaw !== "" && Number(sinceRaw) === mtime && mtime > 0) {
          res.writeHead(304, { "Cache-Control": "no-store" });
          res.end();
          return;
        }
        const iconBodies = catalog.getIconBodies(collectRequiredIconNames(config));
        sendJson(res, 200, {
          config,
          mtime,
          corrupted,
          iconBodies,
          totalIcons: catalog.count(),
        });
        return;
      }

      if (method === "PUT" && pathname === "/config") {
        const patch = await readJsonBody(req);
        if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
          sendJson(res, 400, { error: "Config payload must be a JSON object" });
          return;
        }
        const { config: current } = loadConfig(dataDir);
        const merged = mergeConfigPatch(current, patch);
        const { config, mtime } = saveConfig(dataDir, merged);
        const iconBodies = catalog.getIconBodies(collectRequiredIconNames(config));
        sendJson(res, 200, {
          config,
          mtime,
          iconBodies,
          totalIcons: catalog.count(),
        });
        return;
      }

      if (method === "GET" && pathname === "/icons/search") {
        const q = url.searchParams.get("q") || "";
        const limit = Number(url.searchParams.get("limit")) || 96;
        const offset = Number(url.searchParams.get("offset")) || 0;
        const result = catalog.search(q, { limit, offset });
        sendJson(res, 200, result);
        return;
      }

      if (method === "GET" && pathname === "/icons/get") {
        const namesParam = url.searchParams.get("names") || "";
        const names = namesParam
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 100);
        const icons = catalog.getIconBodies(names);
        sendJson(res, 200, { icons });
        return;
      }

      if (method === "GET" && pathname === "/recent") {
        const { config } = loadConfig(dataDir);
        const requestedLimit = Number(url.searchParams.get("limit"));
        const limit =
          Number.isFinite(requestedLimit) && requestedLimit > 0
            ? Math.min(100, requestedLimit)
            : config.recent.limit;
        const force = url.searchParams.get("refresh") === "1";
        const result = await recentSource.getRecent({ limit, force });
        sendJson(res, 200, result);
        return;
      }

      if (method === "POST" && pathname === "/recent/touch") {
        const body = await readJsonBody(req);
        const item = recentSource.touch(body);
        if (!item) {
          sendJson(res, 400, { error: "Missing or invalid conversation id" });
          return;
        }
        sendJson(res, 200, { ok: true, item });
        return;
      }

      if (method === "POST" && pathname === "/recent/sync") {
        const body = await readJsonBody(req);
        const count = recentSource.ingestClientSync({
          source: typeof body?.source === "string" ? body.source : "dom",
          items: Array.isArray(body?.items) ? body.items : [],
        });
        sendJson(res, 200, { ok: true, count });
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      const status = err?.statusCode || 500;
      sendJson(res, status, { error: err?.message || "Internal server error" });
    }
  });

  return server;
}
