# Delta Force Tracker — Design (Phase 4)

**Goal: a design anyone can use in 5 seconds on a phone.**
Target user (PRODUCT.md): a mobile player, mid-match or about to drop in, phone in one hand, seconds to spare. They want one fact — today's door code, a build code to copy, or what's new — and then they're back in the game.

Wireframes: `docs/wireframes.html` (all 5 screens, mobile 390px + desktop, every state). Tokens: `web/assets/css/tokens.css`. Icons: `web/assets/icons/icons.svg`. Copy: `web/i18n/fa.json` + `web/i18n/en.json` (139 keys each, identical sets).

## 1. User flows

### Home — today's door codes
1. Open → status bar first (verified / unverified / stale / conflict / paused chip + "Last checked X min ago").
2. Countdown line: "Next codes around midnight UTC" (never a fake exact time).
3. Six map cards (icon + map name + big code + Copy button). One tap copies; a toast confirms ("Code copied — good luck in the raid.").
4. Sources line at the bottom (the three mirrors + official HQ check).

### Builds — top Gunsmith builds
1. Search box (filters by weapon name as you type).
2. Class chips (horizontal scroll): All, Assault rifle, SMG, LMG, Marksman, Sniper, Shotgun, Pistol.
3. Mode tabs: All, Warfare, Operations, Detonation.
4. Build cards: weapon name, mode badge, code (monospace, wraps), Copy button, parts list where the source publishes one, "why this build", source link.
5. No results → empty state ("No builds match — try a different class, mode, or search word.").
6. The mode shown always comes from the **code's mode segment**, never from a label — this closes the AUG/M16A4 bug at the data layer (ARCHITECTURE.md §3).

### Weapons — catalogue with new weapons
1. "New weapons" section first (NEW badge on each), then the full list.
2. Each row: class placeholder image (own SVG, see §5), name, class, season, builds count, "View top build" (jumps to Builds, filtered to that weapon).
3. No new weapons → "No new weapons since the last check." (not an empty page).

### News — official announcements
1. Kind filter chips: All / News / Event / Update.
2. Cards, newest first: kind badge, title, date, one-line summary, "Read the full post" (external link to Steam).
3. Note under the list: full posts live on Steam; we show title + summary only.

### About / Sources / Legal
1. Disclaimer first ("Unofficial fan project" — not affiliated with Team Jade / TiMi / Tencent).
2. Data sources + credits (every feed lists its sources).
3. **Feed health table** (the Phase 7 public Status section): feed / last good update / state.
4. How it updates (2-of-3 voting, no server, no account, no tracking).
5. Takedown and contact (GitHub issue, answered within 7 days).
6. License (MIT for code/docs; game assets and third-party data excluded).

## 2. Design system

### Tokens — `web/assets/css/tokens.css`
One file, two themes. The page defaults to the system theme (`prefers-color-scheme`); the theme toggle writes `data-theme="light" | "dark"` on `<html>`. Every color in the site comes from these variables — no hard-coded colors in components.

- **Palette (dark, default — the tracker is used at night, mid-match):** page `#0f141a`, cards `#171e26`, text `#e8edf2`, muted `#9aa8b5`. **Accent: amber `#f5a524`** with near-black text `#1a1200`. Amber was chosen deliberately *distinct* from Delta Force's official orange, so the tool never looks like an official page.
- **Palette (light):** page `#f4f6f8`, cards `#ffffff`, text `#16202a`, muted `#55677a`.
- **Accent split (decision):** no single amber passes 4.5:1 both as a button fill under dark text *and* as text on white, so there are two tokens — `--accent` (button fill only) and `--accent-text` (amber text/links; dark theme `#f5a524`, light theme `#8a6100`). Never use `--accent` as a text color.
- **Status colors** — always paired with text + icon, never color alone: verified green, stale/unverified amber, conflict/error red, info blue; each has a tinted background (`--success-bg` etc.) for chips and banners.
- **Type scale (base 16px):** 12 / 14 / 16 / 20 / 24 / 32. Body 16, card titles 20, section titles 24, page title and door codes 32 (door codes in monospace, tabular, letter-spaced).
- **Fonts:** system stack only, no webfonts — the page must work fully offline. Persian first in the stack when installed (`Vazirmatn`, then `Tahoma`).
- **Spacing:** 4px base unit — 4 / 8 / 12 / 16 / 24 / 32.
- **Shape:** cards 12px radius, buttons 8px, chips pill.
- **Shadows:** one card shadow, one popover shadow (both themes).

