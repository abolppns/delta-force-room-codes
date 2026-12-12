# Changelog

All notable changes to Delta Force Tracker. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- **Identity template + Telegram news + assistant shell (2026-12-12).** Spider approved mockup 13's independent identity and asked for everything to be applied. (1) Template site-wide via tokens/shared CSS: warm near-black + amber/orange tactical accent, clipped-corner cards/buttons, stencil code badges, numbered section headings with hazard stripe, coordinate-grid texture, angular floating bottom nav (now 6 items incl. assistant), transparent header over the home hero; dark is the new default theme, warm-paper light theme kept, contrast 48 pairs 0 failing (AA both themes). Home gains an auto-rotating hero slider of the 6 Operations maps (3.6s crossfade, today's code as stencil badge with copy, centered glowing poster strip, pause on touch/hover/focus, no auto-advance under prefers-reduced-motion), operator poster row and section tiles; all existing features kept (search, drawer, pagination, music, copy-all, i18n). (2) News: pipeline reads six public Telegram channels via the t.me/s preview every 6h in Actions, dedupes the same story across channels (official primary, others as sources, disagreements flagged), categorizes event/update/code/guide/general, FA+EN summaries with names/numbers/dates unchanged + original link + «گزارش کانال» label, posters downloaded locally as capped WebP with credit; new items are drafts until Spider approves (scripts/approve_news.py); seeded with the 8 approved sample items + 35 backfill drafts from a capped 30-day archive (39 posters, 1.4MB); news page per mockup 15 (relative time, channel name, category filters, share/original, «مهم» badge, pagination) with the official Steam feed preserved as a second tab. Summary limitation: no LLM key in Actions, so pipeline summaries are extractive drafts polished at approval time. (3) Assistant environment: chat page answering deterministically from site JSON (codes/operators/maps/bosses/keycards/navigation, FA+EN, source chips, honest unknown fallback), adapter interface + disabled model stub documented in docs/ai-assistant.md — model choice deferred, no secrets. (4) Telegram Mini App page (web/miniapp.html) and the README refresh ship in the same package. i18n 776 -> 815 keys; SW cache dft-v10. Tests: 387 run; remaining failures are pre-existing at repo HEAD ac8c112 (4 room-codes mirror/stale tests — root mirror lags data/room-codes.json, workflow-owned) plus browser-smoke Chrome environment in this VM; both verified against a clean HEAD checkout.

