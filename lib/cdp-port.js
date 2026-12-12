import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function parseValidPort(raw) {
  if (raw === undefined || raw === null) return null;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return null;
  const port = Number.parseInt(text, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return port;
}

export function getDevToolsActivePortPath(options = {}) {
  const platform = options.platform || process.platform;
  const env = options.env || process.env;
  const home = options.homeDir || homedir();

  if (platform === "win32") {
    const appData = env.APPDATA || join(home, "AppData", "Roaming");
    return join(appData, "Antigravity", "DevToolsActivePort");
  }
  if (platform === "darwin") {
    return join(home, "Library", "Application Support", "Antigravity", "DevToolsActivePort");
  }
  const xdgConfig = env.XDG_CONFIG_HOME || join(home, ".config");
  return join(xdgConfig, "Antigravity", "DevToolsActivePort");
}

export function readPortFromActivePortFile(filePath) {
  if (!filePath || !existsSync(filePath)) return null;
  try {
    const content = readFileSync(filePath, "utf8");
    const firstLine = content.split(/\r?\n/, 1)[0];
    return parseValidPort(firstLine);
  } catch {
    return null;
  }
}

export function discoverCdpPort(options = {}) {
  const env = options.env || process.env;
  const explicit =
    parseValidPort(env.AGY_RAIL_CDP_PORT) ?? parseValidPort(env.AGY_CDP_PORT);
  if (explicit !== null) return explicit;

  const portFile = options.portFilePath || getDevToolsActivePortPath(options);
  return readPortFromActivePortFile(portFile);
}
