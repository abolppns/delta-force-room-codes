# Delta Watch — Source Audit

**Phase 1 — Define and research. Audit date: 2026-12-10. All findings from live fetches on that date, with verbatim quotes. Re-check before Phase 3 wires any source in.**

## How to read this file

- **Risk** = legal/ToS risk of fetching and republishing, not data quality. LOW = public API or permissive terms; MEDIUM = grey zone, permission requested; HIGH = explicit ban, do not fetch without permission.
- **Fallback** = what the tool does if this source dies or refuses.
- **Permission** = whether we ask the owner. "Yes" means a draft request is in the appendix.

## Ground truth (verification only): official Delta Force HQ Tool Station

- URL: `https://www.playdeltaforce.com/events/hq/`
- Data: the six daily door codes; the authority everything is checked against.
- Exposure: JS-rendered page. A JS-capable fetch on 2026-12-10 returned all six codes (0713 / 0402 / 0841 / 0239 / 0535 / 0020). An earlier raw-HTML check found only a ~6 KB JS shell with no codes. **RESOLVED in Phase 3 (2026-12-10): plain `urllib` (no JS) sees only a 5,607-byte JS shell with NO 4-digit numbers at all** (saved as `tests/fixtures/hq/events-hq-2026-12-10.html`; regression test in `tests/test_pipeline.py`). HQ stays a manual verification link, never a fetcher source.
- robots.txt (`playdeltaforce.com`): `* Allow: /`, explicitly including named AI crawlers. No website-specific ToS found (only the game EULA).
- Risk: **LOW** (public, no login, robots allow). Fallback: n/a — it is the fallback.

## 1. deltaforcetools.gg — door codes (+ builds) — Risk MEDIUM — permission YES

- What we take: the six daily door codes (also a build source — see §7 note in its Terms).
- Exposure: server-rendered HTML. Live fetch 2026-12-10: 6/6 codes matched official, stamped 2026/12/10 08:00.
- robots.txt: `* Allow: /` on the home page; `/map/`, `/_next/`, `/account/`, `/private/` disallowed. We fetch the codes page, not the disallowed paths.
- Terms (`/terms`): §1 — "No content or material from our Site may be copied, reproduced, republished, uploaded, posted, transmitted or distributed in any way that violates these Terms of Use"; use limited to "personal, non-commercial use"; bans "scrape at scale". §6 bans "any automated system that accesses our Site in a manner that sends more request messages to our servers in a given period of time than a human can reasonably produce". §7: "TOOL OUTPUTS (INCLUDING CODES, MAP DATA, PRICE TRACKERS, AND BUILDS) MAY BE INACCURATE, OUTDATED OR INCOMPLETE". Governing law: Hong Kong; operator VGAMEPOP LIMITED.
- Reading: our rate (48 req/day) is far below a human's, so §6 is arguably satisfied — but §1's blanket republication ban leaves a grey zone. The codes themselves are 4-digit facts from the official HQ, but the contract claims otherwise. Hence MEDIUM, permission requested.
- Update frequency: codes refresh daily; page shows a same-day timestamp.
- Permission: **YES — email `biz@deltaforcetools.gg`** (Terms §11). Draft in appendix. Ask: republish the 6 daily codes with attribution + link, ≤48 req/day, non-commercial.
- Fallback: AimSector + dfloadout + manual HQ check.

## 2. aimsector.com — door codes — Risk LOW — permission optional, recommended

- What we take: the six daily door codes + door-location text.
- Exposure: server-rendered HTML. Live fetch 2026-12-10: 6/6 matched official; "Last fetched (UTC): 2026-12-10 02:05"; names its method: "We fetch six four-digit passwords from the official Delta Force HQ service."
- robots.txt: `* Allow: /` except `/api/` and `/auth/`. We fetch the HTML page, not their API.
- Terms (`/terms-of-use`, updated Oct 16, 2026): no scraping/automation ban. Bans "republish substantial original material without permission"; "Ask through the contact form about licensing or republication." Six four-digit codes are not substantial original material; "browse and share links for lawful use" is expressly permitted. Individually operated, based in Brazil.
- Risk: **LOW**. Permission: contact form (`https://www.aimsector.com/contact`) — recommended, draft in appendix.
- Fallback: DFT + dfloadout.

## 3. senseos.gg — weapons + builds — Risk HIGH — permission REQUIRED — PAUSE FETCHER NOW

- What we take: 39 top builds + 70-weapon list.
- Exposure: server-rendered HTML. Live fetch 2026-12-10 confirmed 1,966 builds, full codes in page text.
- robots.txt: `* Allow: /` on public pages (training crawlers and bulk scrapers banned). Robots is not the binding document — the Terms are.
- Terms (`/terms/`, updated Nov 19, 2026), §5: "interfere with the Service, its servers or its ads — **including scraping, automated access**, click fraud, bypassing rate limits or a consent dialog..." — an explicit ban. The old `fetch_weapons_feed.py` used to scrape these pages on a schedule: a direct ToS conflict. It was deleted in Phase 7; the new pipeline's SenseOS adapter stays `enabled: false` and is never run on a schedule.
- §7 also reveals SenseOS's own upstream build sources: CODMunity, Delta Force Tools, DF Builds — and that it uses DFT/DF Builds screenshots "with those sites' permission". Contact: `support@senseos.gg`.
- **Decision (2026-12-10): pause the scheduled SenseOS fetcher now — disable the "Update weapons feed" workflow — until permission is granted or the source is switched.** The already-published `weapons-feed.json` stays up; the fetcher is what stops. How: repo → Actions → "Update weapons feed" → "..." → Disable workflow.
- Permission: **YES — email `support@senseos.gg`** (draft in appendix). Ask: fetch the Delta Force Weapon Builds pages once daily for the free non-commercial tracker, with attribution + link — or whether they offer an API/feed.
- **Decision (2026-12-10, Spider): TWO build sources — SenseOS + Delta Force Builds.** CODMunity dropped (user decision). DF Builds is wired in Phase 3 after a permission request; SenseOS stays paused until its permission is granted. See §3b.
- Images: SenseOS weapon images are its own webp files — the no-hotlink rule already forbids hotlinking them; Phase 4 must source images elsewhere.
- **Update (2026-12-11): Spider emailed SenseOS and reported the reply the same day — image use permitted, weapon data refused.** The photo batch (§10) therefore uses SenseOS art images (downloaded once, stored locally, credited here), while the weapons/builds data position is unchanged: the adapter stays `enabled: false`, the old weapons-feed workflow stays disabled, and no weapon data is fetched.
- Phase 3 note: the SenseOS pages were fetched **once** (2026-12-10) to save offline parser-test fixtures (`tests/fixtures/senseos/`) and write the adapter. That is not scheduled fetching: the adapter stays `enabled: false` in `config/sources.yml` and the runner never fetches senseos.gg on a schedule.