- **Category 3 + 4 cleanup and motion polish (2026-12-12, issues #16 #21 #22 #37 #42).** Pipeline: validator moved from tests/ into scripts/core/jsonschema_check.py (tests/validate.py is now a thin wrapper, #16); YAML mini-parser no longer misreads URL lines in multi-line/block scalars (#21); HTTP retries no longer sleep after the last attempt and honour Retry-After (#22); cleanup bundle (#37): duplicate HTML attrs first-wins, script/style text suppressed, aimsector nested sections, senseos ghost cards, deltaforcetools code-scoped element preferred over stray 4-digit numbers, dfbuilds gun-page crawl capped at 120 with a warning, vote.fresh_date actually used, MAX_AGE_HOURS single-sourced in scripts/core/feedmeta.py, fixture date pinned as FIXTURE_TODAY. UI motion (#42): skeleton shimmer using --skeleton-shine, copy pulse + temporary check icon on the code, drawer backdrop fade + Tab focus trap, theme crossfade via View Transitions with fallback, code-card entrance stagger, back-to-top opacity/visibility transition, content-visibility on long-list cards, decoding=async on lazy images, prefers-contrast bump. All animation inside prefers-reduced-motion: no-preference. SW cache dft-v8 -> dft-v9.

- **Phase 9 Part 1 — wiki home, Operations hub, 6 map hubs, drawer nav (2026-12-10).** `index.html` is now the game wiki (what the game is, platforms, download size, PC + iOS requirements, modes with the Warfare player-count discrepancy stated, free-to-play, Season 12 Aurora — all checked 2026-12-10, check date labelled on the page); today's codes moved to `codes.html`, one tap from home. `operations.html`: mode overview, 6 map cards, the door-code and keycard explainers written once, and the global Master Keycard shown once. Six map hubs (`ops-zero-dam.html`, `ops-layali-grove.html`, `ops-space-city.html`, `ops-tide-prison.html`, `ops-brakkesh.html`, `ops-az3.html`) on one template — overview, loot + key areas, today's code for that map, interactive map, that map's keycards, boss (Saeed, Reis, Desmoulins-or-Hudson, Warden Ghroth + Raven note, Blue Eagle, H1000; no respawn timer anywhere). Keycards extended 19 → 99 with 81 new local 96×96 WebP images (per-card ids read from the th.gl guide HTML); AZ3 Master Keycard has no guide price (null) and the Ghroth Judgment Card has no rarity (null) — both are guide facts, not gaps. The Brakkesh guide text names the Power Supply Access Card as the Access Gate card, resolving that open item. Hierarchical drawer nav on all 15 pages (Home, codes, Operations + 6 maps, Warfare as a disabled "coming soon" entry, builds, weapons, news, history, market, about) with Esc/backdrop close and focus return. `map.html`/`keycards.html` are now redirects to the Zero Dam hub. i18n 292 → 436 keys, identical sets in en/fa. SW cache `dft-v4`.

- **th.gl additions — 8 new Database pages, 9 new feeds (2026-12-10).** Everything the site lacked from deltaforce.th.gl, in the survey's ranked order: operators (18 profiles, text-only — portraits are official game art, never copied; Tempest is the 18th, Haavk Security Department, not G.T.I.; descriptions exist for only 6, the other 12 store `null`); boss corrections (Space City has TWO bosses, Desmoulins AND Hudson, confirmed by a second source; Brakkesh keeps Blue Eagle HAAVK-64 — th.gl's Dr. Rometheus claim conflicts with three other sources, so the hub notes the disagreement); weapon base stats on the weapons page (70 weapons, 69 with stats; Tenglong has no th.gl page); ammo-vs-armor chart (124 rounds, 21 calibers, penetration 0–7); fishing guide (27 fish; fishing exists on only 3 maps); Black Site upgrades (11 facilities, 48 levels, 6,649,100 Tekniq Alloy to max everything); collectibles/loot price guide (816 items, 780 Persian names translated, 36 kept in English); crafting recipes (232, reference only — no craft time is published anywhere); gear (115) + consumables (38). Keycards 99 → 100 with the Emergency Access Card (Gold, guide price 8,888, no map). Drawer nav gains a "Database" group on all 25 pages with per-page `aria-current`; i18n 458 → 686 keys; SW cache `dft-v6`. Left out deliberately: attachments (975), the map-embed iframe, the tooltips script, live prices, interactive tools, copyrighted art, `/archive` + `/nodes/`. A th.gl permission request is drafted in `docs/SOURCES.md` appendix F (not sent). Verification: 204 Python tests OK (run twice), `tests/validate.py --all` 21 files OK, browser smoke 86 checks + render states all green. The phone check remains the real visual verification.

- **Operators — abilities (schema v2, Fixes 2, 2026-12-10).** Every operator card now lists its abilities: name, kind (Tactical Gear / Gadget / Trait / Passive), a short description, cooldown and duration. Ability data comes from the Delta Force Fandom wiki — th.gl publishes no ability data at all (re-checked 2026-12-10: the operators guide and the D-Wolf / Martelo detail pages carry profile fields only). D-Wolf's four abilities were cross-checked against Spider's in-game screenshots and match exactly. 40 abilities across 11 operators. 7 operators (Martelo, Rover, Toxik, Vlinder, Gizmo, N-Two, Morse) have no ability content in the checked sources, so their cards honestly say no abilities are published yet. Only 2 numbers are published anywhere in the checked sources — Stinger's Smokescreen cooldown (45 s) and Nox's Silent Assault base duration (25 s). Every other cooldown, duration and charge is shown as «اعلام نشده» (not announced); no number was invented. i18n 686 → 697 keys.

- **D-Wolf ability descriptions — verbatim in-game text (2026-12-10).** Spider sent in-game DEMO screenshots of D-Wolf's four abilities; the four descriptions in `data/operators.json` are now the exact in-game text (with Persian translations), replacing the Fandom paraphrase. Names and kinds already matched. Still no cooldown/duration numbers — the game itself shows none on these screens, so they stay «اعلام نشده».

