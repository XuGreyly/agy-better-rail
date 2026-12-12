import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { discoverCdpPort, parseValidPort } from "../lib/cdp-port.js";

test("parseValidPort accepts 1..65535 and rejects invalid values", () => {
  assert.equal(parseValidPort("59152"), 59152);
  assert.equal(parseValidPort(1), 1);
  assert.equal(parseValidPort(65535), 65535);
  assert.equal(parseValidPort("0"), null);
  assert.equal(parseValidPort("70000"), null);
  assert.equal(parseValidPort("abc"), null);
  assert.equal(parseValidPort(""), null);
});

test("discoverCdpPort prefers env over DevToolsActivePort file", () => {
  const dir = mkdtempSync(join(tmpdir(), "agy-rail-cdp-"));
  try {
    const portFile = join(dir, "DevToolsActivePort");
    writeFileSync(portFile, "51234\n/devtools/browser/abc\n", "utf8");

    assert.equal(
      discoverCdpPort({ env: { AGY_RAIL_CDP_PORT: "60001", AGY_CDP_PORT: "60002" }, portFilePath: portFile }),
      60001
    );
    assert.equal(
      discoverCdpPort({ env: { AGY_CDP_PORT: "60002" }, portFilePath: portFile }),
      60002
    );
    assert.equal(discoverCdpPort({ env: {}, portFilePath: portFile }), 51234);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("discoverCdpPort returns null when file is missing (never falls back to 9222)", () => {
  const missing = join(tmpdir(), `nonexistent-${Date.now()}`, "DevToolsActivePort");
  assert.equal(discoverCdpPort({ env: {}, portFilePath: missing }), null);
});
