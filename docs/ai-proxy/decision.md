# AI model decision — «دستیار دلتا» (Delta Assistant)

Checked: **2026-12-12**. Staging inspected read-only:
`github-push/public/docs/ai-assistant.md` and
`github-push/public/web/assets/js/assistant.js`. Nothing in staging was edited.

## Decision

**Chosen model: GLM-4.7-Flash, served through Cloudflare Workers AI**
(model id `@cf/zai-org/glm-4.7-flash`) behind the Worker proxy in
`cloudflare-worker/`, in a **hybrid** with the shipped deterministic
`LocalEngine`:

- Door-code intents (and everything LocalEngine already answers well)
  stay on LocalEngine. Codes are copied from data, never generated.
- The model only handles open-ended questions LocalEngine returns
  `unknown` for, grounded in client-supplied slices of the site's own
  JSON (max 8 slices, 6,000 chars total), with a system prompt that
  forces the exact «این یکی رو تو داده‌های سایت پیدا نکردم، پس حدس نمی‌زنم؛ یه سؤال دیگه درباره‌ی بازی بپرس تا کمکت کنم.» refusal
  when the context lacks the answer.
- Any proxy/model failure (quota, 429, offline) falls back to
  LocalEngine. The assistant never hard-fails because a free tier did.

**Fallbacks, in order:** (1) LocalEngine alone — already shipped, zero
cost, works offline; this is also the kill switch (`enabled:false` in
`assistant-config.example.json`). (2) The same GLM-4.7-Flash via Z.AI's
own API (`PROVIDER="upstream"` in the Worker, key as a Worker secret) —
**only if Spider is eligible**: Z.AI's terms exclude users located in
Iran (see below), so this is not usable from Iran today; it becomes an
option if/when he is residing in a served country. (3) Any other
OpenAI-compatible free endpoint by changing two Worker vars
(`UPSTREAM_BASE_URL`, `UPSTREAM_MODEL`) + the secret — e.g. Mistral
Experiment — with the caveats in the table.

## Why Workers AI hosting of GLM-4.7-Flash, not Z.AI direct

| Factor | GLM-4.7-Flash @ Z.AI direct | GLM-4.7-Flash @ Workers AI (chosen) |
|---|---|---|
| Token price | **Free** input/cached/output on official pricing page (updated 2026-12-02) [1] | Metered in Neurons; **10,000 Neurons/day free** on Workers Free, then requests fail (no surprise billing) [2][3] |
| API key | Required (free account, email/Google/GitHub, no card reported) [4][5] | **None** — Worker `AI` binding; nothing to leak |
| Published rate limit | **None published**; concurrency cap only visible after signup; third parties report ~1 concurrent request / dynamic throttling, HTTP 429 under bursts [4][5] | Text generation 300 req/min class limit; binding constraint is the daily Neuron pool [3] |
| Context | 200K tokens reported [4] | 131,072 tokens, "100+ languages", function calling, zero-data-retention tag [6] |
| Privacy | API content: no general training (safety/abuse/troubleshooting carve-out); Dec 5 2026 terms removed the old no-storage promise — retention "as necessary", implicit caching with no stated TTL, ZDR only by separate written agreement [7] | **No training + zero data retention** for standard inference, stated on official docs (updated 2026-10-16); exceptions are stateful features we don't use (AI Gateway logging, batch, storage) [8] |
| Iran eligibility | **Terms require confirming you are NOT located in Iran** (also North Korea, Cuba, Crimea, Donetsk, Zaporizhzhia) [5][9] | **Unresolved** — see honest caveat below |
| Payment | No card for free models; top-ups by card, 3-D Secure not supported [9] | No card for Workers Free + free Neurons; paid plan ($5/mo) only if he ever wants overage [2] |

The direct Z.AI free tier is genuinely free and would be the simplest
choice for a user in a served country — but Spider is in Iran, and its
terms exclude Iran explicitly. Recommending it (or a VPN workaround)
would be recommending a terms violation with account-termination risk.
Workers AI gives the same model, better documented privacy, no key to
protect, and a hard free ceiling that fails safe into LocalEngine.

### Honest caveat: Cloudflare eligibility from Iran is NOT confirmed

- One community-maintained list (updated 2026-07-19) claims Cloudflare
  Workers AI is "verified working from Iran directly" [10] — that is a
  technical-reachability claim, not an eligibility ruling.
- Cloudflare Community threads in Nov–Dec 2026 asking exactly this
  (Workers AI Free from Iran) got **no official answer**; a moderator
  pointed to a support ticket [11].
- Cloudflare's blog states it complies with US/UK/EU sanctions, with
  general licences covering some internet-communications services [12].
  Whether Workers AI inference for an Iran-resident account owner (and
  Iran-based site visitors asking questions through the proxy) is
  covered is not something this research could verify.

