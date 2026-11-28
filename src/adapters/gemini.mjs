import fs from "node:fs";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { countMoodAndTopics, hashProjectKey, normalizeModelName } from "../redact.mjs";
import {
  addMood,
  extractTextFromContent,
  isFileOlderThanRange,
  isTimestampInYear,
  parseTimestampMs,
  safeStat,
  sumFileSizesBytes,
  toLocalDateKey,
  walkFiles,
} from "./utils.mjs";

export function discoverGeminiCli(homeDir) {
  const tmpDir = path.join(homeDir, ".gemini", "tmp");
  if (!fs.existsSync(tmpDir)) return { detected: false, files: [], totalBytes: 0, paths: [] };

  const files = walkFiles(
    tmpDir,
    (full, name) => full.includes(`${path.sep}chats${path.sep}`) && name.endsWith(".json")
  );
  return {
    detected: files.length > 0,
    files,
    totalBytes: sumFileSizesBytes(files),
    paths: [tmpDir],
  };
}

export async function scanGeminiCli(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("gemini");
  const disc = discoverGeminiCli(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;

  for (const file of disc.files) {
    const st = safeStat(file);
    if (isFileOlderThanRange(st, year)) continue;

    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      continue;
    }

    const sessionId = data.sessionId || path.basename(file, ".json");
    const projectHash = data.projectHash ? String(data.projectHash).slice(0, 10) : hashProjectKey(path.dirname(path.dirname(file)), result.projectLabels);
    const messages = Array.isArray(data.messages) ? data.messages : [];
    if (messages.length === 0) continue;

    let startedAt = Infinity;
    let endedAt = 0;
    let userTurns = 0;
    let assistantTurns = 0;
    let toolCalls = 0;
    let consecutiveTools = 0;
    let maxConsecutiveTools = 0;
    let hasTokenData = false;
    const models = {};

    for (const m of messages) {
      const ts = parseTimestampMs(m.timestamp || data.startTime || data.lastUpdated);
      if (!ts || !isTimestampInYear(ts, year)) continue;

      if (m.type === "user" || m.role === "user") {
        userTurns += 1;
        consecutiveTools = 0;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        result.events.push({ ts, harness: "gemini", role: "user", sessionId: `gemini:${sessionId}`, projectHash });
        addMood(result.mood, extractTextFromContent(m.content), { countMoodAndTopics, ts });
      } else if (m.type === "gemini" || m.role === "model" || m.role === "assistant") {
        assistantTurns += 1;
        if (ts < startedAt) startedAt = ts;
        if (ts > endedAt) endedAt = ts;
        const model = normalizeModelName(m.model || data.model || "gemini");
        if (model !== "unknown") models[model] = (models[model] || 0) + 1;
        result.events.push({ ts, harness: "gemini", role: "assistant", sessionId: `gemini:${sessionId}`, projectHash });

        if (Array.isArray(m.toolCalls) && m.toolCalls.length > 0) {
          toolCalls += m.toolCalls.length;
          consecutiveTools += m.toolCalls.length;
          if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
          for (const tc of m.toolCalls) {
            const tName = String(tc?.name || "tool").slice(0, 80);
            result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
          }
        }

        const t = m.tokens || m.usageMetadata;
        if (t && typeof t === "object") {
          const rawIn = Number(t.input || t.promptTokenCount || 0);
          const cached = Number(t.cached || t.cachedContentTokenCount || 0);
          const out = Number(t.output || t.candidatesTokenCount || 0);
          const thoughts = Number(t.thoughts || t.thoughtsTokenCount || 0);
          const nonCachedIn = Math.max(0, rawIn - cached);
          if (nonCachedIn + cached + out + thoughts > 0) {
            hasTokenData = true;
            result.tokenRecords.push({
              harness: "gemini",
              model,
              date: toLocalDateKey(ts),
              inputTokens: nonCachedIn,
              cacheWriteTokens: 0,
              cacheReadTokens: cached,
              outputTokens: out + thoughts,
              reasoningTokens: thoughts,
            });
          }
        }
      }
    }

    if (userTurns > 0 || assistantTurns > 0) {
      result.sessions.push({
        id: `gemini:${sessionId}`,
        harness: "gemini",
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
