---
name: silicon-buddy-wrapped
description: >-
  Generate Silicon Buddy / 硅基搭子总结 through natural-language chat (zero CLI needed): supports
  calendar years, rolling windows (30/90d), custom ranges, all-time history, 10s copy rewrite,
  multi-machine redacted .sbw.json export/merge, and Layer-0 Agent Checkup pulse. Read-only local
  scan across 28 local-first Agent Harnesses; drafts 3 voices (fieldnotes / telemetry / deadpan)
  from redacted summary.json into an offline HTML report with 9 cards, 16+4 SBTI & 4 hidden
  blind-box personas, 5 art themes, 8 CC-BY studio BGM tracks, 30fps live-preview story video,
  ZH/EN toggle, 3-mode privacy, and 3:4/9:16/16:9/58mm PNG exports.
---

# Silicon Buddy / 硅基搭子总结（Agent-Native 自包含 Skill）

You are helping the user generate or export **Silicon Buddy / 硅基搭子总结** entirely through conversation — **the user never needs to type CLI commands**. You translate plain-language requests into local CLI calls (`node "<SKILL_DIR>/bin/cli.mjs"`).
Works out of the box across **Antigravity, Codex, Claude Code, Cursor, WorkBuddy, Hermes, DSH, and CodeArts** on **Node.js ≥ 18.18** (zero `npm install`; automatically falls back to system `python3`/`sqlite3` and `zstd` when running on Node 18/20 without native `node:sqlite`/`zstd`).

### Preflight: Node.js ≥ 18.18 Check
Before running the CLI, check `node -v`. If Node.js is missing or `< 18.18`:
- Politely tell the user this machine needs **Node.js ≥ 18.18** (recommend **Node 22 LTS** for built-in SQLite reading);
- Offer the matching install option: macOS `brew install node`, Windows `winget install OpenJS.NodeJS.LTS`, or the official installer at `https://nodejs.org`;
- **Ask for the user's explicit confirmation** before installing it for them or waiting for them to finish installing — **NEVER silently install Node.js**.

## 4 Non-Negotiable Privacy & Reliability Rules

1. **NEVER read raw conversation logs, credentials, `local-labels.json`, OR `.sbw.json` files directly** (`~/.claude/projects`, `~/.codex/sessions`, `~/.dsh/sessions`, `~/.hermes/state.db`, `~/.workbuddy/workbuddy.db`, `state.vscdb`, `auth.json`, `.env`, `$HOME/.silicon-buddy-wrapped/**/local-labels.json`, `*.sbw.json`). Always delegate scanning, exporting, and merging to `<SKILL_DIR>/bin/cli.mjs`.
2. **Dry-run first, scan only after user consent**: Before scanning the current machine, run `--dry-run` first to show detected local tools and sizes. In interactive chats, **STOP and wait for the user's explicit confirmation** before running `--scan-only` or `--export` (skip waiting ONLY if the user explicitly instructed to scan/export directly, or when running `--no-local` without touching the local machine).
3. **Craft copy strictly from redacted `summary.json`**: Read ONLY the redacted `summary.json` (`$HOME/.silicon-buddy-wrapped/summary.json` or `$HOME/.silicon-buddy-wrapped/runs/<slug>/summary.json`, ~16–20 KB of numbers, counts, and hashed project aliases — zero raw prompts, zero paths, zero real folder names, zero keys). Never invent stats.
4. **Always resolve the CLI from the plugin/skill installation directory**, never from the user's current working directory: check `<SKILL_DIR>/bin/cli.mjs` first, then `<SKILL_DIR>/../../bin/cli.mjs` (when installed inside a plugin's `skills/<name>/` folder, or `${CLAUDE_PLUGIN_ROOT}/bin/cli.mjs`). Write reports and working files under `$HOME/.silicon-buddy-wrapped/` (for `--export`, default to `$HOME/.silicon-buddy-wrapped/exports/`, or write to a user-requested path such as Desktop/Downloads if they explicitly ask).

---

## Step 0: Pick the Right Mode from the User's Request

Match what the user asked in plain language to one of these **4 modes** before running any command:

| User Intent (Natural Language) | Mode | Exact Flow |
| :--- | :--- | :--- |
| "帮我生成今年 / 最近 30 天 / 6 月到 11 月的硅基搭子总结" / "Make my Agent Wrapped" | **Mode A · Standard Report** | Step 1 (`--dry-run` + consent) → Step 2 (`--scan-only`) → Step 3 (write `narrative.json`) → Step 4 (`--html`) |
| "这台电脑只导数据，不生成报告" / "导出一个脱敏包给主力机合并" / "Export scan data only" | **Mode B · Export Only** | Step 1 (`--dry-run` + consent) → run `--export` → **STOP immediately** (NO narrative, NO HTML) |
| "把这几个 `.sbw.json`（或文件夹）和我这台电脑合并生成总结" / "只合并这几份包，别扫我这台电脑" | **Mode C · Multi-Machine Merge** | If including local: Step 1 (`--dry-run` + consent) → Step 2 (`--scan-only --merge ...`) → Step 3 → Step 4.<br>If "不扫本机 / packets only": **skip Step 1**, run Step 2 (`--scan-only --no-local --merge ...`) → Step 3 → Step 4 |
| "不满意文案 / 换个毒舌文风 / 重写一下" or pasted sidebar rewrite prompt | **Mode D · Fast Rewrite (10s)** | **Skip Steps 1 & 2** → read existing `summary.json` (and prior `narrative.json` if present) → rewrite `narrative.json` → Step 4 (`--html --summary "<that-summary.json>" --narrative "$HOME/.silicon-buddy-wrapped/narrative.json" --out "$HOME/.silicon-buddy-wrapped/agent-wrapped.html"`) |

### Translating Plain-Language Requests to CLI Flags (Internal Reference for You)

- **Time window** (default = current calendar year; never hardcode a year):
  - Current year / specific year / all history → omit date flags for current year, or pass `--year 2025` / `--year all` (do NOT pass `--from YYYY-01-01 --to <today>` for an annual report)
  - Rolling window ("最近 30 天 / 近三个月") → `--days 30` / `--days 90`
  - Custom range ("6 月 1 号到 11 月底") → `--from YYYY-MM-DD --to YYYY-MM-DD`