## 3b. deltaforcebuilds.com — weapons + builds — Risk LOW — permission recommended

- What we take: weapon catalogue + community builds with in-game share codes.
- Exposure: server-rendered HTML. Home page (checked 2026-12-10): 69 weapons, ~1.6k player-created builds, community-voted, every build includes an in-game share code — same data shape as SenseOS.
- robots.txt: `Allow: /` (fully open).
- Terms (`/terms`, updated Nov 6, 2026, **read end-to-end, all 13 sections, 2026-12-10**): **no scraping/automated-access ban.** §4 bans *posting* automated content, manipulating votes, and disrupting infrastructure — it does not ban reading public pages. §7: fan-created community, not affiliated with Team Jade / TiMi / Tencent. §13 contact: the email on the Terms page is masked against spam bots in text fetches — use the mailto link on the live page at `deltaforcebuilds.com/terms`.
- Risk: **LOW**. Permission: recommended (draft in appendix) — ask before wiring it in, same as the other sources.
- Role: co-source with SenseOS; if SenseOS refuses, DF Builds alone carries the weapons feed.

## 4. Steam News API (app 2507950) — official news — Risk LOW — no permission needed

- What we take: official news/events, 20 latest.
- Exposure: public JSON API, no key. Live fetch of `GetNewsForApp/v2/?appid=2507950&count=3&maxlength=200` returned valid JSON, `count: 341`. Docs confirm `GetNewsForApp` has no `key` parameter (the keyed variant is a separate publisher-only method we don't use).
- robots.txt (`api.steampowered.com`): `* Disallow: /` — a crawler rule; API use is governed by the API Terms, which expressly license it. Don't confuse the two.
- Terms (`steamcommunity.com/dev/apiterms`, checked in audit 2026-12-10): 100,000 calls/day limit (we make ~4); must not present data as endorsed by Valve/Steam; must not degrade Steam; no unfair-advantage technology (news text doesn't). §11: Valve may discontinue the API without notice.
- Risk: **LOW**. Permission: none needed.
- Fallback: none needed; stale-with-label + link to the Steam hub if it dies.

## 5. dfloadout.gg — door codes, third voter — Risk MEDIUM (terms confirmed 2026-12-10) — enabled

- What we take: the six daily door codes (+ door-location guide text).
- Exposure: server-rendered HTML. Live fetch 2026-12-10: **6/6 matched official** (0713 / 0402 / 0841 / 0239 / 0535 / 0020), same location text as the official guide. Page is Vietnamese-language; no source statement on the page. **It does carry its own date:** `<p class="dp-strip__date">Updated 12/10/26, 7:00 AM</p>` (M/D/YY; site timezone unknown — interpreted as a calendar date only; the vote is the real freshness check, because a stale page would disagree with the other two voters and trigger a conflict, not a publish).
- robots.txt: `Allow: /`.
- Terms: **found and read end-to-end in Phase 3 (2026-12-10)** — the footer links to `/en/dieu-khoan-su-dung` (Terms of Use, updated Oct 31, 2026, Vietnamese, 33,223 bytes; fixture saved at `tests/fixtures/dfloadout/terms-2026-10-31.html`). §2 bans bots only where they are used for spam, fake interaction, and ranking manipulation — it does **not** ban reading public pages. §6 is a generic IP clause ("copying or reusing content must comply with the law and related IP rights"); the six four-digit codes are facts from the official HQ, not dfloadout's original content. Governing law: Vietnam. Contact: `admin@dfloadout.gg`.
- Risk: **MEDIUM** — same grey zone as DFT: no scraping ban, but republication of content the site presents as its own carries the same §6 reservation. Permission recommended (draft in appendix).
- **Decision (Phase 3, 2026-12-10, reversible, logged): terms CONFIRMED — enabled as the third voter in `config/sources.yml`** (`enabled: true`, `voter: true`), on the same basis as DFT. Voting now runs 2-of-3 for real.
- Fallback: n/a — it IS the third voter; if it dies or refuses, voting falls back to 2-of-2 (DFT + AimSector).

## Voting rule (door codes)

Publish only on **2-of-3 agreement** (deltaforcetools.gg + aimsector.com + dfloadout.gg). On any disagreement: keep the previous data, mark the feed `conflict`, log the split in the workflow log, and exit non-zero. Never let a single source outvote two agreeing sources. (Full rules: docs/ARCHITECTURE.md §5 — a source votes only with a complete 6-map set whose own date equals today's UTC date; a single fresh source publishes as `unverified`.)

## Rejected / probation candidates

- **deltaforce.codes — MONITOR (non-voting), added in Phase 8 as the worked example of adding a source (docs/MAINTENANCE.md §3).** Live check 2026-12-10 ~03:44 UTC: 6/6 matched official (fetch stamp `2026-12-10T03:44:46.949Z`), robots `Allow: /`, page structure `<div class="code-digits" aria-label="Zero Dam door code: 0713">0713</div>` + `<time dateTime>`. No terms page found; the page names no source. On 2026-12-09 it showed completely different codes — one good day doesn't erase that failure. It is fetched every run and logged (`[monitor] deltaforcecodes: agrees (6/6)`), recorded in the feed's `sources` provenance, but it never votes and can never publish or cause a conflict. Promote to voter only after a clean ~2-week run AND a terms check, plus a registry change (`voter: true`).
- **dfgqm.com — REJECTED.** Only 5 maps (no AZ3); dated 2026-12-09, codes matched neither the verified Dec 9 official codes nor today's; claims the disproved "00:05 Beijing" refresh rule.
- **deltaforceitems.com — REJECTED.** 5 codes, dated Dec 9, a day stale.

## Could not verify (Phase 3)

- Whether any owner grants permission — no contact made yet. Drafts are in the appendix; Spider sends them from his email.
- The exact daily rotation hour (still unpublished; observed around midnight UTC — never present a reset time as fact).
- Resolved in Phase 3: plain `urllib` cannot see the HQ codes (JS shell only); dfloadout.gg terms found and read end-to-end; deltaforcebuilds.com terms read end-to-end (all 13 sections). CODMunity was dropped by Spider's decision, so its terms were never checked.

## 6. Features1 port — map, keycards, market & boss (2026-12-10)

Spider checked the live site and asked why the old single-file page's
features were missing; he chose to add all of them, in order (map,
keycards, market + boss). These three sections are static reference
data, not live feeds — nothing here is re-fetched by a workflow.

### 6a. Maps — tiles, overlays, sprite hotlinked from cdn.th.gl

The interactive maps (Leaflet 1.9.4 vendored locally under
`web/assets/leaflet/`, BSD-2-Clause) show the markers of the
standalone viewer with floor switcher, search + fly-to + auto floor
switch, category toggles, route drawing, and a valuable-only filter
(68 on Zero Dam ground). Phase 9 Part 1 moved the maps from the
single `web/map.html` page onto the six map hubs (`web/ops-<slug>.html`,
one generic engine `web/assets/js/map-engine.js`); `map.html` is now
a redirect to the Zero Dam hub.
**Honest exception to the no-hotlink rule:** the map tiles, the
floor-plan overlays, and the icon sprite are NOT vendored — the tile
set is far too large to store in the repo — so they load at runtime
from `https://cdn.th.gl/delta-force/...` (template, sprite, and
overlay URLs live in `data/maps/<slug>.json`, locked to
`^https://cdn\.th\.gl/` by `schemas/map-data.schema.json`). A hub
page therefore needs a connection; the page says so
(`map.tiles_note`) and its CSP is the one exception that allows
`img-src https://cdn.th.gl` (bug 30). Everything else on the page —
Leaflet, CSS, JS, markers — is local and works offline.
Marker/item names use the viewer's own EN/FA strings, copied
verbatim; search matches the active-language name + the normalized
type id, so cross-language search is reduced. Valuable-only shows
68 markers on the ground floor, 83 across all floors.
**Sprite change (Phase 9, recorded 2026-12-10):** the icon sprite
hash and icon rects come from the live `version.json` and changed
once already (`icons.89abb1d8…` → `icons.70cf45…`, 431×520 →
440×524, several rects moved), so rebuilding the map data files with
`scripts/build_map_data.py` can change marker icons without any code
change. The script verifies every floor count against
`version.json` counts and refuses to write on a mismatch.
**Stale file removed (Phase 9 Part 1):** `data/map-tiles.json` was
the old Zero Dam-only tile config, unread by anything since the
generic engine; it and `schemas/map-tiles.schema.json` and their
test were deleted (see `docs/CHANGELOG.md`).

### 6b. Keycards — static transcription of the th.gl guides (all six maps)

The 100 keycards (`data/keycards.json` +
`schemas/keycards.schema.json`, exactly 100 items) are transcribed from
the six th.gl guides (all dated 2026-10-31, checked 2026-12-10), plus
one more from the th.gl keycard database (see below):
Zero Dam 19 (`https://deltaforce.th.gl/guides/all-zero-dam-keycards`,
checked 2026-12-09/10), Layali Grove 22
(`…/all-layali-grove-keycards`), Space City 15
(`…/all-space-city-keycards`), Tide Prison 15
(`…/all-tide-prison-keycards`), Brakkesh 19
(`…/all-brakkesh-keycards`), AZ3 9 (`…/all-az3-keycards`). The
room-to-card mapping is static and effectively 1:1 by name; the feed
is not re-fetched or voted on. `status: verified` means only that
the transcription was checked — **the prices are th.gl
guide/reference prices, not live market prices**, and the pages
label them as guide prices. Rarity split: 37 Gold, 31 Purple,
24 Red, 7 Blue, 1 with no rarity (Tide Prison Ghroth Judgment Card —
the guide lists none, so the feed stores `null`, allowed by the
schema). Uses: 54 × 20, 26 × 40, 15 × 1, 3 × 100 (AZ3 Master
Keycard + Prison Access Cards Lv.1–2), 1 × 80 (Lv.3). The AZ3 Master
Keycard's guide price is **not listed** in its guide — the feed
stores `null`, never an invented number. The global Master Keycard
(Red, 1 use, guide price 200,000) is described in every guide but
counted in none of them; it is shown once on the Operations hub, not
in the per-map totals.
The 100 card images (+ the global Master icon) are th.gl-derived,
copied locally as 96×96 WebP under `web/assets/img/keycards/`,
credited on the pages; nothing is hotlinked. Per-card image ids were
read from each guide's HTML (`/db/keycards/item_<id>` links matched
to the card name in the same table row; item-id prefixes 150501–
150506 per map, 150509… for `???` cards, 150599… for master/black
cards). The `lat`/`lng` values in the feed are Leaflet map
coordinates (large integers), not geographic coordinates, and only
Zero Dam cards carry them.
**Resolved (Phase 9 Part 1):** the Brakkesh guide says one card
unlocks the New Tower of Babel Access Gate without naming it in its
table — its guide text names the New Tower of Babel Power Supply
Access Card (`item_15050400014`) as the gate card, so that card now
carries the note.
**The 100th card (th.gl additions, 2026-12-10):** the Emergency
Access Card (Gold, guide price 8,888) is the one keycard the six
guides do not list — it comes from the th.gl keycard database
(101 cards total), has no map and no room, so the feed stores
`map: null` and `uses: null` (the schema allows both) and the
Operations hub shows it in its own block, not under any map. Its
image is a local 96×96 WebP (`kc-emergency-access.webp`), like the
other 99.

### 6c. Market prices — no live prices, no public API

No public JSON/API for auction-house prices was found (Arenyze's
"Delta Force data API" is its own internal feed, not a public
endpoint). The site fetches no prices and shows none live. The market
page links out to the three trackers, each with its methodology and
coverage stated on the page: **dfloadout** — lowest listed price,
hourly, 1,375 items; **deltaforcetools** — "Current Price" + 1D/7D/30D
history, methodology not stated, 52 pages; **arenyze** — hourly
averages + charts, 15-minute steps, ~1,229–1,327 tradable items.
The only prices on the page are a dated Heart of Africa snapshot
(Dec 9–10, 2026: Arenyze 13.1M and 14.5M; Delta Force Tools 13.8M,
exact 13,798,384) showing how far the sources can disagree.
`rnkd.gg` is mentioned as fallback-only.

### 6d. Boss — Guard Captain Saeed Ziaten, no respawn timer

Boss facts (checked Dec 9–10, 2026) from v2.0 against
delta-force.fandom.com/wiki/Saeed, senseos.gg/guides/delta-force/
bosses, ntgame.com's Zero Dam guide, and deltaforce.th.gl's boss
database: Saeed is in/around the Administrative Center, usually on
the upper floors; music cue; elite guards; M249 + incendiary
crossbow (M250/QJB201 in night raids); drops include the M249
"Shadow". **No respawn schedule is published by any reliable source
and none is shown on this page; spawn is not guaranteed every raid.**
Bosses move during limited events (June 2025 rotation: Reis on Zero
Dam, Saeed on Layali Grove for two weeks). The ~10-minute figure
sometimes quoted is for H1000 on AZ3, not Saeed, and is omitted.
Phase 9 Part 1 moved the Saeed section from the market page to the
Zero Dam hub; the other five bosses (Reis — Layali Grove;
Desmoulins AND Hudson — Space City, two separate bosses, confirmed
by a second source, see §8; Warden Ghroth, with Raven via
special operations — Tide Prison; the Blue Eagle HAAVK-64 helicopter
— Brakkesh, kept against th.gl's Rometheus claim, disagreement noted,
see §8; H1000 — AZ3) live on their own hubs, from the same
SenseOS bosses page (checked against Season 11, 30 Oct 2026) and
timesaver.gg's bosses guide. No respawn timer is published for any
boss; none is shown anywhere.

## 7. Phase 9 Part 1 — game wiki facts + per-map overviews (2026-12-10)

Wiki facts on the home page were checked 2026-12-10 against the
Steam store page / Steam API (`appdetails?appids=2507950`:
`platforms: windows only`, `is_free: true`, developer Team Jade,
publisher TiMi Studio Group), the official site
(`playdeltaforce.com`), the App Store listing
(`apps.apple.com/nz/app/delta-force/id6451399876`), Wikipedia, and
the SenseOS history page. Season 12: Aurora, live since 10 Nov 2026
(version 1.202.37119). PC system requirements are the exact Steam
values (min 8 GB RAM / GTX 660 / 88 GB; recommended 16 GB / GTX 1060
5G / 88 GB); iOS requirements are the App Store's own (min iOS 12 /
2 GB / A10; recommended iOS 14 / 4 GB / A13). The Warfare
player-count discrepancy is stated on the page, not resolved
silently: official site 24v24, Steam 64 players (PC), App Store 48.
**Deliberately not published:** console install sizes (no published
figure found), Android device specs (secondary source only — Exitlag;
Google Play fetch returned no specs block), the Epic Games Store URL
(confirmed as a PC route by secondary sources only), and whether a
Level Infinite Pass account is required on PC (Wikipedia mirror
only). The Steam store header still shows stale "Reorientation"
branding — Aurora (S12) is the current season; re-check at publish
time. Per-map overviews, loot notes and boss assignments come from
the th.gl keycard guides, the Season Reorientation / Aurora notes,
the SenseOS bosses page, and df-build.com's Season 10 recap (see
`phase9a/research-notes.md` for the full per-fact source list and
the UNVERIFIED list). Marker counts on the hub cards (581 / 96 /
416 / 93 / 71 / 70) come from the verified `data/maps/*.json` files
(built by `scripts/build_map_data.py` against `version.json`
counts), not from the th.gl map pages, which are JS shells.

