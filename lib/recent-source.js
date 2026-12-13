import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_DATA_DIR } from "./store.js";

const RECENT_FILENAME = "recent.json";
const MAX_STORED_RECENT = 100;
const LS_CACHE_TTL_MS = 4000;

function parseTimeMs(raw) {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === "string" && raw.trim()) {
    const t = Date.parse(raw);
    if (Number.isFinite(t) && t > 0) return t;
  }
  return 0;
}

export function normalizeConversationItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id || id.length > 128) return null;

  // Support both official ConversationService payload and normalized flat items
  const annotations = raw.annotations && typeof raw.annotations === "object" ? raw.annotations : null;
  const metadata = raw.metadata && typeof raw.metadata === "object" ? raw.metadata : null;
  const state = raw.state && typeof raw.state === "object" ? raw.state : null;

  if (annotations?.archived === true || raw.archived === true) {
    return null;
  }

  // Skip agent-spawned child conversations when present
  const parentId =
    (typeof metadata?.parentConversationId === "string" && metadata.parentConversationId.trim()) ||
    (typeof raw.parentConversationId === "string" && raw.parentConversationId.trim()) ||
    "";
  if (parentId) return null;

  const title = (
    (typeof annotations?.title === "string" && annotations.title.trim()) ||
    (typeof raw.title === "string" && raw.title.trim()) ||
    (typeof state?.summary === "string" && state.summary.trim()) ||
    (typeof raw.summary === "string" && raw.summary.trim()) ||
    "Untitled"
  )
    .replace(/\s+/g, " ")
    .slice(0, 140);

  const projectId = (
    (typeof metadata?.projectId === "string" && metadata.projectId.trim()) ||
    (typeof raw.projectId === "string" && raw.projectId.trim()) ||
    ""
  ).slice(0, 128);

  const projectLabel = (typeof raw.projectLabel === "string" ? raw.projectLabel.trim() : "").slice(
    0,
    120
  );

  const updateTimeMs =
    parseTimeMs(state?.updateTime) ||
    parseTimeMs(raw.updateTime) ||
    parseTimeMs(raw.lastActiveAt) ||
    parseTimeMs(metadata?.createTime) ||
    0;

  const runState =
    typeof state?.runState === "string"
      ? state.runState
      : typeof raw.runState === "string"
        ? raw.runState
        : "RUN_STATE_IDLE";

  const pinned = Boolean(annotations?.pinned ?? raw.pinned ?? false);

  return {
    id,
    title,
    projectId,
    projectLabel,
    updateTime: updateTimeMs > 0 ? new Date(updateTimeMs).toISOString() : "",
    updateTimeMs,
    runState,
    pinned,
  };
}

export function mergeRecentLists(primaryItems = [], localItems = [], limit = 20) {
  const byId = new Map();

  for (const raw of localItems) {
    const item = normalizeConversationItem(raw);
    if (!item) continue;
    byId.set(item.id, item);
  }

  for (const raw of primaryItems) {
    const item = normalizeConversationItem(raw);
    if (!item) continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
    } else {
      const mergedTimeMs = Math.max(item.updateTimeMs, prev.updateTimeMs);
      byId.set(item.id, {
        id: item.id,
        title: item.title && item.title !== "Untitled" ? item.title : prev.title,
        projectId: item.projectId || prev.projectId,
        projectLabel: item.projectLabel || prev.projectLabel,
        updateTime: mergedTimeMs > 0 ? new Date(mergedTimeMs).toISOString() : "",
        updateTimeMs: mergedTimeMs,
        runState: item.runState || prev.runState,
        pinned: item.pinned,
      });
    }
  }

  const sorted = [...byId.values()].sort((a, b) => {
    if (b.updateTimeMs !== a.updateTimeMs) return b.updateTimeMs - a.updateTimeMs;
    return a.id.localeCompare(b.id);
  });

  const cap = Math.max(1, Math.min(100, Number(limit) || 20));
  return sorted.slice(0, cap).map(({ updateTimeMs: _drop, ...pub }) => pub);
}