### Components
| Component | Spec |
|---|---|
| Card | `--surface` bg, 1px `--border`, 12px radius, 12px padding, card shadow. |
| Badge / chip | Pill, 13px bold, icon + text, tinted bg + status color. Statuses: Verified (check-circle), Out of date (clock), Unverified (clock), Sources disagree (alert-triangle), Paused (pause-circle), Could not load (x-circle). |
| Button (primary) | Amber fill, dark text, ≥ 44px tall, 15px bold, icon + label. After a copy: check + "Copied!" for ~2.5 s. |
| Button (ghost) | `--surface-2` bg, 1px `--border-strong`, ≥ 44px. |
| Tabs / filter chips | Horizontal scroll row, ≥ 44px tall, pill; selected = amber fill + dark text. |
| Toast | Bottom center, dark surface, check icon + message, 2.5 s, then fades. |
| Skeleton | `--skeleton` blocks with a shimmer; used for loading — never a spinner alone. Disabled with `prefers-reduced-motion`. |
| Empty state | Dashed border, centered, title + one line + action (Try again / clear filters). |
| Error state | Solid danger border, title + one line + Try again button. |
| Banner | Full-width, tinted bg + status color + icon + bold lead + explanation. Stale, conflict, unverified, paused each have one. |
| Offline bar | Slim bar under the header: "You're offline — showing the last saved data." |

### Motion
- Transitions 150 ms ease (fast), 250 ms (medium). Toast fade, chip selection, button press only.
- `prefers-reduced-motion: reduce` disables all transitions and animations (in the tokens file, `!important`).

### Touch targets
Every interactive element is ≥ 44px: copy buttons (44px), tabs/chips (44px), icon buttons (44×44px), search input (44px), nav items (44px). Verified in the wireframes (measured in the browser: no element below 44px in the tap rows).

## 3. Content rules

- **Status = text + icon + color, never color alone.** A red dot means nothing to a color-blind player; "Sources disagree" with a triangle icon does.
- **"Last checked X min ago"** — relative time from `generated_at` (or `last_success_at` for the last *good* update), refreshed every minute on the page. Exact timestamps are in the feed files, not shouted at the player.
- **Stale warning banner** on any screen whose feed is stale: what happened, how old the data is, what to do ("Check back soon"). The old data stays visible and labelled — never hidden, never silently replaced.
- **Countdown honesty:** "Next codes around midnight UTC." The exact reset time is not published and the UI never invents one.
- **Codes are facts, not promises:** unverified codes carry the "Unverified — only one source could be checked" note; conflict keeps yesterday's verified codes with the disagreement banner.
- **Copy:** short, plain, friendly. Persian copy follows the data-page tone (simple everyday words, just short of slang). No jargon, no "leverage", no exclamation spam.

## 4. Imagery plan

