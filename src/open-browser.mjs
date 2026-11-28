/**
 * Cross-platform browser launcher that forces local `.html` files to open in a real
 * web browser (never in a code editor / IDE such as VS Code, Cursor, Zed, or Antigravity).
 *
 * Pure local OS-launcher calls only; zero network activity and zero credential reads.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

export const DEFAULT_MAC_BROWSER_BUNDLE_ID = "com.apple.safari";
export const DEFAULT_OPEN_TIMEOUT_MS = 2500;

const VALID_BUNDLE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,127}$/;

const IDE_BUNDLE_SUBSTRINGS = [
  "vscode",
  "cursor",
  "com.todesktop.230313mzl4w4u92",
  "sublime",
  "xcode",
  "antigravity",
  "windsurf",
  "jetbrains",
  "intellij",
  "webstorm",
  "pycharm",
  "textedit",
  "textmate",
  "bbedit",
  "coteditor",
  "neovide",
  "macvim",
  "workbuddy",
  "codebuddy",
  "codearts",
  "qoder",
  "notepad++",
];

const IDE_BOUNDED_WORD_RE = /(?:^|[.\-_\\/ ])(?:zed|trae|kiro|vim|emacs|atom|nova|code)(?:$|[.\-_\\/ ])/;

export function isIdeBundleId(id) {
  const norm = String(id || "").trim().toLowerCase();
  if (!norm) return true;
  if (IDE_BUNDLE_SUBSTRINGS.some((tok) => norm.includes(tok))) return true;
  if (IDE_BOUNDED_WORD_RE.test(norm)) return true;
  return false;
}

export function resolveBrowserTarget(target) {
  const raw = String(target || "").trim();
  const isHttp = /^https?:\/\//i.test(raw);
  const isFileUrl = /^file:\/\//i.test(raw);
  const isHtmlFile = !isHttp && /\.html?$/i.test(raw);
  if (isHtmlFile && !isFileUrl) {
    return {
      raw,
      isHttp: false,
      isHtmlFile: true,
      url: pathToFileURL(path.resolve(raw)).href,
    };
  }
  return {
    raw,
    isHttp,
    isHtmlFile,
    url: raw,
  };
}

function pickLatestHandlerRole(matches) {
  let best = matches[0];
  for (const entry of matches.slice(1)) {
    const bestDate = Number(best.LSHandlerModificationDate);
    const entryDate = Number(entry.LSHandlerModificationDate);
    if (Number.isFinite(entryDate) && (!Number.isFinite(bestDate) || entryDate >= bestDate)) {
      best = entry;
    } else if (!Number.isFinite(entryDate) && !Number.isFinite(bestDate)) {
      best = entry;
    }
  }
  const role = String(best?.LSHandlerRoleAll || best?.LSHandlerRoleViewer || "").trim();
  if (!role || !VALID_BUNDLE_ID_RE.test(role)) return null;
  return role;
}

/**
 * Parse JSON output from `plutil -convert json -o - com.apple.launchservices.secure.plist`
 * and return the user's preferred HTTPS browser bundleId, rejecting IDE/editor bundle IDs
 * and falling back to `"com.apple.safari"`.
 */
export function parseLaunchServicesHttpsHandler(plistInput) {
  let parsed = plistInput;
  if (typeof plistInput === "string") {
    try {
      parsed = JSON.parse(plistInput);
    } catch {
      return DEFAULT_MAC_BROWSER_BUNDLE_ID;
    }
  }
  const handlers = Array.isArray(parsed?.LSHandlers) ? parsed.LSHandlers : [];
  const getByScheme = (scheme) =>
    handlers.filter(
      (h) =>
        h &&
        typeof h === "object" &&
        String(h.LSHandlerURLScheme || "").toLowerCase() === scheme &&
        String(h.LSHandlerRoleAll || h.LSHandlerRoleViewer || "").trim()
    );

  const httpsMatches = getByScheme("https");
  if (httpsMatches.length > 0) {
    const role = pickLatestHandlerRole(httpsMatches);
    return role && !isIdeBundleId(role) ? role : DEFAULT_MAC_BROWSER_BUNDLE_ID;
  }

  const httpMatches = getByScheme("http");
  if (httpMatches.length > 0) {
    const role = pickLatestHandlerRole(httpMatches);
    return role && !isIdeBundleId(role) ? role : DEFAULT_MAC_BROWSER_BUNDLE_ID;
  }

  return DEFAULT_MAC_BROWSER_BUNDLE_ID;
}

