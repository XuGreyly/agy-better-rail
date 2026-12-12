import assert from "node:assert/strict";
import test from "node:test";
import { LucideCatalog } from "../lib/lucide.js";

test("LucideCatalog loads full offline Lucide set without hardcoded stroke-width=2", () => {
  const catalog = new LucideCatalog();
  assert.ok(catalog.count() > 1500, `expected >1500 Lucide icons, got ${catalog.count()}`);

  const rocket = catalog.getIcon("rocket");
  assert.ok(rocket);
  assert.equal(rocket.n, "rocket");
  assert.ok(!rocket.b.includes('stroke-width="2"'), "stroke-width=2 should be stripped for CSS variable control");
  assert.ok(!/<script|on[a-z]+=/i.test(rocket.b));

  // Verify official Lucide alias resolution (e.g. home -> house)
  const home = catalog.getIcon("home");
  assert.ok(home);
  assert.equal(home.n, "house");
});

test("LucideCatalog supports Chinese, English, alias, and multi-keyword search", () => {
  const catalog = new LucideCatalog();

  const cnRocket = catalog.search("火箭", { limit: 10 });
  assert.ok(cnRocket.total >= 1);
  assert.equal(cnRocket.items[0].n, "rocket");

  const cnDb = catalog.search("数据库", { limit: 20 });
  assert.ok(cnDb.items.some((i) => i.n === "database"));

  const cnMulti = catalog.search("文件夹 代码", { limit: 20 });
  assert.ok(cnMulti.items.some((i) => i.n === "folder-code"));

  const mixed = catalog.search("文件夹 git", { limit: 20 });
  assert.ok(mixed.items.some((i) => i.n.startsWith("folder-git")));

  const enExact = catalog.search("terminal", { limit: 10 });
  assert.equal(enExact.items[0].n, "terminal");

  const empty = catalog.search("", { limit: 12, offset: 0 });
  assert.equal(empty.total, catalog.count());
  assert.equal(empty.items.length, 12);
  assert.equal(empty.items[0].n, "folder");
});
