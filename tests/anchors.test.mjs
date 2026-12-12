import assert from "node:assert/strict";
import test from "node:test";
import {
  extractConversationIdFromUrl,
  extractProjectIdFromHref,
  isExcludedSectionId,
  lookupProjectEntry,
  resolveProjectId,
} from "../client-src/anchors.js";

test("extractProjectIdFromHref decodes project query parameter", () => {
  assert.equal(
    extractProjectIdFromHref("/?project=11111111-2222-3333-4444-555555555555"),
    "11111111-2222-3333-4444-555555555555"
  );
  assert.equal(
    extractProjectIdFromHref("/c/abc?foo=1&project=My%20Project#hash"),
    "My Project"
  );
  assert.equal(extractProjectIdFromHref("/c/abc"), null);
  assert.equal(extractProjectIdFromHref(""), null);
});

test("extractConversationIdFromUrl extracts UUID from /c/ path", () => {
  assert.equal(
    extractConversationIdFromUrl("/c/85d4b380-09ba-4c38-84c7-2770821c60ab"),
    "85d4b380-09ba-4c38-84c7-2770821c60ab"
  );
  assert.equal(extractConversationIdFromUrl("/settings"), null);
});

test("isExcludedSectionId filters non-project sidebar section IDs", () => {
  for (const id of [
    "",
    "all",
    "pinned",
    "standalone",
    "main-section-header",
    "outside-of-project",
    "convgroup:123",
    "location-local",
  ]) {
    assert.equal(isExcludedSectionId(id), true, `expected excluded: ${id}`);
  }
  assert.equal(isExcludedSectionId("11111111-2222-3333-4444-555555555555"), false);
});

test("resolveProjectId applies 3-tier fallback (href -> dropId -> label)", () => {
  assert.equal(
    resolveProjectId({
      href: "/?project=uuid-from-href",
      dropId: "uuid-from-drop",
      label: "AGY-Plugins",
    }),
    "id:uuid-from-href"
  );

  assert.equal(
    resolveProjectId({
      href: "",
      dropId: "uuid-from-drop",
      label: "AGY-Plugins",
    }),
    "id:uuid-from-drop"
  );

  assert.equal(
    resolveProjectId({
      href: "",
      dropId: "main-section-header",
      label: "AGY-Plugins",
    }),
    "label:AGY-Plugins"
  );

  assert.equal(resolveProjectId({ href: "", dropId: "standalone", label: "" }), null);
});

test("lookupProjectEntry matches id, rawProjectId, then label", () => {
  const projects = {
    "id:proj-1": { icon: "rocket", color: "#3b82f6" },
    "label:Legacy": { icon: "flame" },
  };
  assert.deepEqual(lookupProjectEntry(projects, { id: "id:proj-1", label: "Legacy" }), {
    icon: "rocket",
    color: "#3b82f6",
  });
  assert.deepEqual(lookupProjectEntry(projects, { rawProjectId: "proj-1" }), {
    icon: "rocket",
    color: "#3b82f6",
  });
  assert.deepEqual(lookupProjectEntry(projects, { rawProjectId: "unknown", label: "Legacy" }), {
    icon: "flame",
  });
  assert.equal(lookupProjectEntry(projects, { rawProjectId: "unknown", label: "Nope" }), null);
});
