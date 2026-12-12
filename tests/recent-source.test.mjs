import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  mergeRecentLists,
  normalizeConversationItem,
  RecentSource,
} from "../lib/recent-source.js";
import { formatRelativeTime } from "../client-src/recent.js";

test("normalizeConversationItem filters archived and child conversations", () => {
  assert.equal(
    normalizeConversationItem({
      id: "c1",
      annotations: { archived: true, title: "Old" },
    }),
    null
  );
  assert.equal(
    normalizeConversationItem({
      id: "c2",
      metadata: { parentConversationId: "root-1" },
      annotations: { title: "Subagent" },
    }),
    null
  );

  const item = normalizeConversationItem({
    id: "c3",
    metadata: { projectId: "p-123" },
    annotations: { title: "" },
    state: {
      summary: "Fallback summary title",
      runState: "RUN_STATE_RUNNING",
      updateTime: "2026-12-12T15:47:10.000Z",
    },
  });
  assert.equal(item.id, "c3");
  assert.equal(item.title, "Fallback summary title");
  assert.equal(item.projectId, "p-123");
  assert.equal(item.runState, "RUN_STATE_RUNNING");
});

test("mergeRecentLists deduplicates, picks fresher timestamp, and sorts descending", () => {
  const merged = mergeRecentLists(
    [
      {
        id: "a",
        title: "Alpha",
        projectId: "p1",
        updateTime: "2026-12-12T10:00:00.000Z",
      },
      {
        id: "b",
        title: "Beta",
        projectId: "p2",
        updateTime: "2026-12-12T12:00:00.000Z",
      },
    ],
    [
      {
        id: "a",
        title: "Untitled",
        projectId: "",
        updateTime: "2026-12-12T14:00:00.000Z",
      },
    ],
    10
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, "a");
  assert.equal(merged[0].title, "Alpha");
  assert.equal(merged[0].projectId, "p1");
  assert.equal(merged[1].id, "b");
});

test("RecentSource uses ConversationService when env present and falls back to local tracker", async () => {
  const dir = mkdtempSync(join(tmpdir(), "agy-rail-recent-"));
  try {
    const fakeFetch = async (url, init) => {
      assert.ok(url.endsWith("/product.v1.ConversationService/ListConversations"));
      assert.equal(init.headers["x-antigravity-csrf-token"], "csrf-secret");
      return {
        ok: true,
        async json() {
          return {
            conversations: [
              {
                id: "conv-1",
                metadata: { projectId: "proj-1" },
                annotations: { title: "First Chat" },
                state: { updateTime: "2026-12-12T15:00:00.000Z", runState: "RUN_STATE_IDLE" },
              },
            ],
          };
        },
      };
    };

    const src = new RecentSource({
      dataDir: dir,
      fetchImpl: fakeFetch,
      getEnv: () => ({
        ANTIGRAVITY_LS_ADDRESS: "127.0.0.1:5387",
        ANTIGRAVITY_CSRF_TOKEN: "csrf-secret",
      }),
    });

    const fromLs = await src.getRecent({ limit: 5, force: true });
    assert.equal(fromLs.source, "conversation-service");
    assert.equal(fromLs.items.length, 1);
    assert.equal(fromLs.items[0].id, "conv-1");

    // Fallback when LS env is absent
    const fallbackSrc = new RecentSource({
      dataDir: dir,
      getEnv: () => ({}),
    });
    fallbackSrc.touch({ id: "local-1", title: "Local Chat", projectId: "proj-2" });
    const fromLocal = await fallbackSrc.getRecent({ limit: 5, force: true });
    assert.equal(fromLocal.source, "local-tracker");
    assert.equal(fromLocal.items[0].id, "local-1");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("RecentSource DOM sync updates renamed titles while preserving fresher visit timestamps", async () => {
  const dir = mkdtempSync(join(tmpdir(), "agy-rail-sync-"));
  try {
    const src = new RecentSource({ dataDir: dir, getEnv: () => ({}) });
    src.touch({
      id: "conv-rename",
      title: "New Conversation",
      projectId: "p1",
      updateTime: "2026-12-12T16:00:00.000Z",
    });
    src.ingestClientSync({
      source: "dom",
      items: [
        {
          id: "conv-rename",
          title: "Refactored Auth Middleware",
          projectId: "p1",
          projectLabel: "AGY-Plugins",
        },
      ],
    });
    const res = await src.getRecent({ limit: 5 });
    assert.equal(res.items[0].title, "Refactored Auth Middleware");
    assert.equal(res.items[0].projectLabel, "AGY-Plugins");
    assert.equal(res.items[0].updateTime, "2026-12-12T16:00:00.000Z");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("formatRelativeTime formats CN and EN relative timestamps cleanly", () => {
  const now = Date.parse("2026-12-12T16:00:00.000Z");
  assert.equal(formatRelativeTime("2026-12-12T15:59:40.000Z", true, now), "刚刚");
  assert.equal(formatRelativeTime("2026-12-12T15:59:40.000Z", false, now), "now");
  assert.equal(formatRelativeTime("2026-12-12T15:45:00.000Z", true, now), "15m");
  assert.equal(formatRelativeTime("2026-12-12T13:00:00.000Z", true, now), "3h");
  assert.equal(formatRelativeTime("2026-12-10T16:00:00.000Z", true, now), "2d");
  assert.equal(formatRelativeTime("", true, now), "");
});