## 8. th.gl additions — Database pages (2026-12-10)

Spider asked for everything the site lacked from deltaforce.th.gl,
in the survey's ranked order (survey:
`thgl-survey-2026-12-10.md`). All datasets below are static
reference data transcribed from public th.gl pages at a low rate
(1–2 s between requests, User-Agent `DeltaForceTracker/1.0`),
credited on each page; nothing is re-fetched by a workflow. th.gl
has no Terms of Use page and no scraping ban (robots.txt allows
generic crawling except `/nodes/` and `/archive`); a permission
request is drafted in appendix F — not sent. Prices are th.gl
reference/guide prices, never live. No images are hotlinked; the
only th.gl-derived image added here is the Emergency Access Card
(local WebP, see §6b).

- **Operators** (`data/operators.json`, 18): codename, real name,
  DOB, height, weight, division, class, description. Operator
  portraits (Fixes 5, 2026-12-11): Spider supplied all 27 portraits
  himself — one 96×96 headshot avatar per operator, plus a 386×259
  promotional render for 9 of them — stored locally as WebP, never
  hotlinked. The 6 files he re-sent were byte-identical duplicates
  and were used once. Portraits are official game art, used at his
  direction.
  Tempest (Claire Ann Byers, 3/27/2006, 174 cm, 68 kg, Assault,
  Haavk Security Department) is the 18th operator; the game lists
  her under Haavk, not G.T.I. Descriptions exist for only 6
  operators — th.gl publishes none for the other 12, so the feed
  stores `null`, never an invented line. Nox has no division,
  Hackclaw's weight is Redacted (`null`). Spellings follow the game
  / Spider's in-game screenshots over th.gl (D-Wolf,
  "Lina van der Meer").

  **Real photos still need th.gl permission — except operator
  portraits.** Operator portraits are now on the page because Spider
  supplied them himself (Fixes 5, 2026-12-11 — see above), so the
  permission route no longer applies to them. The other Database pages
  show the site's own abstract line-art icons (Fixes 2, 2026-12-10:
  34 new symbols in `web/assets/icons/icons.svg`, 38 → 72), not the
  game's item art: they mark each row so the pages no longer look
  imageless, but they do not show what any item actually looks like.
  Real weapon photos and item photos are official game art and must
  not be copied into the repo or hotlinked. If real photos are ever
  wanted for those pages, the permission request already drafted in
  appendix F is the route — it has not been sent yet. Until that
  permission arrives, these own SVG icons are the intended state,
  not a stopgap awaiting a silent hotlink.
