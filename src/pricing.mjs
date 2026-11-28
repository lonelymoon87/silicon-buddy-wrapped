/**
 * Offline API list-price snapshot (USD per 1M tokens) used ONLY to estimate
 * "API 等价价值 (非实付)". Never makes network requests.
 * Snapshot date: 2026-11-19.
 */

export const PRICING_SNAPSHOT_DATE = "2026-11-19";

/**
 * Rates in USD per 1,000,000 tokens:
 * { input, output, cacheRead, cacheWrite }
 */
const RULES = [
  // Anthropic Claude 5 / 4.x family
  { match: /claude.*opus.*5/i, rate: { input: 15, output: 75, cacheRead: 1.5, cacheWrite: 18.75 } },
  { match: /claude.*opus/i, rate: { input: 15, output: 75, cacheRead: 1.5, cacheWrite: 18.75 } },
  { match: /claude.*sonnet/i, rate: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 } },
  { match: /claude.*fable/i, rate: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 } },
  { match: /claude.*haiku/i, rate: { input: 0.8, output: 4, cacheRead: 0.08, cacheWrite: 1.0 } },

  // OpenAI GPT-6 / GPT-5 / Codex / o-series
  { match: /gpt-6/i, rate: { input: 2.5, output: 15, cacheRead: 0.25, cacheWrite: 2.5 } },
  { match: /gpt-5\.[4-9]|gpt-5-pro/i, rate: { input: 2.5, output: 15, cacheRead: 0.25, cacheWrite: 2.5 } },
  { match: /gpt-5.*mini|codex.*mini/i, rate: { input: 0.25, output: 2, cacheRead: 0.025, cacheWrite: 0.25 } },
  { match: /gpt-5|codex/i, rate: { input: 1.25, output: 10, cacheRead: 0.125, cacheWrite: 1.25 } },
  { match: /\bo3\b|\bo4/i, rate: { input: 2, output: 8, cacheRead: 0.5, cacheWrite: 2 } },
  { match: /gpt-4\.1|gpt-4o/i, rate: { input: 2.5, output: 10, cacheRead: 1.25, cacheWrite: 2.5 } },

  // Google Gemini 4 / 3 / 2.5
  { match: /gemini.*4|gemini.*pro/i, rate: { input: 1.25, output: 10, cacheRead: 0.31, cacheWrite: 1.25 } },
  { match: /gemini.*flash/i, rate: { input: 0.15, output: 0.6, cacheRead: 0.0375, cacheWrite: 0.15 } },

  // Domestic, xAI & Open-weight models (DeepSeek, GLM, Qwen, Kimi, Hunyuan, Minimax, MiMo, Grok)
  { match: /deepseek/i, rate: { input: 0.27, output: 1.1, cacheRead: 0.07, cacheWrite: 0.27 } },
  { match: /glm-?4|glm-?5/i, rate: { input: 0.5, output: 2.0, cacheRead: 0.1, cacheWrite: 0.5 } },
  { match: /qwen/i, rate: { input: 0.4, output: 1.6, cacheRead: 0.1, cacheWrite: 0.4 } },
  { match: /kimi|moonshot/i, rate: { input: 0.6, output: 2.5, cacheRead: 0.15, cacheWrite: 0.6 } },
  { match: /hunyuan/i, rate: { input: 0.5, output: 2.0, cacheRead: 0.1, cacheWrite: 0.5 } },
  { match: /minimax/i, rate: { input: 0.3, output: 1.2, cacheRead: 0.08, cacheWrite: 0.3 } },
  { match: /mimo/i, rate: { input: 0.3, output: 1.2, cacheRead: 0.08, cacheWrite: 0.3 } },
  { match: /grok.*fast|grok.*mini/i, rate: { input: 0.3, output: 1.5, cacheRead: 0.075, cacheWrite: 0.3 } },
  { match: /grok/i, rate: { input: 3.0, output: 15.0, cacheRead: 0.75, cacheWrite: 3.0 } },
];

const FALLBACK_RATE = { input: 2.0, output: 8.0, cacheRead: 0.2, cacheWrite: 2.5 };

export function getModelPricing(modelName = "") {
  const normalized = String(modelName || "").trim();
  for (const rule of RULES) {
    if (rule.match.test(normalized)) {
      return { ...rule.rate, matched: true };
    }
  }
  return { ...FALLBACK_RATE, matched: false };
}

/**
 * Returns both API-equivalent spend (USD) and estimated savings achieved via prompt caching.
 */
export function estimateTokenCostUSD(modelName, usage) {
  const rate = getModelPricing(modelName);
  const input = Math.max(0, Number(usage.inputTokens || 0));
  const output = Math.max(0, Number(usage.outputTokens || 0));
  const cacheRead = Math.max(0, Number(usage.cacheReadTokens || 0));
  const cacheWrite = Math.max(0, Number(usage.cacheWriteTokens || 0));

  const apiEquivalentUSD =
    (input * rate.input +
      output * rate.output +
      cacheRead * rate.cacheRead +
      cacheWrite * rate.cacheWrite) /
    1_000_000;

  // How much extra would cacheRead have cost at full base input rate?
  const cacheSavedUSD = (cacheRead * Math.max(0, rate.input - rate.cacheRead)) / 1_000_000;

  return {
    apiEquivalentUSD,
    cacheSavedUSD,
    pricingMatched: rate.matched,
  };
}
