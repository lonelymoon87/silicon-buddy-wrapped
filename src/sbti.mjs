/**
 * Deterministic SBTI (Silicon Buddy Type Indicator) classifier — v3 (4-Axis 16-Core + 4 Hidden Word Overrides).
 *
 * Pure function with zero raw-text or repo-name access:
 *  - 4 independent orthogonal axes -> 4-letter MBTI-style DNA code (2^4 = 16 core types):
 *      1) Depth (对话深浅):     Q Quick 惜字如金 (-1, high 1-turn human share) <-> L Long 深度长聊 (+1, multi-turn depth)
 *      2) Focus (项目专注):     F Focus 死磕到底 (-1, low N_eff <= 2.6)        <-> W Wide 到处撒网 (+1, high N_eff > 2.6)
 *      3) Rhythm (作息节律):    D Daytime 白天办公 (-1, <30% 20:00-04:59)       <-> N Night 深夜修仙 (+1, >=30% 20:00-04:59)
 *      4) Autonomy (放手程度):  C Co-pilot 步步微操 (-1, <3.5 tools/turn)       <-> A Autopilot 甩手掌柜 (+1, >=3.5 tools/turn)
 *    Code order is always [Q|L][F|W][D|N][A|C], e.g. QFNA, LWDC.
 *  - Built-in hidden-word overrides (ZZZZ > SUDO > FOMO > PLZ!) run directly in Core.
 *    Base 4-letter DNA stays in `base`; extra triggered overrides go into `alsoFlagged`.
 *  - Insufficient sample fallback: 404 (< 15 sessions or < 3 active days).
 *
 * Works both inside `aggregateResults()` (exact full `allSessions` + `projectMap`)
 * and as a lazy hydrator for older `summary.json` snapshots without v3 `summary.sbti`.
 */

export const SBTI_VERSION = 3;

export const SBTI_CORE_CODES = [
  "QFDA", "QFDC", "QFNA", "QFNC",
  "QWDA", "QWDC", "QWNA", "QWNC",
  "LFDA", "LFDC", "LFNA", "LFNC",
  "LWDA", "LWDC", "LWNA", "LWNC",
];

export const SBTI_HIDDEN_CODES = ["ZZZZ", "SUDO", "FOMO", "PLZ!"];
export const SBTI_ALL_CODES = [...SBTI_CORE_CODES, ...SBTI_HIDDEN_CODES, "404"];

export function buildSbtiHiddenEvidence(code, m) {
  switch (code) {
    case "ZZZZ":
      return [
        { key: "lateNights", days: m.lateNightDays, latest: m.latestTime || "00:00" },
        { key: "nightPct", pct: Math.round(m.lateNightPct) },
      ];
    case "SUDO":
      return [
        { key: "pushback", frustrated: m.frustratedCount, polite: m.politeCount },
        { key: "reworkPct", pct: m.reworkRatePct },
      ];
    case "FOMO":
      return [
        { key: "harnesses", count: m.qualifiedHarnesses },
        { key: "projectSpread", projects: m.totalProjects, topPct: m.topProjectSharePct, nEff: m.nEff },
      ];
    case "PLZ!":
      return [
        { key: "polite", polite: m.politeCount, frustrated: m.frustratedCount },
        { key: "sessions", count: m.sessions, activeDays: m.activeDays },
      ];
    default:
      return null;
  }
}