- **Boss corrections (D5 second-source check):** Space City has TWO
  bosses — Desmoulins AND Hudson — confirmed by a second source
  (SenseOS citing Team Jade: two Haavk bosses, chance split evenly
  since Season Echo; Hudson arrived with Space City 2.0/Morphosis,
  Feb 2026, Dock area; Desmoulins drops AUG "Commander"). The Space
  City hub now lists both. Brakkesh: th.gl says Dr. Rometheus
  (drops M7 "Project Eden"), but three independent sources (SenseOS
  citing Team Jade, deltaforcetools.gg, ntgame.com) say the in-raid
  boss is the Blue Eagle HAAVK-64 helicopter and Rometheus is an
  escort/story NPC — sources conflict, so the existing Blue Eagle
  value is KEPT and the hub carries a disagreement note naming
  Rometheus. No respawn timer is published for any boss; none is
  shown.
- **Weapon stats** (`data/weapon-stats.json`, 70 weapons, 69 with
  stats): damage, armor damage, fire rate, capacity, ammo, weight,
  reference price, rendered on the weapons page under each card.
  Tenglong has no th.gl page — marked unavailable, kept.
  Descriptions omitted: th.gl's SCAR-H page contains an unreplaced
  `[Term#Term_10004_Name]` token, so no description field is
  trusted. The 5 weapons the survey found missing (CS/LR5, Laser
  Indicator, M135 Minigun, M3 General, RAID Machine Gun 02) are NOT
  player-usable — receiver components / a targeting gadget /
  boss-vehicle weapons with no source or price — and are excluded,
  not added.
