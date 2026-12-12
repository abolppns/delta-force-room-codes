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
- Response shape matches `assistant.js`; `codes` is always `[]`
  (door codes stay on LocalEngine). Errors return `{fallback:true}`.

Tests: `npm test` (node:test, mocked AI binding + upstream fetch).
Deploy: `npx wrangler deploy`.
