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
  openSqliteReadOnly,
  parseTimestampMs,
  recordSkillUse,
  safeStat,
  streamJsonl,
  sumFileSizesBytes,
  toLocalDateKey,
  walkFiles,
} from "./utils.mjs";

export function discoverCodex(homeDir) {
  const root = path.join(homeDir, ".codex");
  if (!fs.existsSync(root)) return { detected: false, files: [], totalBytes: 0, paths: [] };

  const sessionFiles = [
    ...walkFiles(path.join(root, "sessions"), (f, n) => n.endsWith(".jsonl")),
    ...walkFiles(path.join(root, "archived_sessions"), (f, n) => n.endsWith(".jsonl")),
  ];
  const stateDb = path.join(root, "state_5.sqlite");
  const historyDb = path.join(root, "thread_history_1.sqlite");
  const files = [...sessionFiles];
  if (fs.existsSync(stateDb)) files.push(stateDb);
  if (fs.existsSync(historyDb)) files.push(historyDb);

  return {
    detected: files.length > 0,
    files,
    sessionFiles,
    stateDb: fs.existsSync(stateDb) ? stateDb : null,
    historyDb: fs.existsSync(historyDb) ? historyDb : null,
    totalBytes: sumFileSizesBytes(files),
    paths: [root],
  };
}

