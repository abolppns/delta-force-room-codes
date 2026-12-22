# delta-assistant-proxy

Cloudflare Worker proxy for the Delta Assistant model mode.
Decision + limits + privacy + Iran caveats: `../decision.md`.
Deploy steps for Spider (Persian): `../README-fa.md`.

- Default provider `workers-ai`: GLM-4.7-Flash via the `AI` binding, no API key.
- Optional provider `upstream`: OpenAI-compatible endpoint; key only as
  Worker secret `LLM_API_KEY` (`npx wrangler secret put LLM_API_KEY`).
- CORS locked to `https://abolppns.github.io`; POST `/ask` only;
  query ≤300 chars, context ≤8 items / 6,000 chars, body ≤16 KB,
  output ≤400 tokens; per-IP and global daily rate caps.
- Shared limits (0.9.1, `src/limits.js`): Workers Rate Limiting bindings
  `ASK_RATE_LIMITER` (10/min/IP) and `READ_RATE_LIMITER` (30/min/IP),
  and one SQLite-backed Durable Object `USAGE_COUNTER` (class
  `UsageCounter`, migration `v48-usage-counter`) for the real daily
  caps `RATE_PER_DAY_PER_IP` / `RATE_GLOBAL_PER_DAY`. All declared in
  `wrangler.toml`; a missing binding or a Durable Object error falls
  back to the in-memory brake. The Origin check is not authentication.
- Optional Turnstile gate, off by default: `TURNSTILE_ENABLED = "true"`
  plus secret `TURNSTILE_SECRET_KEY`; the client sends the token as
  `turnstile` in the `/ask` body.
- `wrangler` is pinned to an exact version (`package.json` +
  `package-lock.json`, and `wranglerVersion` in the deploy workflow).
- Response shape matches `assistant.js`; `codes` is always `[]`
  (door codes stay on LocalEngine). Errors return `{fallback:true}`.

Tests: `npm test` (node:test, mocked AI binding + upstream fetch).
Deploy: `npx wrangler deploy`.
