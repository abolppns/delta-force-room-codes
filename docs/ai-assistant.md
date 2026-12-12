# دستیار دلتا — AI assistant environment

Status: **environment built, model choice deferred by Spider.** The shipped
engine is deterministic and local; no external API, no key, no backend.

## Files

| File | Role |
|---|---|
| `web/assistant.html` | Chat page (mockup-16 layout, site shell: header, static drawer, footer) |
| `web/assets/js/assistant.js` | Adapter interface + `LocalEngine` + disabled `ModelEngine` stub + page UI |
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

`createAssistantEngine(data, translate)` picks the engine. Today it returns
`createLocalEngine(...)`; swapping that one function is the whole future
integration — the UI does not change.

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

### ModelEngine (disabled stub — the plug-in point)

`ModelEngine` in `assistant.js` is `enabled: false` and its `answer()`
rejects. It exists to document where a model-backed engine plugs in.

**Why it cannot be enabled as-is:** this is a static GitHub Pages site with
no backend and a strict CSP (`connect-src 'self'`). Any model API key placed
in client JS would be public to every visitor and would be abused within
hours. A model engine therefore requires, before any code:

1. **A proxy the owner controls** (e.g. a small serverless function) that
   holds the key server-side, exposes one narrow endpoint
   (`POST {query, lang}` → answer object in the shape above), and is added
   to the CSP `connect-src` explicitly.
2. **Grounding / RAG over the site JSON**: the proxy (or the client) must
   retrieve the relevant slices of `room-codes.json`, `operators.json`,
   `keycards.json` and hub texts and instruct the model to answer only from
   them, cite the section, and say «در داده‌های سایت نیست» otherwise.
   Door codes in particular must be copied from data, never generated —
   safest is to keep code intents on `LocalEngine` and let the model handle
   only open-ended questions (hybrid routing in `createAssistantEngine`).
3. **Rate limiting / abuse controls** on the proxy: per-IP and global caps,
   max query length (the input already caps at 300 chars), a daily spend
   ceiling, and a kill switch that falls back to `LocalEngine`.
4. **Privacy**: queries leave the device only in model mode; the disclaimer
   text must be updated before enabling, and no account/identity is sent.
5. **Offline**: model mode cannot work offline; `LocalEngine` stays the
   fallback whenever the proxy is unreachable.

