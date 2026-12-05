import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createEmptyAdapterResult } from "./schema.mjs";
import { isTimestampInRange, validateTimeZone } from "./adapters/utils.mjs";

export const PACKET_KIND = "silicon-buddy-scan-packet";
export const PACKET_SCHEMA_VERSION = "1.0.0";
const ALLOWED_EVENT_ROLES = new Set(["user", "assistant", "session"]);

/**
 * One-way cross-machine project join key derived strictly from the normalized
 * final folder basename (never full paths, never usernames).
 * Enables merging the same repository across macOS/Linux/Windows even when
 * a high-sensitivity machine exports with `--no-labels`.
 */
export function computeProjectJoinKey(shortName) {
  if (!shortName || typeof shortName !== "string") return null;
  const clean = shortName.trim().toLowerCase();
  if (!clean || clean.includes("/") || clean.includes("\\")) return null;
  return crypto.createHash("sha256").update(`sbw-proj:${clean}`).digest("hex").slice(0, 12);
}

function sanitizeShortLabel(raw) {
  if (!raw || typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s.includes("/") || s.includes("\\")) return null;
  return s.slice(0, 36);
}

function sanitizeDeviceLabel(raw) {
  if (!raw || typeof raw !== "string") return null;
  const s = raw.trim().replace(/[\r\n\t]+/g, " ").slice(0, 32);
  return s || null;
}

/**
 * Losslessly rolls up per-turn token records by (harness, model, date).
 * Preserves exact totals, model share, daily peak tokens, monthly series, and API cost.
 */
export function rollupTokenRecords(records) {
  const byKey = new Map();
  for (const r of records || []) {
    if (!r || !r.harness) continue;
    const model = r.model || "unknown";
    const cumulativeFallback = Boolean(r.cumulativeFallback);
    const date = cumulativeFallback ? "" : (r.date || "");
    const key = `${r.harness}\0${model}\0${date}\0${cumulativeFallback ? "1" : "0"}`;
    let acc = byKey.get(key);
    if (!acc) {
      acc = {
        harness: r.harness,
        model,
        date,
        ...(cumulativeFallback ? { cumulativeFallback: true } : {}),
        inputTokens: 0,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        reasoningTokens: 0,
      };
      byKey.set(key, acc);
    }
    acc.inputTokens += Math.max(0, Number(r.inputTokens || 0));
    acc.cacheWriteTokens += Math.max(0, Number(r.cacheWriteTokens || 0));
    acc.cacheReadTokens += Math.max(0, Number(r.cacheReadTokens || 0));
    acc.outputTokens += Math.max(0, Number(r.outputTokens || 0));
    acc.reasoningTokens += Math.max(0, Number(r.reasoningTokens || 0));
  }
  return [...byKey.values()].filter(
    (r) => r.inputTokens + r.cacheWriteTokens + r.cacheReadTokens + r.outputTokens > 0
  );
}

/**
 * Builds a portable, strictly redacted, human-inspectable JSON scan packet
 * from deterministic local adapter results.
 * - Zero raw prompts, zero full paths, zero usernames, zero hostnames, zero secrets.
 * - Includes short folder basenames in `projectLabels` by default (`includeLabels: true`),
 *   or strips them completely when `includeLabels: false` (`--no-labels`) while keeping
 *   one-way `projectJoinKeys` so same-named repos still merge across machines.
 */
