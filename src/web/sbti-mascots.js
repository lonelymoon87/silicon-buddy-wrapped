/**
 * SBTI v4 "Silicon Buddy" Die-Cut Sticker Mascot System —
 *   - 16 Core 4-letter DNA types ([Q|L][F|W][D|N][A|C]): one unified indie-riso
 *     pocket-terminal Silicon Buddy character (top serrated thermal receipt +
 *     right vermilion rotary knob + curled USB tail) performing 16 distinct
 *     expressions, poses, and props.
 *   - 4 Hidden Blind-Box Personas (ZZZZ / SUDO / FOMO / PLZ!) + 404 fallback + MYSTERY silhouette.
 *   - 9 Tactile Vector Glyphs (bolt, loop8, target, scatter, sun, moon, steer, auto, star).
 *
 * Rendered identically across:
 *   - DOM via sbtiMascotSvg(code, opts) / sbtiGlyphSvg(id, opts)
 *   - Canvas 2D & Video via sbtiDrawMascot(ctx, code, x, y, size, skinId, opts) / sbtiDrawGlyph(...)
 *
 * Bundling note: concatenated into ONE IIFE with icons.js / sbti-mascot-data.js / sbti-catalog.js /
 * export.js / themes-art.js / video-audio-data.js / video.js / checkup-preview.js / app.js.
 * Every top-level identifier here is prefixed with `sbti` / `SBTI_` to stay collision-free.
 */

import { SBTI_STICKER_BANK } from "./sbti-mascot-data.js";

export const SBTI_MASCOT_PALS = {
  receipt: {
    P: "#FBF6EA",
    B: "#FBF6EA",
    S: "#EFE5D1",
    L: "#24201A",
    E: "#24201A",
    A: "#C23B22",
    A2: "#2D6A4F",
    K: "rgba(194, 59, 34, 0.34)",
    T: "#F2EADA",
    bandFill: "#24201A",
    bandInk: "#FBF6EA",
    bandCode: "#FBF6EA",
    bandBorder: "rgba(251, 246, 234, 0.22)",
    bandTagBg: "#C23B22",
    bandTagInk: "#FBF6EA",
    bandHalo: "#FBF6EA",
    glow: false,
    riso: false,
  },
  ink: {
    P: "#191E25",
    B: "#171C22",
    S: "#0B2416",
    L: "#E6EDF3",
    E: "#3FB950",
    A: "#FFB454",
    A2: "#3FB950",
    K: "rgba(255, 180, 84, 0.36)",
    T: "#141920",
    bandFill: "#131B24",
    bandInk: "#E6EDF3",
    bandCode: "#FFB454",
    bandBorder: "#FFB454",
    bandTagBg: "#FFB454",
    bandTagInk: "#111418",
    bandHalo: "#1E2834",
    glow: true,
    riso: false,
  },
  acid: {
    P: "#211936",
    B: "#1C1430",
    S: "#110B22",
    L: "#C8FF2E",
    E: "#C8FF2E",
    A: "#FF3D9A",
    A2: "#C8FF2E",
    K: "rgba(255, 61, 154, 0.45)",
    T: "#19122B",
    bandFill: "#C8FF2E",
    bandInk: "#110D1D",
    bandCode: "#110D1D",
    bandBorder: "#110D1D",
    bandTagBg: "#FF3D9A",
    bandTagInk: "#FFFFFF",
    bandHalo: "#110D1D",
    glow: true,
    riso: false,
  },
  risograph: {
    P: "#FDF6EA",
    B: "#FDF6EA",
    S: "#FFD6CC",
    L: "#1A45E5",
    E: "#1A45E5",
    A: "#FF533D",
    A2: "#1A45E5",
    K: "rgba(255, 83, 61, 0.40)",
    T: "#F2E8D4",
    bandFill: "#FFE1D6",
    bandInk: "#1A45E5",
    bandCode: "#1A45E5",
    bandBorder: "#1A45E5",
    bandTagBg: "#FF533D",
    bandTagInk: "#FDF6EA",
    bandHalo: "#FDF6EA",
    glow: false,
    riso: true,
  },
  guofeng: {
    P: "#F4EAD3",
    B: "#F4EAD3",
    S: "#E6D4AC",
    L: "#3A1B14",
    E: "#3A1B14",
    A: "#A8321F",
    A2: "#C9A15A",
    K: "rgba(168, 50, 31, 0.30)",
    T: "#EADBB7",
    bandFill: "#9E2B1B",
    bandInk: "#FBF4E4",
    bandCode: "#F3D28B",
    bandBorder: "#E2BC72",
    bandTagBg: "#F3D28B",
    bandTagInk: "#5C180E",
    bandHalo: "#FBF4E4",
    glow: false,
    riso: false,
  },
};

