import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { discoverDsh, scanDsh } from "../src/adapters/dsh.mjs";
import { STOP_JSONL, streamZstdJsonl } from "../src/adapters/utils.mjs";

const hasZstd = typeof zlib.zstdCompressSync === "function";

function writeFrames(file, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const frames = rows.map((row) => zlib.zstdCompressSync(Buffer.from(`${JSON.stringify(row)}\n`, "utf8")));
  fs.writeFileSync(file, Buffer.concat(frames));
}

test("DSH reads multi-frame zstd sessions and skips inherited parentSession prefixes", { skip: !hasZstd }, async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-zstd-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const ts = Date.parse("2026-08-20T10:00:00.000Z");

  writeFrames(path.join(home, ".dsh", "sessions", "proj", "s-main", "session.jsonl.zstd"), [
    { type: "session", version: 0, id: "dsh-main", createdAt: ts, cwd: "/work/demo" },
    { type: "request/header", time: ts + 10, data: { header: { config: { model: "deepseek-flash" } } } },
    { type: "user/message", time: ts + 20, data: { content: [{ type: "text", text: "hello" }] } },
    {
      type: "assistant/message",
      time: ts + 30,
      data: {
        message: { content: [{ type: "text", text: "hi" }] },
        usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 30 },
      },
    },
    { type: "tool/call", time: ts + 40, data: { name: "read_file" } },
  ]);

  writeFrames(path.join(home, ".dsh", "sessions", "proj", "s-child", "session.jsonl.zstd"), [
    {
      type: "session",
      version: 0,
      id: "dsh-child",
      createdAt: ts,
      cwd: "/work/demo",
      parentSession: "dsh-main",
      seedLength: 128,
      delegationDepth: 1,
    },
    { type: "user/message", time: ts + 20, data: { content: [{ type: "text", text: "inherited hello" }] } },
    {
      type: "assistant/message",
      time: ts + 30,
      data: {
        message: { content: [{ type: "text", text: "inherited hi" }] },
        usage: { inputTokens: 9999, outputTokens: 8888, cacheReadTokens: 7777 },
      },
    },
    { type: "tool/call", time: ts + 35, data: { name: "inherited_tool" } },
    { type: "session/end-seed" },
    { type: "request/header", time: ts + 50, data: { header: { config: { model: "deepseek-flash" } } } },
    { type: "user/message", time: ts + 60, data: { content: [{ type: "text", text: "do child work" }] } },
    {
      type: "assistant/message",
      time: ts + 70,
      data: {
        message: { content: [{ type: "text", text: "done" }] },
        usage: { inputTokens: 40, outputTokens: 10, cacheReadTokens: 5 },
      },
    },
    { type: "tool/call", time: ts + 80, data: { name: "read_file" } },
  ]);

  assert.equal(discoverDsh(home).files.length, 2);
  const result = await scanDsh(home, { year: 2026 });
  assert.deepEqual(result.warnings, []);
  assert.equal(result.sessions.length, 1, "only the top-level session is counted");
  assert.equal(result.sessions[0].userTurns, 1);
  assert.equal(result.sessions[0].assistantTurns, 1);
  assert.equal(result.sessions[0].toolCalls, 1);
  assert.equal(result.sessions[0].hasTokenData, true);
  assert.deepEqual(result.tokenRecords.map((r) => r.inputTokens).sort((a, b) => a - b), [40, 100]);
  const childRecord = result.tokenRecords.find((r) => r.inputTokens === 40);
  assert.equal(childRecord.outputTokens, 10);
  assert.equal(childRecord.cacheReadTokens, 5);
});

test("streamZstdJsonl decodes concatenated frames in one chunk and rejects bad trailing bytes", { skip: !hasZstd }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zstd-multi-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "multi.jsonl.zstd");
  writeFrames(file, [{ type: "a" }, { type: "b" }, { type: "c" }]);

  const seen = [];
  await streamZstdJsonl(file, (o) => {
    seen.push(o.type);
  });
  assert.deepEqual(seen, ["a", "b", "c"]);

  const stopped = [];
  await streamZstdJsonl(file, (o) => {
    stopped.push(o.type);
    return STOP_JSONL;
  });
  assert.deepEqual(stopped, ["a"]);

  const bad = path.join(dir, "bad.jsonl.zstd");
  fs.writeFileSync(bad, Buffer.concat([zlib.zstdCompressSync(Buffer.from('{"a":1}\n')), Buffer.from("garbage")]));
  await assert.rejects(() => streamZstdJsonl(bad, () => {}), /zstd/);
});

