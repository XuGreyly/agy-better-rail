import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CATALOG_PATH = join(__dirname, "..", "data", "lucide-catalog.json");

export class LucideCatalog {
  constructor(catalogPath = DEFAULT_CATALOG_PATH) {
    this.catalogPath = catalogPath;
    this._loaded = false;
    this._icons = [];
    this._byName = new Map();
    this._aliases = new Map();
    this._featuredSet = new Set();
    this._featuredList = [];
  }

  ensureLoaded() {
    if (this._loaded) return;
    const raw = JSON.parse(readFileSync(this.catalogPath, "utf8"));
    const icons = Array.isArray(raw.icons) ? raw.icons : [];
    const featured = Array.isArray(raw.featured) ? raw.featured : [];
    const aliases = raw.aliases && typeof raw.aliases === "object" ? raw.aliases : {};

    this._featuredSet = new Set(featured);
    this._aliases = new Map(Object.entries(aliases));

    this._icons = icons.map((item) => {
      const name = String(item.n || "");
      const zh = String(item.z || "");
      const aliasList = Array.isArray(item.a) ? item.a.map(String) : [];
      const zhWords = zh ? zh.toLowerCase().split(/\s+/).filter(Boolean) : [];
      const rec = {
        n: name,
        b: String(item.b || ""),
        z: zh,
        a: aliasList,
        _nLower: name.toLowerCase(),
        _zLower: zh.toLowerCase(),
        _zWords: new Set(zhWords),
        _aLower: aliasList.map((x) => x.toLowerCase()),
        _featured: this._featuredSet.has(name),
      };
      this._byName.set(name, rec);
      return rec;
    });

    this._featuredList = [];
    for (const fName of featured) {
      const rec = this._byName.get(fName);
      if (rec) this._featuredList.push(rec);
    }

    this._loaded = true;
  }

  count() {
    this.ensureLoaded();
    return this._icons.length;
  }

  resolveName(rawName) {
    this.ensureLoaded();
    if (typeof rawName !== "string") return null;
    const clean = rawName.trim().toLowerCase();
    if (!clean) return null;
    if (this._byName.has(clean)) return clean;
    const target = this._aliases.get(clean);
    if (target && this._byName.has(target)) return target;
    return null;
  }

  getIcon(rawName) {
    const resolved = this.resolveName(rawName);
    if (!resolved) return null;
    const rec = this._byName.get(resolved);
    return rec ? { n: rec.n, z: rec.z, b: rec.b } : null;
  }

  getIconBodies(names) {
    this.ensureLoaded();
    const out = {};
    if (!names) return out;
    for (const raw of names) {
      if (typeof raw !== "string") continue;
      const clean = raw.trim().toLowerCase();
      if (!clean || out[clean]) continue;
      const resolved = this.resolveName(clean);
      if (!resolved) continue;
      const rec = this._byName.get(resolved);
      if (rec) {
        out[clean] = rec.b;
        if (resolved !== clean) out[resolved] = rec.b;
      }
    }
    return out;
  }

  search(rawQuery = "", options = {}) {
    this.ensureLoaded();
    const limit = Math.max(1, Math.min(300, Number(options.limit) || 96));
    const offset = Math.max(0, Number(options.offset) || 0);
    const query = String(rawQuery || "").trim().toLowerCase();

    if (!query) {
      const rest = this._icons.filter((rec) => !rec._featured);
      const ordered = [...this._featuredList, ...rest];
      return {
        total: ordered.length,
        items: ordered.slice(offset, offset + limit).map(toPublicItem),
      };
    }

    const terms = query
      .split(/[\s,，、/]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (terms.length === 0) {
      return this.search("", { limit, offset });
    }

    const scored = [];
    for (let i = 0; i < this._icons.length; i++) {
      const rec = this._icons[i];
      let totalScore = 0;
      let matchedAll = true;

      for (let t = 0; t < terms.length; t++) {
        const term = terms[t];
        let termScore = 0;

        if (rec._nLower === term) {
          termScore = 120;
        } else if (rec._aLower.includes(term)) {
          termScore = 110;
        } else if (rec._zWords.has(term)) {
          termScore = 100;
        } else if (rec._nLower.startsWith(`${term}-`) || rec._nLower.startsWith(term)) {
          termScore = 85;
        } else if (rec._aLower.some((a) => a.startsWith(term))) {
          termScore = 80;
        } else if (rec._zLower && rec._zLower.includes(term)) {
          termScore = 70;
        } else if (rec._nLower.includes(term)) {
          termScore = 60;
        } else if (rec._aLower.some((a) => a.includes(term))) {
          termScore = 55;
        }

        if (termScore === 0) {
          matchedAll = false;
          break;
        }
        totalScore += termScore;
      }

      if (!matchedAll) continue;
      if (rec._featured) totalScore += 14;
      // Slightly prefer shorter, cleaner icon names on ties
      totalScore -= Math.min(10, rec._nLower.length * 0.15);
      scored.push({ rec, score: totalScore });
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.rec.n.localeCompare(b.rec.n);
    });

    return {
      total: scored.length,
      items: scored.slice(offset, offset + limit).map((s) => toPublicItem(s.rec)),
    };
  }
}

function toPublicItem(rec) {
  return {
    n: rec.n,
    z: rec.z,
    b: rec.b,
  };
}