**Therefore: before relying on it, Spider should (a) try creating the
free Cloudflare account normally — if signup/activation is refused,
that is the answer, do not circumvent it; and/or (b) ask Cloudflare
support. If Cloudflare is not available to him, the correct outcome is
fallback (1): keep LocalEngine only, revisit when he is in Chicago
(planned before Spring 2027) or if a provider's terms change.** The
Worker template is still worth having: it is provider-agnostic and
works unchanged the moment any eligible free endpoint exists.

## Capacity estimate (Workers AI free pool)

Official Neuron rates for `@cf/zai-org/glm-4.7-flash`: 5,500 Neurons
per 1M input tokens, 36,400 per 1M output tokens [2]. With this
template's caps (context ≤6,000 chars ≈ up to ~3k tokens for Persian,
output ≤400 tokens), a typical grounded answer costs roughly
**15–30 Neurons**, so 10,000/day ≈ **~330–660 model answers/day**
(estimate — Persian tokenization varies; measure in the dashboard).
That is plenty for a niche wiki assistant, especially since LocalEngine
absorbs code/operator/keycard questions for free. The Worker also
self-caps at 300 model calls/day per isolate by default
(`RATE_GLOBAL_PER_DAY`) to leave headroom. Workers Free itself allows
100,000 Worker requests/day [13], far above this.

## Alternatives considered (free tiers, Dec 2026)

