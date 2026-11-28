import crypto from "node:crypto";

/**
 * Privacy & Redaction utilities:
 * 1. Never stores raw prompt text, secrets, emails, or real filesystem paths in summary.json.
 * 2. Computes deterministic polite vs frustrated counts locally via regex without keeping quotes.
 * 3. Maps project paths to anonymized deterministic hashes -> "Project #A", "Project #B", ...
 */

// Strictly whitelist polite / appreciation patterns (EN + ZH)
const POLITE_PATTERNS = [
  /谢谢/g,
  /感谢/g,
  /辛苦了/g,
  /麻烦你/g,
  /请帮/g,
  /太棒了/g,
  /牛逼|牛哇|真棒|干得好|不错哦|好耶/g,
  /\bthanks?\b/gi,
  /\bthank you\b/gi,
  /\bplease\b/gi,
  /\bappreciate\b/gi,
  /\bawesome\b/gi,
  /\bgreat job\b/gi,
  /\bnice work\b/gi,
];

// Strictly whitelist frustrated / rework / pushback patterns (EN + ZH)
const FRUSTRATED_PATTERNS = [
  /不对|错了|搞错了|不是这个/g,
  /重写|重做|重新来|再改/g,
  /别乱改|不要乱|别删|别动/g,
  /不行|还是报错|又挂了|又错了|没修好/g,
  /听不懂|理解错了|答非所问/g,
  /笨|蠢|智障|疯了|崩溃|救命|无语/g,
  /\bwrong\b/gi,
  /\bnot what i\b/gi,
  /\bstill broken\b/gi,
  /\bstill failing\b/gi,
  /\bstop (changing|touching|editing)\b/gi,
  /\brevert\b/gi,
  /\btry again\b/gi,
  /\bwtf\b|\bdamn\b|\bshit\b/gi,
];

// Safe high-level technical/work domain tags (only counts ever leave scanner, never sentences)
const TOPIC_BUCKETS = [
  { id: "frontend", label: "前端与视觉打磨", re: /\b(react|vue|next|css|tailwind|html|canvas|figma|ui|ux|动画|页面|样式|前端)\b/i },
  { id: "backend", label: "后端与架构设计", re: /\b(api|sql|sqlite|postgres|redis|docker|k8s|rust|golang|server|后端|数据库|接口|架构)\b/i },
  { id: "ai-agent", label: "AI Agent 与模型折腾", re: /\b(agent|llm|mcp|skill|prompt|token|rag|ollama|claude|codex|模型|智能体|工作流)\b/i },
  { id: "debug", label: "深夜排错与救火", re: /\b(bug|error|crash|fix|debug|exception|stack|报错|崩溃|修复|排查|卡死)\b/i },
  { id: "writing", label: "方案文档与内容创作", re: /\b(readme|doc|markdown|ppt|report|小红书|周报|文案|报告|调研|总结)\b/i },
  { id: "data-auto", label: "脚本自动化与数据", re: /\b(python|script|cron|scrape|csv|excel|自动化|脚本|抓取|清洗)\b/i },
];

export function countMoodAndTopics(text) {
  if (!text || typeof text !== "string") {
    return { polite: 0, frustrated: 0, topics: [] };
  }
  // Ignore pasted giant code blocks or system tags to avoid skewing human mood counts
  const trimmed = text.slice(0, 1200);
  if (trimmed.startsWith("<") && trimmed.includes("SYSTEM_MESSAGE")) {
    return { polite: 0, frustrated: 0, topics: [] };
  }

  let polite = 0;
  for (const re of POLITE_PATTERNS) {
    re.lastIndex = 0;
    const matches = trimmed.match(re);
    if (matches) polite += matches.length;
  }

  let frustrated = 0;
  for (const re of FRUSTRATED_PATTERNS) {
    re.lastIndex = 0;
    const matches = trimmed.match(re);
    if (matches) frustrated += matches.length;
  }

  const topics = [];
  for (const bucket of TOPIC_BUCKETS) {
    if (bucket.re.test(trimmed)) {
      topics.push(bucket.id);
    }
  }

  return {
    polite: Math.min(polite, 5), // Cap per single message so pasted logs don't explode counts
    frustrated: Math.min(frustrated, 5),
    topics,
  };
}

export function getTopicLabel(id) {
  return TOPIC_BUCKETS.find((b) => b.id === id)?.label || id;
}

