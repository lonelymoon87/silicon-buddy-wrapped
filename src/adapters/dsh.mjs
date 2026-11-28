import fs from "node:fs";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { countMoodAndTopics, hashProjectKey, normalizeModelName } from "../redact.mjs";
import {
  addAssistantEmDashes,
  addMood,
  extractSkillFromPathText,
  extractTextFromContent,
  isFileOlderThanRange,
  isTimestampInYear,
  listInstalledSkillsDir,
  parseTimestampMs,
  recordSkillUse,
  safeStat,
  streamJsonl,
  streamZstdJsonl,
  sumFileSizesBytes,
  toLocalDateKey,
  walkFiles,
} from "./utils.mjs";

export function discoverDsh(homeDir) {
  const root = path.join(homeDir, ".dsh");
  if (!fs.existsSync(root)) return { detected: false, files: [], totalBytes: 0, paths: [] };

  const files = walkFiles(
    path.join(root, "sessions"),
    (f, n) => n.endsWith(".jsonl.zstd") || n.endsWith(".jsonl")
  );
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: [root],
  };
}

export async function scanDsh(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("dsh");
  const disc = discoverDsh(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;
  result.installedSkills = listInstalledSkillsDir(path.join(homeDir, ".dsh", "skills"));

  const filePathSet = new Set(disc.files);

  for (const file of disc.files) {
    // A session upgraded in place keeps `.v4.` next to the unversioned file; read only one.
    if (path.basename(file).includes(".v4.") && filePathSet.has(file.replace(".v4.", "."))) {
      continue;
    }
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    let sessionId = path.basename(path.dirname(file));
    const projFolder = path.basename(path.dirname(path.dirname(file)));
    let projectHash = hashProjectKey(projFolder, result.projectLabels);
    let currentModel = "deepseek";
    let delegationDepth = 0;
    let startedAt = Infinity;
    let endedAt = 0;
    let userTurns = 0;
    let assistantTurns = 0;
    let toolCalls = 0;
    let consecutiveTools = 0;
    let maxConsecutiveTools = 0;
    let hasTokenData = false;
    const models = {};

    const reader = file.endsWith(".zstd") ? streamZstdJsonl : streamJsonl;
    try {
      await reader(file, (obj) => {
        if (obj.type === "session") {
          if (obj.id) sessionId = obj.id;
          if (obj.delegationDepth != null) delegationDepth = Number(obj.delegationDepth) || 0;
          if (obj.cwd) projectHash = hashProjectKey(obj.cwd, result.projectLabels) || projectHash;
          const cts = parseTimestampMs(obj.createdAt);
          if (cts && isTimestampInYear(cts, year)) {
            if (cts < startedAt) startedAt = cts;
            if (cts > endedAt) endedAt = cts;
          }
          return;
        }

        if (obj.type === "request/header" || obj.type === "request/context") {
          const m = obj.data?.header?.config?.model || obj.data?.model;
          if (m) currentModel = normalizeModelName(m);
          return;
        }

        const ts = parseTimestampMs(obj.time || obj.time0 || obj.timestamp || obj.createdAt);
        if (!ts || !isTimestampInYear(ts, year)) return;

        if (obj.type === "user/message") {
          if (delegationDepth > 0) return;
          // Only count genuine human turns (ignore internal subagent/system injections when marked)
          const srcKind = obj.data?.source?.kind || obj.data?.source?.type || "";
          if (srcKind && /system|internal|subagent/i.test(String(srcKind))) return;
          userTurns += 1;
          consecutiveTools = 0;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          result.events.push({
            ts,
            harness: "dsh",
            role: "user",
            sessionId: `dsh:${sessionId}`,
            projectHash,
          });
          const text = extractTextFromContent(obj.data?.content);
          addMood(result.mood, text, { countMoodAndTopics, quirks: result.quirks, ts });
        } else if (obj.type === "assistant/message") {
          if (delegationDepth === 0) {
            assistantTurns += 1;
            if (ts < startedAt) startedAt = ts;
            if (ts > endedAt) endedAt = ts;
            if (currentModel !== "unknown") models[currentModel] = (models[currentModel] || 0) + 1;
            result.events.push({
              ts,
              harness: "dsh",
              role: "assistant",
              sessionId: `dsh:${sessionId}`,
              projectHash,
            });
          }
          const aText = extractTextFromContent(obj.data?.message?.content);
          if (aText) addAssistantEmDashes(result.quirks, aText);

          const u = obj.data?.usage || obj.data?.message?.usage;
          if (u && typeof u === "object") {
            const inputTokens = Number(u.inputTokens || u.input_tokens || 0);
            const outputTokens = Number(u.outputTokens || u.output_tokens || 0);
            const cacheReadTokens = Number(u.cacheReadTokens || u.cache_read_tokens || 0);
            const cacheWriteTokens = Number(u.cacheWriteTokens || u.cache_write_tokens || 0);
            if (inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens > 0) {
              hasTokenData = true;
              result.tokenRecords.push({
                harness: "dsh",
                model: currentModel,
                date: toLocalDateKey(ts),
                inputTokens,
                cacheWriteTokens,
                cacheReadTokens,
                outputTokens,
              });
            }
          }
        } else if (obj.type === "tool/call") {
          toolCalls += 1;
          consecutiveTools += 1;
          if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
          const tName = String(obj.data?.name || "tool").slice(0, 80);
          result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
          if (tName === "skill") {
            try {
              const rawArgs = obj.data?.arguments;
              const args = typeof rawArgs === "string" ? JSON.parse(rawArgs) : (rawArgs || {});
              const sk = args.name || args.skill || args.skill_name;
              if (sk) recordSkillUse(result.skillUsage, sk);
            } catch {
              // ignore
            }
          } else if (obj.data?.arguments) {
            for (const sk of extractSkillFromPathText(String(obj.data.arguments))) {
              recordSkillUse(result.skillUsage, sk);
            }
          }
        }
      });
    } catch (err) {
      if (result.warnings.length < 2) {
        result.warnings.push(`DSH 部分会话解压跳过：${err?.message || String(err)}`);
      }
      continue;
    }

    if (userTurns > 0 || assistantTurns > 0 || toolCalls > 0) {
      result.sessions.push({
        id: `dsh:${sessionId}`,
        harness: "dsh",
        projectHash,
        startedAt: startedAt === Infinity ? endedAt : startedAt,
        endedAt: Math.max(endedAt, startedAt === Infinity ? 0 : startedAt),
        userTurns,
        assistantTurns,
        toolCalls,
        maxConsecutiveTools,
        models,
        hasTokenData,
      });
    }
  }

  return result;
}