export function parseWinUserChoiceProgId(regStdout) {
  const m = /\bProgId\s+REG_\w+\s+([^\r\n]+)/i.exec(String(regStdout || ""));
  if (!m) return null;
  const progId = m[1].trim();
  if (!progId || isIdeBundleId(progId)) return null;
  return progId;
}

export function extractWinExeFromOpenCommand(regStdout) {
  const text = String(regStdout || "");
  const quoted = /"([^"\r\n]+\.exe)"/i.exec(text);
  if (quoted && !isIdeBundleId(quoted[1])) return quoted[1].trim();
  const bare = /([A-Za-z]:\\[^\r\n"]+\.exe)/i.exec(text);
  if (bare && !isIdeBundleId(bare[1])) return bare[1].trim();
  return null;
}

function defaultExecRunner(cmd, args, { timeoutMs = DEFAULT_OPEN_TIMEOUT_MS, env } = {}) {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { timeout: timeoutMs, windowsHide: true, ...(env ? { env } : {}) },
      (err, stdout, stderr) => {
        if (err) {
          resolve({
            ok: false,
            stdout: String(stdout || ""),
            stderr: String(stderr || ""),
            error: err.message || String(err),
          });
        } else {
          resolve({
            ok: true,
            stdout: String(stdout || ""),
            stderr: String(stderr || ""),
          });
        }
      }
    );
  });
}

function defaultSpawnDetachedRunner(cmd, args, { timeoutMs = DEFAULT_OPEN_TIMEOUT_MS, graceMs = 500, env } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(graceTimer);
      resolve(res);
    };

    let child;
    try {
      child = spawn(cmd, args, {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        ...(env ? { env } : {}),
      });
    } catch (err) {
      finish({ ok: false, error: err?.message || String(err) });
      return;
    }

    child.once("error", (err) => {
      finish({ ok: false, error: err?.message || String(err) });
    });

    child.once("exit", (code, signal) => {
      if (code === 0) {
        finish({ ok: true });
      } else {
        finish({ ok: false, error: `Exited with ${code ?? signal}` });
      }
    });

    const waitMs = Math.min(graceMs, Math.max(100, timeoutMs));
    const graceTimer = setTimeout(() => {
      try {
        child.unref();
      } catch {
        // ignore unref errors
      }
      finish({ ok: true });
    }, waitMs);
  });
}

async function detectMacDefaultBrowserBundleId({ homeDir, timeoutMs, execRunner }) {
  const plistPath = path.join(
    homeDir,
    "Library",
    "Preferences",
    "com.apple.LaunchServices",
    "com.apple.launchservices.secure.plist"
  );
  const res = await execRunner("plutil", ["-convert", "json", "-o", "-", plistPath], {
    timeoutMs: Math.min(timeoutMs, 1500),
  });
  if (!res.ok || !res.stdout) return DEFAULT_MAC_BROWSER_BUNDLE_ID;
  return parseLaunchServicesHttpsHandler(res.stdout);
}