- **Ammo chart** (`data/ammo-chart.json`, 124 rounds, 21 calibers):
  penetration (0–7, not 1–6 as the survey assumed — 12 rounds at
  0, 2 at 7), damage/armor-damage multipliers, and
  per-protection-level outcomes. One static table.
- **Fishing** (`data/fishing.json`, 27 fish): tiers, spots (fishing
  exists on only 3 maps: Zero Dam 1, Layali Grove 5, AZ3 2), bait,
  rods, ecology. Fish/facility/effect names are translated to
  Persian; ecology lore is kept in English and labelled; bait/rod/
  material names stay English (in-game item names).
- **Black Site** (`data/blacksite.json`, 11 facilities, 48 levels):
  per-level materials, costs, effects as static tables. Total
  Tekniq Alloy to max everything: 6,649,100. Correction found while
  transcribing: Central Command HQ Lv1→2 costs 3,000 Tekniq Alloy,
  not 93,000 (that is the Lv1→Lv6 total); effects +1% EXP and +2
  auction slots, not +4%/+10.
- **Collectibles** (`data/collectibles.json`, 816 items): category,
  rarity, reference price, source map + area. Per-category counts
  match th.gl's own list-page totals (Household Item 129, Medical
  Item 40, Craftwork 258, Tool & Material 62, Energy Fuel 38,
  Electronic Product 89, Food & Drink 1, Intel 165, Dfg 109 6,
  Fish 12, Rare Fish 16). 780 Persian names translated, 36 kept in
  English (proper nouns, event/collab names, figurines) rather than
  invented. Item descriptions were not collected (not in the field
  list). "Dfg 109" is th.gl's own group label (meaning unknown).
- **Crafting** (`data/crafting.json`, 232 recipes): station (Cyber
  Warfare Division 103, Workbench 74, Armor Bench 42, Pharmacy 13),
  materials, output. Reference only — no calculator interaction. No
  craft time is published on any recipe page; no time field is
  stored.
- **Gear** (`data/gear.json`, 115: helmet 36, vest 29, rig 21,
  backpack 29) and **Consumables** (`data/consumables.json`, 38:
  meds 30, repair 8). Descriptions kept in English (fa = en);
  150/153 Persian names translated, 3 exceptions keep English.
  Genuine th.gl oddities are pinned in tests, not smoothed over: 4
  helmets with no Reference Price; 30 gear + 8 consumables list no
  Source; 3 placeholder rows are real DB rows ("Not Included"
  helmet, "Not Deployed" backpack, "PvE-AI - RPG Backpack").

### Operator abilities (2026-12-10, schema v2)

