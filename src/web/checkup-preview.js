import { escHtml } from "./export.js";

/**
 * Built-in Agent Checkup (Beta) Frontend Controller.
 *
 * Renders the 4-dimension Layer-0 quick pulse inside `#evalModal` alongside
 * the core metrics and per-agent breakdown matrix.
 */

const CK_PREVIEW_SEV_RANK = { red: 0, yellow: 1, green: 2, unknown: 3 };

export function checkupWorstStatus(checkup, legacyItems = []) {
  if (checkup?.isPreview && checkup.overallStatus) {
    return checkup.overallStatus;
  }
  if (!legacyItems?.length) return "idle";
  return legacyItems.reduce(
    (w, it) => ((CK_PREVIEW_SEV_RANK[it.status] ?? 2) < (CK_PREVIEW_SEV_RANK[w] ?? 2) ? it.status : w),
    "green"
  );
}

function ckBuildPreviewNoteHtml(isEn, preview) {
  const depts = Array.isArray(preview?.departments) ? preview.departments : [];
  const cardsHtml = depts.length
    ? `
      <section class="ckp-grid" aria-label="${isEn ? "4-Dimension Quick Pulse" : "四维数字初诊"}">
        ${depts
          .map(
            (d) => `
          <article class="ckp-card" data-status="${escHtml(d.status || "green")}">
            <div class="ckp-head">
              <span class="ckp-code">${escHtml(d.code)}</span>
              <span class="ckp-title">${escHtml(isEn ? d.titleEn : d.titleZh)}</span>
              <i class="lab-led" data-status="${escHtml(d.status || "green")}" aria-hidden="true"></i>
            </div>
            <div class="ckp-val">${escHtml(isEn ? d.headlineEn : d.headlineZh)}</div>
            <div class="ckp-sub">${escHtml(isEn ? d.subEn : d.subZh)}</div>
          </article>`
          )
          .join("")}
      </section>`
    : "";

  return `<div class="ckp-wrap">${cardsHtml}</div>`;
}

export function renderCheckupWorkbench(opts = {}) {
  const { checkup, isEn = false } = opts;
  const host = document.getElementById("checkupV2Host");
  const legacyMetrics = document.getElementById("evalLegacyMetricsSec");
  if (legacyMetrics) legacyMetrics.hidden = false;
  if (host) {
    host.hidden = false;
    host.innerHTML = ckBuildPreviewNoteHtml(isEn, checkup?.isPreview ? checkup : null);
  }
  return false;
}