async function detectWindowsBrowserExe({ env, timeoutMs, execRunner, existsSync }) {
  const userChoice = await execRunner(
    "reg",
    ["query", "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice", "/v", "ProgId"],
    { timeoutMs: Math.min(timeoutMs, 1500), env }
  );
  const progId = userChoice.ok ? parseWinUserChoiceProgId(userChoice.stdout) : null;
  if (progId && /^[a-zA-Z0-9._-]+$/.test(progId)) {
    const cmdRes = await execRunner(
      "reg",
      ["query", `HKCR\\${progId}\\shell\\open\\command`, "/ve"],
      { timeoutMs: Math.min(timeoutMs, 1500), env }
    );
    const exe = cmdRes.ok ? extractWinExeFromOpenCommand(cmdRes.stdout) : null;
    if (exe && existsSync(exe)) return exe;
  }

  const pf = env.ProgramFiles || "C:\\Program Files";
  const pf86 = env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const localAppData = env.LOCALAPPDATA || "";
  const commonPaths = [
    path.win32.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
    path.win32.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
    localAppData ? path.win32.join(localAppData, "Google", "Chrome", "Application", "chrome.exe") : "",
    path.win32.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
    path.win32.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
    path.win32.join(pf, "Mozilla Firefox", "firefox.exe"),
    path.win32.join(pf86, "Mozilla Firefox", "firefox.exe"),
    path.win32.join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
  ].filter(Boolean);

  for (const candidate of commonPaths) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export async function openBrowser(target, options = {}) {
  const {
    platform = process.platform,
    homeDir = os.homedir(),
    env = process.env,
    timeoutMs = DEFAULT_OPEN_TIMEOUT_MS,
    execRunner = defaultExecRunner,
    spawnRunner = defaultSpawnDetachedRunner,
    existsSync = fs.existsSync,
  } = options;

  const resolved = resolveBrowserTarget(target);
  if (!resolved.url) {
    return { opened: false, method: `${platform}:empty-target`, error: "Empty browser target" };
  }

  if (platform === "darwin") {
    if (!resolved.isHtmlFile) {
      const res = await execRunner("open", [resolved.url], { timeoutMs, env });
      return res.ok
        ? { opened: true, method: "darwin:open" }
        : { opened: false, method: "darwin:open", error: res.error || "open failed" };
    }

    const bundleId = await detectMacDefaultBrowserBundleId({ homeDir, timeoutMs, execRunner });
    const attempts = [
      { method: `darwin:open-b:${bundleId}`, args: ["-b", bundleId, resolved.url] },
      { method: "darwin:open-a:Google Chrome", args: ["-a", "Google Chrome", resolved.url] },
      { method: "darwin:open-a:Safari", args: ["-a", "Safari", resolved.url] },
      { method: "darwin:open", args: [resolved.url] },
    ];

    let lastError = "Failed to open browser on macOS";
    for (const attempt of attempts) {
      const res = await execRunner("open", attempt.args, { timeoutMs, env });
      if (res.ok) return { opened: true, method: attempt.method };
      if (res.error) lastError = res.error;
    }
    return { opened: false, method: "darwin:failed", error: lastError };
  }

  if (platform === "win32") {
    if (resolved.isHtmlFile) {
      const exe = await detectWindowsBrowserExe({ env, timeoutMs, execRunner, existsSync });
      if (exe) {
        const res = await spawnRunner(exe, [resolved.url], { timeoutMs, env });
        if (res.ok) {
          return { opened: true, method: `win32:browser:${path.win32.basename(exe)}` };
        }
      }
    }
    const res = await execRunner("cmd", ["/c", "start", "", resolved.url], { timeoutMs, env });
    return res.ok
      ? { opened: true, method: "win32:cmd-start" }
      : { opened: false, method: "win32:cmd-start", error: res.error || "cmd start failed" };
  }

  // Linux / other POSIX
  if (!env?.DISPLAY && !env?.WAYLAND_DISPLAY && !env?.WSL_DISTRO_NAME) {
    return {
      opened: false,
      method: "linux:no-display",
      error: "No desktop display session detected (DISPLAY/WAYLAND_DISPLAY unset)",
    };
  }

  const linuxCandidates = resolved.isHtmlFile
    ? [
        { cmd: "x-www-browser", method: "linux:x-www-browser" },
        { cmd: "xdg-open", method: "linux:xdg-open" },
      ]
    : [
        { cmd: "xdg-open", method: "linux:xdg-open" },
        { cmd: "x-www-browser", method: "linux:x-www-browser" },
      ];

  let lastError = "Failed to open browser on Linux";
  for (const candidate of linuxCandidates) {
    const res = await spawnRunner(candidate.cmd, [resolved.url], { timeoutMs, env });
    if (res.ok) return { opened: true, method: candidate.method };
    if (res.error) lastError = res.error;
  }
  return { opened: false, method: "linux:failed", error: lastError };
}
