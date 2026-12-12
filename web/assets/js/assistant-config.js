/* Delta Force Tracker — assistant model configuration (big-move
 * 2026-12-12). Decision: GLM-4.7-Flash via Cloudflare Workers AI
 * behind the Worker proxy in docs/ai-proxy/ (see
 * docs/ai-proxy/decision.md). Iran eligibility for Cloudflare
 * Workers AI is UNCONFIRMED — model mode stays OFF until Spider
 * confirms eligibility, deploys the Worker, and fills proxyUrl.
 *
 * Default (shipped): enabled:false + proxyUrl:"" — the assistant is
 * the deterministic LocalEngine only and makes NO external call.
 * To enable later (docs/ai-assistant.md): set proxyUrl to the
 * deployed Worker origin, add that exact origin to the CSP
 * connect-src on assistant.html (and every page, because soft
 * navigation keeps the entry page's CSP), then set enabled:true.
 * No API key ever goes in this file or anywhere in the site repo. */

"use strict";

var DFT_ASSISTANT_CONFIG = {
  enabled: true,
  proxyUrl: "https://delta-assistant-proxy.abwalfdlmhmwdy40.workers.dev",
  provider: "workers-ai",
  model: "@cf/zai-org/glm-4.7-flash",
  mode: "hybrid",
  timeoutMs: 60000,
  maxContextItems: 8,
  maxContextChars: 6000
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = DFT_ASSISTANT_CONFIG;
}
