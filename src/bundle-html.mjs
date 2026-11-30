import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDefaultNarrative } from "./aggregate.mjs";
import { buildCheckupPreview } from "./checkup-preview.mjs";
import { buildNarrativeBank, computeNarrativeInsights, lintAndNormalizeNarrative } from "./narrative-engine.mjs";
import { computeSbti, SBTI_VERSION } from "./sbti.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.join(__dirname, "web");

/**
 * Strip local ES module import/export syntax so all web modules can be
 * concatenated into ONE classic IIFE <script> inside a single portable HTML file.
 * Works cleanly under `file://` in Chrome/Safari with ZERO CORS errors.
 */
export function stripEsmModuleSyntax(source) {
  return source
    // Multi-line or single-line relative imports (./ or ../ or ../../):
    .replace(/^\s*import\s+[\s\S]*?from\s+["'](?:\.\.?\/)+[^"']+["']\s*;?\s*$/gm, "")
    // Side-effect relative imports: import "./..."; or import "../...";
    .replace(/^\s*import\s+["'](?:\.\.?\/)+[^"']+["']\s*;?\s*$/gm, "")
    // Named re-exports: export { ... };
    .replace(/^\s*export\s*\{[\s\S]*?\}\s*;?\s*$/gm, "")
    // Leading export / export default keywords
    .replace(/^\s*export\s+default\s+/gm, "")
    .replace(/^\s*export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, "");
}

export function safeInlineJson(obj) {
  return JSON.stringify(obj)
    .replace(/<\/script/gi, "<\\/script")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function hydrateSummaryForRender(summary) {
  if (!summary || typeof summary !== "object") return summary;
  const insights = Array.isArray(summary.insights) && summary.insights.length ? summary.insights : computeNarrativeInsights(summary);
  const narrativeBank = summary.narrativeBank || buildNarrativeBank(summary, insights);
  const sbti = summary.sbti && summary.sbti.version === SBTI_VERSION && summary.sbti.code ? summary.sbti : computeSbti(summary);
  const withSignals = { ...summary, insights, narrativeBank, sbti };
  return withSignals.defaultNarrative ? withSignals : { ...withSignals, defaultNarrative: buildDefaultNarrative(withSignals) };
}

function sanitizeCheckupPreview(ck, hydratedSummary) {
  if (!ck) return null;
  if (typeof ck === "object" && ck.isPreview === true && Array.isArray(ck.departments)) {
    return {
      version: ck.version || "preview-1",
      isPreview: true,
      overallStatus: ck.overallStatus || "unknown",
      watchCount: Number(ck.watchCount || 0),
      coverage: ck.coverage && typeof ck.coverage === "object" ? ck.coverage : {},
      departments: ck.departments,
      ruleBudget: ck.ruleBudget && typeof ck.ruleBudget === "object" ? ck.ruleBudget : { scanned: 0, over200: 0, maxLines: 0 },
      zeroUseSkills: Number(ck.zeroUseSkills || 0),
    };
  }
  return buildCheckupPreview({ summary: hydratedSummary, skipDiskProbe: true });
}

/**
 * Hydrates and sanitizes the inline payload shared by portable HTML reports and static demo builds.
 */
export function buildPortablePayload({
  summary,
  narrative,
  localLabels = null,
  paSummary = null,
  paLocalLabels = null,
  checkup = null,
  defaultShowEval = false,
  defaultOwner = "",
}) {
  const hydratedSummary = hydrateSummaryForRender(summary);
  const effectiveNarrative = narrative
    ? lintAndNormalizeNarrative(narrative, hydratedSummary).narrative
    : hydratedSummary.defaultNarrative;
  const hydratedPaSummary = paSummary ? hydrateSummaryForRender(paSummary) : null;
  const cleanOwner = Array.from(String(defaultOwner || "").replace(/[\r\n\t]+/g, " ").trim()).slice(0, 20).join("");
  const safeCheckup = sanitizeCheckupPreview(checkup, hydratedSummary);

  return {
    summary: hydratedSummary,
    narrative: effectiveNarrative,
    ...(localLabels && Object.keys(localLabels).length ? { localLabels } : {}),
    ...(hydratedPaSummary ? { paSummary: hydratedPaSummary } : {}),
    ...(paLocalLabels && Object.keys(paLocalLabels).length ? { paLocalLabels } : {}),
    ...(safeCheckup ? { checkup: safeCheckup } : {}),
    ...(defaultShowEval ? { defaultShowEval: true } : {}),
    ...(cleanOwner ? { defaultOwner: cleanOwner } : {}),
  };
}

/**
 * Builds a completely self-contained, double-click-openable offline HTML report.
 * Includes inline CSS, inline JS (icons + export + video + checkup preview + app), and inline data payload.
 */
export function buildPortableHtml(opts) {
  const payload = buildPortablePayload(opts);

  let html = fs.readFileSync(path.join(WEB_DIR, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(WEB_DIR, "styles.css"), "utf8");

  const corePreAppOrder = [
    "icons.js",
    "sbti-mascot-data.js",
    "sbti-mascots.js",
    "sbti-catalog.js",
    "export.js",
    "themes-art.js",
    "video-audio-data.js",
    "video.js",
    "checkup-preview.js",
  ];
  const chunks = [];
  for (const file of corePreAppOrder) {
    if (file === "video-audio-data.js") {
      const splitAudioFiles = fs
        .readdirSync(WEB_DIR, { withFileTypes: true })
        .filter((e) => e.isFile() && /^video-audio-.+\.js$/.test(e.name) && e.name !== "video-audio-data.js")
        .map((e) => e.name)
        .sort();
      for (const audioFile of splitAudioFiles) {
        const audioFull = path.join(WEB_DIR, audioFile);
        const audioRaw = fs.readFileSync(audioFull, "utf8");
        chunks.push(`/* ===== ${audioFile} ===== */\n${stripEsmModuleSyntax(audioRaw)}`);
      }
    }
    const full = path.join(WEB_DIR, file);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, "utf8");
    chunks.push(`/* ===== ${file} ===== */\n${stripEsmModuleSyntax(raw)}`);
  }
  const appFull = path.join(WEB_DIR, "app.js");
  if (fs.existsSync(appFull)) {
    chunks.push(`/* ===== app.js ===== */\n${stripEsmModuleSyntax(fs.readFileSync(appFull, "utf8"))}`);
  }

  const inlineScript = `<script>
window.__WRAPPED_DATA__ = ${safeInlineJson(payload)};
(function () {
"use strict";
${chunks.join("\n\n")}
})();
</script>`;

  html = html.replace(
    /<link\s+rel=["']stylesheet["']\s+href=["']\/styles\.css["']\s*\/?>/i,
    () => `<style>\n${css}\n</style>`
  );
  html = html.replace(
    /<script\s+type=["']module["']\s+src=["']\/app\.js["']\s*><\/script>/i,
    () => inlineScript
  );

  return html;
}