- **All 18 operators' ability descriptions — verbatim in-game text (Fixes 4, 2026-12-10).** Spider sent in-game DEMO screenshots for all 18 operators (90 screenshots: operator screen + 4 DEMO screens each); every ability description in `data/operators.json` is now the exact in-game text (with Persian translations), replacing the Fandom paraphrase, and names follow the in-game screens too. 72 abilities across 18 operators — every operator now has exactly 4: the 7 operators Fandom had nothing for (Martelo, Rover, Toxik, Vlinder, Gizmo, N-Two, Morse) gain all 4 each; Tempest gains her 4th (Auxiliary Surge Spine — Fandom listed 3); Raptor gains 3 (Wing Cam, EMP Grenade, Trace Tracker — Fandom had only Silver Wing, and its trait was never named there). Name corrections from the in-game screens: Vyron "Magnetic Bomb" (not Fandom's "E-Bomb"), Luna "Detection Arrow" / "GE2 Frag Grenade" / "Enemy Analysis", Shepherd "GE2 Frag Grenade" / "Sonic Defense", Sineva "EOD Set"; Hackclaw confirmed as Hackclaw (Fandom listed her as "Hydra"); Nox "Silent Assault" settles the Fandom "Jammers" conflict. Press/Hold lines from the DEMO screens are included in the descriptions. Kinds follow the game's slot structure (slot 1 tactical, slots 2–3 gadget, slot 4 trait) with always-on effects as passive — so Tempest's Combat Roll moves trait → gadget and the two new always-on slot-4 effects (Gizmo Firewall, Morse Sonic Sense) are passive. Still only 2 numbers published anywhere (Stinger Smokescreen cooldown 45 s, Nox Silent Assault duration 25 s); the in-game screens show no cooldown/duration numbers, so the rest stay «اعلام نشده». This change also carries the unpushed Fixes 3 files (live HEAD is still `3ea8806`), so one push brings the site up to date.

- **Operator portraits for all 18 operators (Fixes 5, 2026-12-11).** Spider sent 27 photos: one 96×96 headshot avatar per operator (18) plus a 386×259 landscape promotional render for 9 of them (D-Wolf, Vyron, Nox, Stinger, Shepherd, Sineva, Uluru, Hackclaw, Luna). Every operator card now shows its headshot as the main square thumb (shown at 96px, its own size, never upscaled); the 9 with a render show a second, wider shot below the card header (at most 386px wide, its own size). No operator keeps the class-icon thumb (the fallback survives for an operator with no photos at all). The 6 files Spider re-sent were byte-identical duplicates of the first send and were used once. All 27 photos are stored locally as real WebP re-encodes (the files he sent carry JPEG data despite the .webp name) and precached; nothing is hotlinked. Headshots were matched to operators by comparing faces against the operator named on screen in Spider's in-game profile screenshots (17 profiles; Tempest has no profile screenshot and is matched by elimination as the only remaining female headshot). Data changes from a single `image` field to an `images` array (headshot first, render second), now required by the schema. Verification: new `tests/test_fixes5_portraits.py` (27 files, 27 references, schema, render, CSS, SW), `tests/validate.py --all` 21 files OK, browser smoke portrait checks updated to 27 photos. The phone check remains the real visual verification.

