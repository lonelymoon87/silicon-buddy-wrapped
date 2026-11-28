import { registerSiliconBuddyRpc, registerSiliconBuddySkills } from "./core-bridge.js";

/** Cordis plugin identity for DeepSeek Harness. */
export const name = "silicon-buddy-wrapped";

/**
 * Mounts both the bundled local skills provider (when `skills` is present)
 * and the exact authenticated Fetch RPC routes under `/api/silicon-buddy-wrapped/*`
 * (when `connection` is present — checked before DSH's `/api` gateway interceptor,
 * never colliding with built-in DSH RPC and working on both Web and Desktop).
 * Gracefully supports web, desktop, headless, tui, and sdk profiles.
 */
export function apply(ctx, config = {}) {
  ctx.inject(["skills"], (skillCtx) => {
    registerSiliconBuddySkills(skillCtx, config);
  });
  ctx.inject(["connection"], (connCtx) => {
    registerSiliconBuddyRpc(connCtx, config);
  });
}
