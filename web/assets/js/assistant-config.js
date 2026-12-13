/* Delta Force Tracker — assistant model configuration.
 * Decision: GLM-4.7-Flash via Cloudflare Workers AI behind the
 * Worker proxy in docs/ai-proxy/ (see docs/ai-proxy/decision.md).
 *
 * Model mode is ENABLED (2026-12-13): Spider deployed the Worker
 * (delta-assistant-proxy) and confirmed it answers; proxyUrl below
 * points at it and the CSP connect-src on assistant.html (and every
 * page, because soft navigation keeps the entry page's CSP) allows
 * exactly that origin. Only open questions the LocalEngine cannot
 * answer go to the model, grounded in site data; door codes are
 * never model-generated and any proxy failure falls back to the
 * local answer. To turn model mode off again, set enabled:false
 * (the assistant then makes NO external call).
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
