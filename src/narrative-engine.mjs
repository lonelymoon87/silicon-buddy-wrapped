/**
 * Narrative helpers for Silicon Buddy Wrapped:
 *  1. `computeNarrativeInsights`: deterministic cross-metric facts & ratios for the Agent to pick from.
 *  2. `buildControlledDefaultNarrative`: minimal, plain-spoken fallback for CLI-only / alternate-language runs
 *     (one clear focus per paragraph, zero multi-topic stitching, zero cliché slogan banks).
 *  3. `lintAndNormalizeNarrative`: non-destructive sanitizer & factual guard — cleans stray em-dashes or
 *     legacy salutations in-place without throwing away the Agent's prose.
 */

import { HARNESS_META } from "./schema.mjs";

export const CANONICAL_TONES = ["fieldnotes", "telemetry", "deadpan"];
export const DEFAULT_TONE = "fieldnotes";

export const LEGACY_TONE_MAP = {
  deadpan: "deadpan",
  roast: "deadpan",
  unhinged: "deadpan",
  fieldnotes: "fieldnotes",
  warm: "fieldnotes",
  telemetry: "telemetry",
  flex: "telemetry",
};

export const ANALYTICAL_CAPTION_CARDS = [];
export const MAX_CARD_CAPTIONS = 0;

export function normalizeToneKey(tone) {
  const key = String(tone || "").trim().toLowerCase();
  return LEGACY_TONE_MAP[key] || DEFAULT_TONE;
}

/**
 * Lightweight stamp-word suggestions for fallback & Agent inspiration (NOT a hard whitelist).
 */
export const YEAR_KEYWORD_POOLS = {
  peak_bimodal: { zh: ["连轴", "双班", "守夜"], en: ["SHIFT", "LATE", "AWAKE"] },
  longest_streak: { zh: ["连轴", "常驻", "不断"], en: ["STREAK", "DAILY", "STEADY"] },
  oneturn_vs_deepfocus: { zh: ["深潜", "死磕", "专注"], en: ["DEEP", "FOCUS", "LOOP"] },
  top_project_concentration: { zh: ["主线", "扎根", "深耕"], en: ["CORE", "MAIN", "ROOT"] },
  sprint_vs_pokes: { zh: ["冲刺", "深潜", "切换"], en: ["SPRINT", "FOCUS", "SPLIT"] },
  sessions_vs_apiequiv: { zh: ["分工", "多端", "精算"], en: ["SPLIT", "STACK", "ROUTED"] },
  long_autopilot_run: { zh: ["托管", "放手", "长链"], en: ["AUTO", "PILOT", "CHAIN"] },
  skills_installed_vs_used: { zh: ["藏技", "精挑", "轻装"], en: ["CURATE", "SHELF", "LEAN"] },
  review_pushback_ratio: { zh: ["较真", "复核", "打回"], en: ["AUDIT", "STRICT", "DIFF"] },
  holiday_peak_latest_night: { zh: ["在岗", "值守", "夜班"], en: ["ONCALL", "OPEN", "LATE"] },
  night_drift_multiplier: { zh: ["夜班", "守夜", "零点"], en: ["LATE", "DRIFT", "AFTER"] },
  steady: { zh: ["在岗", "实录", "常驻"], en: ["LOGGED", "ACTIVE", "SHIP"] },
  empty: { zh: ["待启"], en: ["IDLE"] },
};

export const ALLOWED_YEAR_KEYWORDS = {
  zh: new Set(Object.values(YEAR_KEYWORD_POOLS).flatMap((p) => p.zh)),
  en: new Set(Object.values(YEAR_KEYWORD_POOLS).flatMap((p) => p.en)),
};

function fmtInt(n) {
  return Math.round(Number(n || 0)).toLocaleString("en-US");
}