test("DSH keeps unseeded children, numeric skips and only the child's own usage across restarts", { skip: !hasZstd }, async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-seed-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const usage = inputTokens => ({
    type: "assistant/message", time: Date.parse("2026-08-20T10:00:00Z"), data: { usage: { inputTokens } },
  });
  const save = (id, fields, ...events) => {
    const file = path.join(home, ".dsh", "sessions", id, "session.jsonl.zstd");
    writeFrames(file, [{ type: "session", version: 0, id, ...fields }, ...events]);
    return file;
  };
  const child = { parentSession: "parent", delegationDepth: 1 };
  const marker = { type: "session/end-seed" };
  const tagged = { ...marker, data: { inherited: true } };
  save("parent", {}, usage(100));
  save("zero", { ...child, seedLength: 0 }, usage(1));
  save("no-length", child, usage(2));
  save("numeric", { seedLength: 2 }, usage(100), usage(101), usage(3));
  save("marked", { isSeeded: true }, usage(100), tagged, usage(101), tagged, usage(4), marker, usage(5));
  save("fork", { ...child, seedLength: 20676 }, usage(100), marker, usage(101), marker, usage(6));
  const check = async warnings => {
    const r = await scanDsh(home, { year: 2026 });
    assert.equal(r.warnings.length, warnings);
    assert.deepEqual(r.sessions.map(s => s.id).sort(), ["dsh:marked", "dsh:numeric", "dsh:parent"]);
    assert.equal(r.events.length, 4);
    assert.deepEqual(r.tokenRecords.map(r => r.inputTokens).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 100]);
  };
  await check(0);
  save("missing-cut", { ...child, seedLength: 20676 }, usage(100));
  save("short", { seedLength: 3 }, usage(100));
  const broken = save("broken", {}, usage(888));
  fs.appendFileSync(broken, Buffer.from([0x28, 0xb5]));
  await check(1);
});

test("zstd handles split UTF-8, skippable frames, truncation, source and callback errors", { skip: !hasZstd }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zstd-stream-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "test.jsonl.zstd");
  const line = Buffer.from('{"name":"搭子"}\r\n{"n":2}');
  const split = line.indexOf("搭") + 1;
  const left = zlib.zstdCompressSync(line.subarray(0, split));
  const right = zlib.zstdCompressSync(line.subarray(split));
  const skip = Buffer.alloc(65536 - left.length - 2);
  skip.writeUInt32LE(0x184d2a5f);
  skip.writeUInt32LE(skip.length - 8, 4);
  const first = zlib.zstdCompressSync(Buffer.from('{"n":1}\n'));
  const bad = zlib.zstdCompressSync(line, { params: { [zlib.constants.ZSTD_c_checksumFlag]: 1 } });
  bad[bad.length - 1] ^= 1;
  await assert.rejects(streamZstdJsonl(file, () => {}), { code: "ENOENT" });
  for (const forceBackend of ["node", "cli"]) {
    const read = fn => streamZstdJsonl(file, fn, { forceBackend });
    fs.writeFileSync(file, Buffer.concat([left, skip, right]));
    const rows = [];
    await read(o => rows.push(o));
    assert.deepEqual(rows, [{ name: "搭子" }, { n: 2 }]);
    await assert.rejects(read(async () => { throw new Error("callback failed"); }), /callback failed/);
    for (const tail of [bad, right.subarray(0, -1), skip.subarray(0, -1), Buffer.from("junk")]) {
      fs.writeFileSync(file, Buffer.concat([first, tail]));
      await assert.rejects(read(() => {}));
    }
    fs.writeFileSync(file, Buffer.concat([first, skip, skip, Buffer.from("unread tail")]));
    let n = 0;
    await read(() => { n++; return STOP_JSONL; });
    assert.equal(n, 1);
  }
});