export function sbtiGetMascotPal(theme = "receipt") {
  return SBTI_MASCOT_PALS[theme] || SBTI_MASCOT_PALS.receipt;
}

const SBTI_MASCOT_TILTS = {
  ZZZZ: -3,
  "PLZ!": 2,
  "404": -4,
};

const SBTI_MASCOT_CODES = [
  "QFDA", "QFDC", "QFNA", "QFNC",
  "QWDA", "QWDC", "QWNA", "QWNC",
  "LFDA", "LFDC", "LFNA", "LFNC",
  "LWDA", "LWDC", "LWNA", "LWNC",
  "ZZZZ", "SUDO", "FOMO", "PLZ!",
  "404", "MYSTERY",
];

export const SBTI_MASCOTS = Object.fromEntries(
  SBTI_MASCOT_CODES.map((code) => [
    code,
    {
      code,
      uri: SBTI_STICKER_BANK[code] || "",
      tilt: SBTI_MASCOT_TILTS[code] || 0,
    },
  ])
);

export const SBTI_GLYPHS = {
  bolt: [["p", "M13 2L5 13h6l-1 9 8-11h-6z", "A", "L"]],
  loop8: [["p", "M12 12c-2-3-3.5-4-5.5-4a4 4 0 0 0 0 8c2 0 3.5-1 5.5-4s3.5-4 5.5-4a4 4 0 0 1 0 8c-2 0-3.5-1-5.5-4z", 0, "L"]],
  target: [
    ["c", [12, 12, 9], 0, "L"],
    ["c", [12, 12, 5], 0, "L"],
    ["c", [12, 12, 2], "A", 0],
  ],
  scatter: [
    ["c", [6, 7, 2.3], "L", 0],
    ["c", [17.5, 5.5, 2.3], "L", 0],
    ["c", [12, 12.5, 2.5], "A", 0],
    ["c", [5.5, 18, 2.3], "L", 0],
    ["c", [18.5, 18, 2.3], "L", 0],
  ],
  sun: [
    ["c", [12, 12, 4.4], "A", "L"],
    ["p", "M12 2.5v2.3M12 19.2v2.3M2.5 12h2.3M19.2 12h2.3M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6", 0, "L"],
  ],
  moon: [
    ["p", "M15.2 4.2a8.2 8.2 0 1 0 4.6 14.2 6.8 6.8 0 0 1-4.6-14.2z", "A", "L"],
  ],
  steer: [
    ["c", [12, 12, 8.2], 0, "L"],
    ["c", [12, 12, 2.4], "A", 0],
    ["p", "M12 3.8v4.5M12 15.7v4.5M3.8 12h4.5M15.7 12h4.5", 0, "L"],
  ],
  auto: [
    ["p", "M4 17l7-5-7-5v10zM12.5 17l7.5-5-7.5-5v10z", "A", "L"],
  ],
  star: [["p", "M12 2.5l2.5 5.4 5.9.7-4.4 4.1 1.2 5.8L12 15.6 6.8 18.5 8 12.7 3.6 8.6l5.9-.7z", "A", 0]],
};

function sbtiResolveMascot(code) {
  return SBTI_MASCOTS[code] || SBTI_MASCOTS.MYSTERY || SBTI_MASCOTS["404"];
}

/* ---------------- Browser Image Preload Cache for Canvas 2D / Video ---------------- */

const sbtiImgCache = new Map();
const sbtiImgPromises = new Map();