export function buildLsBaseUrl(lsAddress) {
  if (typeof lsAddress !== "string") return null;
  const clean = lsAddress.trim().replace(/\/+$/, "");
  if (!clean) return null;
  if (/^https?:\/\//i.test(clean)) return clean;
  return `http://${clean}`;
}

export class RecentSource {
  constructor(options = {}) {
    this.dataDir = options.dataDir || DEFAULT_DATA_DIR;
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.getEnv = options.getEnv || (() => process.env);
    this._localItems = null;
    this._lsCache = { at: 0, items: [], ok: false };
    this._clientApiItems = [];
    this._clientApiAt = 0;
  }

  _filePath() {
    return join(this.dataDir, RECENT_FILENAME);
  }

  loadLocal() {
    if (this._localItems) return this._localItems;
    const file = this._filePath();
    if (!existsSync(file)) {
      this._localItems = [];
      return this._localItems;
    }
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      const arr = Array.isArray(parsed?.items) ? parsed.items : Array.isArray(parsed) ? parsed : [];
      this._localItems = arr.map(normalizeConversationItem).filter(Boolean).slice(0, MAX_STORED_RECENT);
    } catch {
      this._localItems = [];
    }
    return this._localItems;
  }

  _saveLocal() {
    const items = (this._localItems || []).slice(0, MAX_STORED_RECENT);
    try {
      mkdirSync(this.dataDir, { recursive: true });
      const file = this._filePath();
      const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
      writeFileSync(tmp, `${JSON.stringify({ version: 1, items }, null, 2)}\n`, "utf8");
      renameSync(tmp, file);
    } catch (err) {
      console.warn("[agy-better-rail] Failed to save recent.json:", err?.message || err);
    }
  }

  touch(rawItem) {
    const nowIso = new Date().toISOString();
    const item = normalizeConversationItem({
      ...rawItem,
      updateTime: rawItem?.updateTime || nowIso,
    });
    if (!item) return null;

    const current = this.loadLocal();
    const idx = current.findIndex((x) => x.id === item.id);
    if (idx >= 0) {
      const prev = current[idx];
      const mergedTimeMs = Math.max(item.updateTimeMs, prev.updateTimeMs);
      current[idx] = {
        ...prev,
        ...item,
        title: item.title && item.title !== "Untitled" ? item.title : prev.title,
        projectId: item.projectId || prev.projectId,
        projectLabel: item.projectLabel || prev.projectLabel,
        updateTime: mergedTimeMs > 0 ? new Date(mergedTimeMs).toISOString() : nowIso,
        updateTimeMs: mergedTimeMs || Date.now(),
      };
    } else {
      current.unshift({
        ...item,
        updateTime: item.updateTime || nowIso,
        updateTimeMs: item.updateTimeMs || Date.now(),
      });
    }

    current.sort((a, b) => b.updateTimeMs - a.updateTimeMs);
    this._localItems = current.slice(0, MAX_STORED_RECENT);
    this._saveLocal();
    return this._localItems[0];
  }

  ingestClientSync({ source = "dom", items = [] } = {}) {
    if (!Array.isArray(items) || items.length === 0) return 0;
    const normalized = items.map(normalizeConversationItem).filter(Boolean);
    if (normalized.length === 0) return 0;

    if (source === "renderer-api") {
      this._clientApiItems = normalized.slice(0, MAX_STORED_RECENT);
      this._clientApiAt = Date.now();
      return normalized.length;
    }

    // DOM snapshot seeding: preserve existing higher timestamps; add unseen rows softly
    const current = this.loadLocal();
    const byId = new Map(current.map((x) => [x.id, x]));
    let changed = false;

    for (let i = 0; i < normalized.length; i++) {
      const item = normalized[i];
      const existing = byId.get(item.id);
      if (!existing) {
        // Assign subtle descending seed timestamp if none provided so order stays deterministic
        const seedMs = item.updateTimeMs || Math.max(1, Date.now() - 86400_000 - i * 1000);
        byId.set(item.id, {
          ...item,
          updateTime: item.updateTime || new Date(seedMs).toISOString(),
          updateTimeMs: seedMs,
        });
        changed = true;
      } else {
        let updated = false;
        if (item.title && item.title !== "Untitled" && item.title !== existing.title) {
          existing.title = item.title;
          updated = true;
        }
        if (item.projectId && item.projectId !== existing.projectId) {
          existing.projectId = item.projectId;
          updated = true;
        }
        if (item.projectLabel && item.projectLabel !== existing.projectLabel) {
          existing.projectLabel = item.projectLabel;
          updated = true;
        }
        if (item.updateTimeMs > existing.updateTimeMs) {
          existing.updateTimeMs = item.updateTimeMs;
          existing.updateTime = item.updateTime;
          updated = true;
        }
        if (updated) changed = true;
      }
    }

    if (changed) {
      this._localItems = [...byId.values()]
        .sort((a, b) => b.updateTimeMs - a.updateTimeMs)
        .slice(0, MAX_STORED_RECENT);
      this._saveLocal();
    }
    return normalized.length;
  }

  async fetchFromLs(pageSize = 50, force = false) {
    const now = Date.now();
    if (!force && now - this._lsCache.at < LS_CACHE_TTL_MS) {
      return this._lsCache;
    }

    const env = this.getEnv() || {};
    const baseUrl = buildLsBaseUrl(env.ANTIGRAVITY_LS_ADDRESS);
    const csrf = typeof env.ANTIGRAVITY_CSRF_TOKEN === "string" ? env.ANTIGRAVITY_CSRF_TOKEN.trim() : "";

    if (!baseUrl || !csrf || typeof this.fetchImpl !== "function") {
      this._lsCache = { at: now, items: [], ok: false };
      return this._lsCache;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await this.fetchImpl(
        `${baseUrl}/product.v1.ConversationService/ListConversations`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Connect-Protocol-Version": "1",
            "x-antigravity-csrf-token": csrf,
          },
          body: JSON.stringify({
            pageSize: Math.max(10, Math.min(100, Number(pageSize) || 50)),
            includeArchived: false,
          }),
          signal: controller.signal,
        }
      );

      if (!res.ok) {
        this._lsCache = { at: now, items: [], ok: false };
        return this._lsCache;
      }

      const data = await res.json();
      const rawList = Array.isArray(data?.conversations) ? data.conversations : [];
      const items = rawList.map(normalizeConversationItem).filter(Boolean);
      this._lsCache = { at: now, items, ok: true };
      return this._lsCache;
    } catch {
      this._lsCache = { at: now, items: [], ok: false };
      return this._lsCache;
    } finally {
      clearTimeout(timer);
    }
  }

  async getRecent({ limit = 50, force = false } = {}) {
    const localItems = this.loadLocal();
    const ls = await this.fetchFromLs(Math.max(50, Math.min(100, Number(limit) || 50)), force);

    if (ls.ok && ls.items.length > 0) {
      return {
        source: "conversation-service",
        items: mergeRecentLists(ls.items, localItems, limit),
      };
    }

    if (this._clientApiItems.length > 0 && Date.now() - this._clientApiAt < 300_000) {
      return {
        source: "renderer-api",
        items: mergeRecentLists(this._clientApiItems, localItems, limit),
      };
    }

    return {
      source: "local-tracker",
      items: mergeRecentLists([], localItems, limit),
    };
  }
}