- th.gl publishes NO ability data. Re-checked 2026-12-10: the operators
  guide (https://deltaforce.th.gl/guides/all-operators) and the D-Wolf
  (op_88000000030) and Martelo (op_88000000052) detail pages carry profile
  fields only — "Motorized", "Blaster", "Tactical", "Gadget" and "Ultimate"
  appear 0 times; the Skill/Cooldown/Passive hits are a shared i18n bundle
  for other games (Dune: Awakening, Courier Pet, asc.* keys).
- Abilities were transcribed from the Delta Force Fandom wiki (the one
  further public source checked): the operator pages
  (https://deltaforce.fandom.com/wiki/Operators and the per-operator pages)
  plus the Tactical Gear (https://deltaforce.fandom.com/wiki/Tactical_Gear),
  Gadgets (https://deltaforce.fandom.com/wiki/Gadgets) and Traits
  (https://deltaforce.fandom.com/wiki/Traits) index tables. Fandom's
  direct fetch returns 403 to plain curl, so the pages were read via the
  managed browser fetch on 2026-12-10.
- All 18 operators' ability descriptions are the verbatim in-game DEMO text
  from Spider's own screenshots (2026-12-10, files 9241–9330: operator screen
  + one DEMO screen per ability, 90 screenshots), replacing the Fandom
  paraphrase. Names and kinds follow the in-game screens too. The in-game
  screens show no cooldown or duration numbers, so those stay «اعلام نشده».
  Press/Hold lines from the DEMO screens are included in the descriptions.
- Coverage: 72 abilities, 18 operators — every operator has exactly 4.
  The 7 operators Fandom had nothing for (Martelo, Rover, Toxik, Vlinder,
  Gizmo, N-Two, Morse) are now covered from the in-game screens, all 4 each.
  Tempest has 4 in-game (Fandom listed 3 — the fourth, Auxiliary Surge
  Spine, is added here). Raptor has 4 (Fandom had only Silver Wing; its
  trait now has its in-game name, Trace Tracker). No operator is empty.
- Numbers: only 2 published anywhere — Stinger Smokescreen cooldown 45 s
  ("This ability takes 45 seconds to cooldown", Stinger page) and Nox
  Silent Assault base duration 25 s (35 s solo / all squadmates downed,
  15 s with several Nox players, Nox page). All other cooldowns (71),
  durations (71) and charges (72) are null and render as «اعلام نشده».
- D-Wolf cross-check (Spider's in-game screenshots): Motorized Exoskeleton
  (Tactical Gear), Triple Blaster, Tactical Smoke Grenade, Tactical Slide
  (Trait) — all four names and kinds match Fandom exactly. Fandom's D-Wolf
  page itself renames them (Exoskeleton Overload, Smoke Deployment,
  Tactical Slides, plus a spurious "Health Recovery" entry) and was NOT
  used for D-Wolf names.
- Kind labels follow the game's standard 1 Tactical Gear + 2 Gadgets + 1 Trait
  slot structure: slot 1 tactical, slots 2–3 gadget, slot 4 trait — except a
  slot-4 always-on persistent effect, which is passive (Nox Deep Trauma,
  Uluru Battle Hardened, Hackclaw Silent Step, Gizmo Firewall, Morse Sonic
  Sense). That is why Tempest's Combat Roll is a gadget (slot 2), not a trait
  as Fandom had it. In-game descriptive labels that are not slots (Gizmo
  "Buff", Morse "Recon", N-Two "Frozen" / "Track", Raptor "Recon") are mapped
  by slot, never invented as new kinds.
- Known Fandom conflicts, settled by the in-game screens (not silently):
  Stinger's Hive-Tech Pistol is Tactical Gear in the Tactical Gear table but grouped
  under "Gadgets:" on the operator page — table used (tactical). Stinger's
  trait is "Expertly Rescue" on the operator page but "Quick Rescue" in
  the Traits table — operator page used, and the in-game screen confirms
  "Expertly Rescue". Nox's ability is listed as "Jammers" on the operator
  page but the text says it is "known simply as Silent Assault" — Silent
  Assault used, and the in-game screen confirms it. Vyron's "Magnetic Bomb"
  (operator page) is "E-Bomb" in the Gadgets table — the in-game screen
  confirms "Magnetic Bomb". Luna's tactical gear is "Recon Arrow" in the
  table (its own description calls it a Detection Arrow) — the in-game
  screen confirms "Detection Arrow", and her trait is "Enemy Analysis"
  (not "Hunter's Mark"). Shepherd's frag grenade is the "GE2 Frag Grenade"
  and his trait is "Sonic Defense" (not "Buffer Defense"). Sineva's
  tactical gear is the "EOD Set" (not "Total Armor"). Hackclaw is listed
  under her old codename "Hydra" in the tables — the in-game screen
  confirms "Hackclaw". The Nox page text is partly garbled (Caesar-shifted
  "Ewweypx" for "Assault") but the ability facts are still readable.
- Fandom's index tables are from the 2024 Hawk Ops era and omit newer
  operators (Nox, Tempest, Martelo, Toxik, Vlinder, Rover, Gizmo, N-Two,
  Morse, Raptor) — that is why those operators used to rely on their
  operator pages alone, or had nothing at all. All of them are now covered
  from Spider's in-game screenshots instead, so Fandom is no longer the
  source of any ability description on the site.
- **Left out, deliberately:** attachments (975 — huge, low value,
  excluded per the survey); the official map-embed iframe and the
  item-tooltips script (both conflict with the offline-first PWA and
  strict CSP); live prices; interactive tools as tools (TTK
  calculator, production planner, crafting-calculator interaction,
  checklists, map Live tracking); copyrighted art; `/archive` and
  `/nodes/` (robots-disallowed).

## 9. Music toggle — Spider's own tracks, local playlist (Fixes 6, 2026-12-11)

Music: two tracks supplied by Spider — his own music, hosted locally
as `web/assets/audio/theme.mp3` (2:51, 2,738,605 bytes) and
`web/assets/audio/theme-2.mp3` (4:52, 4,665,397 bytes). No titles
were confirmed for either track, so the player shows the generic
"Background music" title only. The header toggle starts/pauses the
playlist: track 1 first, then track 2, then back to track 1 (advance
on the audio `ended` event); volume 0.7 for both. On page load the
player attempts to play the first track, but phone browsers block
audible autoplay until the visitor taps something, so the attempt is
best-effort and its rejection is caught silently — the toggle is the
reliable start, and it shows the real state (on only while audio is
actually playing). Nothing is fetched before playback starts
(`preload="none"`); the service worker runtime-caches each track on
first fetch (not precached), so the playlist also works offline after
one play. No third party; the CSP `frame-src` allowance was
removed from all 25 pages with this change.

## 10. Photo batch — operator renders, map banners, boss photos, og-image (2026-12-11)

Spider approved all three uses of his photos (operator cards, map
page banners, og-image with a photo background) once the set was
complete. Every image is stored locally (no hotlinking), re-encoded
WebP (og-image PNG), at most 800px wide and 120 KB.

- **SenseOS art (image use permitted).** Spider emailed SenseOS
  (`support@senseos.gg`) and reported on 2026-12-11 that they
  replied permitting use of the site's images, and refusing weapon
  data. On that basis 11 art files were downloaded once on
  2026-12-11 and are credited here: operator renders for Gizmo,
  Martelo, Morse, N-Two and Vlinder
  (`web/assets/img/operators/<slug>.webp`, cropped from
  `senseos.gg/art/games/delta-force/operators/<slug>.webp`) and map
  banners for Zero Dam, Layali Grove, Space City and Brakkesh
  (`web/assets/img/maps/<slug>-banner.webp`, from
  `senseos.gg/art/games/delta-force/maps/<slug>.webp`). Credit:
  SenseOS (senseos.gg). The weapon-data refusal stands — no weapon
  data or builds are fetched, the adapter stays disabled (see §3).
  The SenseOS Raptor art was NOT used (promo text baked into the
  image) and the SenseOS Toxik art was not used (portrait crop with
  a green top strip); both operators use photos Spider supplied.
- **Spider-supplied photos.** Tempest and Rover renders, the Tide
  Prison (Warden) and AZ3 banners, the Warden boss photo and the
  og-image background are cropped from portrait wallpapers Spider
  sent (17 files, 2026-12-11); Raptor and Toxik renders come from a
  second batch he sent the same day. The AZ3 banner shows a Haavk
  officer from a Season 10 wallpaper — his identity as boss H1000
  is NOT confirmed, so he is used as banner art only and never
  labelled H1000; the AZ3 boss section stays without a photo.
- **Boss photos.** Saeed, Reis, Desmoulins, Hudson and Blue Eagle
  (HAAVK-64) are cropped from a third batch Spider sent
  (2026-12-11): Saeed from battlefield key art, Reis from a
  cinematic still, Desmoulins and Blue Eagle from the D-23 / D-22
  open-beta reveal cards, Hudson from a desk still. Every crop was
  checked visually: no caption text, logo or UI remains in frame.
  The corridor still that may show Desmoulins was not used
  (identity unconfirmed; the reveal-card portrait is certain).
- **og-image.** `web/assets/img/og-image.png` (1200x630) composites
  the Warden wallpaper (darkened, navy gradient) under the site
  title and Persian tagline; wired as `og:image` / `twitter:image`
  on all 26 pages. This replaces the clean no-photo candidate —
  Spider asked for the photo version.
- **Not used:** the uhdpaper embed codes Spider sent (hotlinks —
  forbidden by the no-hotlink rule and blocked by the CSP anyway);
  crossover skins (Naked Snake/Nox, R6 Sineva/Stinger, Tomb Raider,
  Arknights) and the unconfirmed blonde-woman wallpaper stay out
  until identified/needed.

## 11. Telegram news channels + assistant + identity (2026-12-12)

Spider approved a news section fed by six public Telegram channels he
listed: `deltaforcegameofficial` (official), `deltaforce_ru`,
`delta_force_newsru`, `deltaforcemobile`, `Delta_force6`,
`DeltaForceVam` (Persian). Method: the public `https://t.me/s/<channel>`
preview only — no login, no joining, no private chats. Fetched at most
every 6 hours from GitHub Actions with the project User-Agent and a 2s
delay between requests. The same story posted by several channels is
merged into ONE item: the most official channel is the primary source,
the others are listed as additional sources, extra details are merged,
and number/date disagreements are flagged on the card, never silently
resolved. Items are categorized (event/update/code/guide/general),
summarized in Persian and English with names/numbers/dates/codes
unchanged, always linked to the original post, and unverified items are
labelled «گزارش کانال» (channel report). Posters are downloaded once,
converted to WebP (<=800px, <=120KB), stored locally under
`web/assets/img/news/` with the source channel credited on the card —
never hotlinked. New items land as drafts and only render after Spider
approves them (`scripts/approve_news.py`, guide:
`docs/telegram-news-fa.md`); a one-month backfill is capped (important
items, light images, pagination) so the site stays light. Fail-safe:
fetch failure keeps the old data and exits non-zero. No permission has
been requested from these channels; summaries + attribution + original
links are the mitigation, and any channel can be removed on request.

The assistant page (`web/assistant.html`) answers only from this site's
own JSON data with a deterministic local engine — no external API, no
key, nothing invented; unknown questions get an honest «not in the site
data» fallback. A hybrid model mode (GLM-4.7-Flash via Cloudflare Workers
AI behind an owner-controlled Worker proxy, game-only scope, grounded in
site-data slices) is wired but **disabled by default**
(`assistant-config.js`: `enabled:false`, `proxyUrl:""` — no external call
is made) pending confirmation of Cloudflare eligibility from Iran; see
`docs/ai-assistant.md` and `docs/ai-proxy/decision.md`.

Warfare posters (2026-12-12): 19 posters supplied by Spider, stored
locally as WebP re-encodes under `web/assets/img/maps/`. Only the
burning Roman colosseum poster is confidently assigned (Coliseum
banner); the other 18 are shown neutrally in the Warfare hub gallery
with no map name until Spider maps them — no assignment is guessed.

Telegram news review (2026-12-12): of 35 drafts, 16 were approved and 19
rejected (mostly duplicates of already-approved stories, ads, or
insufficient text); 24 approved items now render, 0 drafts remain, and
rejected items never render. New approved items without an official
source keep `verified=false` and the «گزارش کانال» label.

The 2026-12-12 visual identity (amber/orange tactical, clipped cards,
stencil code badges, auto-rotating map hero) is an original design
language for this project; no third-party site's assets, text, or
layout were copied.


## 12. Four-layer assistant third-party exception (2026-12-13)

The site rule is "no third-party loads" (see section 9). The assistant's
optional layers are the single documented exception, and every part of
it is **user-initiated only** — a visitor who never opens the assistant
settings causes zero third-party requests:

- **Free model layer:** questions the local engine cannot answer go to
  Spider's own Cloudflare Worker proxy (`docs/ai-proxy/`), which calls
  Cloudflare Workers AI. No key ships in the site; the question plus
  slices of the site's own public data are sent, no account/identity.
- **On-device layer:** only after the user taps "download & install"
  does the page load the pinned WebLLM build
  `@mlc-ai/web-llm@0.2.89` from `esm.run` (fallback
  `cdn.jsdelivr.net`) and the chosen Qwen2.5 model weights
  (~0.5 GB mid tier / ~1.0 GB strong tier) from Hugging Face
  (`huggingface.co`, `cdn-lfs.huggingface.co`, `*.hf.co`, plus the
  model wasm library from `raw.githubusercontent.com`). Nothing
  auto-downloads; the model then runs locally on WebGPU and questions
  never leave the device. CSP `script-src` therefore allows exactly
  those two CDN origins + `'wasm-unsafe-eval'` + `blob:`, and
  `worker-src 'self' blob:`, on every shell page (soft navigation keeps the
  entry page CSP). The standalone Telegram miniapp page only received
  the `connect-src` origins; its `script-src` is unchanged.
- **Bring-your-own-key layer:** the user's own API key stays in their
  browser's localStorage and is sent directly from their device to
  the provider they picked (OpenRouter, Google Gemini, Groq, or a
  custom OpenAI-compatible endpoint). It never reaches this site or
  the proxy. Because CSP `connect-src` is an allowlist, custom
  endpoints only work on the listed origins or loopback
  (`http://localhost:*`, `http://127.0.0.1:*`); this tradeoff is
  documented in the settings UI and `docs/ai-assistant.md`. Gemini's
  free tier may use prompt text to improve Google products — also
  disclosed in the UI.

No data source, image, font or script outside this list was added;
door codes are never model-generated in any layer.

## 13. Warfare map images — Liquipedia (2026-12-27)

The 13 Warfare maps that had only a typographic card now use their
map image from Liquipedia's Delta Force wiki. Each image was
downloaded once on 2026-12-27, stored locally as an 800x450 WebP
banner crop under `web/assets/img/maps/warfare-<map>-banner.webp`
(never hotlinked), and is credited with a link to its Liquipedia
map page on the map page itself. Coliseum keeps Spider's own
landscape poster (§11), which shows the same scene wider. Map data
beyond the images (modes, objectives, spawns, vehicles) is still
unasserted, and the 18 unassigned posters stay unassigned.

Source pages:

- Zenith Port: https://liquipedia.net/deltaforce/Zenith_Port
- Ascension: https://liquipedia.net/deltaforce/Ascension
- Trench Lines: https://liquipedia.net/deltaforce/Trench_Lines
- Threshold: https://liquipedia.net/deltaforce/Threshold
- Shafted: https://liquipedia.net/deltaforce/Shafted
- The Mog: https://liquipedia.net/deltaforce/The_Mog
- Monument: https://liquipedia.net/deltaforce/Monument
- Cyclone: https://liquipedia.net/deltaforce/Cyclone
- Fault: https://liquipedia.net/deltaforce/Fault
- Trainwreck: https://liquipedia.net/deltaforce/Trainwreck
- Knife Edge: https://liquipedia.net/deltaforce/Knife_Edge
- Aftershock: https://liquipedia.net/deltaforce/Aftershock
- Cracked: https://liquipedia.net/deltaforce/Cracked
- Portal: https://liquipedia.net/deltaforce/Portal:Maps


## Appendix — draft permission requests (send from Spider's email)

### A. deltaforcetools.gg — `biz@deltaforcetools.gg`

Subject: Permission request: daily door codes for a free non-commercial fan tool

> Hi Delta Force Tools team,
>
> I run Delta Watch, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts). May we republish your six daily door codes, with attribution and a link back to deltaforcetools.gg?
>
> We would fetch the codes page at most 48 times a day from GitHub Actions, with a clear User-Agent identifying the project, and we stop immediately if you ask. The codes are cross-checked against the official HQ Tool Station and a second mirror before publishing.
>
> Thanks for the tool you built — and please let me know either way.
>
> Spider, Delta Watch (github.com/abolppns/delta-force-room-codes)

### B. senseos.gg — `support@senseos.gg`

Subject: Permission request: Delta Force Weapon Builds for a free non-commercial fan tool

> Hi SenseOS team,
>
> I run Delta Watch, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts). May we fetch your Delta Force Weapon Builds pages once a day and show the top builds (weapon, mode, build code, parts) with attribution and a link back to senseos.gg?
>
> We have paused our scheduled fetching until we hear from you. If you offer an API or feed for this data, we will happily use that instead.
>
> Thanks — and please let me know either way.
>
> Spider, Delta Watch (github.com/abolppns/delta-force-room-codes)

### C. aimsector.com — contact form (`https://www.aimsector.com/contact`)

Subject: Permission request: daily door codes for a free non-commercial fan tool

> Hi Aim Sector team,
>
> I run Delta Watch, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts). May we republish your six daily door codes, with attribution and a link back to aimsector.com?
>
> We would fetch the codes page at most 48 times a day from GitHub Actions, with a clear User-Agent, and we stop immediately if you ask.
>
> Thanks for the guides you publish.
>
> Spider, Delta Watch (github.com/abolppns/delta-force-room-codes)

### D. deltaforcebuilds.com — contact email on the Terms page (`deltaforcebuilds.com/terms`, §13 — masked in text fetches, use the mailto link on the live page)

Subject: Permission request: Delta Force weapon builds for a free non-commercial fan tool

> Hi Delta Force Builds team,
>
> I run Delta Watch, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts). May we fetch your public build pages once a day and show the top community builds (weapon, mode, build code, parts) with attribution and a link back to deltaforcebuilds.com?
>
> We fetch at most once a day from GitHub Actions, with a clear User-Agent identifying the project, and we stop immediately if you ask. If you offer an API or feed for this data, we will happily use that instead.
>
> Thanks — and please let me know either way.
>
> Spider, Delta Watch (github.com/abolppns/delta-force-room-codes)

### E. dfloadout.gg — `admin@dfloadout.gg`

Subject: Permission request: daily door codes for a free non-commercial fan tool

> Hi DFLoadout team,
>
> I run Delta Watch, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts). May we republish your six daily door codes, with attribution and a link back to dfloadout.gg?
>
> We would fetch the daily passwords page at most 48 times a day from GitHub Actions, with a clear User-Agent identifying the project, and we stop immediately if you ask. The codes are cross-checked against two other sources before publishing.
>
> Thanks for the tool you built — and please let me know either way.
>
> Spider, Delta Watch (github.com/abolppns/delta-force-room-codes)

