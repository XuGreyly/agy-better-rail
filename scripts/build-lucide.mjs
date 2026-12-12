#!/usr/bin/env node
/**
 * Build offline Lucide catalog (`data/lucide-catalog.json`) from `@iconify-json/lucide` `icons.json`.
 *
 * - Strips redundant default stroke attrs (`fill="none" stroke="currentColor" stroke-linecap="round"
 *   stroke-linejoin="round" stroke-width="2"`) so runtime `<svg>` cleanly controls global `stroke-width`
 *   and `width/height` via CSS variables.
 * - Unwraps bare `<g>...</g>` wrappers that have no remaining attributes.
 * - Attaches curated + token-derived Chinese search keywords (`zh`) to every icon.
 * - Preserves official Lucide aliases for seamless English search.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FEATURED_ICONS, ICON_ZH_OVERRIDES, TOKEN_ZH } from "./zh-dict.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, "..");

const ALLOWED_TAGS = new Set(["path", "g", "circle", "rect", "ellipse", "line", "polyline", "polygon"]);
const DEFAULT_STROKE_ATTRS_RE =
  /\s+fill="none"\s+stroke="currentColor"\s+stroke-linecap="round"\s+stroke-linejoin="round"\s+stroke-width="2"/g;

function normalizeBody(rawBody) {
  if (typeof rawBody !== "string") return "";
  // Verify only safe vector tags appear
  const tagMatches = rawBody.matchAll(/<\/?([a-zA-Z0-9-]+)(?=[\s/>])/g);
  for (const m of tagMatches) {
    if (!ALLOWED_TAGS.has(m[1].toLowerCase())) {
      throw new Error(`Unexpected SVG tag <${m[1]}> in Lucide source`);
    }
  }
  if (/on[a-z]+\s*=|javascript:|<script|<style|<foreignobject/i.test(rawBody)) {
    throw new Error("Unsafe markup detected in Lucide source");
  }

  let body = rawBody.trim().replace(DEFAULT_STROKE_ATTRS_RE, "");

  // Also strip standalone stroke-width="2" if attribute order ever differs
  body = body.replace(/\s+stroke-width="2"(?=[\s/>])/g, "");

  // Unwrap redundant bare `<g>...</g>` when it wraps the entire body with no attributes
  if (body.startsWith("<g>") && body.endsWith("</g>")) {
    const inner = body.slice(3, -4);
    // Ensure there are no nested <g> closing early
    if (!inner.includes("<g") && !inner.includes("</g>")) {
      body = inner;
    }
  }

  return body;
}

function buildChineseKeywords(name, aliasNames = []) {
  const seen = new Set();
  const parts = [];
  const pushWords = (str) => {
    if (!str) return;
    for (const w of str.split(/\s+/)) {
      const clean = w.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        parts.push(clean);
      }
    }
  };

  if (ICON_ZH_OVERRIDES[name]) {
    pushWords(ICON_ZH_OVERRIDES[name]);
  }
  for (const alias of aliasNames) {
    if (ICON_ZH_OVERRIDES[alias]) {
      pushWords(ICON_ZH_OVERRIDES[alias]);
    }
  }

  const allTokens = new Set();
  for (const tok of name.split("-")) {
    if (tok && !/^\d+$/.test(tok)) allTokens.add(tok);
  }
  for (const alias of aliasNames) {
    for (const tok of alias.split("-")) {
      if (tok && !/^\d+$/.test(tok)) allTokens.add(tok);
    }
  }

  for (const tok of allTokens) {
    if (TOKEN_ZH[tok]) {
      pushWords(TOKEN_ZH[tok]);
    }
  }

  return parts.join(" ");
}

function main() {
  const inputPath =
    process.argv[2] ||
    join(PLUGIN_ROOT, "data", "lucide-raw.json");
  const outputPath =
    process.argv[3] ||
    join(PLUGIN_ROOT, "data", "lucide-catalog.json");

  const raw = JSON.parse(readFileSync(inputPath, "utf8"));
  const rawIcons = raw.icons || {};
  const rawAliases = raw.aliases || {};

  // Build reverse map: canonicalName -> [aliasNames]
  const reverseAliases = new Map();
  const aliasesOut = {};
  for (const [aliasName, entry] of Object.entries(rawAliases)) {
    const parent = entry?.parent;
    if (typeof parent === "string" && rawIcons[parent]) {
      aliasesOut[aliasName] = parent;
      if (!reverseAliases.has(parent)) reverseAliases.set(parent, []);
      reverseAliases.get(parent).push(aliasName);
    }
  }

  // Canonical featured list (resolve any alias to canonical name, dedupe)
  const featured = [];
  const featuredSet = new Set();
  for (const cand of FEATURED_ICONS) {
    const resolved = rawIcons[cand] ? cand : aliasesOut[cand];
    if (resolved && rawIcons[resolved] && !featuredSet.has(resolved)) {
      featuredSet.add(resolved);
      featured.push(resolved);
    }
  }

  const icons = [];
  let withZhCount = 0;

  for (const name of Object.keys(rawIcons).sort()) {
    const body = normalizeBody(rawIcons[name].body);
    const aliasList = reverseAliases.get(name) || [];
    const zh = buildChineseKeywords(name, aliasList);
    if (zh) withZhCount++;
    const item = { n: name, b: body };
    if (zh) item.z = zh;
    if (aliasList.length > 0) item.a = aliasList;
    icons.push(item);
  }

  const catalog = {
    version: 1,
    source: "@iconify-json/lucide",
    width: raw.width || 24,
    height: raw.height || 24,
    count: icons.length,
    featured,
    aliases: aliasesOut,
    icons,
  };

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, JSON.stringify(catalog), "utf8");

  const bytes = Buffer.byteLength(JSON.stringify(catalog), "utf8");
  console.log(
    `Built Lucide catalog: ${icons.length} icons (${withZhCount} with CN keywords, ${featured.length} featured, ${Object.keys(aliasesOut).length} aliases), ${(bytes / 1024).toFixed(1)} KB -> ${outputPath}`
  );
}

main();