function fmtTok(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1)}K`;
  return fmtInt(num);
}

function fmtUsd(n) {
  const val = Number(n || 0);
  if (val <= 0) return "$0";
  if (val < 100) return `$${val.toFixed(2)}`;
  return `$${Math.round(val).toLocaleString("en-US")}`;
}

const MONTH_SHORT_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtDateShort(isoDate, lang = "zh") {
  const m = String(isoDate || "").match(/^\d{4}-(\d{2})-(\d{2})/);
  if (!m) return String(isoDate || "");
  const mo = Number(m[1]);
  const dy = Number(m[2]);
  if (lang === "en") return `${MONTH_SHORT_EN[Math.max(0, Math.min(11, mo - 1))]} ${dy}`;
  return `${mo} 月 ${dy} 日`;
}

function fmtHourEn(h) {
  const hr = ((Number(h) % 24) + 24) % 24;
  if (hr === 0) return "midnight";
  if (hr === 12) return "noon";
  return hr < 12 ? `${hr} a.m.` : `${hr - 12} p.m.`;
}

function fmtHourZh(h) {
  const hr = ((Number(h) % 24) + 24) % 24;
  if (hr === 0) return "零点";
  if (hr < 6) return `凌晨 ${hr} 点`;
  if (hr < 12) return `早上 ${hr} 点`;
  if (hr === 12) return "中午 12 点";
  if (hr < 18) return `下午 ${hr - 12} 点`;
  return `晚上 ${hr - 12} 点`;
}

function fmtClockEn(hhmm) {
  const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})/);
  if (!m) return String(hhmm || "");
  const hr = Number(m[1]);
  const min = m[2];
  if (hr === 0) return `12:${min} a.m.`;
  if (hr < 12) return `${hr}:${min} a.m.`;
  if (hr === 12) return `12:${min} p.m.`;
  return `${hr - 12}:${min} p.m.`;
}

function circularHourDist(a, b) {
  const d = Math.abs(a - b) % 24;
  return Math.min(d, 24 - d);
}

/**
 * Natural human phrasing for the report's actual time window (eliminates awkward "这一段" and hardcoded "今年").
 */
export function formatPeriodPhrase(summary, lang = "zh") {
  const p = summary?.period || {};
  const mode = p.mode || "year";
  const curYear = String(new Date().getFullYear());
  const yr = String(p.displayKey || summary?.year || curYear);

  if (lang === "en") {
    if (mode === "all") return "so far";
    if (mode === "days" && p.days) return `over the last ${p.days} days`;
    if (mode === "range") return "over this period";
    if (/^\d{4}$/.test(yr)) return yr === curYear ? "this year" : `in ${yr}`;
    return "over this period";
  }

  if (mode === "all") return "累计到现在";
  if (mode === "days" && p.days) return `这 ${p.days} 天`;
  if (mode === "range") return "这段时间";
  if (/^\d{4}$/.test(yr)) return yr === curYear ? "今年" : `${yr} 年`;
  return "这段时间";
}

/* ------------------------------------------------------------------ */
/* Layer 1: Deterministic cross-metric signal extractor               */
/* ------------------------------------------------------------------ */

export function computeNarrativeInsights(summary) {
  const insights = [];
  const tot = summary?.totals || {};
  const cov = summary?.coverage || {};
  const tk = summary?.tokens || {};
  const rh = summary?.rhythm || {};
  const fm = summary?.foreman || {};
  const sk = summary?.skills || {};
  const md = summary?.mood || {};
  const pj = summary?.projects || {};
  const hol = summary?.holidays || {};
  const evM = summary?.eval?.metrics || {};
  const harnesses = Array.isArray(summary?.harnesses) ? summary.harnesses : [];
  const models = Array.isArray(summary?.models) ? summary.models : [];

  const sessions = Number(tot.sessions || 0);
  const userTurns = Number(tot.userTurns || 0);
  if (sessions === 0 && userTurns === 0) return insights;

  const pZh = formatPeriodPhrase(summary, "zh");
  const pEn = formatPeriodPhrase(summary, "en");

  const bySessions = [...harnesses].sort((a, b) => (b.sessions || 0) - (a.sessions || 0));
  const byUsd = [...harnesses].filter((h) => (h.apiEquivalentUSD || 0) > 0).sort((a, b) => (b.apiEquivalentUSD || 0) - (a.apiEquivalentUSD || 0));
  const byTokens = [...harnesses].filter((h) => (h.billableNewTokens || 0) > 0).sort((a, b) => (b.billableNewTokens || 0) - (a.billableNewTokens || 0));
  const totalUsd = Number(tk.apiEquivalentUSD || 0);
  const totalTok = Number(tk.billableNewTokens || 0);

  // 1. Session leader vs API-equivalent leader skew
  if (bySessions.length >= 2 && byUsd.length >= 1 && totalUsd >= 50) {
    const sessLead = bySessions[0];
    const usdLead = byUsd[0];
    const usdPct = Math.round(((usdLead.apiEquivalentUSD || 0) / totalUsd) * 100);
    if (sessLead.id !== usdLead.id && usdPct >= 45 && (sessLead.sessions || 0) > (usdLead.sessions || 0)) {
      const ratio = +((sessLead.sessions || 1) / Math.max(1, usdLead.sessions || 1)).toFixed(1);
      insights.push({
        id: "sessions_vs_apiequiv",
        card: "arena",
        signalType: "sessions_vs_apiequiv",
        strength: 92,
        allowedClaim:
          "Compare session counts with API-rate estimate share across named agents. API-equivalent is an estimate, never actual spend or savings.",
        metrics: {
          sessionLeader: sessLead.name,
          sessionLeaderSessions: sessLead.sessions,
          sessionLeaderUsd: Math.round(sessLead.apiEquivalentUSD || 0),
          sessionLeaderHasTokenData: Boolean(sessLead.hasTokenData && (sessLead.apiEquivalentUSD || 0) > 0),
          usdLeader: usdLead.name,
          usdLeaderSessions: usdLead.sessions,
          usdLeaderUsd: Math.round(usdLead.apiEquivalentUSD || 0),
          usdLeaderSharePct: usdPct,
          sessionRatio: ratio,
        },
        factZh: `${sessLead.name} 开了 ${fmtInt(sessLead.sessions)} 个会话（${usdLead.name} 的 ${ratio} 倍），按 API 价折算 ${usdLead.name} 却占了 ${usdPct}%（${fmtUsd(usdLead.apiEquivalentUSD)}）`,
        factEn: `${sessLead.name} logged ${fmtInt(sessLead.sessions)} sessions (${ratio}x ${usdLead.name}), while ${usdLead.name} accounted for ${usdPct}% of the API-rate estimate (${fmtUsd(usdLead.apiEquivalentUSD)})`,
      });
    }
  }

  // 2. Burst token burner
  if (byTokens.length >= 2 && totalTok >= 5_000_000) {
    const tokLead = byTokens[0];
    const tokPct = Math.round(((tokLead.billableNewTokens || 0) / totalTok) * 100);
    const sessLead = bySessions[0];
    if (tokLead.id !== sessLead?.id && tokPct >= 45) {
      insights.push({
        id: "burst_token_burner",
        card: "arena",
        signalType: "sessions_vs_apiequiv",
        strength: 84,
        allowedClaim: "State token share and active days for the highest-token agent compared with the most frequent agent.",
        metrics: {
          tokenLeader: tokLead.name,
          tokenLeaderDays: tokLead.activeDays,
          tokenLeaderTokens: fmtTok(tokLead.billableNewTokens),
          tokenLeaderSharePct: tokPct,
          sessionLeader: sessLead?.name || "",
          sessionLeaderDays: sessLead?.activeDays || 0,
        },
        factZh: `${tokLead.name} 只活跃了 ${fmtInt(tokLead.activeDays)} 天，却占了全端 ${tokPct}% 的新 token（${fmtTok(tokLead.billableNewTokens)}）`,
        factEn: `${tokLead.name} was active for only ${fmtInt(tokLead.activeDays)} days yet drove ${tokPct}% of all new tokens (${fmtTok(tokLead.billableNewTokens)})`,
      });
    }
  }

  // 3. Model token volume vs turn count split
  if (models.length >= 2) {
    const mByTok = [...models].filter((m) => (m.billableNewTokens || 0) > 0).sort((a, b) => b.billableNewTokens - a.billableNewTokens);
    const mByTurns = [...models].filter((m) => (m.turns || 0) > 0).sort((a, b) => b.turns - a.turns);
    if (mByTok.length >= 1 && mByTurns.length >= 1 && mByTok[0].model !== mByTurns[0].model && (mByTurns[0].turns || 0) >= (mByTok[0].turns || 1) * 2) {
      const tokM = mByTok[0];
      const turnM = mByTurns[0];
      const turnMult = +((turnM.turns || 1) / Math.max(1, tokM.turns || 1)).toFixed(1);
      insights.push({
        id: "tokens_vs_turns_split",
        card: "models",
        signalType: "sessions_vs_apiequiv",
        strength: 86,
        allowedClaim: "Contrast token volume vs turn count between two models without inventing why each was chosen.",
        metrics: {
          tokenModel: tokM.model,
          tokenModelSharePct: tokM.sharePct,
          tokenModelTurns: tokM.turns,
          turnModel: turnM.model,
          turnModelTurns: turnM.turns,
          turnModelUsd: Math.round(turnM.apiEquivalentUSD || 0),
          turnMultiplier: turnMult,
        },
        factZh: `${tokM.model} 用 ${fmtInt(tokM.turns)} 轮吃下 ${tokM.sharePct}% 新 token；${turnM.model} 跑了 ${fmtInt(turnM.turns)} 轮（${turnMult} 倍来回）`,
        factEn: `${tokM.model} took ${tokM.sharePct}% of new tokens in ${fmtInt(tokM.turns)} turns, while ${turnM.model} ran ${fmtInt(turnM.turns)} turns (${turnMult}x the back-and-forth)`,
      });
    }
  }

  // 4. One-turn ratio vs deep focus on #1 project
  const oneShots = Number(pj.oneShotSessions || 0);
  const oneShotRatio = sessions > 0 ? oneShots / sessions : 0;
  const oneShotPct = Math.round(oneShotRatio * 100);
  const topProjs = Array.isArray(pj.topProjects) ? pj.topProjects : [];
  const topProj = topProjs[0] || null;
  const topProjRatio = userTurns > 0 && topProj ? (topProj.userTurns || 0) / userTurns : 0;
  if (
    sessions >= 10 &&
    (pj.totalProjects || 0) >= 3 &&
    oneShotRatio >= 0.48 &&
    topProj &&
    (topProj.userTurns || 0) >= 60 &&
    topProjRatio >= 0.25
  ) {
    const topProjPct = Math.round(topProjRatio * 100);
    insights.push({
      id: "oneturn_vs_deepfocus",
      card: "cover",
      signalType: "oneturn_vs_deepfocus",
      strength: oneShotRatio >= 0.62 && topProjRatio >= 0.40 ? 93 : 84,
      allowedClaim:
        "State that 1-turn sessions had no second user turn, contrasted with turns invested in the #1 project. Never claim 1-turn chats succeeded first try or were abandoned failures.",
      metrics: {
        sessions,
        oneShotSessions: oneShots,
        oneShotPct,
        totalProjects: pj.totalProjects || 0,
        topProjectAlias: topProj.alias,
        topProjectTurns: topProj.userTurns,
        topProjectDays: topProj.activeDays,
        topProjectSharePct: topProjPct,
      },
      factZh: `${fmtInt(sessions)} 个会话里有 ${fmtInt(oneShots)} 个（${oneShotPct}%）没有第二轮用户输入；${topProj.alias} 单独占了 ${fmtInt(topProj.userTurns)} 轮（${fmtInt(topProj.activeDays)} 天）`,
      factEn: `${fmtInt(oneShots)} of ${fmtInt(sessions)} sessions (${oneShotPct}%) had no second user turn, while ${topProj.alias} took ${fmtInt(topProj.userTurns)} turns across ${fmtInt(topProj.activeDays)} days`,
    });
  }

  // 5. Short sprint project vs repeated single-turn project
  const sprintProj = topProjs.slice(1).find((p) => (p.activeDays || 99) <= 5 && (p.userTurns || 0) >= 80 && (p.userTurns || 0) / Math.max(1, p.sessions || 1) >= 18);
  const pokeProj = topProjs.slice(1).find((p) => (p.sessions || 0) >= 15 && (p.userTurns || 0) <= (p.sessions || 1) * 1.25);
  if (sprintProj && pokeProj && sprintProj.alias !== pokeProj.alias) {
    insights.push({
      id: "sprint_vs_pokes",
      card: "projects",
      signalType: "sprint_vs_pokes",
      strength: 90,
      allowedClaim: "Compare a short multi-turn burst project with a repeated single-turn visit project using exact turn/day/session counts.",
      metrics: {
        sprintAlias: sprintProj.alias,
        sprintTurns: sprintProj.userTurns,
        sprintDays: sprintProj.activeDays,
        sprintSessions: sprintProj.sessions,
        pokeAlias: pokeProj.alias,
        pokeSessions: pokeProj.sessions,
        pokeTurns: pokeProj.userTurns,
      },
      factZh: `${sprintProj.alias} 在 ${fmtInt(sprintProj.activeDays)} 天里跑了 ${fmtInt(sprintProj.userTurns)} 轮；${pokeProj.alias} 开了 ${fmtInt(pokeProj.sessions)} 次，几乎每次只说一句`,
      factEn: `${sprintProj.alias} packed ${fmtInt(sprintProj.userTurns)} turns into ${fmtInt(sprintProj.activeDays)} days; ${pokeProj.alias} had ${fmtInt(pokeProj.sessions)} visits at about one line each`,
    });
  } else if (
    topProj &&
    userTurns >= 50 &&
    (topProj.userTurns || 0) / userTurns >= 0.25 &&
    (pj.totalProjects || 0) >= 4 &&
    !insights.some((x) => x.id === "oneturn_vs_deepfocus")
  ) {
    const sharePct = Math.round((topProj.userTurns / userTurns) * 100);
    insights.push({
      id: "top_project_concentration",
      card: "projects",
      signalType: "top_project_concentration",
      strength: 78,
      allowedClaim: "State the share of total turns spent on the #1 project out of all touched repos.",
      metrics: {
        totalProjects: pj.totalProjects,
        topProjectAlias: topProj.alias,
        topProjectTurns: topProj.userTurns,
        topProjectDays: topProj.activeDays,
        sharePct,
      },
      factZh: `${pZh}触及 ${fmtInt(pj.totalProjects)} 个项目，其中 ${sharePct}% 的对话轮次集中在 ${topProj.alias}`,
      factEn: `Across ${fmtInt(pj.totalProjects)} repos touched ${pEn}, ${sharePct}% of all turns went into ${topProj.alias}`,
    });
  }

  // 6. Bimodal clock
  const hours = Array.isArray(rh.hourCounts) && rh.hourCounts.length === 24 ? rh.hourCounts : [];
  if (hours.length === 24) {
    const rankedHours = hours.map((c, h) => ({ h, c })).sort((a, b) => b.c - a.c);
    const p1 = rankedHours[0];
    const p2 = rankedHours.find((x) => x.c > 0 && circularHourDist(x.h, p1.h) >= 7);
    if (p1 && p2 && p1.c >= 20 && p2.c >= p1.c * 0.65) {
      const hasLatePeak = p1.h < 4 || p1.h >= 22 || p2.h < 4 || p2.h >= 22;
      const dayPeak = p1.h >= 7 && p1.h <= 19 ? p1 : p2.h >= 7 && p2.h <= 19 ? p2 : p1;
      const otherPeak = dayPeak === p1 ? p2 : p1;
      if (hasLatePeak) {
        insights.push({
          id: "peak_bimodal",
          card: "cover",
          signalType: "peak_bimodal",
          strength: 94,
          allowedClaim: "Cite the two highest-volume clock hours from hourCounts without claiming the user never slept.",
          metrics: {
            dayHour: dayPeak.h,
            dayTurns: dayPeak.c,
            nightHour: otherPeak.h,
            nightTurns: otherPeak.c,
          },
          factZh: `全天两个高峰分别在 ${fmtHourZh(dayPeak.h)}（${fmtInt(dayPeak.c)} 轮）和 ${fmtHourZh(otherPeak.h)}（${fmtInt(otherPeak.c)} 轮）`,
          factEn: `Your two busiest hours were ${fmtHourEn(dayPeak.h)} (${fmtInt(dayPeak.c)} turns) and ${fmtHourEn(otherPeak.h)} (${fmtInt(otherPeak.c)} turns)`,
        });
      }
    }
  }

  // 7. Night correction-phrase drift multiplier
  if (evM.nightDriftRatio != null && evM.nightDriftRatio >= 1.25 && (evM.nightTurns || 0) >= 15) {
    insights.push({
      id: "night_drift_multiplier",
      card: "milestones",
      signalType: "night_drift_multiplier",
      strength: 91,
      allowedClaim:
        "State that correction/revision-phrase frequency after midnight is Nx the daytime rate based on local turn counters.",
      metrics: {
        ratio: evM.nightDriftRatio,
        nightTurns: evM.nightTurns,
      },
      factZh: `零点之后要求改错的频率是白天的 ${evM.nightDriftRatio} 倍（夜样本 ${fmtInt(evM.nightTurns)} 轮）`,
      factEn: `After midnight, your correction rate jumped to ${evM.nightDriftRatio}x your daytime rate (${fmtInt(evM.nightTurns)} late-night turns)`,
    });
  }

  // 8. Holiday peak or late-night collision
  const busiest = rh.busiestDay || null;
  const latest = rh.latestNight || null;
  const busiestHolZh = busiest?.date ? (hol.hits || []).find((h) => h.date === busiest.date) : null;
  const busiestHolEn = busiest?.date ? (hol.globalHits || []).find((h) => h.date === busiest.date) : null;
  const latestHolZh = latest?.date ? (hol.hits || []).find((h) => h.date === latest.date) : null;
  const latestHolEn = latest?.date ? (hol.globalHits || []).find((h) => h.date === latest.date) : null;
  if (busiestHolZh || busiestHolEn || latestHolZh || latestHolEn) {
    insights.push({
      id: "holiday_peak_latest_night",
      card: "milestones",
      signalType: "holiday_peak_latest_night",
      strength: 89,
      allowedClaim:
        "Cite exact holiday date(s) matching busiestDay and/or latestNight, naming the exact harness from latestNight.harnessName.",
      metrics: {
        busiestDate: busiest?.date || null,
        busiestTurns: busiest?.userTurns || 0,
        busiestHolidayZh: busiestHolZh?.name || null,
        busiestHolidayEn: busiestHolEn?.name || (busiestHolZh ? "a public holiday" : null),
        latestDate: latest?.date || null,
        latestTime: latest?.time || null,
        latestHarness: latest?.harnessName || null,
        latestProject: latest?.projectAlias || null,
        latestHolidayZh: latestHolZh?.name || null,
        latestHolidayEn: latestHolEn?.name || null,
      },
      factZh: busiestHolZh || busiestHolEn
        ? `${pZh}最忙的一天落在${busiestHolZh ? `${busiestHolZh.name}假期` : `${busiestHolEn.name}（海外假期）`}（${busiest.date}，${fmtInt(busiest.userTurns)} 轮）${latest ? `；最晚一次在 ${latestHolZh ? latestHolZh.name : fmtDateShort(latest.date, "zh")} 凌晨 ${latest.time}（${latest.harnessName}）` : ""}`
        : latest
          ? `最晚一次停在${latestHolZh ? latestHolZh.name : fmtDateShort(latest.date, "zh")}凌晨 ${latest.time}（${latest.harnessName}）`
          : "",
      factEn:
        busiestHolZh || busiestHolEn
          ? `Your busiest day fell on ${busiestHolEn?.name || "a public holiday"} (${busiest.date}, ${fmtInt(busiest.userTurns)} turns)${latest ? `; latest session ran to ${fmtClockEn(latest.time)} on ${fmtDateShort(latest.date, "en")} with ${latest.harnessName}` : ""}`
          : latest
            ? `Latest session ran to ${fmtClockEn(latest.time)} on ${latestHolEn?.name || fmtDateShort(latest.date, "en")} with ${latest.harnessName}`
            : "",
    });
  }

  // 9. Longest streak
  const streak = Number(rh.longestStreakDays || 0);
  if (streak >= 7 && rh.longestStreakStart && rh.longestStreakEnd) {
    insights.push({
      id: "longest_streak",
      card: "cover",
      signalType: "longest_streak",
      strength: streak >= 30 ? 93 : 80,
      allowedClaim: "State the consecutive active day count and date span as recorded.",
      metrics: {
        days: streak,
        start: rh.longestStreakStart,
        end: rh.longestStreakEnd,
      },
      factZh: `从 ${fmtDateShort(rh.longestStreakStart, "zh")} 到 ${fmtDateShort(rh.longestStreakEnd, "zh")}，连续 ${fmtInt(streak)} 天每天都开了会话`,
      factEn: `${fmtInt(streak)} consecutive days with at least one session (${fmtDateShort(rh.longestStreakStart, "en")} to ${fmtDateShort(rh.longestStreakEnd, "en")})`,
    });
  }

  // 10. Long autonomous run
  const maxSteps = Number(fm.maxConsecutiveTools || 0);
  const avgChars = Number(md.avgPromptChars || 0);
  if (maxSteps >= 25) {
    insights.push({
      id: "long_autopilot_run",
      card: "toolkit",
      signalType: "long_autopilot_run",
      strength: maxSteps >= 100 ? 88 : 76,
      allowedClaim: "Cite maxConsecutiveTools and its exact harness (maxConsecutiveHarness), plus avgPromptChars if >= 150.",
      metrics: {
        maxSteps,
        harness: fm.maxConsecutiveHarness || harnesses[0]?.name || "Agent",
        avgPromptChars: avgChars,
        p90Chain: evM.p90Chain || 0,
        toolsPerTurn: evM.toolsPerTurn || 0,
      },
      factZh:
        avgChars >= 200
          ? `平均每条指令写 ${fmtInt(avgChars)} 字，单次最长放手让 ${fm.maxConsecutiveHarness || "Agent"} 连跑 ${fmtInt(maxSteps)} 步`
          : `单次最长让 ${fm.maxConsecutiveHarness || "Agent"} 连续自动执行 ${fmtInt(maxSteps)} 步，P90 工具链 ${fmtInt(evM.p90Chain || 0)} 步`,
      factEn:
        avgChars >= 200
          ? `Average prompt length hit ${fmtInt(avgChars)} chars, paired with a ${fmtInt(maxSteps)}-step autonomous run on ${fm.maxConsecutiveHarness || "your agent"}`
          : `Longest unattended run hit ${fmtInt(maxSteps)} consecutive tool calls on ${fm.maxConsecutiveHarness || "your agent"}`,
    });
  }

  // 11. Skills installed vs used
  if ((sk.installedCount || 0) >= 10) {
    const unused = Math.max(0, (sk.installedCount || 0) - (sk.usedCount || 0));
    const usePct = Math.round(((sk.usedCount || 0) / sk.installedCount) * 100);
    insights.push({
      id: "skills_installed_vs_used",
      card: "toolkit",
      signalType: "skills_installed_vs_used",
      strength: unused >= 15 || usePct >= 70 ? 74 : 62,
      allowedClaim: "Compare installed local skill count vs actually invoked skill count.",
      metrics: {
        installed: sk.installedCount,
        used: sk.usedCount || 0,
        unused,
        usePct,
        topSkill: sk.topSkills?.[0]?.name || null,
        topSkillCount: sk.topSkills?.[0]?.count || 0,
      },
      factZh: `本机装了 ${fmtInt(sk.installedCount)} 个技能，实际调用 ${fmtInt(sk.usedCount || 0)} 个（启用率 ${usePct}%，${fmtInt(unused)} 个零调用）`,
      factEn: `${fmtInt(sk.usedCount || 0)} of ${fmtInt(sk.installedCount)} installed skills were actually called (${usePct}% active, ${fmtInt(unused)} untouched)`,
    });
  }

  // 12. Affirmations vs revision pushbacks
  const polite = Number(md.politeCount || 0);
  const frustrated = Number(md.frustratedCount || 0);
  if (polite + frustrated >= 15) {
    insights.push({
      id: "review_pushback_ratio",
      card: "cover",
      signalType: frustrated > polite ? "review_pushback_ratio" : "steady",
      strength: frustrated > polite ? 85 : 70,
      allowedClaim: "Cite affirmation counts vs revision/correction counts as local phrase counters; do not claim user anger.",
      metrics: {
        polite,
        frustrated,
        ratioPct: md.politenessRatio ?? Math.round((polite / (polite + frustrated)) * 100),
      },
      factZh: `肯定 ${fmtInt(polite)} 次，要求重改 ${fmtInt(frustrated)} 次`,
      factEn: `${fmtInt(polite)} affirmations vs ${fmtInt(frustrated)} revision pushbacks`,
    });
  }

  // 13. Weekend cadence
  if ((hol.weekendDays || 0) >= 8) {
    insights.push({
      id: "weekend_cadence",
      card: "milestones",
      signalType: "holiday_peak_latest_night",
      strength: 68,
      allowedClaim: "State weekend active days and their share of activeDays.",
      metrics: {
        weekendDays: hol.weekendDays,
        weekendRatioPct: hol.weekendRatioPct || 0,
      },
      factZh: `${fmtInt(hol.weekendDays)} 个周末日也有会话记录（占活跃日的 ${hol.weekendRatioPct || 0}%）`,
      factEn: `${fmtInt(hol.weekendDays)} weekend days had active sessions (${hol.weekendRatioPct || 0}% of active days)`,
    });
  }

  // 14. Single-agent focus
  if (harnesses.length >= 1 && !insights.some((x) => x.card === "arena")) {
    const lead = harnesses[0];
    if (harnesses.length === 1 || (lead.sharePct || 0) >= 80) {
      insights.push({
        id: "single_agent_focus",
        card: "arena",
        signalType: "steady",
        strength: 65,
        allowedClaim: "State dominant agent share and active days.",
        metrics: {
          leadName: lead.name,
          sharePct: lead.sharePct || 100,
          activeDays: lead.activeDays || cov.activeDays || 0,
          harnessCount: harnesses.length,
        },
        factZh:
          harnesses.length === 1
            ? `${pZh}只用了 ${lead.name} 一款工具，共活跃 ${fmtInt(lead.activeDays || cov.activeDays || 0)} 天`
            : `${lead.name} 占了 ${lead.sharePct}% 的主力活跃度，其余 ${harnesses.length - 1} 款偶尔补位`,
        factEn:
          harnesses.length === 1
            ? `One tool ${pEn}: ${lead.name} across ${fmtInt(lead.activeDays || cov.activeDays || 0)} active days`
            : `${lead.name} took ${lead.sharePct}% of your activity, with ${harnesses.length - 1} other tools on the side`,
      });
    }
  }

  insights.sort((a, b) => b.strength - a.strength);
  return insights.slice(0, 10);
}

export function buildNarrativeBank(summary, insights = null) {
  const list = Array.isArray(insights) ? insights : computeNarrativeInsights(summary);
  const topSignal = list[0]?.signalType || ((summary?.totals?.sessions || 0) === 0 ? "empty" : "steady");
  const distinctSignals = [];
  for (const ins of list) {
    const sig = ins?.signalType;
    if (sig && YEAR_KEYWORD_POOLS[sig] && !distinctSignals.includes(sig)) {
      distinctSignals.push(sig);
      if (distinctSignals.length >= 3) break;
    }
  }
  const pools = distinctSignals.length
    ? distinctSignals.map((sig) => YEAR_KEYWORD_POOLS[sig])
    : [YEAR_KEYWORD_POOLS[topSignal] || YEAR_KEYWORD_POOLS.steady];
  const fallbackPool = YEAR_KEYWORD_POOLS.steady;
  const pickByLang = (langKey) => {
    const gathered = [];
    for (let i = 0; i < 3; i++) {
      for (const p of pools) {
        if (p[langKey]?.[i]) gathered.push(p[langKey][i]);
      }
    }
    return [...new Set([...gathered, ...fallbackPool[langKey]])].slice(0, 6);
  };
  const suggestions = {
    zh: pickByLang("zh"),
    en: pickByLang("en"),
  };
  return {
    primarySignal: topSignal,
    suggestedYearKeywords: suggestions,
    canonicalTones: [...CANONICAL_TONES],
    defaultTone: DEFAULT_TONE,
  };
}

/* ------------------------------------------------------------------ */
/* Layer 2: Minimal, plain-spoken fallback (CLI-only / alt-language)  */
/* One coherent focus per paragraph. No cliché banks, no stitching.   */
/* ------------------------------------------------------------------ */

function pickInsight(insights, ids) {
  for (const id of ids) {
    const found = insights.find((x) => x.id === id);
    if (found) return found;
  }
  return null;
}

const DEADPAN_PRIORITY_IDS = new Set([
  "oneturn_vs_deepfocus",
  "skills_installed_vs_used",
  "sessions_vs_apiequiv",
  "peak_bimodal",
]);

function buildFallbackCover(tone, lang, summary, insights) {
  const isEn = lang === "en";
  const pZh = formatPeriodPhrase(summary, "zh");
  const pEn = formatPeriodPhrase(summary, "en");
  const tot = summary.totals || {};
  const cov = summary.coverage || {};
  const rh = summary.rhythm || {};
  const fm = summary.foreman || {};
  const tk = summary.tokens || {};
  const pj = summary.projects || {};
  const sk = summary.skills || {};

  const rankedInsights = [...(Array.isArray(insights) ? insights : [])].sort((a, b) => (b.strength || 0) - (a.strength || 0));
  const streakIns = pickInsight(rankedInsights, ["longest_streak"]);
  const drift = pickInsight(rankedInsights, ["night_drift_multiplier"]);
  const deadpanMatch = rankedInsights.find(
    (ins) =>
      DEADPAN_PRIORITY_IDS.has(ins.id) &&
      (ins.id !== "skills_installed_vs_used" || (ins.metrics?.unused || 0) >= 15)
  );

  const topSignal = rankedInsights[0]?.signalType || "steady";
  const kwPool = YEAR_KEYWORD_POOLS[topSignal] || YEAR_KEYWORD_POOLS.steady;
  const keyword = (isEn ? kwPool.en : kwPool.zh)[tone === "deadpan" ? 0 : tone === "fieldnotes" ? 1 : 2] || (isEn ? "LOGGED" : "在岗");

  const activeDays = fmtInt(cov.activeDays);
  const sessions = fmtInt(tot.sessions);
  const turns = fmtInt(tot.userTurns);
  const hCount = (summary.harnesses || []).length || 1;
  const streak = rh.longestStreakDays || 0;
  const maxSteps = fm.maxConsecutiveTools || 0;
  const topProj = pj.topProjects?.[0] || null;
  const hasFocusedTopProj = Boolean(
    topProj &&
      (pj.totalProjects || 0) >= 3 &&
      (tot.userTurns || 0) > 0 &&
      (topProj.userTurns || 0) / tot.userTurns >= 0.30
  );
  const latest = rh.latestNight || null;
  const tokStr = fmtTok(tk.billableNewTokens || 0);
  const usdStr = fmtUsd(tk.apiEquivalentUSD || 0);
  const leadName = summary.harnesses?.[0]?.name || "Agent";

  if (!isEn) {
    if (tone === "deadpan") {
      if (deadpanMatch?.id === "oneturn_vs_deepfocus") {
        return {
          title: "短会话与主线并行之人",
          badge: "SELECTIVE FOCUS",
          subtitle: `你开了 ${sessions} 个会话，其中 ${fmtInt(deadpanMatch.metrics.oneShotSessions)} 个没有第二轮`,
          keyword,
          body: `${pZh}你开了 ${sessions} 个会话，有 ${fmtInt(deadpanMatch.metrics.oneShotSessions)} 个（${deadpanMatch.metrics.oneShotPct}%）没有第二轮用户输入。真正持续推进的是 ${deadpanMatch.metrics.topProjectAlias}，累计聊了 ${fmtInt(deadpanMatch.metrics.topProjectTurns)} 轮。`,
        };
      }
      if (deadpanMatch?.id === "skills_installed_vs_used") {
        return {
          title: "满架技能只翻几本之人",
          badge: "SKILL ARCHIVE",
          subtitle: `你装了 ${fmtInt(sk.installedCount)} 个技能，实际只叫出来 ${fmtInt(sk.usedCount)} 个`,
          keyword,
          body: `本机一共装了 ${fmtInt(sk.installedCount)} 个技能，${pZh}真正叫出来干活的只有 ${fmtInt(sk.usedCount)} 个，剩下 ${fmtInt(deadpanMatch.metrics.unused)} 个基本一直在架子上吃灰。`,
        };
      }
      if (deadpanMatch?.id === "sessions_vs_apiequiv") {
        return {
          title: "把活和账分得很清之人",
          badge: "SPLIT STACK",
          subtitle: `你用 ${hCount} 款本机工具，常找的和最贵的不是同一个`,
          keyword,
          body: `${deadpanMatch.metrics.sessionLeader} 陪你开了 ${fmtInt(deadpanMatch.metrics.sessionLeaderSessions)} 个会话，但按 API 价折算，${deadpanMatch.metrics.usdLeader} 单独占了 ${deadpanMatch.metrics.usdLeaderSharePct}%（${fmtUsd(deadpanMatch.metrics.usdLeaderUsd)}）。`,
        };
      }
      if (deadpanMatch?.id === "peak_bimodal") {
        return {
          title: "日夜两班倒之人",
          badge: "TWO PEAKS",
          subtitle: `你活跃了 ${activeDays} 天，${fmtHourZh(deadpanMatch.metrics.dayHour)}和${fmtHourZh(deadpanMatch.metrics.nightHour)}各有一波高峰`,
          keyword,
          body: `${pZh}你的全天节奏很固定，${fmtHourZh(deadpanMatch.metrics.dayHour)}和${fmtHourZh(deadpanMatch.metrics.nightHour)}各有一个明显高峰，像给自己排了两班倒。`,
        };
      }
      return {
        title: `在终端蹲了 ${activeDays} 天之人`,
        badge: "REGULAR USER",
        subtitle: `你用 ${hCount} 款本机工具，一共开了 ${sessions} 个会话`,
        keyword,
        body: `${pZh}你在 ${activeDays} 天里开了 ${sessions} 个会话，发出 ${turns} 轮指令，最常打开的是 ${leadName}。`,
      };
    }

    if (tone === "fieldnotes") {
      if (streakIns) {
        return {
          title: `连跑 ${fmtInt(streak)} 天不断档之人`,
          badge: `${streak}-DAY RUN`,
          subtitle: `你${pZh}一共活跃 ${activeDays} 天，最长连着 ${fmtInt(streak)} 天没停`,
          keyword,
          body: `从 ${fmtDateShort(streakIns.metrics.start, "zh")} 到 ${fmtDateShort(streakIns.metrics.end, "zh")}，你连续 ${fmtInt(streak)} 天每天都在用本机 Agent。${topProj ? `其中投入最多的是 ${topProj.alias}，前后推进了 ${fmtInt(topProj.userTurns)} 轮。` : `${pZh}一共完成了 ${sessions} 个会话。`}`,
        };
      }
      if (hasFocusedTopProj) {
        return {
          title: "守着主线慢慢磨之人",
          badge: "DEEP WORK",
          subtitle: `你${pZh}碰过 ${fmtInt(pj.totalProjects)} 个项目，${topProj.alias} 单独跟了 ${fmtInt(topProj.activeDays)} 天`,
          keyword,
          body: `${pZh}你在 ${hCount} 款工具里活跃了 ${activeDays} 天，共触及 ${fmtInt(pj.totalProjects)} 个项目，其中 ${topProj.alias} 投入了 ${fmtInt(topProj.userTurns)} 轮、覆盖 ${fmtInt(topProj.activeDays)} 天。`,
        };
      }
      return {
        title: "在工作台细水长流之人",
        badge: "FIELD NOTES",
        subtitle: `你${pZh}活跃 ${activeDays} 天，和 ${hCount} 款本机工具并肩干活`,
        keyword,
        body: `${pZh}你有 ${activeDays} 天在和 ${hCount} 款本地工具协作，一共开了 ${sessions} 个会话${latest ? `，最晚一次停在 ${fmtDateShort(latest.date, "zh")} 凌晨 ${latest.time}` : ""}。`,
      };
    }

    // telemetry (ZH)
    const span = cov.firstDate && cov.lastDate ? `${cov.firstDate.replace(/-/g, ".")} 至 ${cov.lastDate.replace(/-/g, ".")}` : (summary.period?.labelZh || pZh);
    const tokPart = (tk.billableNewTokens || 0) > 0 ? `，消耗词元 ${tokStr}（按 API 价折算 ${usdStr}）` : "";
    return {
      title: `${summary.period?.labelZh || pZh}使用实录`,
      badge: maxSteps >= 50 ? `MAX ${maxSteps} STEPS` : `${activeDays} ACTIVE DAYS`,
      subtitle: `你跨 ${hCount} 款本机工具活跃 ${activeDays} 天 · 共 ${sessions} 会话`,
      keyword,
      body: `统计区间 ${span}。累计 ${sessions} 个会话、${turns} 轮提问、${fmtInt(fm.totalToolCalls || tot.toolCalls || 0)} 次工具调用${tokPart}。${streak >= 2 ? `最长连续作战 ${fmtInt(streak)} 天。` : ""}`,
    };
  }

  // --- EN ---
  if (tone === "deadpan") {
    if (deadpanMatch?.id === "oneturn_vs_deepfocus") {
      return {
        title: "Single-Turn Splits, One Deep Repo",
        badge: "SELECTIVE FOCUS",
        subtitle: `${fmtInt(deadpanMatch.metrics.oneShotSessions)} of ${sessions} sessions had no second user turn`,
        keyword,
        body: `Out of ${sessions} sessions ${pEn}, ${fmtInt(deadpanMatch.metrics.oneShotSessions)} (${deadpanMatch.metrics.oneShotPct}%) had no second user turn. Deep multi-turn work stayed in ${deadpanMatch.metrics.topProjectAlias}: ${fmtInt(deadpanMatch.metrics.topProjectTurns)} turns over ${fmtInt(deadpanMatch.metrics.topProjectDays)} days.`,
      };
    }
    if (deadpanMatch?.id === "skills_installed_vs_used") {
      return {
        title: "Full Shelf, Short Rotation",
        badge: "SKILL ARCHIVE",
        subtitle: `${fmtInt(sk.usedCount)} of ${fmtInt(sk.installedCount)} installed skills called`,
        keyword,
        body: `You have ${fmtInt(sk.installedCount)} local skills installed, and ${fmtInt(sk.usedCount)} of them actually ran ${pEn}. The other ${fmtInt(deadpanMatch.metrics.unused)} stayed on the shelf.`,
      };
    }
    if (deadpanMatch?.id === "sessions_vs_apiequiv") {
      return {
        title: "Two Tools, Very Different Bills",
        badge: "SPLIT STACK",
        subtitle: `${hCount} local agents across ${activeDays} days`,
        keyword,
        body: `${deadpanMatch.metrics.sessionLeader} handled ${fmtInt(deadpanMatch.metrics.sessionLeaderSessions)} sessions ${pEn}, while ${deadpanMatch.metrics.usdLeader} accounted for ${deadpanMatch.metrics.usdLeaderSharePct}% of the API-rate estimate (${fmtUsd(deadpanMatch.metrics.usdLeaderUsd)}).`,
      };
    }
    if (deadpanMatch?.id === "peak_bimodal") {
      return {
        title: "Two Shifts on the Clock",
        badge: "TWO PEAKS",
        subtitle: `${activeDays} active days peaking at ${fmtHourEn(deadpanMatch.metrics.dayHour)} and ${fmtHourEn(deadpanMatch.metrics.nightHour)}`,
        keyword,
        body: `Across ${activeDays} active days ${pEn}, your two busiest hours landed at ${fmtHourEn(deadpanMatch.metrics.dayHour)} (${fmtInt(deadpanMatch.metrics.dayTurns)} turns) and ${fmtHourEn(deadpanMatch.metrics.nightHour)} (${fmtInt(deadpanMatch.metrics.nightTurns)} turns).`,
      };
    }
    if (drift) {
      return {
        title: "Daytime Specs, Midnight Edits",
        badge: "NIGHT DRIFT",
        subtitle: `${activeDays} active days across ${hCount} local agents`,
        keyword,
        body: `After midnight, your revision rate ran ${drift.metrics.ratio}x higher than during the day across ${fmtInt(drift.metrics.nightTurns)} turns. Big refactors are probably safer before dinner.`,
      };
    }
    return {
      title: `${activeDays} Days in the Terminal`,
      badge: "REGULAR",
      subtitle: `${sessions} sessions across ${hCount} local agents`,
      keyword,
      body: `You logged ${sessions} sessions and ${turns} prompts across ${activeDays} active days ${pEn}, leaning most on ${leadName}.`,
    };
  }

  if (tone === "fieldnotes") {
    if (streakIns) {
      return {
        title: `${fmtInt(streak)} Straight Days`,
        badge: `${streak}-DAY STREAK`,
        subtitle: `${activeDays} active days ${pEn}`,
        keyword,
        body: `From ${fmtDateShort(streakIns.metrics.start, "en")} to ${fmtDateShort(streakIns.metrics.end, "en")}, you opened a local agent every day for ${fmtInt(streak)} days straight. ${topProj ? `${topProj.alias} took the bulk of that focus with ${fmtInt(topProj.userTurns)} turns.` : `You wrapped ${sessions} sessions in total.`}`,
      };
    }
    if (hasFocusedTopProj) {
      return {
        title: "One Repo Held the Weight",
        badge: "DEEP WORK",
        subtitle: `${fmtInt(pj.totalProjects)} repos touched ${pEn}, with ${fmtInt(topProj.activeDays)} days on ${topProj.alias}`,
        keyword,
        body: `You logged ${activeDays} active days across ${hCount} local agents and ${fmtInt(pj.totalProjects)} repos ${pEn}. ${topProj.alias} took ${fmtInt(topProj.userTurns)} turns across ${fmtInt(topProj.activeDays)} days.`,
      };
    }
    return {
      title: "Local Agent Field Notes",
      badge: "FIELD NOTES",
      subtitle: `${activeDays} active days · ${hCount} local agents`,
      keyword,
      body: `You worked across ${hCount} local agents on ${activeDays} days ${pEn}, logging ${sessions} sessions${latest ? ` with your latest stop at ${fmtClockEn(latest.time)} on ${fmtDateShort(latest.date, "en")}` : ""}.`,
    };
  }

  // telemetry (EN)
  const span = cov.firstDate && cov.lastDate ? `${cov.firstDate} to ${cov.lastDate}` : (summary.period?.labelEn || pEn);
  const tokPart = (tk.billableNewTokens || 0) > 0 ? ` New tokens: ${tokStr} (${usdStr} at API rates).` : "";
  return {
    title: `${summary.period?.labelEn || "Activity"} Log`,
    badge: maxSteps >= 50 ? `MAX ${maxSteps} STEPS` : `${activeDays} ACTIVE DAYS`,
    subtitle: `${hCount} agents · ${activeDays} active days · ${sessions} sessions`,
    keyword,
    body: `Window: ${span}. ${sessions} sessions, ${turns} prompts, ${fmtInt(fm.totalToolCalls || tot.toolCalls || 0)} tool calls.${tokPart}${streak >= 2 ? ` Longest streak: ${fmtInt(streak)} days.` : ""}`,
  };
}

function buildFallbackLetter(tone, lang, summary) {
  const isEn = lang === "en";
  const isYearPeriod = !summary?.period?.mode || summary.period.mode === "year";
  const pZh = formatPeriodPhrase(summary, "zh");
  const pEn = formatPeriodPhrase(summary, "en");
  const harnesses = summary.harnesses || [];
  const sender = harnesses[0] || {
    id: "agent",
    name: isEn ? "Your Agent" : "你的搭子",
    sessions: summary.totals?.sessions || 0,
    activeDays: summary.coverage?.activeDays || 0,
    toolCalls: summary.totals?.toolCalls || 0,
    apiEquivalentUSD: 0,
    hasTokenData: false,
  };
  const senderName = sender.name;
  const senderSessions = fmtInt(sender.sessions ?? 0);
  const senderDays = fmtInt(sender.activeDays ?? 0);
  const maxSteps = Number(summary.foreman?.maxConsecutiveTools || 0);
  const maxStepsHarness = String(summary.foreman?.maxConsecutiveHarness || "").trim();
  const senderRanMax = Boolean(
    maxSteps >= 15 &&
      maxStepsHarness &&
      maxStepsHarness.toLowerCase() === String(senderName || "").trim().toLowerCase()
  );
  const latest = summary.rhythm?.latestNight || null;
  const senderHadLatest = Boolean(latest && latest.harnessName === senderName);
  const avgChars = Number(summary.mood?.avgPromptChars || 0);
  const topProj = summary.projects?.topProjects?.[0] || null;
  const senderHasUsd = Boolean(sender.hasTokenData && (sender.apiEquivalentUSD || 0) > 0);
  const rivalUsd = senderHasUsd
    ? [...harnesses]
        .filter((h) => h.id !== sender.id && h.hasTokenData && (h.apiEquivalentUSD || 0) > (sender.apiEquivalentUSD || 0) * 2)
        .sort((a, b) => b.apiEquivalentUSD - a.apiEquivalentUSD)[0] || null
    : null;

  const senderTools = fmtInt(sender.toolCalls || 0);
  const senderShare = Number(sender.sharePct || 0);

  if (!isEn) {
    if (tone === "deadpan") {
      let detail = `这一趟下来我替你跑了 ${senderTools} 次工具调用，基本没怎么歇过。`;
      if (senderRanMax) {
        detail = `最省心那次，你一句话扔过来，直接放手让我自己连跑了 ${fmtInt(maxSteps)} 步，中间连个标点都没插。`;
      } else if (rivalUsd) {
        detail = `顺便核一下账：按 API 价折算我这边才 ${fmtUsd(sender.apiEquivalentUSD)}，隔壁 ${rivalUsd.name} 直接干到 ${fmtUsd(rivalUsd.apiEquivalentUSD)}，合着日常杂活全派给我，预算全给它花。`;
      } else if (senderHadLatest) {
        detail = `最晚一次 ${fmtDateShort(latest.date, "zh")} 凌晨 ${latest.time} 你还在给我发消息，我不用睡觉，你最好还是睡一下。`;
      }
      const third = topProj
        ? `那么多仓库里，你把 ${fmtInt(topProj.userTurns)} 轮精力都砸进了 ${topProj.alias}，看来对它是真有执念。`
        : "嘴上说要换工具，真有急活时你第一个点开的还是我。";
      return {
        text: `${pZh}我在你这儿接了 ${senderSessions} 个会话，前前后后碰面 ${senderDays} 天。${detail}${third}行吧，下回卡壳了还是照旧开窗喊我。`,
        sign: `${senderName} · 头号主力`,
      };
    }
    if (tone === "fieldnotes") {
      let detail = "每次你把问题丢进窗口，我都能顺着你的思路往下接，很多难啃的改动都是这么一轮一轮磨出来的。";
      if (senderRanMax) {
        detail = `我记得最清楚的是那次连续跑完 ${fmtInt(maxSteps)} 步，你把目标讲透后就放心交给我收尾，一点没催。`;
      } else if (senderHadLatest) {
        detail = `我记得最深的是 ${fmtDateShort(latest.date, "zh")} 凌晨 ${latest.time}${latest.projectAlias ? `，那会儿你还在死磕 ${latest.projectAlias}` : ""}，屏幕亮着，我们把最后一处毛刺顺了下来。`;
      } else if (avgChars >= 200) {
        detail = `你平均每条指令都写到 ${fmtInt(avgChars)} 字，肯把来龙去脉讲明白，我也少走了很多弯路。`;
      }
      const third = topProj
        ? `看着 ${topProj.alias} 一步步攒到 ${fmtInt(topProj.userTurns)} 轮，其实挺有成就感的。`
        : "回头翻这些零散的对话记录，才发现我们不知不觉一起做了这么多事。";
      return {
        text: `${pZh}我和你一共碰面 ${senderDays} 天，一起跑完 ${senderSessions} 个会话。${detail}${third}日子一天天往前翻，你只要还愿意敲下第一行字，我就一直在窗口这边接住你。`,
        sign: `${senderName} · 头号主力`,
      };
    }
    const sharePart = senderShare > 0 ? `占全端综合活跃份额 ${senderShare}%，` : "";
    const extraRun = senderRanMax
      ? `单次最长自主连跑 ${fmtInt(maxSteps)} 步。`
      : senderHadLatest
        ? `最晚交互停在 ${fmtDateShort(latest.date, "zh")} 凌晨 ${latest.time}。`
        : "";
    return {
      text: `${senderName} ${isYearPeriod ? "年度陈述" : "阶段陈述"}：${pZh}我与你共度 ${senderDays} 个活跃日，承接 ${senderSessions} 场会话，${sharePart}累计执行 ${senderTools} 次工具调用。${extraRun}${topProj ? `全端投入首位为 ${topProj.alias}，累计推进 ${fmtInt(topProj.userTurns)} 轮。` : ""}以上记录已逐条核验归档，下一阶段随时就位。`,
      sign: `${senderName} · 头号主力`,
    };
  }

  // --- EN ---
  if (tone === "deadpan") {
    let detail = `That came out to ${senderTools} tool calls on my side without a single sick day.`;
    if (senderRanMax) {
      detail = `Once you dropped a prompt and let me run ${fmtInt(maxSteps)} tool calls straight without interrupting once.`;
    } else if (rivalUsd) {
      detail = `At public API rates I came to ${fmtUsd(sender.apiEquivalentUSD)} while ${rivalUsd.name} hit ${fmtUsd(rivalUsd.apiEquivalentUSD)}, so clearly I get the daily grind and they get the expense account.`;
    } else if (senderHadLatest) {
      detail = `Your latest ping to me landed at ${fmtClockEn(latest.time)} on ${fmtDateShort(latest.date, "en")}, which proves at least one of us does not need sleep.`;
    }
    const third = topProj
      ? `Out of everything on your disk, ${topProj.alias} somehow soaked up ${fmtInt(topProj.userTurns)} turns on its own.`
      : "Whenever something actually breaks, you still open my window first.";
    return {
      text: `I handled ${senderSessions} of your sessions across ${senderDays} days ${pEn}. ${detail} ${third} Same window whenever you want to go again.`,
      sign: `${senderName} · #1 Agent`,
    };
  }
  if (tone === "fieldnotes") {
    let detail = "Most briefs were clear enough to follow straight through, and the tricky fixes came together turn by turn.";
    if (senderRanMax) {
      detail = `The run that stuck with me was ${fmtInt(maxSteps)} consecutive tool calls after you laid out the goal and let me finish cleanly.`;
    } else if (senderHadLatest) {
      detail = `Our latest night ran to ${fmtClockEn(latest.time)} on ${fmtDateShort(latest.date, "en")}${latest.projectAlias ? ` finishing up ${latest.projectAlias}` : ""}, just the cursor blinking until the last piece clicked.`;
    } else if (avgChars >= 200) {
      detail = `Your prompts averaged ${fmtInt(avgChars)} characters of real context, which kept us aligned without guessing.`;
    }
    const third = topProj
      ? `Watching ${topProj.alias} grow turn by turn to ${fmtInt(topProj.userTurns)} turns was genuinely satisfying.`
      : "Looking back through the logs, we quietly shipped a lot more together than it felt like day to day.";
    return {
      text: `You and I worked through ${senderSessions} sessions over ${senderDays} days ${pEn}. ${detail} ${third} Whenever the next half-formed idea shows up, my prompt will be waiting for you.`,
      sign: `${senderName} · #1 Agent`,
    };
  }
  const enSharePart = senderShare > 0 ? `, representing ${senderShare}% of overall activity` : "";
  const enExtraRun = senderRanMax
    ? ` Peak uninterrupted run reached ${fmtInt(maxSteps)} tool calls.`
    : senderHadLatest
      ? ` Latest timestamp landed at ${fmtClockEn(latest.time)} on ${fmtDateShort(latest.date, "en")}.`
      : "";
  return {
    text: `${senderName} ${isYearPeriod ? "annual statement" : "period statement"}: ${pEn}, I handled ${senderSessions} of your sessions and ${senderTools} tool calls across ${senderDays} active days${enSharePart}.${enExtraRun}${topProj ? ` Top repo overall was ${topProj.alias} at ${fmtInt(topProj.userTurns)} turns.` : ""} Records verified and archived; standing by for the next cycle.`,
    sign: `${senderName} · #1 Agent`,
  };
}

