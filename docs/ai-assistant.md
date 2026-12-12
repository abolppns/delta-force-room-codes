# دستیار دلتا — AI assistant environment

Status: **model chosen and wired, but OFF by default (big-move 2026-12-12).**
Chosen model: **GLM-4.7-Flash via Cloudflare Workers AI** behind the Worker
proxy in `docs/ai-proxy/` (decision, alternatives, privacy and the honest
Iran-eligibility caveat: `docs/ai-proxy/decision.md`; deploy steps in
Persian: `docs/ai-proxy/README-fa.md`). Cloudflare eligibility from Iran is
**unconfirmed**, so `web/assets/js/assistant-config.js` ships
`enabled: false` + `proxyUrl: ""`: the shipped engine is deterministic and
local, makes **no external call**, and needs no key. Nothing changes for
visitors until Spider confirms eligibility, deploys the Worker, fills
`proxyUrl`, adds the Worker origin to the CSP `connect-src`, and flips
`enabled: true`.

## Files

| File | Role |
|---|---|
| `web/assistant.html` | Chat page (mockup-16 layout, site shell: header, static drawer, footer) |
| `web/assets/js/assistant.js` | Adapter interface + `LocalEngine` + hybrid model mode (off by default) + page UI |
| `web/assets/js/assistant-config.js` | Model config: `enabled:false`, `proxyUrl:""` by default; no key ever |
| `docs/ai-proxy/` | Worker proxy template + tests, decision record, Persian deploy guide |
| `web/assets/css/assistant.css` | Chat styling; colors only from `tokens.css` variables |
| `tests/test_assistant.py` | Static checks + Node-driven engine tests against the real data files |

## Architecture

The page talks to one interface only:

```js
engine.answer(query, lang)  // lang: "fa" | "en"
  -> Promise<{
       intent,                       // e.g. "code-map", "unknown"
       text,                         // plain text, "\n" = new line
       codes:   [{ map, code }],     // rendered as badges + copy buttons
       sources: [{ label, href }],   // rendered as source chips
       suggestions: [string]         // rendered as question chips
     }>
```

`createAssistantEngine(data, translate, config, fetchFn)` picks the engine:
LocalEngine unless the config explicitly enables model mode with a proxy
URL, in which case the hybrid engine wraps it. The UI does not change.

### LocalEngine (default, shipped)

Deterministic FA/EN keyword matching over the site's own data, loaded with
`DFT.fetchFeed` (so the PWA cache / localStorage offline fallback applies):

- `data/room-codes.json` — code for one map, or all six. A code is only
  presented with its `valid_from` date and a stale warning when that date is
  not today (UTC); the source count comes from the data, never invented.
- `data/operators.json` — operator info + abilities (FA name spellings are
  matching aliases only), and per-class lists.
- `data/keycards.json` — counts per map / rarity, and named-card lookup
  (guide price is labelled as a guide value, not a live market price).
- i18n hub texts (`hub.overview_*`, `hub.areas_*`, `hub.boss_*`,
  `market.boss_*`) — map info and bosses, in the active language.
- Navigation — "where is X" answers link to the section.

Anything else gets the honest fallback («در داده‌های سایت نیست» wording:
«این را در داده‌های سایت پیدا نکردم، پس حدس نمی‌زنم…») plus suggestion chips.
The engine never invents a number, code, price or respawn time. All rendering
is `textContent` / `createElement` (no `innerHTML` anywhere in the file).

### Hybrid model mode (wired, disabled by default)

Routing: LocalEngine answers everything it knows (codes, operators, bosses,
keycards, navigation) deterministically. The model is called **only** when
LocalEngine returns `intent: "unknown"`, and only with grounded context
slices built client-side from the already-loaded site data (hub texts,
operators, keycards; max 8 slices / 6,000 chars; no relevant slice = no
model call). Any proxy/model failure (quota, 429, offline, timeout) falls
back to the LocalEngine answer. `codes` is always `[]` from the model —
door codes are copied from data, never generated.

**Game-only scope, enforced twice:** a client guard refuses clearly
off-topic questions (crypto, weather, homework, politics, …) with a FA/EN
refusal and no network call, and the Worker system prompt instructs the
model to answer only about the Delta Force game / this site and to refuse
everything else with the same wording. The disclaimer on the page (FA+EN)
already says open-ended questions may be sent to a model service with
site-data slices and that no account/identity is sent.

**Why a proxy:** this is a static GitHub Pages site; any model API key in
client JS would be public. The Worker holds access server-side (Workers AI
binding = no key at all in the default mode; the optional upstream key is a
Worker secret only), locks CORS to the site origin, and caps body/query/
context/output sizes plus per-IP and global daily rates.

**Enabling checklist (Spider, in order):**

1. Confirm Cloudflare eligibility from Iran by creating the free account
   normally — if signup/activation is refused, stop; do not circumvent it.
   The assistant simply stays LocalEngine-only (see decision.md).
2. Deploy the Worker (`docs/ai-proxy/README-fa.md`), test `/` and `/ask`.
3. Put the Worker origin in `assistant-config.js` `proxyUrl`.
4. Add **only that origin** to the CSP `connect-src` on `assistant.html`
   **and every other page** (soft navigation keeps the entry page's CSP,
   so a visitor entering on the home page would otherwise be blocked).
   While `enabled:false` / `proxyUrl:""`, CSP stays `connect-src 'self'`
   and no external call is made — the placeholder is documented in an
   HTML comment in `assistant.html`.
5. Eyeball ~20 real Persian questions for grounding/refusals (Persian
   quality is untested), then set `enabled: true`.
6. Kill switch: `enabled: false` (or deleting the Worker) returns the
   site to LocalEngine-only with no other change.

## Limitations (honest)

- Keyword matching, not understanding: word order and synonyms outside the
  alias tables can miss, and then the answer is the honest fallback.
- No conversation memory: each question is answered on its own
  («کدش چیه؟» after naming a map will not resolve).
- Weapons/builds/news questions only get a navigation link — those data
  files are not loaded by the assistant yet (easy to add as new intents).
- Boss/map prose comes from i18n hub texts, so it is exactly as current as
  the hub pages are.
