import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { inspectInstallStatus, installPlugin, uninstallPlugin } from "../scripts/install.mjs";

test("installPlugin copies runtime files and uninstallPlugin removes them cleanly", () => {
  const root = mkdtempSync(join(tmpdir(), "agy-rail-inst-"));
  const destDir = join(root, "agy-better-rail");
  try {
    installPlugin({ destDir });
    const st = inspectInstallStatus({ destDir });
    assert.equal(st.installed, true);
    assert.equal(st.isSymbolicLink, false);
    assert.equal(st.hasManifest, true);
    assert.equal(st.hasSidecar, true);
    assert.equal(existsSync(join(destDir, "data", "lucide-catalog.json")), true);
    assert.equal(existsSync(join(destDir, "tests")), false);

    assert.equal(uninstallPlugin({ destDir }), true);
    assert.equal(inspectInstallStatus({ destDir }).installed, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
