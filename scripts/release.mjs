#!/usr/bin/env node
/**
 * Local release preparation helper for Silicon Buddy Wrapped.
 *
 * Usage:
 *   npm run release:prep -- <patch|minor|major|X.Y.Z> [--dry-run]
 *
 * Steps:
 *   1. Bump root package.json version (single source of truth).
 *   2. Run scripts/sync-manifests.mjs to sync plugin manifests, assets & frontend version strings.
 *   3. Run full test suite (`node --test test/*.test.mjs`).
 *   4. Run drift check (`scripts/sync-manifests.mjs --check`).
 *   5. Run Skill ZIP build & smoke test (`scripts/build-skill.mjs`).
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PKG_PATH = path.join(ROOT, "package.json");

const argv = process.argv.slice(2);
const DRY_RUN = argv.includes("--dry-run");
const targetArg = argv.find((a) => !a.startsWith("-"));

function parseSemver(raw) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(raw || "").trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

function computeNextVersion(current, spec) {
  const cur = parseSemver(current);
  if (!cur) throw new Error(`Invalid current package.json version: ${current}`);
  if (spec === "patch") return `${cur.major}.${cur.minor}.${cur.patch + 1}`;
  if (spec === "minor") return `${cur.major}.${cur.minor + 1}.0`;
  if (spec === "major") return `${cur.major + 1}.0.0`;
  const explicit = parseSemver(spec);
  if (!explicit) return null;
  return `${explicit.major}.${explicit.minor}.${explicit.patch}`;
}

if (!targetArg || argv.includes("-h") || argv.includes("--help")) {
  console.log("Usage: npm run release:prep -- <patch|minor|major|X.Y.Z> [--dry-run]");
  process.exit(targetArg ? 0 : 1);
}

const pkg = JSON.parse(fs.readFileSync(PKG_PATH, "utf8"));
const currentVersion = pkg.version;
const nextVersion = computeNextVersion(currentVersion, targetArg);

if (!nextVersion) {
  console.error(`❌ Invalid version target: "${targetArg}". Expected patch, minor, major, or X.Y.Z.`);
  process.exit(1);
}

console.log(`📦 Preparing release: v${currentVersion} -> v${nextVersion}${DRY_RUN ? " (dry-run)" : ""}`);

if (DRY_RUN) {
  process.exit(0);
}

if (nextVersion !== currentVersion) {
  pkg.version = nextVersion;
  fs.writeFileSync(PKG_PATH, JSON.stringify(pkg, null, 2) + "\n", "utf8");
  console.log(`✅ Updated package.json to v${nextVersion}`);
} else {
  console.log(`ℹ️  package.json is already at v${nextVersion}; re-running sync and verification checks.`);
}

function runNode(args, label) {
  console.log(`\n▶ ${label}`);
  execFileSync(process.execPath, args, { cwd: ROOT, stdio: "inherit" });
}

const testFiles = fs
  .readdirSync(path.join(ROOT, "test"))
  .filter((f) => f.endsWith(".test.mjs"))
  .sort()
  .map((f) => path.join("test", f));

runNode(["scripts/sync-manifests.mjs"], "Sync plugin manifests & frontend versions");
runNode(["--test", ...testFiles], "Run full unit & integrity test suite");
runNode(["scripts/sync-manifests.mjs", "--check"], "Verify zero manifest / web version drift");
runNode(["scripts/build-skill.mjs"], "Build standalone Skill ZIP & run smoke test");

console.log(`\n✅ Release v${nextVersion} is ready!`);
console.log("Next steps:");
console.log(`  1. Review CHANGELOG.md and git diff`);
console.log(`  2. git add -A && git commit -m "chore(release): v${nextVersion}"`);
console.log(`  3. git tag -a v${nextVersion} -m "Release v${nextVersion}"`);
console.log(`  4. git push origin main && git push origin v${nextVersion}`);
