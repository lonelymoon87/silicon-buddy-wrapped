import fs from "node:fs";
import path from "node:path";
import { createEmptyAdapterResult } from "../schema.mjs";
import { countMoodAndTopics, hashProjectKey, normalizeModelName } from "../redact.mjs";
import {
  addAssistantEmDashes,
  addMood,
  extractSkillFromPathText,
  isTimestampInYear,
  normalizeTokenUsage,
  openSqliteReadOnly,
  parseTimestampMs,
  recordSkillUse,
  sumFileSizesBytes,
  toLocalDateKey,
} from "./utils.mjs";

/**
 * Shared adapter factory for the OpenCode SQLite schema family:
 * OpenCode, ZCode, MiMo Code, and Kilo Code all store `session`, `message`
 * (JSON `data` with role/tokens/modelID), and `part` (text/tool calls).
 */
function createOpenCodeFamilyAdapter({ id, displayName, getDbCandidates, filterRealUserOrigin = false }) {
  function discover(homeDir) {
    const candidates = getDbCandidates(homeDir).filter((p) => fs.existsSync(p));
    return {
      detected: candidates.length > 0,
      files: candidates,
      totalBytes: sumFileSizesBytes(candidates),
      paths: candidates,
    };
  }

  async function scan(homeDir, { year = 2026 } = {}) {
    const result = createEmptyAdapterResult(id);
    const disc = discover(homeDir);
    if (!disc.detected) return result;

    result.detected = true;
    result.discoveredPaths = disc.paths;

    for (const dbPath of disc.files) {
      const opened = await openSqliteReadOnly(dbPath);
      if (!opened || opened.error) {
        if (opened?.error) result.warnings.push(`${displayName} 数据库只读打开失败：${opened.error}`);
        continue;
      }

      const { db } = opened;
      try {
        const tables = new Set(
          db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
        );
        if (!tables.has("session") && !tables.has("message")) continue;

        const sessionMap = new Map();
        const subSessionIds = new Set();

        if (tables.has("session")) {
          const sCols = new Set(db.prepare("PRAGMA table_info(session)").all().map((c) => c.name));
          const sessions = db
            .prepare(
              `SELECT id,
                ${sCols.has("directory") ? "directory" : "NULL as directory"},
                ${sCols.has("parent_id") ? "parent_id" : "NULL as parent_id"},
                ${sCols.has("time_created") ? "time_created" : "NULL as time_created"},
                ${sCols.has("time_updated") ? "time_updated" : "NULL as time_updated"}
               FROM session`
            )
            .all();

          for (const s of sessions) {
            if (s.parent_id) subSessionIds.add(s.id);
            const startedAt = parseTimestampMs(s.time_created);
            const endedAt = parseTimestampMs(s.time_updated) || startedAt;
            // Don't discard yet if time_created is older than range; messages inside may still fall inside range
            sessionMap.set(s.id, {
              id: `${id}:${s.id}`,
              harness: id,
              projectHash: hashProjectKey(s.directory, result.projectLabels),
              startedAt: startedAt && isTimestampInYear(startedAt, year) ? startedAt : Infinity,
              endedAt: endedAt && isTimestampInYear(endedAt, year) ? endedAt : 0,
              _fallbackTs: startedAt || endedAt || null,
              _isSub: Boolean(s.parent_id),
              userTurns: 0,
              assistantTurns: 0,
              toolCalls: 0,
              maxConsecutiveTools: 0,
              models: {},
              hasTokenData: false,
            });
          }
        }

        const userMsgIds = new Map(); // message_id -> { ts, sessionId }
        const assistantMsgIds = new Set();

        if (tables.has("message")) {
          const mCols = new Set(db.prepare("PRAGMA table_info(message)").all().map((c) => c.name));
          const mRows = db
            .prepare(
              `SELECT id, session_id, ${mCols.has("time_created") ? "time_created" : "NULL as time_created"}, data FROM message`
            )
            .all();

          for (const m of mRows) {
            let d = {};
            try {
              d = typeof m.data === "string" ? JSON.parse(m.data) : {};
            } catch {
              continue;
            }
            const sid = m.session_id || d.sessionId || d.sessionID;
            if (!sid) continue;

            let sess = sessionMap.get(sid);
            const ts =
              parseTimestampMs(m.time_created || d.time?.created || d.createdAt) ||
              (sess?._fallbackTs ?? null);
            if (!ts || !isTimestampInYear(ts, year)) continue;

            if (!sess) {
              sess = {
                id: `${id}:${sid}`,
                harness: id,
                projectHash: null,
                startedAt: ts,
                endedAt: ts,
                _fallbackTs: ts,
                _isSub: subSessionIds.has(sid),
                userTurns: 0,
                assistantTurns: 0,
                toolCalls: 0,
                maxConsecutiveTools: 0,
                models: {},
                hasTokenData: false,
              };
              sessionMap.set(sid, sess);
            }

            if (ts < sess.startedAt) sess.startedAt = ts;
            if (ts > sess.endedAt) sess.endedAt = ts;

            if (d.role === "user") {
              if (sess._isSub) continue;
              // ZCode injects automated reminders as user messages unless semantics.origin === "real_user"
              const origin = d.semantics?.origin;
              if (filterRealUserOrigin && origin && origin !== "real_user") continue;

              userMsgIds.set(m.id, { ts, sessionId: sid });
              sess.userTurns += 1;
              result.events.push({
                ts,
                harness: id,
                role: "user",
                sessionId: sess.id,
                projectHash: sess.projectHash,
              });
            } else if (d.role === "assistant") {
              assistantMsgIds.add(m.id);
              const model = normalizeModelName(d.modelID || d.modelId || d.model);
              if (!sess._isSub) {
                sess.assistantTurns += 1;
                if (model !== "unknown") sess.models[model] = (sess.models[model] || 0) + 1;
                result.events.push({
                  ts,
                  harness: id,
                  role: "assistant",
                  sessionId: sess.id,
                  projectHash: sess.projectHash,
                });
              }

              const norm = normalizeTokenUsage(d.tokens);
              if (norm) {
                sess.hasTokenData = true;
                result.tokenRecords.push({
                  harness: id,
                  model,
                  date: toLocalDateKey(ts),
                  ...norm,
                });
              }
            }
          }
        }

        if (tables.has("part")) {
          const pCols = new Set(db.prepare("PRAGMA table_info(part)").all().map((c) => c.name));
          const pRows = db
            .prepare(
              `SELECT session_id, ${pCols.has("message_id") ? "message_id" : "NULL as message_id"}, ${pCols.has("time_created") ? "time_created" : "NULL as time_created"}, data FROM part`
            )
            .all();
          const streakBySession = new Map();

          for (const p of pRows) {
            const sess = sessionMap.get(p.session_id);
            if (!sess) continue;
            const partTs = parseTimestampMs(p.time_created);
            if (partTs && !isTimestampInYear(partTs, year)) continue;
            if (!partTs && sess.startedAt === Infinity) continue;

            let d = {};
            try {
              d = typeof p.data === "string" ? JSON.parse(p.data) : {};
            } catch {
              continue;
            }
            if (d.type === "tool") {
              sess.toolCalls += 1;
              const nextStreak = (streakBySession.get(p.session_id) || 0) + 1;
              streakBySession.set(p.session_id, nextStreak);
              if (nextStreak > sess.maxConsecutiveTools) sess.maxConsecutiveTools = nextStreak;
              const tName = String(d.tool || "tool").slice(0, 80);
              result.toolBreakdown[tName] = (result.toolBreakdown[tName] || 0) + 1;

              const inp = d.state?.input || d.input;
              if (tName.toLowerCase() === "skill" && inp) {
                const sk = inp.skill || inp.name;
                if (sk) recordSkillUse(result.skillUsage, sk);
              } else if (inp) {
                for (const sk of extractSkillFromPathText(JSON.stringify(inp))) {
                  recordSkillUse(result.skillUsage, sk);
                }
              }
            } else if (d.type === "text" && typeof d.text === "string" && !d.synthetic) {
              streakBySession.set(p.session_id, 0);
              if (p.message_id && assistantMsgIds.has(p.message_id)) {
                addAssistantEmDashes(result.quirks, d.text);
              } else if (!p.message_id || userMsgIds.has(p.message_id)) {
                const uInfo = p.message_id ? userMsgIds.get(p.message_id) : null;
                addMood(result.mood, d.text, {
                  countMoodAndTopics,
                  quirks: result.quirks,
                  ts: uInfo?.ts || (sess.startedAt === Infinity ? sess.endedAt : sess.startedAt),
                });
              }
            }
          }
        }

        for (const sess of sessionMap.values()) {
          const isSub = sess._isSub;
          delete sess._isSub;
          delete sess._fallbackTs;
          if (!isSub && (sess.userTurns > 0 || sess.assistantTurns > 0)) {
            sess.startedAt = sess.startedAt === Infinity ? sess.endedAt : sess.startedAt;
            sess.endedAt = Math.max(sess.endedAt, sess.startedAt);
            result.sessions.push(sess);
          }
        }
      } catch (err) {
        result.warnings.push(`${displayName} 解析提示：${err?.message || String(err)}`);
      } finally {
        db.close();
      }
    }

    return result;
  }

  return { discover, scan };
}