export async function scanCodex(homeDir, { year = 2026 } = {}) {
  const result = createEmptyAdapterResult("codex");
  const disc = discoverCodex(homeDir);
  if (!disc.detected) return result;

  result.detected = true;
  result.discoveredPaths = disc.paths;
  result.installedSkills = listInstalledSkillsDir(path.join(homeDir, ".codex", "skills"));
  const installedSkillSet = new Set(result.installedSkills.map((s) => s.toLowerCase()));

  const seenSessionIds = new Set();

  for (const file of disc.sessionFiles) {
    // Fast pre-filter using YYYY path structure (for single-year mode) or file mtime
    const yearNum = typeof year === "object" ? (year?.mode === "year" ? Number(year.year) : null) : year !== "all" ? Number(year) : null;
    const m = yearNum ? file.match(/sessions\/(20\d{2})\//) : null;
    if (m && Number(m[1]) !== yearNum) continue;
    const st = safeStat(file);
    if (!m && isFileOlderThanRange(st, year)) continue;

    let sessionId = path.basename(file, ".jsonl");
    let projectHash = null;
    let currentModel = "gpt-5";
    let startedAt = Infinity;
    let endedAt = 0;
    let userTurns = 0;
    let assistantTurns = 0;
    let toolCalls = 0;
    let consecutiveTools = 0;
    let maxConsecutiveTools = 0;
    let hasTokenData = false;
    let prevTotalTokens = 0;
    const models = {};

    await streamJsonl(file, (obj) => {
      const ts = parseTimestampMs(obj.timestamp || obj.payload?.timestamp);
      if (obj.type === "session_meta" && obj.payload) {
        if (obj.payload.session_id || obj.payload.id) {
          sessionId = obj.payload.session_id || obj.payload.id;
        }
        if (obj.payload.cwd) projectHash = hashProjectKey(obj.payload.cwd, result.projectLabels);
        return;
      }

      if (obj.type === "turn_context" && obj.payload) {
        if (obj.payload.model) currentModel = normalizeModelName(obj.payload.model);
        if (obj.payload.cwd) projectHash = hashProjectKey(obj.payload.cwd, result.projectLabels) || projectHash;
        return;
      }

      if (!ts || !isTimestampInYear(ts, year)) return;

      if (obj.type === "response_item" && obj.payload) {
        const p = obj.payload;
        if (p.type === "message" && p.role === "user") {
          const text = extractTextFromContent(p.content).trim();
          const hasImage = Array.isArray(p.content) && p.content.some((b) => b && (b.type === "input_image" || b.type === "image"));
          // Skip Codex-injected context/instruction preamble blocks BEFORE counting user turns or events
          const isInjectedPreamble =
            !hasImage &&
            (!text ||
              /^(<environment_context>|# AGENTS\.md|<INSTRUCTIONS>|<permissions instructions>|<collaboration_mode>|<user_instructions>|<turn_aborted>)/i.test(
                text
              ));
          if (isInjectedPreamble) return;

          userTurns += 1;
          consecutiveTools = 0;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          result.events.push({
            ts,
            harness: "codex",
            role: "user",
            sessionId,
            projectHash,
          });
          if (text) {
            addMood(result.mood, text, { countMoodAndTopics, quirks: result.quirks, ts });
            // Capture explicit $skill-name invocations matching known skills
            const sm = text.matchAll(/\$([a-zA-Z0-9][a-zA-Z0-9_-]{2,40})\b/g);
            for (const m of sm) {
              if (installedSkillSet.has(m[1].toLowerCase())) {
                recordSkillUse(result.skillUsage, m[1]);
              }
            }
          }
        } else if (p.type === "message" && p.role === "assistant") {
          assistantTurns += 1;
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
          if (currentModel !== "unknown") {
            models[currentModel] = (models[currentModel] || 0) + 1;
          }
          result.events.push({
            ts,
            harness: "codex",
            role: "assistant",
            sessionId,
            projectHash,
          });
          addAssistantEmDashes(result.quirks, extractTextFromContent(p.content));
        } else if (
          p.type === "function_call" ||
          p.type === "custom_tool_call" ||
          p.type === "local_shell_call"
        ) {
          toolCalls += 1;
          consecutiveTools += 1;
          if (consecutiveTools > maxConsecutiveTools) maxConsecutiveTools = consecutiveTools;
          const tName = String(p.name || p.type || "tool").slice(0, 80);
          result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;
          // Capture actual SKILL.md reads executed by tool calls (never developer system prompt)
          const argStr = typeof p.arguments === "string" ? p.arguments : JSON.stringify(p.arguments || "");
          for (const sk of extractSkillFromPathText(argStr)) {
            recordSkillUse(result.skillUsage, sk);
          }
          if (ts < startedAt) startedAt = ts;
          if (ts > endedAt) endedAt = ts;
        }
      } else if (obj.type === "event_msg" && obj.payload?.type === "token_count") {
        const info = obj.payload.info;
        if (!info) return;
        const tot = info.total_token_usage;
        const last = info.last_token_usage;
        const cumTotal = Number(tot?.total_tokens || 0);

        // Deduplicate repeated identical total_token_usage heartbeats; only count monotonic advances
        if (cumTotal > prevTotalTokens && last) {
          prevTotalTokens = cumTotal;
          const rawInput = Number(last.input_tokens || 0);
          const cacheRead = Number(last.cached_input_tokens || 0);
          const cacheWrite = Number(last.cache_write_input_tokens || 0);
          const outputTokens = Number(last.output_tokens || 0);
          const reasoningTokens = Number(last.reasoning_output_tokens || 0);
          const nonCachedInput = Math.max(0, rawInput - cacheRead);

          if (nonCachedInput + cacheRead + cacheWrite + outputTokens > 0) {
            hasTokenData = true;
            result.tokenRecords.push({
              harness: "codex",
              model: currentModel,
              date: toLocalDateKey(ts),
              inputTokens: nonCachedInput,
              cacheWriteTokens: cacheWrite,
              cacheReadTokens: cacheRead,
              outputTokens,
              reasoningTokens,
            });
          }
        }
      }
    });

    if (userTurns > 0 || assistantTurns > 0 || toolCalls > 0) {
      seenSessionIds.add(sessionId);
      result.sessions.push({
        id: `codex:${sessionId}`,
        harness: "codex",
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

  // Supplemental read of state_5.sqlite (+ thread_history_1.sqlite turn counts) for threads
  // whose rollout JSONL files were pruned or live only in SQLite projection
  if (disc.stateDb) {
    const turnCountByThread = new Map();
    const turnTimesByThread = new Map();
    if (disc.historyDb) {
      const hOpened = await openSqliteReadOnly(disc.historyDb);
      if (hOpened?.db) {
        try {
          const tRows = hOpened.db
            .prepare("SELECT thread_id, started_at FROM thread_turns WHERE started_at IS NOT NULL")
            .all();
          for (const tr of tRows) {
            turnCountByThread.set(tr.thread_id, (turnCountByThread.get(tr.thread_id) || 0) + 1);
            const ts = parseTimestampMs(tr.started_at);
            if (ts && isTimestampInYear(ts, year)) {
              if (!turnTimesByThread.has(tr.thread_id)) turnTimesByThread.set(tr.thread_id, []);
              turnTimesByThread.get(tr.thread_id).push(ts);
            }
          }
        } catch {
          // ignore
        } finally {
          hOpened.db.close();
        }
      }
    }

    const opened = await openSqliteReadOnly(disc.stateDb);
    if (opened?.db) {
      try {
        const rows = opened.db
          .prepare(
            "SELECT id, created_at, updated_at, cwd, tokens_used, source, model_provider FROM threads"
          )
          .all();
        for (const r of rows) {
          if (seenSessionIds.has(r.id)) continue;
          const startedAt = parseTimestampMs(r.created_at);
          const endedAt = parseTimestampMs(r.updated_at) || startedAt;
          if (!startedAt || !isTimestampInYear(startedAt, year)) continue;

          const pHash = hashProjectKey(r.cwd, result.projectLabels);
          const turns = Math.max(1, turnCountByThread.get(r.id) || 1);
          const tsList = turnTimesByThread.get(r.id);

          result.sessions.push({
            id: `codex:${r.id}`,
            harness: "codex",
            projectHash: pHash,
            startedAt,
            endedAt,
            userTurns: turns,
            assistantTurns: turns,
            toolCalls: 0,
            maxConsecutiveTools: 0,
            models: {},
            hasTokenData: false,
          });

          if (tsList && tsList.length > 0) {
            for (const ts of tsList) {
              result.events.push({
                ts,
                harness: "codex",
                role: "user",
                sessionId: `codex:${r.id}`,
                projectHash: pHash,
              });
            }
          } else {
            result.events.push({
              ts: startedAt,
              harness: "codex",
              role: "user",
              sessionId: `codex:${r.id}`,
              projectHash: pHash,
            });
          }
        }
      } catch {
        // Ignore schema differences
      } finally {
        opened.db.close();
      }
    }
  }

  return result;
}
