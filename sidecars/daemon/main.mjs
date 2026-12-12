import { randomBytes } from "node:crypto";
import { buildClientBundleWithMeta, pollAndInject } from "../../lib/cdp-injector.js";
import { discoverCdpPort } from "../../lib/cdp-port.js";
import { LucideCatalog } from "../../lib/lucide.js";
import { createServer, DEFAULT_PORT } from "../../lib/server.js";
import { DEFAULT_DATA_DIR } from "../../lib/store.js";

const port = Number(process.env.AGY_RAIL_PORT || DEFAULT_PORT);
const dataDir = process.env.AGY_RAIL_DATA_DIR || DEFAULT_DATA_DIR;
const apiBase = `http://127.0.0.1:${port}`;
const token = randomBytes(24).toString("hex");
const catalog = new LucideCatalog();

const server = createServer({ dataDir, token, catalog });

server.on("error", (err) => {
  const reason =
    err?.code === "EADDRINUSE" ? `port ${port} is already in use` : err?.message || String(err);
  console.error(`[agy-better-rail] Failed to bind 127.0.0.1:${port}: ${reason}`);
  process.exit(1);
});

const targetStates = new Map();
let cachedBundle = null;
let cachedVersion = null;
let lastCdpPort = null;
let lastStatusKey = "";
let pollTimer = null;
let polling = false;
let pollCount = 0;
let shuttingDown = false;

function nextPollDelayMs() {
  if (pollCount < 6) return 1000;
  return 1500;
}

function logStatusOnce(key, message, isError = false) {
  if (lastStatusKey === key) return;
  lastStatusKey = key;
  if (isError) console.error(message);
  else console.log(message);
}

function scheduleNextPoll() {
  if (shuttingDown) return;
  pollTimer = setTimeout(runPollCycle, nextPollDelayMs());
  if (typeof pollTimer.unref === "function") pollTimer.unref();
}

async function runPollCycle() {
  if (polling || shuttingDown) return;
  polling = true;
  pollCount++;
  try {
    const cdpPort = discoverCdpPort();
    if (!cdpPort) {
      targetStates.clear();
      lastCdpPort = null;
      logStatusOnce(
        "no-port",
        "[agy-better-rail] CDP port not found; launch Antigravity with --remote-debugging-port=0 (retrying)"
      );
      return;
    }

    if (lastCdpPort !== cdpPort) {
      targetStates.clear();
      lastCdpPort = cdpPort;
    }

    if (!cachedBundle) {
      const built = await buildClientBundleWithMeta({ apiBase, token, catalog });
      cachedBundle = built.code;
      cachedVersion = built.version;
    }

    const result = await pollAndInject({
      cdpPort,
      apiBase,
      token,
      targetStates,
      bundle: cachedBundle,
      bundleVersion: cachedVersion,
    });

    if (result.injected > 0) {
      lastStatusKey = `ok:${cdpPort}`;
      console.log(
        `[agy-better-rail] CDP injected into ${result.injected} page(s) on port ${cdpPort}`
      );
    } else if (lastStatusKey !== `ok:${cdpPort}`) {
      logStatusOnce(
        `ok:${cdpPort}`,
        `[agy-better-rail] CDP connected on port ${cdpPort} (${result.total} page(s))`
      );
    }
  } catch (err) {
    const msg = err?.message || String(err);
    logStatusOnce(`err:${msg}`, `[agy-better-rail] CDP poll error: ${msg}`, true);
  } finally {
    polling = false;
    scheduleNextPoll();
  }
}

server.listen(port, "127.0.0.1", () => {
  console.log(
    `[agy-better-rail] Sidecar listening on ${apiBase} (${catalog.count()} Lucide icons)`
  );
  runPollCycle();
});

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[agy-better-rail] Shutting down (${signal})`);
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