const opencodeAdapter = createOpenCodeFamilyAdapter({
  id: "opencode",
  displayName: "OpenCode",
  getDbCandidates: (homeDir) => [
    path.join(homeDir, ".local", "share", "opencode", "opencode.db"),
    path.join(homeDir, "Library", "Application Support", "opencode", "opencode.db"),
    path.join(homeDir, "AppData", "Local", "opencode", "opencode.db"),
  ],
});

const zcodeAdapter = createOpenCodeFamilyAdapter({
  id: "zcode",
  displayName: "ZCode",
  filterRealUserOrigin: true,
  getDbCandidates: (homeDir) => [
    path.join(homeDir, ".zcode", "cli", "db", "db.sqlite"),
  ],
});

const mimoAdapter = createOpenCodeFamilyAdapter({
  id: "mimocode",
  displayName: "MiMo Code",
  getDbCandidates: (homeDir) => [
    path.join(homeDir, ".local", "share", "mimocode", "mimocode.db"),
    path.join(homeDir, "Library", "Application Support", "mimocode", "mimocode.db"),
    path.join(homeDir, "AppData", "Local", "mimocode", "mimocode.db"),
  ],
});

const kiloAdapter = createOpenCodeFamilyAdapter({
  id: "kilo",
  displayName: "Kilo Code",
  getDbCandidates: (homeDir) => [
    path.join(homeDir, ".local", "share", "kilo", "kilo.db"),
    path.join(homeDir, "Library", "Application Support", "kilo", "kilo.db"),
    path.join(homeDir, "AppData", "Local", "kilo", "kilo.db"),
  ],
});

export const discoverOpenCode = opencodeAdapter.discover;
export const scanOpenCode = opencodeAdapter.scan;
export const discoverZCode = zcodeAdapter.discover;
export const scanZCode = zcodeAdapter.scan;
export const discoverMiMoCode = mimoAdapter.discover;
export const scanMiMoCode = mimoAdapter.scan;
export const discoverKilo = kiloAdapter.discover;
export const scanKilo = kiloAdapter.scan;