- **UI/UX batch 1 — codes on home, global search, bottom nav, copy-all codes (Fixes 7, 2026-12-11).** (1) The wiki home now renders today's six door codes at the top, from the same feed and the same render code as the codes page (`web/assets/js/codes-shared.js`, `DFT.renderDoorCodes()`; `codes.js` and `wiki.js` are thin wrappers), with the same status line, banners and countdown — the status line uses only real fields from `data/room-codes.json` (top-level `status` + `last_success_at`, falling back to `generated_at`; per-code `status`/`valid_from`/`fetched_at`). (2) Global search: `scripts/generate_search_index.py` (stdlib only) builds `data/search-index.json` (1,551 entries, 165 KB compact) from the static reference data — keycards 100, operators 18, weapons 70, ammo 124, fishing 27, Black Site 11, collectibles 816, crafting 232, gear 115, consumables 38; name in both languages, type, target page, plus operator real names as aliases. Map markers are NOT in the index: a marker carries no human-readable name, only an icon id, so it cannot be searched by name. New `search.html` results page (query param, Persian + English substring matching with Arabic Yeh/Kaf folding, results grouped by type, 20 per group) and a search box on the home page, plus a Search entry in the drawer on all 26 pages. (3) Bottom navigation for phones, built by the shared core (`app.js`): Home, Codes, Map, Operators, Search — 60px tall plus the Android gesture safe area, `aria-current` on the active page (Map is current on every Operations hub), hidden on wide screens where the drawer stays. The music player bar sits directly above it when enabled, never over it; the toast and the page bottom padding move up with the stack (mobile only — desktop behaviour unchanged). (4) Copy all codes with one tap, on the codes page and on the home codes section: one formatted message (page title, then one "Map name: CODE" line per map, in the current language), via `DFT.copyText` with a toast confirmation. i18n 704 → 714 keys (orphaned `wiki.codes_body` removed); SW cache stays `dft-v8` — the sw.js byte change triggers a service-worker update whose install re-runs addAll into the existing cache, so the new precache entries (`search.html`, `search.js`, `codes-shared.js`, `data/search-index.json`) land there without a bump. Verification: new `tests/test_fixes7_ui.py` (16 tests), `tests/validate.py --all` 22 files OK, full suite 276 tests OK, browser smoke updated for the new UI. The phone check remains the real visual verification.

- **UI/UX batch 2 — per-page titles, Persian numbers, skip-link, home accordions, wrong-code link (Fixes 8, 2026-12-11).** Claude's UI/UX review of the staging source (Fixes 7 included) found the base solid and ranked the fixes; Spider approved this batch after Fixes 7. (1) Every page had the same `<title>` ("Delta Force Tracker") — now each of the 26 pages has a `title.<page>` key in both languages and `app.js` sets the tab title from the file name ("<page> — Delta Force Tracker" / "<page> — دیلتا فورس ترکر"), plus a static page-specific `<title>` and `og:title` / `og:description` / `og:type` / `twitter:card` on every page (static head metadata stays English, as the existing descriptions are; `og:image` deliberately not added — Spider has not decided the image, and it must be project art, never game art). (2) One shared number formatter, `DFT.fmtNum` (`Intl.NumberFormat` per language), now formats every number `relativeTime()` and the countdown render, so "last checked: 1 day ago" no longer shows a Latin digit and the countdown no longer builds "(~21h 32m)" — it uses a `home.countdown_time` key with units in the string ("{h} ساعت و {m} دقیقه"); codes stay Latin, as the game requires. (3) English names starting with a neutral character (".300 BLK FMJ", ".357 Revolver") had their leading dot jump to the line start in RTL — the name elements in crafting (recipe headings + material lines), the ammo chart (round + caliber headers), weapons and search results now wrap the name in `<bdi>`; data untouched. (4) A skip link (`<a class="skip-link" href="#main">`, visually hidden until focused) is now the first element of `<body>` on every page, with `<main id="main">`. (5) The home codes card and search card now have a gap, and the five long wiki sections (platforms, download size, PC requirements, mobile, modes) are closed `<details>` accordions whose summary is the section title. (6) A "Wrong code?" link next to each door code opens the repo's issue form with the map, shown code, valid-from date and title prefilled. i18n 714 → 743 keys; SW cache stays `dft-v8`. Verification: new `tests/test_fixes8_ui.py` (18 tests), `tests/validate.py --all` 22 files OK, full suite 294 tests OK, browser smoke 150 checks OK (two consecutive green runs after one run failed a single music stored-state check — a load-time autoplay attempt that had succeeded after earlier clicks stored "on" before the music section; identified, not a product bug, on watch), render states 32 checks OK. The phone check remains the real visual verification.