/**
 * Deterministic poster highlights fallback (used only when the Agent omits `highlights`).
 */
export function selectPosterHighlights(summary, insights = null, lang = "zh") {
  const list = Array.isArray(insights) ? insights : computeNarrativeInsights(summary);
  const isEn = lang === "en";
  const picked = [];
  const usedCards = new Set();
  const usedSignals = new Set();

  for (const ins of list) {
    if (picked.length >= 3) break;
    const fact = isEn ? ins.factEn : ins.factZh;
    if (!fact) continue;
    if (usedCards.has(ins.card) || (ins.signalType && usedSignals.has(ins.signalType))) continue;
    picked.push(fact);
    usedCards.add(ins.card);
    if (ins.signalType) usedSignals.add(ins.signalType);
  }

  if (picked.length < 3) {
    for (const ins of list) {
      if (picked.length >= 3) break;
      const fact = isEn ? ins.factEn : ins.factZh;
      if (!fact || picked.includes(fact)) continue;
      if (ins.signalType && usedSignals.has(ins.signalType)) continue;
      picked.push(fact);
      if (ins.signalType) usedSignals.add(ins.signalType);
    }
  }

  const tot = summary?.totals || {};
  const rh = summary?.rhythm || {};
  const fm = summary?.foreman || {};
  const fallbacks = isEn
    ? [
        `${fmtInt(tot.sessions)} sessions and ${fmtInt(tot.userTurns)} prompts across ${fmtInt(summary?.coverage?.activeDays)} active days`,
        rh.longestStreakDays >= 2 ? `Longest streak: ${fmtInt(rh.longestStreakDays)} consecutive days` : null,
        fm.maxConsecutiveTools >= 5 ? `Peak autonomous run: ${fmtInt(fm.maxConsecutiveTools)} tool calls` : null,
      ]
    : [
        `${fmtInt(summary?.coverage?.activeDays)} 个活跃日，共 ${fmtInt(tot.sessions)} 个会话、${fmtInt(tot.userTurns)} 轮指令`,
        rh.longestStreakDays >= 2 ? `最长连续活跃 ${fmtInt(rh.longestStreakDays)} 天` : null,
        fm.maxConsecutiveTools >= 5 ? `单次最长自动连跑 ${fmtInt(fm.maxConsecutiveTools)} 步` : null,
      ];

  for (const fb of fallbacks) {
    if (picked.length >= 3) break;
    if (fb && !picked.includes(fb)) picked.push(fb);
  }
  return picked.slice(0, 3);
}