export function buildScanPacket(
  adapterResults,
  { timeRange = null, label = null, includeLabels = true, tz = null } = {}
) {
  const effectiveTz = validateTimeZone(tz || timeRange?.timeZone || null);
  const projectJoinKeys = {};
  const adapters = [];

  for (const res of adapterResults || []) {
    if (!res?.harness) continue;
    const hasData =
      res.detected ||
      (res.sessions?.length || 0) > 0 ||
      (res.events?.length || 0) > 0 ||
      (res.tokenRecords?.length || 0) > 0;
    if (!hasData) continue;

    const cleanLabels = {};
    for (const [hash, rawLabel] of Object.entries(res.projectLabels || {})) {
      const shortName = sanitizeShortLabel(rawLabel);
      if (!shortName) continue;
      const jk = computeProjectJoinKey(shortName);
      if (jk) projectJoinKeys[hash] = jk;
      if (includeLabels) cleanLabels[hash] = shortName;
    }

    const cleanSessions = (res.sessions || []).map((s) => ({
      id: s.id,
      harness: s.harness || res.harness,
      projectHash: s.projectHash || null,
      startedAt: s.startedAt || 0,
      endedAt: s.endedAt || s.startedAt || 0,
      userTurns: Number(s.userTurns || 0),
      assistantTurns: Number(s.assistantTurns || 0),
      toolCalls: Number(s.toolCalls || 0),
      maxConsecutiveTools: Number(s.maxConsecutiveTools || 0),
      models: s.models && typeof s.models === "object" ? { ...s.models } : {},
      hasTokenData: Boolean(s.hasTokenData),
      ...(s.metadataOnly ? { metadataOnly: true } : {}),
    }));

    const cleanEvents = (res.events || [])
      .filter((ev) => ev && ev.ts && ALLOWED_EVENT_ROLES.has(ev.role))
      .map((ev) => ({
        ts: ev.ts,
        harness: ev.harness || res.harness,
        role: ev.role,
        sessionId: ev.sessionId || null,
        projectHash: ev.projectHash || null,
      }));

    adapters.push({
      harness: res.harness,
      detected: Boolean(res.detected),
      warnings: Array.isArray(res.warnings) ? [...res.warnings] : [],
      sessions: cleanSessions,
      events: cleanEvents,
      tokenRecords: rollupTokenRecords(res.tokenRecords),
      mood: {
        politeCount: Number(res.mood?.politeCount || 0),
        frustratedCount: Number(res.mood?.frustratedCount || 0),
        politeTurnCount: Number(res.mood?.politeTurnCount || 0),
        frustratedTurnCount: Number(res.mood?.frustratedTurnCount || 0),
        nightUserTurns: Number(res.mood?.nightUserTurns || 0),
        nightFrustratedTurns: Number(res.mood?.nightFrustratedTurns || 0),
        userMessageCharsTotal: Number(res.mood?.userMessageCharsTotal || 0),
        userMessageCountForChars: Number(res.mood?.userMessageCountForChars || 0),
        topics: res.mood?.topics && typeof res.mood.topics === "object" ? { ...res.mood.topics } : {},
      },
      toolBreakdown: res.toolBreakdown && typeof res.toolBreakdown === "object" ? { ...res.toolBreakdown } : {},
      projectLabels: cleanLabels,
      installedSkills: Array.isArray(res.installedSkills) ? [...new Set(res.installedSkills)] : [],
      skillUsage: res.skillUsage && typeof res.skillUsage === "object" ? { ...res.skillUsage } : {},
      quirks: {
        continueCount: Number(res.quirks?.continueCount || 0),
        bugPanicCount: Number(res.quirks?.bugPanicCount || 0),
        pleaseHelpCount: Number(res.quirks?.pleaseHelpCount || 0),
        emDashCount: Number(res.quirks?.emDashCount || 0),
      },
    });
  }

  const period = timeRange
    ? {
        mode: timeRange.mode,
        year: timeRange.year,
        fromDate: timeRange.fromDate || null,
        toDate: timeRange.toDate || null,
        displayKey: timeRange.displayKey,
        fileSlug: timeRange.fileSlug,
        ...(effectiveTz ? { timeZone: effectiveTz } : {}),
      }
    : null;

  const adaptersForHash = adapters.map(({ projectLabels: _omitLabels, ...rest }) => rest);
  const contentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify({ period, projectJoinKeys, adapters: adaptersForHash }))
    .digest("hex")
    .slice(0, 16);

  const deviceLabel = sanitizeDeviceLabel(label) || `device-${contentHash.slice(0, 6)}`;

  return {
    kind: PACKET_KIND,
    schemaVersion: PACKET_SCHEMA_VERSION,
    packetId: `pkt_${contentHash}`,
    exportedAt: new Date().toISOString(),
    deviceLabel,
    includeLabels: Boolean(includeLabels),
    ...(effectiveTz ? { timeZone: effectiveTz } : {}),
    period,
    projectJoinKeys,
    adapters,
  };
}

/**
 * Loads one or more packet file paths or directories (recursively scanning *.sbw.json / *.json
 * inside direct directory arguments), validating format and deduplicating identical packetIds.
 */