| Option | Free limits (as published) | Signup / card | Privacy / training | Iran | Verdict |
|---|---|---|---|---|---|
| **Z.AI GLM-4.7-Flash direct** | $0/token, no published RPM/RPD; ~1 concurrent reported [1][4] | Email/Google/GitHub; no card for free models [5] | No general training; retention vague since 2026-12-05 terms [7] | **Excluded by terms** [9] | Best free deal, not eligible from Iran; keep as upstream fallback |
| **Workers AI GLM-4.7-Flash** ✅ | 10,000 Neurons/day free (≈330–660 answers), resets 00:00 UTC [2][3] | Cloudflare account; no card on Free | No training, ZDR standard inference [8] | **Unconfirmed** [10][11] | **Chosen**, pending eligibility check |
| Google Gemini API (Flash / Flash-Lite / Gemma 4) | Per-project RPM/TPM/RPD shown only in AI Studio; third-party reads Nov 2026: Flash 5 RPM/20 RPD, Flash-Lite 15/500, Gemma 4 30/14,400 [14] | Google account; no card free tier | **Free-tier content used to improve Google products** [15] | **Not offered** — Iran absent from available-regions list [16] | Rejected: region + training |
| Groq (gpt-oss-120b/20b, qwen3.8-27b) | 30 RPM, 1,000 RPD, 8K TPM, 200K TPD per model, org-level [17] (note: Groq's page text calls the table "base Developer limits" while secondary reads place it under Free Plan — verify in console) | Account; no card on Free | Not verified in this pass | Reported blocked from Iran [10] | Rejected for now: region; 8K TPM also tight for grounded context |
| OpenRouter `:free` models | 20 RPM; 50 RPD, or 1,000 RPD after buying ≥$10 credits once; failed requests count [18] | Account; no card for 50/day | Depends on serving provider; some free endpoints may train — must check per model / privacy settings [18] | Not verified | Rejected: 50/day too small, rotating roster, per-provider privacy |
| Mistral Experiment (La Plateforme) | ~1 req/sec/model, ~500K TPM, up to ~1B tokens/month/model [19] | Verified phone; no card | **Inputs/outputs may train Mistral models unless opted out** in Admin Console [19]; prototyping positioning | Claimed working from Iran [10], terms not verified | Possible upstream fallback only, after opt-out + terms check; Persian quality untested |
| SambaNova Cloud free | 20 RPM but only **20 RPD**, 200K TPD per model; all models preview/not production [20] | No card while no payment method linked | Not stated on rate-limit page [20] | Claimed direct Iran access [10] | Rejected: 20/day is a demo, not an assistant |
| GitHub Models | Was 50–150 RPD prototyping | GitHub account | — | — | **Retired 2026-07-30** [21]; do not build on it |

Persian quality note: no provider above publishes a Persian benchmark
for these models. GLM-4.7-Flash is marketed as multilingual (100+
languages) [6], but **Persian answer quality is untested** — before
enabling, run ~20 real FA questions against site context and check
grounding/refusals by eye. If Persian is weak, keep model mode for
English only, or stay LocalEngine-only.

## Integration notes for the coordinator (staging untouched)

1. Client: build context slices from already-loaded feeds
   (room-codes/operators/keycards + hub i18n), POST to
   `proxyUrl + "/ask"` only when LocalEngine returns `intent:"unknown"`
   (hybrid), render the returned shape with existing `textContent`
   code. On any non-200 or timeout, show LocalEngine's unknown answer.
2. CSP: `assistant.html` currently has `connect-src 'self'` — add the
   Worker origin explicitly, e.g.
   `connect-src 'self' https://delta-assistant-proxy.<account>.workers.dev`.
3. Disclaimer: update `assistant.disclaimer` (FA+EN) to say open-ended
   questions are sent to a model service with site-data context; no
   account/identity is sent. Do not enable model mode before this.
4. Kill switch: `enabled:false` in the config (or deleting the Worker)
   returns the site to LocalEngine-only with no other change.
5. Abuse: CORS is locked to `https://abolppns.github.io`, body/query/
   context/output are size-capped, per-IP + global daily caps in the
   Worker. CORS is not authentication — worst case is quota exhaustion
   → LocalEngine fallback, never a bill (Workers Free) and never a
   leaked key (there is none in default mode).

## Sources (checked 2026-12-12)

1. Z.AI official pricing (updated 2026-12-02), GLM-4.7-Flash Free/Free/Free/Free: https://docs.z.ai/guides/overview/pricing?utm_source=chatgpt.com
2. Cloudflare Workers AI pricing, 10,000 Neurons/day free, GLM-4.7-Flash Neuron rates (via search extract of official page): https://developers.cloudflare.com:2083/workers-ai/platform/pricing/
3. Workers AI free allocation behaviour + GLM-4.7-Flash on Workers Free (official changelog 2026-07-28): https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid — corroborated 2026-12-09: https://socketjournal.com/free-ai-apis/
4. Z.AI free tier summary, verified 2026-12-11 (dynamic concurrency, no card): https://llms.free/apis/z-ai
5. Z.AI free-access terms, verified 2026-12-12 (Iran exclusion, signup): https://llmpriceindex.smelterlabs.ai/free-access/zai-glm-flash-free/
6. Cloudflare model page, GLM-4.7-Flash (131,072 ctx, 100+ languages, ZDR): https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/
7. Z.AI privacy/terms analysis, updated 2026-12-10 (Dec 5 2026 terms): https://privacywatch.wyrdwerk.com/p/zhipu-zai
8. Cloudflare "Your Data and Workers AI" (updated 2026-10-16): https://developers.cloudflare.com/workers-ai/platform/privacy/
9. Z.AI signup/payment/Iran exclusion, checked 2026-10-28: https://cheapaimodel.ai/blog/glm-api-international
10. Iran-access list, updated 2026-07-19 (community claim, not official): https://github.com/harishpiyer/awesome-free-llm-apis-ir/blob/HEAD/content/en/openai-api-alternative.md
11. Cloudflare Community, Workers AI from Iran — no official answer: https://community.cloudflare.com/t/is-cloudflare-workers-ai-free-available-to-users-in-iran/983893
12. Cloudflare sanctions blog: https://blog.cloudflare.com/the-challenges-of-sanctioning-the-internet
13. Cloudflare Workers limits (100,000 req/day Free): https://developers.cloudflare.com/workers/platform/limits/?cf_page=python-workers%2F
14. Gemini free limits read from AI Studio, 2026-11-21: https://www.aiblogly.com/how-to-get-gemini-api-key-for-free
15. Gemini API pricing (free tier: content used to improve products): https://ai.google.dev/pricing?utm_campaign=The+Batch&utm_source=hs_email&utm_medium=email&_hsenc=p2ANqtz--fr5cwN3Hr3RW_RvoVdKHRWFjz5ejwlhBgRdK6IuhDM_aHmGkDJfpDx9MWVV__KeC4zake
16. Gemini regions — Iran not listed, checked 2026-12-11: https://luciqa.com/blog/gemini-api-user-location-not-supported/
17. Groq rate limits (official): https://console.groq.com/docs/rate-limits
18. OpenRouter free limits/privacy, checked 2026-12-12: https://deftrouter.com/blog/openrouter-free-models
19. Mistral Experiment free tier + training default: https://aicredits.dev/submissions/51-mistral-ai-la-plateforme-free-tier
20. SambaNova free tier, verified 2026-11-24: https://costbench.com/best/best-llm-api-with-free-tier/
21. GitHub Models retired 2026-07-30: https://vuncloud.com/blog/articles/2026-07-31-github-models-api-guide-free-limits-best-practices/2026-07-31-github-models-api-guide-free-limits-best-practices.html
22. Cloudflare Worker secrets (updated 2026-10-15): https://developers.cloudflare.com:8443/workers/configuration/secrets