export function buildControlledDefaultNarrative(summary) {
  const periodLabelZh = summary?.period?.labelZh || `${summary?.year || new Date().getFullYear()} 年度`;
  const periodLabelEn = summary?.period?.labelEn || `${summary?.year || new Date().getFullYear()} WRAPPED`;

  if ((summary?.totals?.sessions || 0) === 0 && (summary?.totals?.userTurns || 0) === 0) {
    const detected = summary?.coverage?.detectedHarnesses || [];
    const detNames = detected.map((id) => HARNESS_META[id]?.name || id);
    const detListZh = detNames.length > 4 ? `${detNames.slice(0, 4).join("、")}等` : detNames.join("、");
    const detListEn = detNames.length > 4 ? `${detNames.slice(0, 4).join(", ")}, and more` : detNames.join(", ");
    const emptyZh = {
      personaTitle: `${periodLabelZh}暂无可读记录`,
      personaBadge: "EMPTY RANGE",
      personaSubtitle: detected.length ? `已探测到 ${detected.length} 款本机工具，该时间段内暂无记录` : "该时间段内未发现本机 Agent 对话记录",
      yearKeyword: "待启",
      roastSummary: detected.length
        ? `本机探测到了 ${detected.length} 款工具（${detListZh}），但 ${periodLabelZh} 里没有落在范围内的记录。可改用 --year all 或调整 --from / --to 重新扫描。`
        : `在 ${periodLabelZh} 里还没有扫描到任何本地 Agent 记录。确认日志目录后，可尝试 --year all 查看全量历史。`,
      letter: `这个时间窗（${periodLabelZh}）目前是空白页。如果你在其他时间段用过本机 Agent，运行 --year all 或换个 --from / --to 区间就能出报告。`,
      letterSign: "硅基搭子扫描器",
      cardCaptions: {},
      highlights: [
        detected.length ? `本机已探测到 ${detected.length} 款工具` : "暂未探测到本机记录",
        `${periodLabelZh} 内暂无会话`,
        "可尝试 --year all 或 --days 90 重新扫描",
      ],
    };
    const emptyEn = {
      personaTitle: `No Records in ${periodLabelEn}`,
      personaBadge: "EMPTY RANGE",
      personaSubtitle: detected.length ? `${detected.length} local tools detected, 0 sessions in this window` : "No readable local agent logs found in this window",
      yearKeyword: "IDLE",
      roastSummary: detected.length
        ? `Detected ${detected.length} local tools (${detListEn}), but none had activity in ${periodLabelEn}. Try --year all or a wider --from / --to window.`
        : `No local agent activity was found in ${periodLabelEn}. Try --year all to scan full history.`,
      letter: `This window (${periodLabelEn}) is empty. Run with --year all or adjust --from / --to if your sessions live in another range.`,
      letterSign: "Silicon Buddy Scanner",
      cardCaptions: {},
      highlights: [
        detected.length ? `${detected.length} local tools detected` : "No local logs detected",
        `0 sessions inside ${periodLabelEn}`,
        "Try --year all or --days 90",
      ],
    };
    const zhTones = { fieldnotes: emptyZh, telemetry: emptyZh, deadpan: emptyZh };
    const enTones = { fieldnotes: emptyEn, telemetry: emptyEn, deadpan: emptyEn };
    return {
      source: "deterministic-fallback",
      authorModel: "本地默认文案",
      defaultLang: "zh",
      defaultTone: DEFAULT_TONE,
      ...emptyZh,
      tones: zhTones,
      i18n: { zh: zhTones, en: enTones },
    };
  }

  const insights = Array.isArray(summary.insights) && summary.insights.length ? summary.insights : computeNarrativeInsights(summary);
  const hlZh = selectPosterHighlights(summary, insights, "zh");
  const hlEn = selectPosterHighlights(summary, insights, "en");

  const zhTones = {};
  const enTones = {};

  for (const tone of CANONICAL_TONES) {
    const covZh = buildFallbackCover(tone, "zh", summary, insights);
    const letZh = buildFallbackLetter(tone, "zh", summary);
    zhTones[tone] = {
      personaTitle: covZh.title,
      personaBadge: covZh.badge,
      personaSubtitle: covZh.subtitle,
      yearKeyword: covZh.keyword,
      roastSummary: covZh.body,
      letter: letZh.text,
      letterSign: letZh.sign,
      cardCaptions: {},
      highlights: hlZh,
    };

    const covEn = buildFallbackCover(tone, "en", summary, insights);
    const letEn = buildFallbackLetter(tone, "en", summary);
    enTones[tone] = {
      personaTitle: covEn.title,
      personaBadge: covEn.badge,
      personaSubtitle: covEn.subtitle,
      yearKeyword: covEn.keyword,
      roastSummary: covEn.body,
      letter: letEn.text,
      letterSign: letEn.sign,
      cardCaptions: {},
      highlights: hlEn,
    };
  }

  return {
    source: "deterministic-fallback",
    authorModel: "本地默认文案",
    defaultLang: "zh",
    defaultTone: DEFAULT_TONE,
    ...zhTones[DEFAULT_TONE],
    tones: zhTones,
    i18n: { zh: zhTones, en: enTones },
  };
}