Model/provider choice is **deferred** (Spider's decision) — no provider is
named or wired here on purpose.

## Integration checklist for the coordinator / worker A

The assistant page already contains its own drawer link. To make it
reachable from everywhere (not done here — `app.js`, other pages' static
drawer markup, `index.html` and `news.html` are other workers' files):

1. **Drawer (static markup, every page):** add after the `codes.html` link
   in the first `.drawer-group`:
   ```html
   <a class="nav-link" href="assistant.html" data-i18n="nav.assistant">دستیار دلتا</a>
   ```
   (add `aria-current="page"` on `assistant.html` itself — already present
   there via `data-assistant-i18n` until the key lands; switch it to
   `data-i18n="nav.assistant"` once the key exists).
2. **Bottom nav (`web/assets/js/app.js`, `BOTTOM_NAV` in `initShell`):**
   mockup-16 shows خانه / خبرها / دستیار / جستجو. Either add
   `{ href: "assistant.html", icon: "icon-spark", key: "nav.assistant",
   match: ["assistant.html"] }` as a 6th item, or replace one item —
   owner's call; `icon-spark` already exists in the sprite. Six items at
   390px is tight but workable; check label truncation.
3. **i18n:** add the `assistant.*` keys + `nav.assistant` + `title.assistant`
   below to `web/i18n/fa.json` and `web/i18n/en.json`. Until then the page
   falls back to the built-in table in `assistant.js` (same strings), so
   nothing breaks if this lands later.
4. **Page title (`app.js` `PAGE_TITLES`):** add
   `"assistant.html": "title.assistant"`.
5. **Service worker (`web/sw.js` `SHELL`):** add `./assistant.html`,
   `./assets/js/assistant.js`, `./assets/css/assistant.css` so the page
   works offline (data files are already runtime-cached by `fetchFeed`).

## i18n keys to add

```jsonc
// fa.json
"nav": { "assistant": "دستیار دلتا" },
"title": { "assistant": "دستیار دلتا" },
"assistant": {
  "title": "دستیار دلتا",
  "subtitle": "پاسخ از داده‌های همین سایت",
  "heading": "از دستیار بپرس",
  "heading_sub": "فارسی و انگلیسی",
  "greeting": "سلام! درباره‌ی کدهای امروز، نقشه‌ها، باس‌ها، اپراتورها و کی‌کارت‌ها ازم بپرس. جواب‌ها را از داده‌های همین سایت می‌دهم و منبعش را هم نشانت می‌دهم.",
  "placeholder": "سؤالت را بنویس…",
  "send": "فرستادن",
  "input_label": "سؤال تو از دستیار",
  "disclaimer": "پاسخ‌ها از داده‌های همین سایت است؛ اگر چیزی در داده‌ها نباشد حدس نمی‌زند.",
  "typing": "دستیار دارد جواب را آماده می‌کند",
  "copy": "کپی کن",
  "copied": "کپی شد.",
  "chip_all_codes": "کدهای امروز همه‌ی نقشه‌ها",
  "chip_space_city": "کد امروز اسپیس سیتی چیه؟",
  "chip_luna": "لونا چه توانایی‌هایی دارد؟",
  "chip_boss": "باس براکش کیه؟",
  "chip_keycards": "زیرو دم چند کی‌کارت دارد؟",
  "chip_help": "چه سؤال‌هایی می‌توانم بپرسم؟",
  "unknown": "این را در داده‌های سایت پیدا نکردم، پس حدس نمی‌زنم. درباره‌ی کدهای امروز، نقشه‌ها، باس‌ها، اپراتورها و کی‌کارت‌ها می‌توانم از روی داده‌های سایت جواب بدهم؛ یکی از پیشنهادهای زیر را امتحان کن.",
  "data_missing": "داده‌های سایت هنوز بارگذاری نشده‌اند، پس نمی‌توانم جواب بدهم. اتصالت را چک کن و دوباره امتحان کن."
}
```

```jsonc
// en.json
"nav": { "assistant": "Delta Assistant" },
"title": { "assistant": "Delta Assistant" },
"assistant": {
  "title": "Delta Assistant",
  "subtitle": "Answers from this site's own data",
  "heading": "Ask the assistant",
  "heading_sub": "Persian and English",
  "greeting": "Hi! Ask me about today's codes, maps, bosses, operators and keycards. I answer from this site's own data and show you the source.",
  "placeholder": "Type your question…",
  "send": "Send",
  "input_label": "Your question for the assistant",
  "disclaimer": "Answers come from this site's own data; if something is not in the data, it does not guess.",
  "typing": "The assistant is preparing an answer",
  "copy": "Copy",
  "copied": "Copied.",
  "chip_all_codes": "Today's codes for all maps",
  "chip_space_city": "What is today's Space City code?",
  "chip_luna": "What are Luna's abilities?",
  "chip_boss": "Who is the Brakkesh boss?",
  "chip_keycards": "How many keycards does Zero Dam have?",
  "chip_help": "What can I ask?",
  "unknown": "I could not find that in the site's data, so I will not guess. I can answer from the site data about today's codes, maps, bosses, operators and keycards — try one of the suggestions below.",
  "data_missing": "The site data has not loaded yet, so I cannot answer. Check your connection and try again."
}
```

## Limitations (honest)

- Keyword matching, not understanding: word order and synonyms outside the
  alias tables can miss, and then the answer is the honest fallback.
- No conversation memory: each question is answered on its own
  («کدش چیه؟» after naming a map will not resolve).
- Weapons/builds/news questions only get a navigation link — those data
  files are not loaded by the assistant yet (easy to add as new intents).
- Boss/map prose comes from i18n hub texts, so it is exactly as current as
  the hub pages are.