- **Map icons:** own SVG marks, one per map, drawn for this project (`map-zero-dam`, `map-layali`, `map-brakkesh`, `map-space-city`, `map-tide-prison`, `map-az3` in `icons.svg`). Abstract, single-color, `currentColor` — not game art, not screenshots.
- **Weapon images — placeholder until licensed art exists.** The v1 feed carries SenseOS CDN image URLs; the frontend **must not use them** (hotlinking is banned by the brief, and the URLs are SenseOS's art, not ours). Weapons render with a class placeholder: the rifle icon for long guns, a simple silhouette per class, fixed 96×96 box, skeleton while loading, alt text = weapon name. Phase 4 decision: a clean placeholder beats a hotlinked image. When permission is granted or licensed art exists, swap the placeholder for local webp files under `web/assets/img/` (never remote URLs).
- **All images:** local webp, lazy-loaded (`loading="lazy"`), fixed width/height (no layout shift), skeleton placeholder, meaningful `alt` text. No official logos without permission — the header uses a plain "D" mark, not the Delta Force logo.
- **Icons:** the full set lives in `web/assets/icons/icons.svg` (sprite, `<symbol>` per icon, 24×24, 1.8px stroke, round caps). Status icons, UI icons (copy, search, filter, sun/moon, globe, menu, close, chevron, external, refresh, home, key, wrench, rifle, news, shield, back, spark), and the six map glyphs. The wireframes file inlines the symbols it needs so it renders standalone.

## 5. States matrix

Every screen defines all of these (see `docs/wireframes.html` for each one drawn):

| State | Trigger | What the player sees |
|---|---|---|
| Loading | First fetch in flight | Skeleton cards (same shape as real content), "Loading…" chip. No spinner alone. |
| Fresh / verified | 2+ sources agree, today's date | Content + green "Verified" chip + "Last checked X min ago". |
| Unverified | One fresh source only | Amber banner + "Unverified" chip; content shown with the caveat. |
| Stale | `last_success_at` older than max age (36 h codes / 7 d builds / 48 h news) or sources' dates not today | Amber banner ("These codes may be old…"), "Out of date" chip, old content labelled. |
| Conflict | Sources disagree | Red banner, "Sources disagree" chip, last verified content kept. |
| Paused | All sources for the feed disabled | Neutral banner + "Paused" chip; last content kept. |
| Empty | Feed loaded, zero items | Dashed empty box, title + one line + action. |
| Error | Fetch failed AND no saved data | Red error box + Try again. |
| Offline | No network, saved data exists | Slim offline bar + last saved data with its normal state chips. |

## 6. Accessibility (WCAG AA)

- **Contrast — verified with real numbers** (`python3 scripts/check_contrast.py`, reads the tokens straight from `tokens.css`): **48 pairs checked, 0 failing.** Normal text ≥ 4.5:1 (worst passing pair: light `--success` on `--success-bg`, 4.61:1); large/bold-only text ≥ 3:1; focus rings and borders ≥ 3:1. The checker caught 3 real failures during design (light amber as text, both `--border-strong` values) — all fixed in the tokens, see §8.
- **Touch targets:** ≥ 44px everywhere (see §2).
- **Keyboard:** every interactive element is a real `<button>`/`<a>`/`<input>`; visible focus ring (`--focus-ring`, 3:1+ on both themes); tab order follows the visual order; filter chips are buttons, not divs.
- **Screen readers:** status chips have text (not icon-only); images have `alt`; decorative icons are `aria-hidden`; the toast uses `aria-live="polite"`; the countdown is plain text; language toggle announces the language name in that language.
- **Motion:** `prefers-reduced-motion` disables animation (§2).
- **Color independence:** status is never color alone (§3).

## 7. Internationalization — `web/i18n/fa.json` + `en.json`

- 139 keys each, identical key sets (verified by script — no missing keys, no placeholder mismatches: `{n}` and `{time}` match between languages).
- **Persian is the default language** (Spider's language); English is the toggle. `fa.json` has `"dir": "rtl"`, `en.json` `"dir": "ltr"`.
- **RTL rules:** Persian mirrors the whole layout — nav order, card flow, icon positions, text alignment flip (`dir="rtl"` on `<html>`). Numbers and codes (door codes, build codes, dates in ISO form) stay LTR inside their own boxes (`dir="ltr"` on the code element, `unicode-bidi: isolate`).
- **Copy rules:** Persian strings start with a Persian word (RTL readability — the same rule as the chat summaries); English names sit mid- or end-sentence, never at line start. No string mixes a leading English word into a Persian line.
- **Dates:** relative times ("5 min ago" / "۵ دقیقه پیش") from the feed timestamps; absolute dates use the feed's UTC date, labelled as UTC.
- **Fallback:** if a key is missing in the active language, the UI falls back to English for that string and logs it (Phase 5) — never a blank label, never a raw key.

## 8. Decisions (Phase 4, reversible, logged)

- **Dark-first palette, amber accent.** The tracker is used at night, mid-match; dark is the default, light is the toggle. Amber is deliberately not Delta Force's official orange — the tool must never look official.
- **Accent split into `--accent` (fill) and `--accent-text` (text).** Found by the contrast checker: no single amber passes 4.5:1 both as a fill under dark text and as text on white. Light `--accent-text` is `#8a6100` (5.54:1 on white).
- **Borders darkened for AA.** The checker failed both `--border-strong` values at 3:1 (dark 2.04:1, light 1.68:1). Fixed to `#5a6b7c` (dark, 3.37:1) and `#6e7d8c` (light, 3.90:1).
- **Weapon images are placeholders, not SenseOS hotlinks.** The feed's image URLs stay in the data (Phase 2 decision) but the frontend never renders them. Class SVG placeholders until licensed/permitted art exists.
- **Wireframes are low-fi on purpose.** Boxes and labels, not polished UI — the point is layout, flow, and states. The shipped site (Phase 5) follows these wireframes exactly; any deviation gets logged in PROGRESS.md.
- **System fonts only.** No webfonts — offline-first. Vazirmatn first when installed, Tahoma fallback.
- **Countdown honesty.** "Around midnight UTC" — the UI never shows a fake exact reset time (the 19:35 mistake is not repeated in any form).

## 9. What Phase 5 builds from this

- `/web` static site: `index.html` (Home), `builds.html`, `weapons.html`, `news.html`, `about.html` — or one shell with hash routing (Phase 5 decides, logs it). Loads `data/*.json` same-origin with cache + offline fallback, renders with `textContent` only, strict CSP, no third-party scripts.
- Uses `tokens.css`, `icons.svg`, `i18n/*.json` from this phase unchanged.
- PWA manifest + service worker (cache-first assets, stale-while-revalidate data).
- RSS/Atom feeds for news and new weapons; deploy workflow for GitHub Pages.
- Acceptance (Phase 5): Lighthouse ≥ 90 mobile (or an honest report of what could not be measured here), works offline with last data, both languages correct.

## 10. Verification (Phase 4, run 2026-12-10)

- **Contrast:** `python3 scripts/check_contrast.py` → **48 pairs, 0 failing** (dark 24, light 24). Worst passing normal-text pair 4.61:1.
- **i18n:** key sets identical (139/139), placeholders match, `dir` correct (fa rtl, en ltr).
- **Wireframes rendered in real Chrome** (Chrome for Testing via agent-browser's install; the managed `/opt/meta-chromium/chrome` cannot start in this VM — "Hatch WebGL domain policy is required", exit 13 — so it was not used): screenshots at 390px and 1280px, all 5 screens + all states visible, icons rendering, no broken images. **Two layout bugs found and fixed:** the doc page overflowed horizontally at 390px (flex items not shrinking below min-content — fixed with `min-width: 0` on `.frames > div` + a ≤700px media query collapsing the desktop frame to one column). After the fix: `documentElement.scrollWidth == innerWidth` at both 390 and 1280, zero elements wider than the viewport. HTML structure validated (no unclosed tags); all 84 `<use>` icon references resolve.
- **Touch targets:** measured in the rendered wireframes — copy buttons, tabs, icon buttons, search input all ≥ 44px.
- **Could NOT be verified here:** how the wireframes feel on a real phone (tap targets under a thumb, Persian rendering with system fonts, RTL mirroring in a real mobile browser). Spider should open `docs/wireframes.html` on his phone and say whether the flow reads right — the Phase 5 build follows these wireframes, so now is the cheap moment to change them.