export function evaluateSbtiHidden(m) {
  const triggered = [];
  if (m.lateNightPct >= 15 && m.lateNightDays >= 10) {
    triggered.push("ZZZZ");
  }
  if (m.frustratedCount >= 50 && m.frustratedCount >= m.politeCount * 1.25) {
    triggered.push("SUDO");
  }
  if (m.qualifiedHarnesses >= 5) {
    triggered.push("FOMO");
  }
  if (m.politeCount >= 50 && m.politeCount >= m.frustratedCount * 2) {
    triggered.push("PLZ!");
  }
  return {
    triggered,
    buildEvidence: buildSbtiHiddenEvidence,
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

/**
 * Computes effective project count N_eff = 1 / sum(s_i^2) (inverse HHI)
 * plus top-project share from either the full `projectMap` or fallback `summary.projects`.
 */
function computeProjectDispersion(summary, projectMap) {
  if (projectMap && typeof projectMap.values === "function" && projectMap.size > 0) {
    const list = [...projectMap.values()].filter((p) => Number(p?.sessions || 0) > 0);
    const attributedSessions = list.reduce((acc, p) => acc + Number(p.sessions || 0), 0);
    if (attributedSessions > 0) {
      let sumSq = 0;
      let maxSessions = 0;
      for (const p of list) {
        const s = Number(p.sessions || 0);
        if (s > maxSessions) maxSessions = s;
        const share = s / attributedSessions;
        sumSq += share * share;
      }
      const nEff = sumSq > 0 ? 1 / sumSq : list.length;
      return {
        attributedSessions,
        totalProjects: list.length,
        nEff: round1(nEff),
        topProjectSharePct: Math.round((maxSessions / attributedSessions) * 100),
        exact: true,
      };
    }
  }

  // Fallback for legacy summary.json without raw projectMap
  const pj = summary?.projects || {};
  const top = Array.isArray(pj.topProjects) ? pj.topProjects.filter((p) => Number(p?.sessions || 0) > 0) : [];
  const totalProjects = Math.max(top.length, Number(pj.totalProjects || summary?.totals?.uniqueProjects || 0));
  const topSum = top.reduce((acc, p) => acc + Number(p.sessions || 0), 0);
  if (top.length === 0 || topSum <= 0) {
    return {
      attributedSessions: 0,
      totalProjects,
      nEff: totalProjects > 0 ? Math.min(totalProjects, 4) : 1,
      topProjectSharePct: totalProjects === 1 ? 100 : 0,
      exact: false,
    };
  }

  const tailProjects = Math.max(0, totalProjects - top.length);
  const minTopSessions = Math.min(...top.map((p) => Number(p.sessions || 1)));
  const totalSessions = Math.max(topSum, Number(summary?.totals?.sessions || topSum));
  const maxRemaining = Math.max(0, totalSessions - topSum);
  const estTailSessions = tailProjects > 0
    ? Math.min(maxRemaining, Math.max(tailProjects, Math.round(tailProjects * Math.min(2, Math.max(1, minTopSessions * 0.25)))))
    : 0;
  const estTotal = topSum + estTailSessions;
  let sumSq = 0;
  let maxSessions = 0;
  for (const p of top) {
    const s = Number(p.sessions || 0);
    if (s > maxSessions) maxSessions = s;
    const sh = s / estTotal;
    sumSq += sh * sh;
  }
  if (tailProjects > 0 && estTailSessions > 0) {
    const avgTail = estTailSessions / tailProjects;
    const sh = avgTail / estTotal;
    sumSq += tailProjects * sh * sh;
  }
  const nEff = sumSq > 0 ? 1 / sumSq : totalProjects;
  return {
    attributedSessions: estTotal,
    totalProjects,
    nEff: round1(nEff),
    topProjectSharePct: Math.round((maxSessions / estTotal) * 100),
    exact: tailProjects === 0,
  };
}

/**
 * Axis 1 helper: human conversational brevity (1-turn human sessions, independent of toolCalls).
 * Matches `summary.projects.oneShotSessions` (`!metadataOnly && userTurns <= 1`) so live scans
 * and legacy `summary.json` snapshots stay consistent.
 */
function computeThreadMetrics(summary, allSessions) {
  const tot = summary?.totals || {};
  const evM = summary?.eval?.metrics || {};
  const evSample = summary?.eval?.sample || {};

  if (Array.isArray(allSessions) && allSessions.length > 0) {
    const transcript = allSessions.filter((s) => !s?.metadataOnly);
    const n = transcript.length;
    if (n > 0) {
      let humanOneTurn = 0;
      let deepCount = 0;
      let turnSum = 0;
      for (const s of transcript) {
        const ut = Number(s.userTurns || 0);
        turnSum += ut;
        if (ut <= 1) humanOneTurn += 1;
        if (ut >= 6 || (s.toolCalls || 0) >= 15) deepCount += 1;
      }
      return {
        transcriptSessions: n,
        shortPct: round1((humanOneTurn / n) * 100),
        deepPct: round1((deepCount / n) * 100),
        avgTurnsPerSession: round1(turnSum / n),
        hasThreadData: true,
      };
    }
  }

  const sessions = Number(tot.sessions || 0);
  const userTurns = Number(tot.userTurns || 0);
  const avgTurns = sessions > 0 ? round1(userTurns / sessions) : 0;
  const oneShots = Number(summary?.projects?.oneShotSessions || 0);
  const transcriptN = Number(evSample.transcriptSessions || evSample.sessions || sessions || 0);

  if (sessions > 0 && oneShots > 0) {
    return {
      transcriptSessions: transcriptN || sessions,
      shortPct: round1(clamp((oneShots / sessions) * 100, 0, 100)),
      deepPct: round1(Number(evM.deepSessionPct || 0)),
      avgTurnsPerSession: avgTurns,
      hasThreadData: true,
    };
  }

  if (Number.isFinite(evM.oneShotDropPct) && transcriptN > 0) {
    return {
      transcriptSessions: transcriptN,
      shortPct: round1(Number(evM.oneShotDropPct)),
      deepPct: round1(Number(evM.deepSessionPct || 0)),
      avgTurnsPerSession: avgTurns,
      hasThreadData: true,
    };
  }

  if (sessions > 0 && userTurns > 0) {
    // Fallback when oneShotSessions wasn't logged (pure avgTurns projection: 4.0 turns pivot)
    const estShort = clamp(70 - avgTurns * 7, 5, 95);
    return {
      transcriptSessions: sessions,
      shortPct: round1(estShort),
      deepPct: round1(Number(evM.deepSessionPct || 0)),
      avgTurnsPerSession: avgTurns,
      hasThreadData: true,
    };
  }

  return {
    transcriptSessions: 0,
    shortPct: 42,
    deepPct: 0,
    avgTurnsPerSession: 0,
    hasThreadData: false,
  };
}

function buildEvidence(code, m) {
  const hiddenEvidence = buildSbtiHiddenEvidence(code, m);
  if (Array.isArray(hiddenEvidence) && hiddenEvidence.length) return hiddenEvidence;
  if (code === "404") {
    return [
      { key: "sessions", count: m.sessions, activeDays: m.activeDays },
      { key: "activeDays", days: m.activeDays },
    ];
  }
  return [
    { key: "threadStyle", shortPct: Math.round(m.shortPct), deepPct: Math.round(m.deepPct) },
    { key: "projectSpread", projects: m.totalProjects, topPct: m.topProjectSharePct, nEff: m.nEff },
  ];
}

export function computeSbti(summary, { allSessions = null, projectMap = null, combinedMood = null, combinedQuirks = null } = {}) {
  const s = summary || {};
  const tot = s.totals || {};
  const cov = s.coverage || {};
  const rh = s.rhythm || {};
  const fm = s.foreman || {};
  const md = s.mood || {};
  const qk = combinedQuirks || s.quirks || {};
  const evM = s.eval?.metrics || {};
  const evSample = s.eval?.sample || {};
  const harnesses = Array.isArray(s.harnesses) ? s.harnesses : [];

  const sessions = Array.isArray(allSessions) ? allSessions.length : Number(tot.sessions || 0);
  const activeDays = Number(cov.activeDays || 0);
  const leadHarness = harnesses[0] || null;
  const issuer = leadHarness?.name || "Silicon Buddy";
  const issuerId = leadHarness?.id || "other";

  const thread = computeThreadMetrics(s, allSessions);
  const proj = computeProjectDispersion(s, projectMap);

  // Hour histogram metrics (T1+T2 safe):
  //  - lateNightPct (00:00–04:59): deep after-midnight share
  //  - eveningNightPct (20:00–04:59): balanced D (白天办公) vs N (深夜修仙) split at 30%
  const hours = Array.isArray(rh.hourCounts) && rh.hourCounts.length === 24 ? rh.hourCounts : [];
  const totalHourEvents = hours.reduce((acc, c) => acc + Number(c || 0), 0);
  const nightHourEvents = hours.slice(0, 5).reduce((acc, c) => acc + Number(c || 0), 0);
  const eveningNightEvents = hours.slice(20, 24).reduce((acc, c) => acc + Number(c || 0), 0) + nightHourEvents;
  const lateNightPct = totalHourEvents > 0
    ? round1((nightHourEvents / totalHourEvents) * 100)
    : Number(tot.userTurns || 0) > 0 && Number(rh.lateNightEvents || 0) > 0
      ? round1(clamp((Number(rh.lateNightEvents) / Number(tot.userTurns)) * 100, 0, 100))
      : 0;
  const eveningNightPct = totalHourEvents > 0
    ? round1((eveningNightEvents / totalHourEvents) * 100)
    : lateNightPct;
  const lateNightDays = Number(rh.lateNightDays || 0);
  const latestTime = rh.latestNight?.time || null;

  // Axis 4: Autonomy (C 步步盯紧 vs A 甩手掌柜) via toolsPerTurn (with T2 assistantTurns/userTurns fallback)
  const userTurns = Number(tot.userTurns || 0);
  const assistantTurns = Number(tot.assistantTurns || 0);
  const totalToolCalls = Number(fm.totalToolCalls ?? tot.toolCalls ?? 0);
  const toolsPerTurn = Number.isFinite(evM.toolsPerTurn) && Number(evM.toolsPerTurn) > 0
    ? round1(Number(evM.toolsPerTurn))
    : userTurns > 0 && totalToolCalls > 0
      ? round1(totalToolCalls / userTurns)
      : 0;
  const assistantPerUser = userTurns > 0 && assistantTurns > 0 ? round1(assistantTurns / userTurns) : 0;
  const hasToolAutonomy = toolsPerTurn > 0;

  // Quirk & mood counters (may be 0 on T2-only harnesses without prompt text)
  const continueCount = Number(qk.continueCount || 0);
  const analyzedTurns = Number(
    combinedMood?.userMessageCountForChars ??
      evSample.analyzedTurns ??
      0
  );
  const continueRatePct = Number.isFinite(evM.continueRatePct) && evM.continueRatePct > 0
    ? round1(Number(evM.continueRatePct))
    : analyzedTurns > 0
      ? round1((continueCount / analyzedTurns) * 100)
      : userTurns > 0
        ? round1((continueCount / userTurns) * 100)
        : 0;

  const politeCount = Number(combinedMood?.politeCount ?? md.politeCount ?? 0);
  const frustratedCount = Number(combinedMood?.frustratedCount ?? md.frustratedCount ?? 0);
  const reworkRatePct = round1(Number(evM.reworkRatePct || 0));
  const maxChain = Number(fm.maxConsecutiveTools || tot.maxConsecutiveTools || 0);
  const p90Chain = Number(evM.p90Chain || 0);

  const qualifiedHarnesses = harnesses.filter(
    (h) => Number(h?.sessions || 0) >= 5 || Number(h?.sharePct || 0) >= 3
  ).length;

  const metrics = {
    sessions,
    activeDays,
    shortPct: Math.round(thread.shortPct),
    deepPct: Math.round(thread.deepPct),
    avgTurnsPerSession: thread.avgTurnsPerSession,
    totalProjects: proj.totalProjects,
    topProjectSharePct: proj.topProjectSharePct,
    nEff: proj.nEff,
    attributedSessions: proj.attributedSessions,
    eveningNightPct: Math.round(eveningNightPct),
    toolsPerTurn,
    assistantPerUser,
    p90Chain,
    continueCount,
    continueRatePct,
    maxChain,
    lateNightDays,
    lateNightPct: Math.round(lateNightPct),
    latestTime,
    frustratedCount,
    politeCount,
    reworkRatePct,
    qualifiedHarnesses,
    activeHarnesses: harnesses.length,
  };

  // Sample gate -> 404 Buddy Not Found
  if (sessions < 15 || activeDays < 3) {
    return {
      version: SBTI_VERSION,
      code: "404",
      base: null,
      isHidden: false,
      alsoFlagged: [],
      status: "insufficient",
      reason: sessions < 15 ? "fewSessions" : "fewActiveDays",
      x: null,
      y: null,
      r: null,
      axes: null,
      nearLine: null,
      issuer,
      issuerId,
      evidence: buildEvidence("404", metrics),
      metrics,
    };
  }

  // Smooth sample stabilizer pulls tiny samples gently toward center
  const nD = Math.max(1, thread.transcriptSessions || sessions);
  const wD = nD / (nD + 12);
  // Axis 1 (Depth): shortPct pivot 42% -> <0 = Q (Quick 惜字如金), >=0 = L (Long 深度长聊)
  const rawDepth = thread.hasThreadData ? clamp((0.42 - thread.shortPct / 100) / 0.34, -1, 1) : 0;
  const depthVal = round2(rawDepth * wD);

  // Axis 2 (Focus): inverse-HHI N_eff pivot 2.6 -> <=0 = F (Focus 死磕到底), >0 = W (Wide 到处撒网)
  const hasProjectAxis = proj.attributedSessions >= 10 || (proj.totalProjects >= 1 && proj.attributedSessions >= 5);
  const nF = Math.max(1, proj.attributedSessions || sessions);
  const wF = nF / (nF + 12);
  const rawFocus = hasProjectAxis ? clamp(Math.log2(Math.max(1, proj.nEff) / 2.6) / 1.8, -1, 1) : 0;
  const focusVal = round2(rawFocus * wF);

  // Axis 3 (Rhythm): 20:00-04:59 share pivot 30% -> <0 = D (Daytime 白天办公), >=0 = N (Night 深夜修仙)
  const nR = Math.max(1, totalHourEvents || sessions);
  const wR = nR / (nR + 12);
  const rawRhythm = totalHourEvents > 0 || lateNightPct > 0 ? clamp((eveningNightPct / 100 - 0.30) / 0.28, -1, 1) : -0.15;
  const rhythmVal = round2(rawRhythm * wR);

  // Axis 4 (Autonomy): toolsPerTurn pivot 3.5 (or assistantPerUser pivot 2.0 on T2) -> <0 = C (Co-pilot 步步微操), >=0 = A (Autopilot 甩手掌柜)
  const nA = Math.max(1, userTurns || sessions);
  const wA = nA / (nA + 12);
  const rawAutonomy = hasToolAutonomy
    ? clamp(Math.log2(Math.max(0.4, toolsPerTurn) / 3.5) / 2.0, -1, 1)
    : assistantPerUser > 0
      ? clamp(Math.log2(Math.max(0.5, assistantPerUser) / 2.0) / 1.6, -1, 1)
      : -0.15;
  const autonomyVal = round2(rawAutonomy * wA);

  const l1 = depthVal < 0 ? "Q" : "L";
  const l2 = focusVal <= 0 ? "F" : "W";
  const l3 = rhythmVal < 0 ? "D" : "N";
  const l4 = autonomyVal >= 0 ? "A" : "C";
  const base = `${l1}${l2}${l3}${l4}`;

  // Preserve x/y/r aliases for backwards compatibility + expose all 4 named axes
  const r = round2(Math.sqrt((depthVal * depthVal + focusVal * focusVal + rhythmVal * rhythmVal + autonomyVal * autonomyVal) / 4));
  const nearLine = [depthVal, focusVal, rhythmVal, autonomyVal].some((v) => Math.abs(v) < 0.08);
  const axes = {
    depth: depthVal,
    focus: focusVal,
    rhythm: rhythmVal,
    autonomy: autonomyVal,
    letters: [l1, l2, l3, l4],
  };

  // Built-in hidden-override evaluation (ZZZZ > SUDO > FOMO > PLZ!)
  const hiddenEval = evaluateSbtiHidden(metrics);
  const triggered = Array.isArray(hiddenEval?.triggered) ? hiddenEval.triggered : [];

  const isHidden = triggered.length > 0;
  const code = isHidden ? triggered[0] : base;
  const alsoFlagged = isHidden ? triggered.slice(1) : [];

  return {
    version: SBTI_VERSION,
    code,
    base,
    isHidden,
    alsoFlagged,
    status: sessions < 40 ? "early" : "ready",
    reason: null,
    x: depthVal,
    y: focusVal,
    r,
    axes,
    nearLine,
    issuer,
    issuerId,
    evidence: buildEvidence(code, metrics),
    metrics,
  };
}
