import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createServer } from "../lib/server.js";

async function startTestServer(options = {}) {
  const dir = mkdtempSync(join(tmpdir(), "agy-rail-srv-"));
  const token = options.token || "test-token-1234567890abcdef";
  const server = createServer({
    dataDir: dir,
    token,
    getEnv: () => ({}),
    ...options,
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    token,
    dir,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test("server enforces token auth, strict CORS, config persistence, CN icon search, and recent APIs", async () => {
  const srv = await startTestServer();
  try {
    // 1. Public /health
    const h = await fetch(`${srv.baseUrl}/health`, {
      headers: { Origin: "https://127.0.0.1:12345" },
    });
    assert.equal(h.status, 200);
    assert.equal(h.headers.get("access-control-allow-origin"), "https://127.0.0.1:12345");
    assert.equal((await h.json()).ok, true);

    // 2. Unauthorized without token or with bad token
    const unauth = await fetch(`${srv.baseUrl}/state`);
    assert.equal(unauth.status, 401);
    assert.equal(unauth.headers.get("access-control-allow-origin"), null);

    const badToken = await fetch(`${srv.baseUrl}/state`, {
      headers: { "X-AGY-Rail-Token": "wrong-token" },
    });
    assert.equal(badToken.status, 401);

    const authHeaders = {
      "X-AGY-Rail-Token": srv.token,
      "Content-Type": "application/json",
      Origin: "https://127.0.0.1:12345",
    };

    // 3. Initial /state
    const st1 = await fetch(`${srv.baseUrl}/state`, { headers: authHeaders });
    assert.equal(st1.status, 200);
    const st1Body = await st1.json();
    assert.ok(st1Body.totalIcons > 1500);
    assert.ok(st1Body.iconBodies.folder);

    // 4. PUT /config updates project icon, global size/stroke, and recent icon settings
    const putRes = await fetch(`${srv.baseUrl}/config`, {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({
        projectPatch: { key: "id:proj-1", icon: "rocket", color: "#3b82f6" },
        projectIcon: { size: 18, strokeWidth: 2 },
        recent: {
          limit: 6,
          showIcon: true,
          iconOpacity: 0.65,
          iconSaturation: 0.45,
          iconBrightness: 1.2,
          iconSize: 15,
          iconStrokeWidth: 1.5,
        },
      }),
    });
    assert.equal(putRes.status, 200);
    const putBody = await putRes.json();
    assert.deepEqual(putBody.config.projects["id:proj-1"], {
      icon: "rocket",
      color: "#3b82f6",
    });
    assert.equal(putBody.config.projectIcon.size, 18);
    assert.equal(putBody.config.projectIcon.strokeWidth, 2);
    assert.equal(putBody.config.recent.iconOpacity, 0.65);
    assert.equal(putBody.config.recent.iconSaturation, 0.45);
    assert.equal(putBody.config.recent.iconBrightness, 1.2);
    assert.equal(putBody.config.recent.iconSize, 15);
    assert.equal(putBody.config.recent.iconStrokeWidth, 1.5);
    assert.ok(putBody.iconBodies.rocket);

    // 5. Conditional 304 on matching mtime
    const notMod = await fetch(`${srv.baseUrl}/state?since=${putBody.mtime}`, {
      headers: authHeaders,
    });
    assert.equal(notMod.status, 304);

    // 6. Bilingual Lucide search
    const searchRes = await fetch(
      `${srv.baseUrl}/icons/search?q=${encodeURIComponent("火箭")}&limit=10`,
      { headers: authHeaders }
    );
    assert.equal(searchRes.status, 200);
    const searchBody = await searchRes.json();
    assert.equal(searchBody.items[0].n, "rocket");

    // 7. Recent touch + fetch
    const touchRes = await fetch(`${srv.baseUrl}/recent/touch`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        id: "conv-abc",
        title: "Build AGY Better Rail",
        projectId: "proj-1",
      }),
    });
    assert.equal(touchRes.status, 200);

    const recRes = await fetch(`${srv.baseUrl}/recent?limit=5`, { headers: authHeaders });
    assert.equal(recRes.status, 200);
    const recBody = await recRes.json();
    assert.equal(recBody.items.length, 1);
    assert.equal(recBody.items[0].id, "conv-abc");

    // 8. Malformed JSON returns 400
    const badJson = await fetch(`${srv.baseUrl}/config`, {
      method: "PUT",
      headers: authHeaders,
      body: "{bad",
    });
    assert.equal(badJson.status, 400);
  } finally {
    await srv.close();
  }
});