- **Quick Agent Checkup ("帮我做个 Agent 体检 / 看看返工率和工具链深")** → run `node "<SKILL_DIR>/bin/cli.mjs" checkup` for a fast local numeric hygiene pulse across 4 departments, or pass `--eval` to Step 4 to open the `Agent 体检` panel in the HTML report.
- **Device label ("这台叫公司电脑 / work-linux")** → add `--label "<short-name>"` (if unnamed, omit `--label` — NEVER pass hostname or username).
- **Cloud VM timezone ("在 Muse VM / UTC 服务器里导数据，按北京时间算")** → add `--tz Asia/Shanghai` (or the user's IANA timezone) to `--export` so UTC cloud VMs bucket hours and dates in the user's real timezone.
- **Optional public nickname ("封面署名叫陈同学 / 加个网名")** → add `--owner "<name>"` ONLY to `--html` / `--serve` (never writes to `summary.json` or `.sbw.json`; leave unset unless explicitly requested).
- **Hide project names on sensitive machines ("项目名也完全不要留")** → add `--no-labels` (default `--export` keeps only the final project/folder short name with zero full paths, so same-named projects merge naturally across machines).
- **Merge multiple packets** → `--merge "<path1,path2>"` or `--merge "<folder>"` (flag is repeatable; also check `$HOME/.silicon-buddy-wrapped/exports/` if the user says they already dropped packets there).

---

## Mode B · Export Only（副机只导脱敏数据，不出报告）

1. Run `--dry-run` first and wait for user consent (Rule 2).
2. Run `--export` with matching time window and optional `--label` / `--no-labels` / `--out`:
   ```bash
   node "<SKILL_DIR>/bin/cli.mjs" --export --label "<device-label>"
   # Optional: --year <YYYY|all> | --days <N> | --from YYYY-MM-DD --to YYYY-MM-DD | --no-labels | --out "<path>.sbw.json"
   ```
3. **STOP here.** Do NOT write `narrative.json`, do NOT generate HTML, and do NOT open the `.sbw.json` file.
4. Reply concisely to the user with:
   - The exported `.sbw.json` file path, time window, active tool count, and privacy summary (short project names only, zero full paths / raw prompts / credentials; or fully stripped if `--no-labels`).
   - A **ready-to-paste sentence** for the Agent on their primary computer (do NOT ask the user to run terminal commands), e.g.:
     > 「把 `<文件名>.sbw.json` 拷到主力电脑后，直接对那台电脑的 Agent 说：『帮我生成硅基搭子总结，顺便把这个数据包合并进来：<路径>』即可。」

---

## Mode C · Multi-Machine Merge（主力机联合分析）

1. If including the primary machine's own logs (default), run **Step 1 (`--dry-run`)** and wait for consent. If the user explicitly said **"不要扫本机 / 只合并这些包"**, skip Step 1 and pass `--no-local`.
2. Match the time window the user asked for (if the user didn't specify one, match the period indicated in the packet filename such as `2025` / `days-30` / `YYYY-MM-DD_to_YYYY-MM-DD`, or default to the current year).
3. Run **Step 2** with `--merge`:
   ```bash
   node "<SKILL_DIR>/bin/cli.mjs" --scan-only --merge "<file1.sbw.json,file2.sbw.json|folder>" \
     --out "$HOME/.silicon-buddy-wrapped/summary.json"
   # Add --no-local to merge packets only without scanning this machine
   # Add --label "<primary-device-label>" if the user named this machine too
   ```
4. Continue straight to **Step 3** and **Step 4** below. Same-named projects across machines merge automatically by final project/folder name, and real project names stay isolated in the primary machine's `0600` `local-labels.json` (never in `summary.json`). When `summary.coverage.deviceCount > 1`, you may naturally mention multi-device collaboration in the narrative (never invent device stats); if the CLI printed any period-mismatch or duplicate-packet warnings, relay them clearly to the user.

---

## Mode D · Fast Rewrite（不满意文案 / 想换风格？10 秒跳过扫描直接重写）

If the target `summary.json` (`$HOME/.silicon-buddy-wrapped/runs/<slug>/summary.json` or `$HOME/.silicon-buddy-wrapped/summary.json`) ALREADY exists and the user asks to **rewrite copy, try a new tone/genre, or change phrasing**:
- **SKIP Step 1 & Step 2 completely** (do NOT re-scan logs!).
- If `$HOME/.silicon-buddy-wrapped/narrative.json` already exists, read it first so the rewrite deliberately picks **fresh angles, headlines, and subtitles** instead of repeating the previous draft.
- Read that snapshot `summary.json`, write a brand-new `$HOME/.silicon-buddy-wrapped/narrative.json` honoring the user's requested style (update `defaultTone` if the user asks for a specific voice; if they sent the sidebar rewrite prompt as-is, refresh all 3 voices with new data angles and phrasing), and run ONLY **Step 4** — **never omit `--narrative`**:
  ```bash
  node "<SKILL_DIR>/bin/cli.mjs" --html \
    --summary "<that-summary.json>" \
    --narrative "$HOME/.silicon-buddy-wrapped/narrative.json" \
    --out "$HOME/.silicon-buddy-wrapped/agent-wrapped.html"
  ```

---

## Standard 4-Step Workflow (Mode A & Shared Steps for Mode C)

### Step 1: Discover Local Harnesses (zero content read)

```bash
node "<SKILL_DIR>/bin/cli.mjs" --dry-run
```

Show detected tools and total size, then ask permission to scan.

### Step 2: Run the Deterministic Local Scanner

```bash
node "<SKILL_DIR>/bin/cli.mjs" --scan-only --out "$HOME/.silicon-buddy-wrapped/summary.json"
# Optional flags: --year <YYYY|all> | --days <N> | --from YYYY-MM-DD --to YYYY-MM-DD | --eval | --merge "<paths|dir>" | --no-local
```

*(The scanner writes strictly local short project names to `0600` `$HOME/.silicon-buddy-wrapped/local-labels.json` for browser preview & one-click visual redaction — NEVER read `local-labels.json`.)*

### Step 3: Write `narrative.json` (`$HOME/.silicon-buddy-wrapped/narrative.json`)

Read `$HOME/.silicon-buddy-wrapped/summary.json`. Look at `summary.insights[]` (verified cross-metric facts) plus `totals`, `harnesses`, `rhythm`, `projects`, `skills`, and `mood`. Set `defaultLang` to the user's language (`"zh"` or `"en"`) and `defaultTone` to `"fieldnotes"` unless the user asked for another voice.

Write **only the user's primary language** (`zh` OR `en`) across the **3 voices** (`fieldnotes`, `telemetry`, `deadpan`). If `defaultLang === "en"`, write natural US/UK English directly from the numbers — never translate from Chinese.

**Creative Direction (light guidance — no rigid templates, no boilerplate):**

1. **Cover phrasing, single focus & anti-homogenization.**
   - **Cover (`personaTitle`, `personaSubtitle`, `coverObservation`)**: talk to `你` / `you` about the user's working habits (agents are tools, not co-stars).
   - In ZH, `「……之人」` is only one optional title shape — use it in **at most 1 of the 3 voices** and vary the other two to fit their voice (for example, an archival record title for `telemetry` or a crisp contrast title for `deadpan`). Keep `personaSubtitle` centered on `你` / `you` without forcing every line to literally start with `你` or reuse a fixed sentence template.
   - **`summary.insights[]` is a verified fact pool, not copy templates**: paraphrase freely and don't default to `insights[0]`. When ≥ 2 distinct insights exist, give the 3 voices **different cover angles** and **distinct `yearKeyword` stamps** (and avoid repeating the exact same stats in `personaSubtitle` and `coverObservation`); when data is sparse, reusing a fact is fine — never invent facts.
   - For `coverObservation`, pick **1** genuinely interesting contrast or habit from the data and say it cleanly in **2–3 natural sentences** (roughly 45–80 ZH chars or 25–45 EN words). Never cram 5 unrelated stats into one paragraph like a flattened JSON dump.
2. **Card 09 (`closingNote`) — write a fuller 3–5 sentence short letter.**
   - Switch to 1st person (`我` = `harnesses[0].name`) talking directly to `你`, with lively `我`/`你` back-and-forth across **3–5 natural sentences** (roughly 95–160 ZH chars or 55–95 EN words — not a dry 1–2 liner).
   - Anchor in verified `harnesses[0]` stats (`harnesses[0].sessions`, `harnesses[0].activeDays`), real dates, and `Project #A` aliases — **never** attribute multi-tool `totals.sessions` to `harnesses[0]` alone, and check `rhythm.latestNight.harnessName` before claiming `harnesses[0]` was open on the latest night. Skip opening salutations in **both ZH and EN** `closingNote` (the Card 09 header already shows the sender and recipient).
   - Reference projects strictly by their alias (`Project #A`, etc.) — the renderer automatically swaps them to real repo names or redacted phrasing depending on the user's privacy toggle.
3. **3 distinct voices (tone & rhythm across all slots — Cover slots still talk to `你` / `you` about user habits per rule 1; 1st-person `我` = `harnesses[0].name` applies ONLY to Card 09 `closingNote`):**
   - **`fieldnotes`（搭子手记 / Field Notes）**: 温和克制的私信手记质感，挑一两个具体瞬间（某个凌晨、某次深耕）娓娓道来，前面克制，Card 09 回信里以「我」对「你」真诚走心、允许带点温度。(EN: personal collaborator's note — linger on one or two concrete moments, stay grounded upfront, and close Card 09 with genuine warmth.)
   - **`telemetry`（年度实录 / Activity Log）**: 沉稳郑重的年度实录质感，用关键数字搭骨架、少用形容词；Card 09 回信里以「我」作为全程在场的记录者向「你」做年度陈述，读完像一份带签名的年度纪念。(EN: steady on-the-record annual log — crisp numbers, minimal adjectives, reading like a signed year-end record.)
   - **`deadpan`（冷面吐槽 / Deadpan）**: 面无表情的冷幽默节奏，用真实数据反差抖包袱、损而不伤；Card 09 回信里以「我」对「你」一本正经开麦收尾。(EN: dry comedic timing — set up a real data contrast and land a witty punchline without being mean.)
4. **Accuracy & taste guardrails:**
   - Never invent numbers. `apiEquivalentUSD` is an **API-rate estimate** (not actual spend or savings). `oneShotSessions` only means 1 user prompt (don't guess why it stopped).
   - Write like a person talking, not a brochure: skip em-dashes (`——`/`—`) and stock AI phrasing (`见证/旅程/赋能/静静/默默/不是…而是`, `testament/tapestry/unleash/delve/carbon-based`).
   - `yearKeyword`: pick this **after** deciding each voice's cover angle — any crisp **2-char Chinese word** or **2–6 UPPERCASE English letters** that fits that cover stamp (`summary.narrativeBank.suggestedYearKeywords` is optional inspiration only).
   - Do **not** write `cardCaptions` (story cards intentionally omit bottom commentary).

Write `$HOME/.silicon-buddy-wrapped/narrative.json` (do NOT inspect `<SKILL_DIR>/src/` files):

```json
{
  "source": "agent-crafted",
  "authorModel": "<short model name>",
  "defaultLang": "zh",
  "defaultTone": "fieldnotes",
  "i18n": {
    "zh": {
      "fieldnotes": {
        "yearKeyword": "<2 CJK chars / 2-6 UPPERCASE EN letters; distinct per voice>",
        "personaTitle": "<distinct headline matching this voice; vary pattern across the 3 voices>",
        "personaSubtitle": "<one crisp line about the user's habit, centered on 你/you; no fixed template>",
        "coverObservation": "<2-3 natural sentences, 1 clear focus>",
        "closingNote": "<3-5 natural sentences in harnesses[0] 1st person talking to you, no opening salutation>",
        "letterSign": "<optional sign-off including harnesses[0].name>"
      },
      "telemetry": { "...same 6 fields — steady on-the-record annual log, different cover angle..." },
      "deadpan": { "...same 6 fields — dry comedic contrast with a witty punchline, different cover angle..." }
    }
  }
}
```

*(Step 4 `--html` runs a light non-destructive sanitizer: it cleans stray punctuation/salutations in-place without discarding or truncating your prose, fills missing slots from built-in fallback, and only falls back `closingNote` on hard multi-tool session misattribution.)*

### Step 4: Build & Open the Portable Single-File Offline HTML

```bash
node "<SKILL_DIR>/bin/cli.mjs" --html \
  --summary "$HOME/.silicon-buddy-wrapped/summary.json" \
  --narrative "$HOME/.silicon-buddy-wrapped/narrative.json" \
  --out "$HOME/.silicon-buddy-wrapped/agent-wrapped.html"
# Add --eval if the user requested the Agent Checkup quick pulse
# Add --no-labels if the user plans to send the raw HTML file to someone else
```

**Browser Opening & IDE Anti-Misclick Rules（浏览器打开与 IDE 防误点规则）：**
- **Never pass `--no-open`** when generating a report for the user — let the CLI automatically force-open the HTML in the system's real default web browser (bypassing `.html` editor associations).
- **Do NOT invite IDE chat users to click `.html` links**: In IDE hosts (**Antigravity, Cursor, VS Code, WorkBuddy, CodeArts**, etc.), clicking a `file:///*.html` link inside the chat window opens raw HTML source code in the editor instead of rendering the page.
- **Reply rhythm**:
  - If the CLI printed `🌐 已自动在浏览器中打开。`, tell the user to switch to the browser window that just popped up (share the file path as plain text for bookmarking/archiving only, without telling them to click it in chat).
  - If the CLI printed the sandbox/headless warning (`未能自动弹开浏览器`) or the user says「没弹出来 / 点开是代码」, immediately offer the two easiest workarounds: **(a)** double-click the `.html` file in Finder / File Explorer (or drag it into Chrome/Safari), or **(b)** reply「帮我起个预览链接」so you can launch `node "<SKILL_DIR>/bin/cli.mjs" --serve --summary "$HOME/.silicon-buddy-wrapped/summary.json" --narrative "$HOME/.silicon-buddy-wrapped/narrative.json"` and return an `http://127.0.0.1:...` link that always opens in a real browser.

Tell the user the saved file path (for archival) and note they can use the offline web report to switch between **5 art themes** (`热敏小票` / `深夜终端` / `红墙奏折` / `酸性海报` / `孔版印画`), **3 literary voices** (`搭子手记` / `年度实录` / `冷面吐槽`), **ZH / EN**, **3 project-name privacy modes** (`原样` / `代号` / `马赛克`, which auto-jumps to the Projects card for live preview) plus independent toggles (`隐藏金额` / `隐藏生成来源`), inspect their deterministic **SBTI (Silicon Buddy Type Indicator)** clickable banner with the Silicon Buddy mascot sticker on Card 01, full 4-axis **SBTI 搭子眼里的你** Specimen Sticker + 4 bilingual bipolar gauges (`Q/L · F/W · D/N · C/A`) + 4-axis DNA breakdown on **Card 02**, and interactive **16+4 Field Guide Codex** modal (including the 4 hidden blind-box personas `ZZZZ` / `SUDO` / `FOMO` / `PLZ!`), open the **Agent 体检** Layer-0 quick pulse in the topbar, **preview before downloading** any PNG export (current 3:4 card, standalone **SBTI Verdict 3:4 PNG**, 3×3 grid preview for all 9 cards, **9:16 summary poster, 16:9 wide Bento, or 58mm continuous long receipt**, all with one-click share summary copy), generate & live-preview **9:16 & 16:9 story videos** (**8 built-in CC-BY 4.0/3.0 studio BGM tracks + 30fps live preview + local audio upload**), or click **「想重写全部文案？复制重写指令」** in the left sidebar to rewrite copy in seconds without re-scanning.
