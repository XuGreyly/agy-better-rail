import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { buildClientBundle, isEligiblePageTarget } from "../lib/cdp-injector.js";
import { applyGlobalCssVars } from "../client-src/icons.js";
import { buildStylesheet } from "../client-src/styles.js";

test("buildClientBundle compiles as valid JavaScript with no ESM leftovers", async () => {
  const bundle = await buildClientBundle({
    apiBase: "http://127.0.0.1:47896",
    token: "abc123",
  });

  assert.ok(bundle.includes("window.__AGY_RAIL__"));
  assert.ok(!/^\s*import\s+.*from\s+["']\./m.test(bundle), "no relative imports left in bundle");
  assert.ok(!/^\s*export\s+(?:const|let|var|function|async\s+function|class)\b/m.test(bundle), "no exports left in bundle");

  // Validate syntax via V8 parser (does not execute)
  new vm.Script(bundle, { filename: "agy-better-rail.bundle.js" });
});

test("applyGlobalCssVars and stylesheet apply recent icon saturation (including 0) and brightness", () => {
  const vars = new Map();
  const fakeDoc = {
    documentElement: {
      style: {
        setProperty: (k, v) => vars.set(k, v),
      },
    },
  };

  applyGlobalCssVars(
    {
      projectIcon: { size: 16, strokeWidth: 2.25 },
      recent: {
        iconSize: 12,
        iconStrokeWidth: 2.5,
        iconOpacity: 0.7,
        iconSaturation: 0,
        iconBrightness: 1.25,
      },
    },
    fakeDoc
  );

  assert.equal(vars.get("--agy-rail-recent-icon-opacity"), "0.7");
  assert.equal(vars.get("--agy-rail-recent-icon-saturation"), "0");
  assert.equal(vars.get("--agy-rail-recent-icon-brightness"), "1.25");
  assert.equal(vars.get("--agy-rail-recent-icon-size"), "12px");
  assert.equal(vars.get("--agy-rail-recent-icon-stroke"), "2.5");

  const css = buildStylesheet();
  assert.ok(css.includes("--agy-rail-recent-icon-saturation"));
  assert.ok(css.includes("--agy-rail-recent-icon-brightness"));
  assert.ok(
    css.includes("saturate(var(--agy-rail-recent-icon-saturation))") &&
      css.includes("brightness(var(--agy-rail-recent-icon-brightness))")
  );
});

test("isEligiblePageTarget excludes internal/non-app page URLs", () => {
  const base = { type: "page", webSocketDebuggerUrl: "ws://127.0.0.1:1234/devtools/page/1" };
  assert.equal(
    isEligiblePageTarget({ ...base, url: "https://127.0.0.1:50000/c/abc?project=xyz" }),
    true
  );
  assert.equal(isEligiblePageTarget({ ...base, url: "devtools://devtools/bundled/app.html" }), false);
  assert.equal(isEligiblePageTarget({ ...base, url: "data:text/html,<h1>loading</h1>" }), false);
  assert.equal(isEligiblePageTarget({ ...base, url: "about:blank" }), false);
  assert.equal(isEligiblePageTarget({ ...base, url: "plugin://sample/panel.html" }), false);
  assert.equal(isEligiblePageTarget({ ...base, type: "service_worker", url: "https://127.0.0.1/" }), false);
});

import { pollAndInject } from "../lib/cdp-injector.js";

test("pollAndInject re-verifies when target URL changes or reverify interval elapses", async () => {
  const targetStates = new Map();
  let currentUrl = "https://127.0.0.1:50000/c/conv-1?project=p1";
  let injectCalls = 0;

  const fakeFetch = async () => ({
    ok: true,
    async json() {
      return [
        {
          id: "tab-1",
          type: "page",
          url: currentUrl,
          webSocketDebuggerUrl: "ws://127.0.0.1:50000/devtools/page/tab-1",
        },
      ];
    },
  });

  const fakeInject = async () => {
    injectCalls++;
    return injectCalls !== 2; // simulate already-injected on 2nd check, re-injected after navigation
  };

  // Initial injection at t=1000
  const r1 = await pollAndInject({
    cdpPort: 50000,
    bundle: "/*test*/",
    bundleVersion: "v1",
    targetStates,
    nowMs: 1000,
    reverifyIntervalMs: 5000,
    fetchImpl: fakeFetch,
    injectImpl: fakeInject,
  });
  assert.equal(r1.injected, 1);
  assert.equal(injectCalls, 1);

  // Same URL within interval -> skips WS completely
  const r2 = await pollAndInject({
    cdpPort: 50000,
    bundle: "/*test*/",
    bundleVersion: "v1",
    targetStates,
    nowMs: 2500,
    reverifyIntervalMs: 5000,
    fetchImpl: fakeFetch,
    injectImpl: fakeInject,
  });
  assert.equal(r2.verified, 0);
  assert.equal(injectCalls, 1);

  // Same URL after interval -> re-verifies (catches Ctrl+R reload on same URL)
  const r3 = await pollAndInject({
    cdpPort: 50000,
    bundle: "/*test*/",
    bundleVersion: "v1",
    targetStates,
    nowMs: 7000,
    reverifyIntervalMs: 5000,
    fetchImpl: fakeFetch,
    injectImpl: fakeInject,
  });
  assert.equal(r3.verified, 1);
  assert.equal(r3.injected, 0);
  assert.equal(injectCalls, 2);

  // URL changed (user navigated to another conversation) -> immediately re-verifies & injects
  currentUrl = "https://127.0.0.1:50000/c/conv-2?project=p2";
  const r4 = await pollAndInject({
    cdpPort: 50000,
    bundle: "/*test*/",
    bundleVersion: "v1",
    targetStates,
    nowMs: 7500,
    reverifyIntervalMs: 5000,
    fetchImpl: fakeFetch,
    injectImpl: fakeInject,
  });
  assert.equal(r4.verified, 1);
  assert.equal(r4.injected, 1);
  assert.equal(injectCalls, 3);
});