- **UI/UX batch 3 — pagination, compact cards, sticky filter, back-to-top (Fixes 9, 2026-12-11).** Claude's UI/UX review (P1) measured the list pages at 390px — crafting ≈108,000px, gear ≈59,600px, weapons ≈37,800px, fishing ≈33,500px, Black Site ≈26,400px, operators ≈25,300px, builds ≈16,500px, news ≈10,900px — and Spider approved this batch after Fixes 8. (1) Pagination: the collectibles `PAGE_SIZE` + "show more" pattern is now a shared helper (`DFT.LIST_PAGE_SIZE = 20`, `DFT.renderShowMore` in `app.js`) used on crafting, gear, weapons, fishing, Black Site, builds, news and operators; filtering or searching resets to the first batch, and the button label names the next batch size ("Show 20 more"). Collectibles keeps its own prev/next pager. (2) Compact cards: every card is two-state — name + small image + 2–3 key fields, the rest inside a closed native `<details>` ("Details" summary) built by `DFT.cardDetails()`; operators show only the headshot in the card, the large landscape render moves inside the expanded section. (3) Sticky filter: the search + chip toolbars of every list page are wrapped in `<div class="list-tools">`, sticky below the 61px header (`top: 60px`), with the "N results" count line under it — crafting already had a count, weapons/builds/news/operators gained one. (4) Back-to-top button (48×48px, arrow icon) appears after scrolling past 800px and sits above the bottom nav (and the music bar when on). Two measured adjustments: the info `<p>` inside card rows carried browser-default 1em margins, making the row 82px tall (taller than the 64px thumb) — zeroed, so a card is ~140px; and even after that trim 50 collectibles cards measured 9,591px, so collectibles' `PAGE_SIZE` went 50 → 40 (≈7,100px first load) — both pinned by tests with the reason stated. First-load heights at 390px: crafting 3,944, gear 4,855, weapons 4,932, fishing 4,927, Black Site 3,207, builds 6,687, news 4,615, operators 5,423, collectibles 7,172 — all under the ≈8,000px acceptance. i18n 743 → 750 keys; SW cache stays `dft-v8`; one new icon (`icon-arrow-up`, sprite 73 → 74). Verification: new `tests/test_fixes9_ui.py` (19 tests), `tests/validate.py --all` 22 files OK, full suite 313 tests OK, browser smoke 206 checks OK (two consecutive green runs; a first run failed one check — a `cdn.th.gl` icon sprite blocked by the sandbox egress proxy, `ERR_TUNNEL_CONNECTION_FAILED`, identified as an environment issue, not a product bug), render states 32 checks OK. The phone check remains the real visual verification.

- **Photo batch — operator renders, map banners, boss photos, og-image (2026-12-11).** Spider approved all three uses of his photos once the set was complete, and emailed SenseOS himself: image use permitted, weapon data refused (the weapons feed stays off; recorded in `docs/SOURCES.md` §10). (1) The 9 operators who had only a headshot (Gizmo, Martelo, Morse, N-Two, Raptor, Toxik, Vlinder, Tempest, Rover) gain a landscape render (772x518 WebP) — SenseOS art for five, Spider's own photos/wallpapers for Raptor, Toxik, Tempest and Rover — so all 18 operators now show headshot + render (36 photos). (2) Every Operations map hub opens with a banner image (960x540, SenseOS map art for Zero Dam / Layali Grove / Space City / Brakkesh, Warden and AZ3 wallpaper crops for Tide Prison / AZ3) with the page title overlaid; height is capped (120px on a 390px phone) so the interactive map is not pushed further down. (3) Boss photos in every hub's boss section — Saeed, Reis, Desmoulins + Hudson, Warden, Blue Eagle — cropped clean of all caption text and logos from photos Spider supplied and each checked visually; AZ3/H1000 has no confirmed photo and stays without one (the AZ3 banner officer is never labelled H1000). (4) Link previews get a real image: a 1200x630 og-image (Warden wallpaper darkened under the site title and Persian tagline) wired as `og:image` / `twitter:image` on all 26 pages, `twitter:card` upgraded to `summary_large_image` — closing the Fixes 8 item left open for Spider's decision. Alt text is i18n in both languages (new `data-i18n-alt` handler; 750 → 762 keys). Every image is local, at most 800px wide and 120 KB; total added weight 1,143,169 bytes (og-image 366 KB, crawler-only). The 9 new operator renders join the SW precache; banners and boss photos are runtime-cached; SW cache stays `dft-v8`.