### F. deltaforce.th.gl — `leon@th.gl` (or Discord `th.gl/discord`)

Subject: Permission request: republishing th.gl game data in a free non-commercial fan tool

> Hi Leon / th.gl team,
>
> I run Delta Watch, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts, no login). Your site is the most complete Delta Force database we found, and we have transcribed reference data from its public pages into our tracker: operator profiles (18), weapon base stats (70), the ammo-vs-armor table (124 rounds), fishing (27 fish), Black Site upgrades (11 facilities), collectibles (816 items), crafting recipes (232), gear (115) and consumables (38), plus one keycard (Emergency Access Card) and boss facts. Prices are shown as your reference/guide prices, never as live prices. Every page credits deltaforce.th.gl with a link back, and we hotlink nothing — images are stored locally.
>
> We fetched the public pages once at a low rate (1–2 seconds between requests, User-Agent DeltaForceTracker/1.0) and do not re-fetch on a schedule; the data is static reference text. May we keep publishing this transcribed data with attribution and links back to th.gl? If you offer a data dump, export, or API we should use instead, we will happily switch to that — and we stop immediately if you ask.
>
> Thanks for the database you built — and please let me know either way.
>
> Spider, Delta Watch (github.com/abolppns/delta-force-room-codes)

Status: draft only, NOT sent (2026-12-10). Also saved as `thgl-additions/thgl-permission-email-draft.md` in the workspace.
