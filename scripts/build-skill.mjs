#!/usr/bin/env node
/**
 * Packages a clean, self-contained MIT standard Agent Skill zip ready for
 * GitHub Releases & multi-harness installs (Antigravity, Codex, Claude Code, WorkBuddy, DSH, CodeArts).
 *
 * Guarantees:
 *   1. Hard-fails if any required Core input is missing.
 *   2. Rewrites repo-only gallery links inside staged README.md so the standalone ZIP has zero broken local paths.
 *   3. Runs an isolated smoke test (--dry-run, --demo --html with vm.Script validation, checkup --demo).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const STAGE = path.join(DIST, "silicon-buddy-wrapped");
const ZIP_PATH = path.join(DIST, "silicon-buddy-wrapped-skill.zip");

const INCLUDE = ["LICENSE", "SKILL.md", "README.md", "package.json", "assets", "bin", "src"];

function copyRecursive(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const name of fs.readdirSync(src)) {
      if (name === ".DS_Store" || name === ".local" || name === "node_modules") continue;
      copyRecursive(path.join(src, name), path.join(dst, name));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

fs.rmSync(STAGE, { recursive: true, force: true });
fs.rmSync(ZIP_PATH, { force: true });
fs.mkdirSync(STAGE, { recursive: true });

for (const item of INCLUDE) {
  const full = path.join(ROOT, item);
  if (!fs.existsSync(full)) {
    console.error(`❌ Required Skill input missing: ${item}`);
    process.exit(1);
  }
  copyRecursive(full, path.join(STAGE, item));
}

// Rewrite repo-only gallery links inside staged README.md so the lean standalone Skill ZIP has zero broken local paths
const stageReadmePath = path.join(STAGE, "README.md");
const stageReadme = fs
  .readFileSync(stageReadmePath, "utf8")
  .replace(/\.\/docs\/media\//g, "https://raw.githubusercontent.com/lonelymoon87/silicon-buddy-wrapped/main/docs/media/")
  .replace(/\.\/README\.zh\.md/g, "https://github.com/lonelymoon87/silicon-buddy-wrapped/blob/main/README.zh.md");
fs.writeFileSync(stageReadmePath, stageReadme, "utf8");

// Keep standalone Skill ZIP package.json free of repo-only build/test scripts
const stagePkgPath = path.join(STAGE, "package.json");
const stagePkg = JSON.parse(fs.readFileSync(stagePkgPath, "utf8"));
if (stagePkg.scripts) {
  delete stagePkg.scripts["build:skill"];
  delete stagePkg.scripts["build:pages"];
  delete stagePkg.scripts["sync:manifests"];
  delete stagePkg.scripts["check:plugins"];
  delete stagePkg.scripts["release:prep"];
  delete stagePkg.scripts["test"];
}
fs.writeFileSync(stagePkgPath, JSON.stringify(stagePkg, null, 2) + "\n", "utf8");

// Isolated smoke test inside staged Skill directory
const smokeTmp = fs.mkdtempSync(path.join(os.tmpdir(), "sbw-skill-smoke-"));
try {
  const fakeHome = path.join(smokeTmp, "home");
  fs.mkdirSync(fakeHome, { recursive: true });
  const cli = path.join(STAGE, "bin/cli.mjs");
  const env = { ...process.env, HOME: fakeHome };

  const dryOut = execFileSync(process.execPath, [cli, "--dry-run", "--home", fakeHome], { encoding: "utf8", env });
  if (!/Dry-Run/i.test(dryOut)) throw new Error("Unexpected --dry-run output:\n" + dryOut);

  const htmlOut = path.join(smokeTmp, "demo.html");
  execFileSync(process.execPath, [cli, "--demo", "--html", "--no-open", "--out", htmlOut, "--home", fakeHome], {
    encoding: "utf8",
    env,
  });
  const htmlRaw = fs.readFileSync(htmlOut, "utf8");
  const htmlSize = Buffer.byteLength(htmlRaw, "utf8");
  if (htmlSize < 50_000) throw new Error(`Demo HTML unexpectedly small: ${htmlSize} bytes`);
  for (const needle of [
    '[data-theme="acid"]',
    '[data-theme="risograph"]',
    '[data-theme="guofeng"]',
    "themes-art.js",
    "VID_AUDIO_BANK",
    "Acoustic Shuffle",
    "FOMO",
  ]) {
    if (!htmlRaw.includes(needle)) {
      throw new Error(`Standalone Skill demo HTML missing Core asset: ${needle}`);
    }
  }
  const scripts = [...htmlRaw.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  if (scripts.length !== 1) throw new Error(`Expected 1 inline <script>, found ${scripts.length}`);
  new vm.Script(scripts[0][1], { filename: "standalone-skill-demo.js" });

  const ckOut = execFileSync(process.execPath, [cli, "checkup", "--demo", "--home", fakeHome], { encoding: "utf8", env });
  if (!ckOut.includes("[01]") || !ckOut.includes("[04]")) {
    throw new Error("Unexpected checkup --demo output in standalone Skill bundle");
  }

  console.log(`✅ Smoke test passed: --dry-run OK, checkup --demo OK, demo HTML ${(htmlSize / 1024).toFixed(1)} KB (vm.Script valid)`);
} finally {
  fs.rmSync(smokeTmp, { recursive: true, force: true });
}

execFileSync("zip", ["-rq", ZIP_PATH, "silicon-buddy-wrapped"], { cwd: DIST });
const sizeKB = (fs.statSync(ZIP_PATH).size / 1024).toFixed(1);
console.log(`✅ 自包含 Skill 包已生成：${ZIP_PATH} (${sizeKB} KB)`);
console.log("   解压后直接放入以下任意目录即可跨端使用：");
console.log("   - Antigravity: ~/.gemini/antigravity/skills/");
console.log("   - Codex:       ~/.codex/skills/");
console.log("   - Claude Code: ~/.claude/skills/");
console.log("   - WorkBuddy:   ~/.workbuddy/skills/");
console.log("   - DSH:         ~/.dsh/skills/");