- **Background music is now Spider's own two-track playlist (Fixes 6, 2026-12-11).** The YouTube embed of the official track "We are going home" is gone, replaced by two MP3s Spider sent (`web/assets/audio/theme.mp3`, 2:51, and `web/assets/audio/theme-2.mp3`, 4:52), played in order and looped (advance on the audio `ended` event), volume 0.7 for both. No titles were confirmed for either track, so the player shows only the generic "Background music" title. On page load the player attempts to play the first track, but phone browsers block audible autoplay until the visitor taps something, so the attempt is best-effort and the toggle is the reliable start; the toggle shows the real state (on only while audio is actually playing). Nothing is fetched before playback starts (`preload="none"`); the service worker runtime-caches each track on first fetch (not precached), so the playlist also works offline after one play. The CSP `frame-src` allowance for YouTube was removed from all 25 pages. Verification: rewritten `tests/test_fixes2_music.py` (17 tests), `tests/validate.py --all` 21 files OK, full suite 260 tests OK, browser smoke 119 checks passed (run twice, incl. the playlist advance and loop-back).

- **Music toggle (opt-in, off by default, Fixes 2, 2026-12-10).** A music button in the header plays the official Delta Force track "We are going home" (Delta Force - Topic) through a privacy-enhanced YouTube embed (youtube-nocookie). Nothing is requested from YouTube until you turn music on; your choice is remembered on the device. Offline, the player says so honestly and plays nothing. No audio file is hosted in the repo. i18n 697 → 704 keys; SW cache `dft-v7`.

### Changed

- **Market page no longer carries the boss section.** Saeed moved to the Zero Dam hub; the market page keeps prices + tracker links and links to the Operations hub for bosses.
- **Stale `data/map-tiles.json` removed** (with its schema and test). It was the old Zero Dam-only tile config, unread by anything since the generic map engine; per-map tile data lives in `data/maps/<slug>.json`.

### Fixed

- **Database pages now show own SVG icons instead of bare text (Fixes 2, 2026-12-10).** Spider reported the Database section had no images anywhere (operators, fishing, collectibles — nothing). Operator portraits and weapon/item photos are official game art and are never copied into the repo and never hotlinked, so the fix is the site's own line-art icons in the existing sprite style (24×24 viewBox, 1.8px stroke, round caps/joins, currentColor, fill none): 34 new symbols in `web/assets/icons/icons.svg` (38 → 72). One icon per collectibles category (11); one fish icon per rarity tier (6 — same fish outline, tier shown by 1–6 pips underneath); one per gear slot (4: helmet, vest, rig, backpack); one per consumables type (2: meds capsule, repair cog); one shared bullet for the ammo chart (21 calibers share it); one per Black Site facility group (9 icons for 11 facilities — Armor Bench + Workbench share the bench icon, Cyber Warfare Division + CSD share the division badge); one craft icon as the crafting fallback. Wired into the 7 renderers (`fishing.js`, `collectibles.js`, `gear.js`, `consumables.js`, `ammo-chart.js`, `blacksite.js`, `crafting.js`) following the operators page thumb pattern; fishing shows the fish's highest tier, crafting reuses the other pages' icons by output category. No data, filters, or sorting changed; no new i18n keys. Deliberately not added: rod-type icons, per-caliber bullet icons, per-facility icons for the two shared groups. Verification: 13 new tests in `tests/test_fixes2_icons.py`, `tests/validate.py --all` 21 files OK. The phone check remains the real visual verification.

- **Ammo chart overflowed 390px phones (th.gl additions integration, 2026-12-10).** The new 10-column ammo table made the page 594px wide on a phone. The table now scrolls inside its container (`#ammo-table { overflow-x: auto; }`) instead of widening the page. Found by the extended browser smoke test (new per-page overflow checks); regression test is the smoke check itself.

