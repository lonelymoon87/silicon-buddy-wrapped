/**
 * Lightweight Node.js runtime version check (>= 18.18.0 required; 22 LTS recommended).
 */

export const MIN_NODE_MAJOR = 18;
export const MIN_NODE_MINOR = 18;

export function parseNodeVersion(versionStr = process.versions?.node) {
  if (typeof versionStr !== "string") return null;
  const trimmed = versionStr.trim().replace(/^v/i, "");
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?(?:[-+].*)?$/.exec(trimmed);
  if (!m) return null;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = m[3] !== undefined ? Number(m[3]) : 0;
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) return null;
  return { major, minor, patch, raw: trimmed };
}

export function isNodeVersionSupported(versionOrParsed = process.versions?.node) {
  const parsed =
    versionOrParsed && typeof versionOrParsed === "object"
      ? versionOrParsed
      : parseNodeVersion(versionOrParsed);
  if (!parsed) return false;
  if (parsed.major !== MIN_NODE_MAJOR) return parsed.major > MIN_NODE_MAJOR;
  return parsed.minor >= MIN_NODE_MINOR;
}

export function formatNodeVersionError(versionStr = process.versions?.node) {
  const current = String(versionStr || "unknown").trim().replace(/^v/i, "") || "unknown";
  return [
    `❌ 当前 Node.js 版本过低（检测到 v${current}）：本工具需要 Node.js >= 18.18（推荐 Node 22 LTS，可原生直读 SQLite）。`,
    `   Unsupported Node.js version (v${current}). Requires Node.js >= 18.18 (Node 22 LTS recommended).`,
    "",
    "   安装 / 升级方式 (Install / Upgrade):",
    "   • macOS   : brew install node",
    "   • Windows : winget install OpenJS.NodeJS.LTS",
    "   • 官网下载 / Official installer: https://nodejs.org",
    "",
  ].join("\n");
}

export function checkNodeVersion(arg = {}) {
  const opts = typeof arg === "string" ? { version: arg } : arg && typeof arg === "object" ? arg : {};
  const version = opts.version !== undefined ? opts.version : process.versions?.node;
  const logError = opts.logError !== undefined ? opts.logError : console.error;
  const parsed = parseNodeVersion(version);
  if (isNodeVersionSupported(parsed)) {
    return { ok: true, parsed, message: null };
  }
  const displayVersion = parsed ? `${parsed.major}.${parsed.minor}.${parsed.patch}` : String(version || "unknown");
  const message = formatNodeVersionError(displayVersion);
  if (typeof logError === "function") logError(message);
  return { ok: false, parsed, message };
}