function sbtiLoadStickerImage(code) {
  const m = sbtiResolveMascot(code);
  if (!m || !m.uri || typeof Image === "undefined") return null;
  if (sbtiImgCache.has(m.code)) return sbtiImgCache.get(m.code);

  const img = new Image();
  img.decoding = "async";
  const p = new Promise((resolve) => {
    const done = () => resolve(img);
    img.onload = () => {
      if (typeof img.decode === "function") {
        img.decode().then(done, done);
      } else {
        done();
      }
    };
    img.onerror = done;
  });
  img.src = m.uri;
  sbtiImgCache.set(m.code, img);
  sbtiImgPromises.set(m.code, p);
  return img;
}

/** Collects the minimal set of SBTI sticker codes rendered by a report view model. */
export function sbtiCollectCodes(sbti) {
  if (!sbti || typeof sbti !== "object") return [];
  const out = new Set();
  if (sbti.code) out.add(sbti.code);
  if (sbti.base) out.add(sbti.base);
  if (Array.isArray(sbti.eggs)) {
    for (const egg of sbti.eggs) {
      if (egg && egg.unlocked && egg.code) out.add(egg.code);
    }
    if (sbti.eggs.some((egg) => egg && !egg.unlocked)) {
      out.add(sbti.lockedSprite || "404");
    }
  }
  return [...out];
}

/** Preloads and decodes sticker assets for crisp synchronous Canvas 2D & video draws. */
export function sbtiPreloadMascots(codes = null) {
  if (typeof Image === "undefined") return Promise.resolve();
  const list = Array.isArray(codes) && codes.length ? codes : SBTI_MASCOT_CODES;
  const pending = [];
  for (const code of list) {
    sbtiLoadStickerImage(code);
    const m = sbtiResolveMascot(code);
    const p = m ? sbtiImgPromises.get(m.code) : null;
    if (p) pending.push(p);
  }
  return Promise.all(pending).then(() => undefined);
}

function sbtiBuildPath2D(kind, geom) {
  if (typeof Path2D === "undefined") return null;
  if (kind === "p") return new Path2D(geom);
  const p = new Path2D();
  if (kind === "c") {
    p.arc(geom[0], geom[1], geom[2], 0, Math.PI * 2);
  } else if (kind === "e") {
    p.ellipse(geom[0], geom[1], geom[2], geom[3], 0, 0, Math.PI * 2);
  } else if (kind === "r") {
    const [x, y, w, h, r] = geom;
    if (typeof p.roundRect === "function") {
      p.roundRect(x, y, w, h, r);
    } else {
      const rr = Math.min(r, w / 2, h / 2);
      p.moveTo(x + rr, y);
      p.arcTo(x + w, y, x + w, y + h, rr);
      p.arcTo(x + w, y + h, x, y + h, rr);
      p.arcTo(x, y + h, x, y, rr);
      p.arcTo(x, y, x + w, y, rr);
      p.closePath();
    }
  }
  return p;
}

/** Canvas 2D renderer — exact twin of sbtiMascotSvg(). Supports live animation (`blink`, `scaleX`, `scaleY`, `bobY`). */
export function sbtiDrawMascot(
  ctx,
  code,
  x,
  y,
  size,
  themeOrPal = "receipt",
  { sticker = true, tilt, scaleX = 1, scaleY = 1, bobY = 0, blink = 0 } = {}
) {
  const pal = typeof themeOrPal === "string" ? sbtiGetMascotPal(themeOrPal) : (themeOrPal || SBTI_MASCOT_PALS.receipt);
  const m = sbtiResolveMascot(code);
  const img = sbtiLoadStickerImage(m.code);
  const deg = tilt !== undefined ? tilt : (m.tilt || 0);
  const rad = (deg * Math.PI) / 180;
  const blinkAmt = Math.max(0, Math.min(1, Number(blink) || 0));
  const sx = scaleX * (1 + blinkAmt * 0.035);
  const sy = scaleY * (1 - blinkAmt * 0.045);
  const drawSz = size * (74 / 76);

  ctx.save();
  ctx.translate(x + size / 2, y + size / 2 + bobY);
  ctx.rotate(rad);
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);

  if (sticker) {
    ctx.shadowColor = pal.glow ? "rgba(0, 0, 0, 0.55)" : "rgba(36, 32, 26, 0.22)";
    ctx.shadowBlur = Math.max(2, size * 0.08);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(1, size * 0.03);
  }

  if (img && img.complete && img.naturalWidth > 0) {
    ctx.imageSmoothingEnabled = true;
    if ("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, -drawSz / 2, -drawSz / 2, drawSz, drawSz);
  }
  ctx.restore();
}