- **Bugfix 1 — phone check, 2026-12-10 (bugs 32–38).** Spider checked the live Phase 9A site on his phone and found 7 bugs; all fixed, each with a regression test and a `docs/BUGS.md` entry (32–38). Map: the floor-switcher panel no longer covers the category panel (layers panel capped, rows wrap, list scrolls; fa "همکف" shortened), and the help card no longer covers the zoom buttons (`.map-card` margin-left 54px at ≤480px — the first fix, moving the whole bar, was reverted after the route test caught it wrapping the bar's buttons). **Map tiles now render: the cause was cdn.th.gl hotlink protection — tile requests whose `Referer` is our site get 403, the same URL with no `Referer` gets 200; the tile layer now sets `referrerPolicy: "no-referrer"`, and the indoor floor-plan overlays (same 403) are built from an `<img>` with the policy preset.** Wiki home: the amber "today's codes" button is readable again (the `:visited` link rule no longer recolors `.btn` links amber-on-amber). Weapons page: season / changes are translated to Persian with Persian digits instead of raw English scrambled by bidi. Builds page: the "why this build" lines and tags are translated (three feed patterns → Persian templates; attachment names stay English). Weapons page: each weapon now shows its class icon (6 new line-art symbols: SMG, LMG, marksman, sniper, shotgun, pistol) instead of the same rifle everywhere — no real weapon art was invented or hotlinked; the old icons were never per-weapon images. i18n 436 → 458 keys, icons 32 → 38 symbols, SW cache `dft-v4` → `dft-v5`. Verification: 112 Python tests OK (run twice; one lone port-reuse flake on a re-run, the known flake), `tests/validate.py --all` 12 files OK, browser smoke 66 checks green twice (incl. the new no-Referer tile check, the visited-button check, and the fa weapons/builds re-visit checks). The phone check remains the real visual verification.

- **Drawer focus failed on open (bug 31).** The drawer's `visibility` transition kept it computed-hidden at the moment `openDrawer()` called `focus()`, so keyboard focus stayed on the hamburger button and the next Tab landed outside the drawer. The visibility flip is now instant on open and delayed 150ms on close (slide-out still visible before the drawer leaves the tab order). Regression test in `tests/render_states.mjs` (keyboard drawer section).

- **Zero Dam interactive map (features1 port, 2026-12-10).** New
  `map.html` in the site shell (fa default + en toggle, theme
  toggle): the standalone viewer's 581 markers, floor switcher
  (Ground 457 / 1F 23 / 2F 49 / 3F 52, 4F plan only), search with
  fly-to + automatic floor switch, category toggles, route drawing
  with live distance, valuable-only filter (68). Leaflet 1.9.4 is
  vendored locally; tiles, floor overlays, and the icon sprite load
  from cdn.th.gl at runtime (documented hotlink — the tile set is too
  large to vendor; see `docs/SOURCES.md` §6a and bug 30).
- **Keycards page (features1 port, 2026-12-10).** New
  `keycards.html` + `data/keycards.json`: all 19 Zero Dam keycards
  with room name, rarity, uses, guide price, and local th.gl-derived
  images (96×96 WebP, credited on the page). Prices are labelled
  guide/reference prices, not live. Rarity filter + en/fa search.
- **Market & boss page (features1 port, 2026-12-10).** New
  `market.html`: the three price trackers (dfloadout lowest listed,
  Delta Force Tools current + 1D/7D/30D, Arenyze hourly averages) as
  links with methodology notes and a dated Heart of Africa spread
  example — no live prices are fetched; plus Guard Captain Saeed
  Ziaten (Administrative Center, drops incl. M249 "Shadow") with an
  explicit statement that no respawn schedule is published and spawn
  is not guaranteed every raid.

### Fixed

- **Concurrent data workflows no longer race on push (bug 26).** The
  four workflows that push data commits (room codes, news, weapons,
  health check) share one concurrency group (`data-push`), so GitHub
  Actions serializes them. On launch day the weapons run pushed first
  and the room-codes + news pushes were rejected with "[rejected]
  main -> main (fetch first)".
- **CI is green again (bug 27).** Three environment-only failures in
  the first CI run: the manifest test used Pillow (not installed on
  the runner) — it now reads PNG sizes from the IHDR chunk with
  stdlib `struct`; the browser tests tried to spawn "." when
  `CHROME_PATH` was empty — the tests now fall back to the default
  Chrome and skip unless it is a real file, and the CI Chrome-install
  step fails fast when the binary is not found.
- **Visited nav tabs no longer stay amber (bug 28).** The global
  `a:visited` rule outranked `.nav-link`, so every tab Spider had
  visited kept the accent color and the current tab looked less
  active; the visited rule now excludes the nav and brand links.
- **CI Chrome path fixed (bug 29).** `@puppeteer/browsers` installs
  Chrome into the working directory, not `~/.cache/puppeteer`, so
  the fail-fast check tripped on every run; the CI step now searches
  both locations. `.gitignore` also ignores `*.zip` and `chrome/` so
  the accidentally committed fix1 zip cannot happen again.
- **Map tile URLs moved out of `map.js` into a data file (bug 30).**
  The ported map's `https://cdn.th.gl/...` URLs broke
  `test_no_external_urls`; they now live in `data/map-tiles.json`
  (URLs locked to cdn.th.gl by schema) and the page fetches them
  before building the map, showing an error state with retry on
  failure. The test was not weakened.

## [0.9.0] — 2026-12-10 (soft launch)

The full rebuild, from the ground up, replacing the earlier v0 tool
(a single HTML page + three scraper scripts). The v0 tool kept running
throughout the rebuild; this release is the first version of the new
system.

### Added

- **Door codes** — six daily codes, published only on 2-of-3 agreement
  between deltaforcetools.gg, aimsector.com, and dfloadout.gg; every
  30 minutes; daily history in `data/history/`.
- **Top builds** — 39 top Gunsmith builds across 70 weapons, with
  parts, mode (derived from the code, never the label), and source.
- **Weapons catalogue** — all 70 weapons, new weapons flagged.
- **News** — 20 latest official Steam announcements, every 6 hours.
- **Static site** (`web/`) — six pages, Persian + English (RTL/LTR),
  dark/light themes, PWA with offline fallback, copy-to-clipboard,
  filters and search, UTC reset countdown, status chips and banners
  for every state (verified / unverified / stale / conflict / paused /
  empty / error), plus a history page for past days' codes.
- **RSS feeds** — `feeds/news.xml` (20 items) and `feeds/weapons.xml`
  (new weapons).
- **Public Status** — the About page shows each feed's last good
  update and state.
- **Fail-safe pipeline** — schema validation before every write,
  atomic writes, no-op on no-change, automatic GitHub Issue after
  3 consecutive failures.
- **Health monitoring** — a health-check workflow runs every 6 hours
  and catches feeds that went stale without a failing run (max ages:
  room codes 36 h, news 48 h, weapons 7 days); unhealthy feeds feed
  the same 3-strike Issue path. Optional webhook alert via the
  `HEALTH_WEBHOOK_URL` repo secret.
- **Non-voting monitor** — deltaforce.codes is fetched every run and
  logged, but never votes: the first proof that a new source can be
  added (adapter + registry + fixture + tests) without touching core
  code. See `docs/MAINTENANCE.md`.
- **CI** — all tests on every push/PR (91 tests: pipeline, design,
  frontend incl. real-browser checks).
- **Docs** — PRODUCT, SOURCES (full audit with risk ratings),
  ARCHITECTURE (v1 contract), DESIGN, BUGS, ROADMAP, PROGRESS,
  RELEASE, MAINTENANCE, README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY.

### Changed

- The exact daily reset time is no longer stated as a fact: the old
  "19:35 Tehran" claim was wrong and is replaced everywhere with
  "around midnight UTC" (observed, not published).
- Weapon images are placeholders, not SenseOS hotlinks.
- The old "Update weapons feed" workflow's SenseOS scraping is paused
  (SenseOS Terms §5 bans it) until permission is granted.

### Fixed

- The AUG / M16A4 / G18 mode-label bug: the displayed mode now comes
  from the Gunsmith code's mode segment, never from a source label.
- The "Show on map" postMessage bridge and the Persian RTL drawer fix
  from the v2.0 page are carried over into the new design's rules
  (the old page itself is retired by this release).

## [0.1.0] — 2026-12-09 (pre-rebuild)

The original v0 tool: a single-page HTML companion (door codes from a
two-source JSON feed, keycards, Zero Dam map viewer, SenseOS-style
builds, news from the Steam API). Retired by 0.9.0; its history is
preserved in `docs/PROGRESS.md`.