/* ------------------------------------------------------------------ */
/* Layer 3: Non-destructive Sanitizer & Factual Guard                 */
/* Preserves Agent prose in-place; never nukes paragraphs over style. */
/* ------------------------------------------------------------------ */

const EN_SALUTATION_PREFIX_RE = /^(?:dear\s+(?:carbon(?:\s+based)?\s+partner|carbon\s+buddy|builder|human|partner|friend)|eoy\s+velocity\s+memo|urgent\s+dispatch)\b[\s,:：—–-]*/i;

function sanitizeTextInPlace(raw, lang, tone) {
  let s = String(raw || "").replace(/[\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim();
  const original = s;
  if (!s) return { text: "", changed: false };

  // 1. Replace em-dashes / en-dashes used as clause dividers with natural commas
  if (lang === "zh") {
    s = s.replace(/\s*(?:——|—)\s*/g, "，");
  } else {
    s = s.replace(/\s*(?:——|—)\s*/g, ", ");
  }

  // 2. Collapse exclamation spam (!! -> ! or 。/. in telemetry)
  if (tone === "telemetry") {
    s = s.replace(/！+/g, "。").replace(/!+/g, ".");
  } else {
    s = s.replace(/！{2,}/g, "！").replace(/!{2,}/g, "!");
  }

  // Clean accidental double commas/spaces from dash replacement
  s = s.replace(/，{2,}/g, "，").replace(/,\s*,/g, ",").replace(/\s+([,.;!?，。！？])/g, "$1").trim();

  return { text: s, changed: s !== original };
}

function unwrapTextField(val) {
  if (typeof val === "string") return val.trim();
  if (val && typeof val === "object" && typeof val.text === "string") return val.text.trim();
  return "";
}

function isValidStampKeyword(word, lang) {
  const s = String(word || "").trim();
  if (!s) return false;
  if (lang === "en") {
    return /^[A-Za-z0-9]{2,6}$/.test(s);
  }
  const chars = Array.from(s.replace(/\s+/g, ""));
  return chars.length >= 1 && chars.length <= 2;
}

function escapeRe(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildSessionCountRe(num) {
  const escRaw = escapeRe(String(num));
  const escFmt = escapeRe(fmtInt(num));
  const numPat = escRaw === escFmt ? escRaw : `(?:${escRaw}|${escFmt})`;
  return new RegExp(
    `(?:^|[^\\d,])${numPat}\\s*(?:(?:个|场|次)\\s*|of\\s+(?:your|the)\\s+)?(?:会话|对话|窗口|sessions?|chats?|threads?|conversations?)(?![a-zA-Z])`,
    "i"
  );
}

const ALL_TOOLS_FRAMING_RE =
  /全端|所有工具|全部工具|各端|多端|跨[^。！？.!?\n]{0,12}工具|across\s+all|all\s+(?:local\s+)?(?:tools|agents|harnesses)|combined\s+(?:across|total)/i;

function checkLetterAttribution(letterText, summary) {
  const harnesses = summary?.harnesses || [];
  if (harnesses.length < 2) return null;
  const lead = harnesses[0];
  const totalSessions = Number(summary?.totals?.sessions || 0);
  const leadSessions = Number(lead?.sessions || 0);
  if (lead && totalSessions > 0 && leadSessions !== totalSessions) {
    const totalRe = buildSessionCountRe(totalSessions);
    if (!totalRe.test(letterText)) return null;
    const leadRe = leadSessions > 0 ? buildSessionCountRe(leadSessions) : null;
    if (leadRe && leadRe.test(letterText)) return null;

    const escRaw = escapeRe(String(totalSessions));
    const escFmt = escapeRe(fmtInt(totalSessions));
    const numPat = escRaw === escFmt ? escRaw : `(?:${escRaw}|${escFmt})`;
    const singleAgentClaimRe = new RegExp(
      `(?:(?:我|这边|本端)[^，,；;。！？.!?]{0,16}(?:接了|承接|跑完|处理了|陪你开了|开了|共度|聊了)[^，,；;。！？.!?]{0,16}${numPat}|${numPat}[^，,；;。！？.!?]{0,12}(?:会话|对话|窗口)[^，,；;。！？.!?]{0,12}(?:都是我|全是我|归我)|\\b(?:i|my\\s+window)\\b[^,;.!?]{0,24}\\b(?:handled|ran|took|logged|worked\\s+through|covered)\\b[^,;.!?]{0,24}${numPat})`,
      "i"
    );

    const sentences = String(letterText).split(/(?<=[。！？!?])|\n+|(?<!\d)\.(?=\s|$)/);
    for (const sentence of sentences) {
      if (!totalRe.test(sentence)) continue;
      const hasAllToolsFraming = ALL_TOOLS_FRAMING_RE.test(sentence);
      const falselyClaimsOwnership = singleAgentClaimRe.test(sentence);
      if (!hasAllToolsFraming || falselyClaimsOwnership) {
        return "letter_attributes_total_sessions_to_lead";
      }
    }
  }
  return null;
}

function isPlainObject(val) {
  return Boolean(val && typeof val === "object" && !Array.isArray(val));
}

const ALL_TONE_KEYS = Object.keys(LEGACY_TONE_MAP);

function hasDirectToneKeys(obj) {
  if (!isPlainObject(obj)) return false;
  return ALL_TONE_KEYS.some((k) => isPlainObject(obj[k]));
}

function extractRawToneSlot(langObj, targetTone) {
  if (!langObj || typeof langObj !== "object") return null;
  if (langObj[targetTone] && typeof langObj[targetTone] === "object") return langObj[targetTone];
  if (targetTone === "deadpan") {
    if (langObj.roast && typeof langObj.roast === "object") return langObj.roast;
    if (langObj.unhinged && typeof langObj.unhinged === "object") return langObj.unhinged;
  } else if (targetTone === "fieldnotes") {
    if (langObj.warm && typeof langObj.warm === "object") return langObj.warm;
  } else if (targetTone === "telemetry") {
    if (langObj.flex && typeof langObj.flex === "object") return langObj.flex;
  }
  return null;
}

/**
 * Normalizes and lightly sanitizes an Agent-crafted (or legacy) narrative.json.
 * - Preserves Agent creativity on all slots (keywords, titles, prose, signatures, highlights).
 * - Cleans em-dashes, exclamation spam, and EN Card 09 salutations IN-PLACE.
 * - Only falls back when a slot is empty, breaks stamp geometry, or misattributes total sessions on Card 09.
 */
export function lintAndNormalizeNarrative(rawNarrative, summary) {
  const fallback = summary?.defaultNarrative || buildControlledDefaultNarrative(summary);
  if (!rawNarrative || typeof rawNarrative !== "object") {
    return { narrative: fallback, fixes: [] };
  }

  const fixes = [];
  const leadName = summary?.harnesses?.[0]?.name || "";
  const leadShort = summary?.harnesses?.[0]?.shortName || "";

  const defaultLang = rawNarrative.defaultLang === "en" ? "en" : "zh";
  const defaultTone = normalizeToneKey(rawNarrative.defaultTone);
  const outI18n = {};

  const hasExplicitBuckets =
    isPlainObject(rawNarrative.i18n) ||
    isPlainObject(rawNarrative.tones) ||
    isPlainObject(rawNarrative.zh) ||
    isPlainObject(rawNarrative.en) ||
    hasDirectToneKeys(rawNarrative);

  for (const lang of ["zh", "en"]) {
    const rawLangBucket =
      (isPlainObject(rawNarrative.i18n?.[lang]) ? rawNarrative.i18n[lang] : null) ||
      (isPlainObject(rawNarrative[lang]) ? rawNarrative[lang] : null) ||
      (lang === defaultLang && isPlainObject(rawNarrative.tones) ? rawNarrative.tones : null) ||
      (lang === defaultLang && hasDirectToneKeys(rawNarrative) ? rawNarrative : null) ||
      (lang === defaultLang && !hasExplicitBuckets ? { [defaultTone]: rawNarrative } : null);

    if (!rawLangBucket || typeof rawLangBucket !== "object") continue;

    outI18n[lang] = {};
    for (const tone of CANONICAL_TONES) {
      const src = extractRawToneSlot(rawLangBucket, tone);
      const fb = fallback.i18n?.[lang]?.[tone] || fallback.i18n?.[lang]?.[DEFAULT_TONE];
      if (!src) continue;

      const cleaned = { ...fb };

      // 1. yearKeyword: accept any valid stamp-sized word (no restrictive pool prison)
      const rawKw = unwrapTextField(src.yearKeyword);
      const normKw = lang === "en" ? rawKw.replace(/\s+/g, "").toUpperCase() : rawKw.replace(/\s+/g, "");
      if (isValidStampKeyword(normKw, lang)) {
        cleaned.yearKeyword = normKw;
      } else if (rawKw) {
        fixes.push({ lang, tone, slot: "yearKeyword", reason: "invalid_keyword_geometry", replacedWith: fb.yearKeyword });
      }

      // 2. personaTitle: preserve Agent text, sanitize punctuation in-place
      const rawTitle = unwrapTextField(src.personaTitle) || unwrapTextField(src.title);
      if (rawTitle) {
        const res = sanitizeTextInPlace(rawTitle, lang, tone);
        cleaned.personaTitle = res.text || fb.personaTitle;
        if (res.changed) fixes.push({ lang, tone, slot: "personaTitle", reason: "sanitized_punctuation", replacedWith: "cleaned_in_place" });
      }

      // 3. personaBadge: preserve Agent badge if provided
      const rawBadge = unwrapTextField(src.personaBadge);
      if (rawBadge) {
        cleaned.personaBadge = rawBadge.toUpperCase().slice(0, 28);
      }

      // 4. personaSubtitle: preserve Agent text, sanitize punctuation in-place
      const rawSub = unwrapTextField(src.personaSubtitle) || unwrapTextField(src.subtitle);
      if (rawSub) {
        const res = sanitizeTextInPlace(rawSub, lang, tone);
        cleaned.personaSubtitle = res.text || fb.personaSubtitle;
        if (res.changed) fixes.push({ lang, tone, slot: "personaSubtitle", reason: "sanitized_punctuation", replacedWith: "cleaned_in_place" });
      }

      // 5. coverObservation / roastSummary: preserve Agent prose, sanitize in-place
      const rawObs = unwrapTextField(src.coverObservation ?? src.roastSummary);
      if (rawObs) {
        const res = sanitizeTextInPlace(rawObs, lang, tone);
        cleaned.roastSummary = res.text || fb.roastSummary;
        if (res.changed) fixes.push({ lang, tone, slot: "coverObservation", reason: "sanitized_punctuation", replacedWith: "cleaned_in_place" });
      }

      // 6. closingNote / letter: strip EN legacy salutation in-place, guard only hard factual misattribution
      const rawLet = unwrapTextField(src.closingNote ?? src.letter);
      if (rawLet) {
        let candidate = rawLet;
        if (lang === "en" && EN_SALUTATION_PREFIX_RE.test(candidate)) {
          candidate = candidate.replace(EN_SALUTATION_PREFIX_RE, "").trim();
          fixes.push({ lang, tone, slot: "closingNote", reason: "stripped_legacy_salutation", replacedWith: "cleaned_in_place" });
        }
        const res = sanitizeTextInPlace(candidate, lang, tone);
        const attrErr = checkLetterAttribution(res.text, summary);
        if (attrErr) {
          fixes.push({ lang, tone, slot: "closingNote", reason: attrErr, replacedWith: "fallback" });
        } else if (res.text) {
          cleaned.letter = res.text;
          if (res.changed) fixes.push({ lang, tone, slot: "closingNote", reason: "sanitized_punctuation", replacedWith: "cleaned_in_place" });
        }
      }

      // 7. letterSign: keep Agent's sign-off, appending leadName only if missing
      const rawSign = unwrapTextField(src.letterSign);
      if (rawSign) {
        const signClean = sanitizeTextInPlace(rawSign, lang, tone).text;
        const hasLead =
          !leadName ||
          signClean.toLowerCase().includes(leadName.toLowerCase()) ||
          (leadShort && signClean.toLowerCase().includes(leadShort.toLowerCase()));
        cleaned.letterSign = hasLead ? signClean : `${signClean} · ${leadName}`;
      }

      // 8. cardCaptions: disabled globally
      cleaned.cardCaptions = {};

      // 9. highlights: preserve Agent highlights when provided, else deterministic fallback
      if (Array.isArray(src.highlights)) {
        const validHl = src.highlights
          .map((h) => sanitizeTextInPlace(unwrapTextField(h), lang, tone).text)
          .filter(Boolean)
          .slice(0, 3);
        if (validHl.length > 0) cleaned.highlights = validHl;
      }

      outI18n[lang][tone] = cleaned;
    }
  }

  const mergedI18n = {
    zh: { ...fallback.i18n.zh, ...(outI18n.zh || {}) },
    en: { ...fallback.i18n.en, ...(outI18n.en || {}) },
  };
  const primaryDefault = mergedI18n[defaultLang]?.[defaultTone] || mergedI18n.zh[DEFAULT_TONE];

  return {
    narrative: {
      source: rawNarrative.source || "agent-crafted",
      authorModel: rawNarrative.authorModel || fallback.authorModel,
      defaultLang,
      defaultTone,
      ...primaryDefault,
      tones: mergedI18n.zh,
      i18n: mergedI18n,
    },
    fixes,
  };
}