/** Inline SVG wrapper embedding the die-cut WebP sticker — exact twin of sbtiDrawMascot(). */
export function sbtiMascotSvg(code, { size = 64, sticker = true, tilt, cls = "" } = {}) {
  const m = sbtiResolveMascot(code);
  const deg = tilt !== undefined ? tilt : (m.tilt || 0);
  const extra = `${sticker ? " is-sticker" : ""}${cls ? ` ${cls}` : ""}`;
  return `<svg class="sbti-mascot${extra}" width="${size}" height="${size}" viewBox="-6 -6 76 76" aria-hidden="true"><g transform="rotate(${deg} 32 32)"><image href="${m.uri}" x="-5" y="-5" width="74" height="74" preserveAspectRatio="xMidYMid meet"/></g></svg>`;
}

/** Vector gauge / UI glyph renderer (24x24 grid) — DOM SVG. */
export function sbtiGlyphSvg(id, { size = 18, active = false, colorOverride = null, cls = "" } = {}) {
  const list = SBTI_GLYPHS[id] || SBTI_GLYPHS.star;
  const strokeMain = colorOverride || (active ? "var(--m-A)" : "var(--m-L)");
  const els = list
    .map(([kind, geom, fTok, stTok]) => {
      const fill = fTok ? (colorOverride || (fTok === "A" ? "var(--m-A)" : strokeMain)) : "none";
      const stroke = stTok ? strokeMain : "none";
      if (kind === "c") {
        return `<circle cx="${geom[0]}" cy="${geom[1]}" r="${geom[2]}" fill="${fill}" stroke="${stroke}" stroke-width="2.1"/>`;
      }
      return `<path d="${geom}" fill="${fill}" stroke="${stroke}" stroke-width="2.1"/>`;
    })
    .join("");
  return `<svg class="sbti-glyph${active ? " is-active" : ""}${cls ? ` ${cls}` : ""}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">${els}</svg>`;
}

/** Vector gauge / UI glyph renderer (24x24 grid) — Canvas 2D. */
export function sbtiDrawGlyph(ctx, id, x, y, size, themeOrPal = "receipt", { active = false, colorOverride = null } = {}) {
  const pal = typeof themeOrPal === "string" ? sbtiGetMascotPal(themeOrPal) : (themeOrPal || SBTI_MASCOT_PALS.receipt);
  const list = SBTI_GLYPHS[id] || SBTI_GLYPHS.star;
  const strokeMain = colorOverride || (active ? pal.A : pal.L);
  const s = size / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [kind, geom, fTok, stTok] of list) {
    const p2d = sbtiBuildPath2D(kind, geom);
    if (!p2d) continue;
    if (fTok) {
      ctx.fillStyle = colorOverride || (fTok === "A" ? pal.A : strokeMain);
      ctx.fill(p2d);
    }
    if (stTok) {
      ctx.strokeStyle = strokeMain;
      ctx.lineWidth = 2.1;
      ctx.stroke(p2d);
    }
  }
  ctx.restore();
}

/** Shared circular ring-text placement algorithm (exact parity between DOM SVG and Canvas 2D). */
export function sbtiRingChars(str, r = 92, fontPx = 9.5) {
  const chars = Array.from(String(str || "SBTI · "));
  if (!chars.length) return [];
  const stepFactor = 1.24;
  const rawCount = Math.max(12, Math.floor((2 * Math.PI * r) / (fontPx * stepFactor)));
  const reps = Math.max(1, Math.round(rawCount / chars.length));
  const total = Math.max(12, reps * chars.length);
  return Array.from({ length: total }, (_, i) => ({
    ch: chars[i % chars.length],
    deg: (i * 360) / total,
  }));
}