const CONTINUE_RE = /(继续|接着做|接着写|往下做|\bgo on\b|\bkeep going\b|\bcontinue\b)/gi;
const BUG_PANIC_RE = /(报错|又报错|挂了|崩溃|崩了|卡死了|出\s*bug|error|exception|failed|crash)/gi;
const HELP_RE = /(帮我|帮忙|麻烦帮|\bhelp me\b|\bcan you\b)/gi;
const EMDASH_RE = /——|—/g;

export function countUserQuirks(text) {
  if (!text || typeof text !== "string") return { continueCount: 0, bugPanicCount: 0, pleaseHelpCount: 0 };
  const s = text.slice(0, 1200);
  if (s.startsWith("<") && s.includes("SYSTEM_MESSAGE")) {
    return { continueCount: 0, bugPanicCount: 0, pleaseHelpCount: 0 };
  }
  const c1 = (s.match(CONTINUE_RE) || []).length;
  const c2 = (s.match(BUG_PANIC_RE) || []).length;
  const c3 = (s.match(HELP_RE) || []).length;
  return {
    continueCount: Math.min(c1, 2),
    bugPanicCount: Math.min(c2, 2),
    pleaseHelpCount: Math.min(c3, 2),
  };
}

export function countAssistantEmDashes(text) {
  if (!text || typeof text !== "string") return 0;
  // Cap per message so giant markdown tables with dashes don't distort real em-dash count
  const matches = text.slice(0, 8000).match(EMDASH_RE);
  return matches ? Math.min(matches.length, 30) : 0;
}

/**
 * Extracts ONLY the final repository/folder basename for strictly local preview
 * (never parent paths, never usernames, never home/root/tmp noise).
 */
export function extractProjectShortName(rawPath) {
  if (!rawPath || typeof rawPath !== "string") return null;
  let normalized = rawPath.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  if (!normalized || normalized === "/" || normalized === "~") return null;
  // Skip Claude/DSH hyphen-encoded full paths (e.g. "-Users-alice-work-repo") unless real slash path
  if (!normalized.includes("/") && normalized.startsWith("-")) return null;
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length === 0) return null;
  // Skip bare home dirs (/Users/name, /home/name) or generic system roots
  if (parts.length <= 2 && /^(Users|home|var|tmp|private|opt|etc|Volumes)$/i.test(parts[0])) return null;
  const base = parts[parts.length - 1];
  if (!base || base === "." || base === ".." || /^(tmp|temp|Desktop|Downloads|Documents|Projects?|workspace|work|code)$/i.test(base)) {
    return null;
  }
  return base.slice(0, 36);
}

/**
 * One-way short hash of a project by its final display/folder name (ignoring parent paths),
 * so the same project deduplicates cleanly across harnesses, directories, and machines while
 * summary.json never contains real folder names, company names, or local usernames.
 * When an optional `labelMap` object is supplied, records ONLY the local short name
 * into that separate local-only map (never into summary.json).
 */
export function hashProjectKey(rawPath, labelMap = null) {
  if (!rawPath || typeof rawPath !== "string") return null;
  const normalized = rawPath.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  if (!normalized || normalized === "/" || normalized === "~") return null;
  const shortName = extractProjectShortName(normalized);
  const hashInput = shortName ? `sbw-proj:${shortName.toLowerCase()}` : normalized;
  const hash = crypto.createHash("sha256").update(hashInput).digest("hex").slice(0, 10);
  if (labelMap && typeof labelMap === "object" && shortName && !labelMap[hash]) {
    labelMap[hash] = shortName;
  }
  return hash;
}

/**
 * Turns rank index (0, 1, 2...) into safe human-friendly code names: Project #A, #B ...
 */
export function indexToProjectAlias(idx) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (idx < letters.length) return `Project #${letters[idx]}`;
  return `Project #${idx + 1}`;
}

/**
 * Normalize model names for cleaner charts (strip verbose date suffixes while keeping version).
 */
export function normalizeModelName(raw) {
  if (!raw || typeof raw !== "string") return "unknown";
  const s = raw.trim();
  if (!s || s === "unknown" || s === "default" || s === "<synthetic>") return "unknown";
  return s
    .replace(/^(anthropic|openai|google|xai|x-ai|moonshot|kimi-code|deepseek|qwen|minimax|zai|openrouter)\//i, "")
    .replace(/-202\d{5}$/, "");
}

/**
 * Checks if a filename looks like a credential/secret file that must NEVER be read.
 */
export function isForbiddenSecretFile(filePath) {
  const base = String(filePath || "").split(/[\\/]/).pop() || "";
  return /(^|\.)(env|pem|key|p12|pfx)$|auth\.json|keyblob|credential|secret|token\.json|cookies|trust\s*tokens/i.test(
    base
  );
}
