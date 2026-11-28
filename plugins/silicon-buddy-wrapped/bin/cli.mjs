#!/usr/bin/env node
/**
 * Thin zero-dependency, zero-network launcher for the Codex plugin cache copy.
 * Resolves the authoritative local silicon-buddy-wrapped CLI strictly from trusted
 * install roots (never PATH or relative workspace paths) without duplicating src/.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SELF_REALPATH = safeRealpath(__filename);

function safeRealpath(target) {
  try {
    return fs.realpathSync(target);
  } catch {
    return path.resolve(target);
  }
}

function isWithinDir(parentDir, childPath) {
  const rel = path.relative(parentDir, childPath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/**
 * Verify that `candidate` is an absolute path to a real `silicon-buddy-wrapped`
 * package's authoritative bin/cli.mjs (not self, not symlink-escaped, valid package identity).
 */
export function isValidTargetCli(candidate) {
  if (!candidate || typeof candidate !== "string" || !path.isAbsolute(candidate)) return false;
  const resolved = path.resolve(candidate);
  if (!fs.existsSync(resolved)) return false;
  let st;
  try {
    st = fs.statSync(resolved);
  } catch {
    return false;
  }
  if (!st.isFile()) return false;

  const realCli = safeRealpath(resolved);
  if (realCli === SELF_REALPATH) return false;

  const pkgRoot = safeRealpath(path.dirname(path.dirname(realCli)));
  if (!isWithinDir(pkgRoot, realCli)) return false;

  const pkgJsonPath = path.join(pkgRoot, "package.json");
  if (!fs.existsSync(pkgJsonPath)) return false;
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
  } catch {
    return false;
  }
  if (pkg?.name !== "silicon-buddy-wrapped") return false;
  const declaredBin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.["silicon-buddy-wrapped"];
  if (typeof declaredBin !== "string" || !declaredBin.trim()) return false;
  const expectedBinReal = safeRealpath(path.resolve(pkgRoot, declaredBin));
  if (expectedBinReal !== realCli) return false;

  return fs.existsSync(path.join(pkgRoot, "src", "adapters", "index.mjs"));
}

function expandTrustedAbsolutePath(rawPath, home) {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim();
  if (!trimmed || /^https?:\/\/|^git@|^ssh:\/\//i.test(trimmed)) return null;
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.resolve(path.join(home, trimmed.slice(2)));
  }
  // Reject relative paths so a workspace config can never hijack execution
  if (!path.isAbsolute(trimmed)) return null;
  return path.resolve(trimmed);
}

function readCodexMarketplaceRoot(codexHome, home) {
  const configPath = path.join(codexHome, "config.toml");
  if (!fs.existsSync(configPath)) return null;
  try {
    const raw = fs.readFileSync(configPath, "utf8");
    const sectionRe = /\[marketplaces\.["']?silicon-buddy-wrapped["']?\]([\s\S]*?)(?=\n\[|$)/;
    const match = sectionRe.exec(raw);
    if (!match) return null;
    const sourceMatch = /^\s*source\s*=\s*["']([^"'\r\n]+)["']/m.exec(match[1]);
    if (!sourceMatch) return null;
    return expandTrustedAbsolutePath(sourceMatch[1], home);
  } catch {
    return null;
  }
}

export function resolveRealCli({
  env = process.env,
  home = os.homedir(),
  launcherDir = __dirname,
} = {}) {
  const resolvedHome = path.resolve(home);
  const codexHome =
    env.CODEX_HOME && path.isAbsolute(env.CODEX_HOME)
      ? path.resolve(env.CODEX_HOME)
      : path.join(resolvedHome, ".codex");
  const candidates = [];

  // 1. Explicit absolute override via environment variable
  const envCli = expandTrustedAbsolutePath(env.SILICON_BUDDY_WRAPPED_CLI, resolvedHome);
  if (envCli) {
    candidates.push(envCli);
  }

  // 2. Direct repo checkout (plugins/silicon-buddy-wrapped/bin/cli.mjs -> ../../../bin/cli.mjs)
  candidates.push(path.resolve(launcherDir, "..", "..", "..", "bin", "cli.mjs"));

  // 3. Codex Git marketplace clone under $CODEX_HOME/.tmp/marketplaces/
  candidates.push(path.join(codexHome, ".tmp", "marketplaces", "silicon-buddy-wrapped", "bin", "cli.mjs"));

  // 4. Codex local marketplace source (strictly absolute path in $CODEX_HOME/config.toml)
  const configuredRoot = readCodexMarketplaceRoot(codexHome, resolvedHome);
  if (configuredRoot) {
    candidates.push(path.join(configuredRoot, "bin", "cli.mjs"));
  }

  // 5. Known user-level skill installation directories under $HOME
  for (const rel of [
    ".codex/skills/silicon-buddy-wrapped/bin/cli.mjs",
    ".claude/skills/silicon-buddy-wrapped/bin/cli.mjs",
    ".dsh/skills/silicon-buddy-wrapped/bin/cli.mjs",
    ".gemini/antigravity/skills/silicon-buddy-wrapped/bin/cli.mjs",
    ".cursor/skills/silicon-buddy-wrapped/bin/cli.mjs",
  ]) {
    candidates.push(path.join(resolvedHome, rel));
  }

  for (const c of candidates) {
    if (isValidTargetCli(c)) return safeRealpath(c);
  }

  return null;
}

function main() {
  const realCli = resolveRealCli();
  if (!realCli) {
    process.stderr.write(
      [
        "silicon-buddy-wrapped CLI engine was not found in any trusted local install directory.",
        "Restore it with one of:",
        "  codex plugin marketplace upgrade silicon-buddy-wrapped",
        "  or clone into ~/.codex/skills/silicon-buddy-wrapped",
      ].join("\n") + "\n"
    );
    process.exit(1);
  }
  const result = spawnSync(process.execPath, [realCli, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: process.env,
  });
  if (result.error) {
    process.stderr.write(`Failed to launch silicon-buddy-wrapped CLI: ${result.error.message}\n`);
    process.exit(1);
  }
  process.exit(typeof result.status === "number" ? result.status : 1);
}

if (safeRealpath(process.argv[1] || "") === SELF_REALPATH) {
  main();
}