export function loadScanPackets(inputs) {
  const rawPaths = [];
  for (const item of inputs || []) {
    if (!item || typeof item !== "string") continue;
    for (const part of item.split(",")) {
      const p = part.trim();
      if (p) rawPaths.push(path.resolve(p));
    }
  }

  const candidateFiles = [];
  for (const p of rawPaths) {
    if (!fs.existsSync(p)) {
      throw new Error(`找不到合并数据包路径：${p}`);
    }
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      const entries = fs.readdirSync(p, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
      for (const ent of entries) {
        if (!ent.isFile()) continue;
        if (ent.name.endsWith(".sbw.json") || ent.name.endsWith(".json")) {
          candidateFiles.push(path.join(p, ent.name));
        }
      }
    } else if (st.isFile()) {
      candidateFiles.push(p);
    }
  }

  const packets = [];
  const seenPacketIds = new Set();
  const warnings = [];
  let skippedDuplicates = 0;

  for (const filePath of candidateFiles) {
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch (err) {
      if (rawPaths.includes(filePath)) {
        throw new Error(`无法解析合并数据包 ${path.basename(filePath)}：${err?.message || String(err)}`);
      }
      continue;
    }

    if (!parsed || parsed.kind !== PACKET_KIND || !Array.isArray(parsed.adapters)) {
      if (rawPaths.includes(filePath)) {
        throw new Error(`${path.basename(filePath)} 不是有效的硅基搭子脱敏扫描包（缺少 kind="${PACKET_KIND}"）`);
      }
      continue;
    }

    const pid = parsed.packetId || filePath;
    if (seenPacketIds.has(pid)) {
      skippedDuplicates += 1;
      continue;
    }
    seenPacketIds.add(pid);
    packets.push(parsed);
  }

  if (skippedDuplicates > 0) {
    warnings.push(`合并时检测到 ${skippedDuplicates} 份重复导入的数据包，已自动去重跳过。`);
  }

  return { packets, skippedDuplicates, warnings };
}

function isDateKeyInRange(dateKey, targetRange) {
  if (!dateKey || !targetRange || targetRange.mode === "all") return true;
  if (targetRange.fromDate && dateKey < targetRange.fromDate) return false;
  if (targetRange.toDate && dateKey > targetRange.toDate) return false;
  return true;
}

function filterAdapterToRange(res, targetRange) {
  if (!targetRange || targetRange.mode === "all") return res;

  const events = (res.events || []).filter((ev) => ev?.ts && isTimestampInRange(ev.ts, targetRange));
  const activeSessionIds = new Set(events.map((ev) => ev.sessionId).filter(Boolean));
  const sessions = (res.sessions || []).filter((s) => {
    if (activeSessionIds.has(s.id)) return true;
    if (s.startedAt && isTimestampInRange(s.startedAt, targetRange)) return true;
    if (s.endedAt && isTimestampInRange(s.endedAt, targetRange)) return true;
    return false;
  });
  const tokenRecords = (res.tokenRecords || []).filter((r) => isDateKeyInRange(r.date, targetRange));

  return {
    ...res,
    sessions,
    events,
    tokenRecords,
  };
}

/**
 * Merges optional local adapter results with 1..N imported redacted scan packets
 * into a single unified AdapterResult[] suitable for aggregateResults().
 *
 * - Aligns same-named projects across different machines via one-way `projectJoinKeys`
 *   (even when a machine exported with `--no-labels`).
 * - Deduplicates overlapping sessions by (harness, session.id) across synced machines.
 * - Filters packet timestamps/dates to `targetTimeRange` if narrowing a broader export.
 */
