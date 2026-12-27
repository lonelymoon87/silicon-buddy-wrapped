import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { discoverCodex, scanCodex } from "../src/adapters/codex.mjs";

test("Codex reads active and archived .jsonl.zst rollouts once alongside plain JSONL", {
  skip: !zlib.zstdCompressSync,
}, async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "codex-zstd-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const active = path.join(home, ".codex", "sessions", "2026", "04");
  const archive = path.join(home, ".codex", "archived_sessions");
  for (const dir of [active, archive]) fs.mkdirSync(dir, { recursive: true });

  function write(dir, id, compressed) {
    const timestamp = "2026-04-02T12:00:00Z";
    const usage = { total_tokens: 120, input_tokens: 100, cached_input_tokens: 80, output_tokens: 20 };
    const rows = [
      { type: "session_meta", payload: { id } },
      { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "hello" }] } },
      { type: "event_msg", payload: { type: "token_count", info: { total_token_usage: usage, last_token_usage: usage } } },
    ];
    const data = Buffer.from(rows.map(row => JSON.stringify({ timestamp, ...row })).join("\n"));
    const name = id + ".jsonl" + (compressed ? ".zst" : "");
    fs.writeFileSync(path.join(dir, name), compressed ? zlib.zstdCompressSync(data) : data);
  }

  write(active, "plain", false);
  write(active, "compressed", true);
  write(archive, "archived", true);
  write(archive, "plain", true);
  fs.writeFileSync(path.join(active, "unrelated.zst"), "ignored");
  assert.equal(discoverCodex(home).sessionFiles.length, 4);
  const result = await scanCodex(home, { year: 2026 });
  assert.deepEqual(result.sessions.map(s => s.id).sort(), ["codex:archived", "codex:compressed", "codex:plain"]);
  assert.equal(result.tokenRecords.length, 3);
  for (const record of result.tokenRecords) {
    assert.equal(record.inputTokens, 20);
    assert.equal(record.cacheReadTokens, 80);
    assert.equal(record.outputTokens, 20);
  }

  fs.writeFileSync(path.join(active, "broken.jsonl.zst"), "not a zstd frame");
  const partial = await scanCodex(home, { year: 2026 });
  assert.equal(partial.tokenRecords.length, 3);
  assert.ok(partial.warnings.some(w => w.includes("zstd")));
});

test("Corrupt compressed Codex and Orca rollouts commit no partial counts or duplicate ids", {
  skip: !zlib.zstdCompressSync,
}, async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "codex-zstd-error-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const { createEmptyAdapterResult } = await import("../src/schema.mjs");
  const timestamp = "2026-08-25T10:00:00Z";
  const frame = row => zlib.zstdCompressSync(Buffer.from(JSON.stringify({ timestamp, ...row }) + "\n"));
  const user = frame({ type: "response_item", payload: { type: "message", role: "user", content: "test" } });
  const tool = frame({ type: "response_item", payload: { type: "function_call", name: "bad_tool" } });
  const usage = amount => frame({ type: "event_msg", payload: { type: "token_count", info: {
    total_token_usage: { total_tokens: amount }, last_token_usage: { input_tokens: amount },
  } } });
  const bad = zlib.zstdCompressSync(Buffer.from("{}\n"), { params: { [zlib.constants.ZSTD_c_checksumFlag]: 1 } });
  bad[bad.length - 1] ^= 1;
  const save = (folder, name, parts) => {
    const dir = path.join(home, ".codex", folder);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name + ".jsonl.zst"), Buffer.concat(parts));
  };
  for (const originator of ["codex", "orca_desktop"]) {
    const meta = frame({ type: "session_meta", payload: { id: originator, originator } });
    save("sessions", originator, [meta, user, tool, usage(999), bad]);
    save("archived_sessions", originator, [meta, user, usage(20)]);
  }
  const orca = createEmptyAdapterResult("orca");
  const codex = await scanCodex(home, { year: 2026, orca });
  for (const result of [codex, orca]) {
    assert.match(result.warnings.join(" "), /zstd/);
    assert.equal(result.sessions.length, 1);
    assert.equal(result.events.length, 1);
    assert.equal(result.events[0].harness, result.harness);
    assert.equal(result.mood.userMessageCountForChars, 1);
    assert.equal(result.toolBreakdown.bad_tool, undefined);
    assert.deepEqual(result.tokenRecords.map(r => r.inputTokens), [20]);
  }
});