export function mergeAdapterSources({
  localResults = null,
  packets = [],
  targetTimeRange = null,
  localLabel = "local",
  include = null,
} = {}) {
  const includeSet = Array.isArray(include) && include.length > 0 ? new Set(include) : null;
  const warnings = [];
  const sources = [];
  let localPacketId = null;

  if (Array.isArray(localResults) && localResults.length > 0) {
    localPacketId = buildScanPacket(localResults, {
      timeRange: targetTimeRange,
      includeLabels: false,
    }).packetId;
    const localJoinKeys = {};
    for (const res of localResults) {
      for (const [hash, rawLabel] of Object.entries(res.projectLabels || {})) {
        const jk = computeProjectJoinKey(sanitizeShortLabel(rawLabel));
        if (jk) localJoinKeys[hash] = jk;
      }
    }
    sources.push({
      sourceIdx: 0,
      isLocal: true,
      label: sanitizeDeviceLabel(localLabel) || "local",
      period: targetTimeRange || null,
      joinKeys: localJoinKeys,
      adapters: localResults,
    });
  }

  for (const pkt of packets || []) {
    if (localPacketId && pkt?.packetId && pkt.packetId === localPacketId) {
      warnings.push(
        `外部包「${sanitizeDeviceLabel(pkt.deviceLabel) || pkt.packetId}」与当前本机扫描结果完全一致，已自动去重跳过（如仅分析外部包可加 --no-local）。`
      );
      continue;
    }
    sources.push({
      sourceIdx: sources.length,
      isLocal: false,
      label: sanitizeDeviceLabel(pkt.deviceLabel) || pkt.packetId || `device-${sources.length}`,
      period: pkt.period || null,
      joinKeys: pkt.projectJoinKeys && typeof pkt.projectJoinKeys === "object" ? pkt.projectJoinKeys : {},
      adapters: Array.isArray(pkt.adapters) ? pkt.adapters : [],
    });
  }

  // 1. Discover cross-machine project join keys present on >= 2 devices
  const joinKeySources = new Map(); // joinKey -> Set<sourceIdx>
  for (const src of sources) {
    for (const jk of Object.values(src.joinKeys)) {
      if (!jk) continue;
      if (!joinKeySources.has(jk)) joinKeySources.set(jk, new Set());
      joinKeySources.get(jk).add(src.sourceIdx);
    }
  }

  const canonicalHashForJoinKey = new Map();
  for (const [jk, srcSet] of joinKeySources.entries()) {
    if (srcSet.size >= 2) {
      canonicalHashForJoinKey.set(jk, `jk_${jk.slice(0, 10)}`);
    }
  }

  const remapHash = (src, h) => {
    if (!h) return null;
    const jk = src.joinKeys[h];
    if (jk && canonicalHashForJoinKey.has(jk)) {
      return canonicalHashForJoinKey.get(jk);
    }
    return h;
  };

  // 2. Merge per harness with session deduplication
  const mergedByHarness = new Map();
  const warnedPeriods = new Set();

  function ensureMerged(harnessId) {
    if (!mergedByHarness.has(harnessId)) {
      mergedByHarness.set(harnessId, {
        result: createEmptyAdapterResult(harnessId),
        sessionMap: new Map(), // session.id -> session object
        skippedSessionIds: new Set(),
        installedSkillSet: new Set(),
        warningSet: new Set(),
      });
    }
    return mergedByHarness.get(harnessId);
  }

  for (const src of sources) {
    // Check period alignment for external packets
    if (!src.isLocal && targetTimeRange && src.period && src.period.fileSlug && targetTimeRange.fileSlug) {
      const pktSlug = src.period.fileSlug;
      const tgtSlug = targetTimeRange.fileSlug;
      if (pktSlug !== tgtSlug && !warnedPeriods.has(`${src.label}:${pktSlug}`)) {
        warnedPeriods.add(`${src.label}:${pktSlug}`);
        warnings.push(
          `外部包「${src.label}」导出区间（${pktSlug}）与当前目标区间（${tgtSlug}）不同，合并时已按目标区间过滤会话与 Token；建议各设备使用相同时间参数导出以完全对齐。`
        );
      }
    }

    for (const rawRes of src.adapters) {
      if (!rawRes?.harness) continue;
      if (includeSet && !includeSet.has(rawRes.harness)) continue;
      const res = src.isLocal ? rawRes : filterAdapterToRange(rawRes, targetTimeRange);
      const bucket = ensureMerged(res.harness);
      const target = bucket.result;

      if (res.detected) target.detected = true;
      for (const w of res.warnings || []) {
        if (!bucket.warningSet.has(w)) {
          bucket.warningSet.add(w);
          target.warnings.push(w);
        }
      }

      // Merge short project labels (remapped to canonical hash when aligned across machines)
      for (const [h, lbl] of Object.entries(res.projectLabels || {})) {
        const clean = sanitizeShortLabel(lbl);
        if (!clean) continue;
        const ch = remapHash(src, h);
        if (ch && !target.projectLabels[ch]) {
          target.projectLabels[ch] = clean;
        }
      }

      // Deduplicate sessions by id (keep richer record when synced across devices)
      const localSkippedInSrc = new Set();
      const replacedSessionIds = new Set();
      for (const s of res.sessions || []) {
        if (!s?.id) continue;
        const remappedSession = {
          ...s,
          projectHash: remapHash(src, s.projectHash),
        };
        const existing = bucket.sessionMap.get(s.id);
        if (!existing) {
          bucket.sessionMap.set(s.id, remappedSession);
        } else {
          const curScore = (remappedSession.userTurns || 0) + (remappedSession.toolCalls || 0);
          const oldScore = (existing.userTurns || 0) + (existing.toolCalls || 0);
          if (curScore > oldScore) {
            replacedSessionIds.add(s.id);
            bucket.sessionMap.set(s.id, {
              ...remappedSession,
              projectHash: remappedSession.projectHash || existing.projectHash,
            });
          } else {
            localSkippedInSrc.add(s.id);
          }
        }
      }

      if (replacedSessionIds.size > 0) {
        target.events = target.events.filter((ev) => !ev.sessionId || !replacedSessionIds.has(ev.sessionId));
      }

      // Merge events (skip events belonging to deduplicated duplicate sessions and non-interactive roles)
      for (const ev of res.events || []) {
        if (!ev?.ts || !ALLOWED_EVENT_ROLES.has(ev.role)) continue;
        if (ev.sessionId && localSkippedInSrc.has(ev.sessionId)) continue;
        target.events.push({
          ...ev,
          projectHash: remapHash(src, ev.projectHash),
        });
      }

      // Merge token records
      for (const tr of res.tokenRecords || []) {
        target.tokenRecords.push({ ...tr });
      }

      // Merge mood counters
      if (res.mood) {
        target.mood.politeCount += Number(res.mood.politeCount || 0);
        target.mood.frustratedCount += Number(res.mood.frustratedCount || 0);
        target.mood.politeTurnCount += Number(res.mood.politeTurnCount || 0);
        target.mood.frustratedTurnCount += Number(res.mood.frustratedTurnCount || 0);
        target.mood.nightUserTurns += Number(res.mood.nightUserTurns || 0);
        target.mood.nightFrustratedTurns += Number(res.mood.nightFrustratedTurns || 0);
        target.mood.userMessageCharsTotal += Number(res.mood.userMessageCharsTotal || 0);
        target.mood.userMessageCountForChars += Number(res.mood.userMessageCountForChars || 0);
        for (const [k, v] of Object.entries(res.mood.topics || {})) {
          target.mood.topics[k] = (target.mood.topics[k] || 0) + Number(v || 0);
        }
      }

      // Merge tools, skills & quirks
      for (const [t, c] of Object.entries(res.toolBreakdown || {})) {
        target.toolBreakdown[t] = (target.toolBreakdown[t] || 0) + Number(c || 0);
      }
      for (const sk of res.installedSkills || []) {
        bucket.installedSkillSet.add(sk);
      }
      for (const [sk, c] of Object.entries(res.skillUsage || {})) {
        target.skillUsage[sk] = (target.skillUsage[sk] || 0) + Number(c || 0);
      }
      if (res.quirks) {
        target.quirks.continueCount += Number(res.quirks.continueCount || 0);
        target.quirks.bugPanicCount += Number(res.quirks.bugPanicCount || 0);
        target.quirks.pleaseHelpCount += Number(res.quirks.pleaseHelpCount || 0);
        target.quirks.emDashCount += Number(res.quirks.emDashCount || 0);
      }
    }
  }

  const adapterResults = [];
  for (const bucket of mergedByHarness.values()) {
    bucket.result.sessions = [...bucket.sessionMap.values()];
    bucket.result.installedSkills = [...bucket.installedSkillSet];
    bucket.result.tokenRecords = rollupTokenRecords(bucket.result.tokenRecords);
    adapterResults.push(bucket.result);
  }

  let inferredTimeZone = null;
  if (!localResults || localResults.length === 0) {
    for (const pkt of packets || []) {
      const candidate = pkt?.timeZone || pkt?.period?.timeZone || null;
      if (candidate) {
        try {
          inferredTimeZone = validateTimeZone(candidate);
          break;
        } catch {
          // ignore invalid packet timezone
        }
      }
    }
  }

  return {
    adapterResults,
    deviceCount: sources.length,
    deviceLabels: sources.map((s) => s.label),
    warnings,
    inferredTimeZone,
  };
}
