# Delta Force Tracker — Source Audit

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

### 6a. Zero Dam map — tiles, overlays, sprite hotlinked from cdn.th.gl

The interactive map (`web/map.html`, Leaflet 1.9.4 vendored locally
under `web/assets/leaflet/`, BSD-2-Clause) shows the 581 markers of
the standalone viewer (Ground 457 / 1F 23 / 2F 49 / 3F 52, 4F plan
only) with floor switcher, search + fly-to + auto floor switch,
category toggles, route drawing, and a valuable-only filter (68).
**Honest exception to the no-hotlink rule:** the map tiles, the 6
floor-plan overlays, and the icon sprite are NOT vendored — the tile
set is far too large to store in the repo — so they load at runtime
from `https://cdn.th.gl/delta-force/...` (template, sprite, and
overlay URLs live in `data/map-tiles.json`, locked to
`^https://cdn\.th\.gl/` by `schemas/map-tiles.schema.json`). The map
page therefore needs a connection; the page says so
(`map.tiles_note`) and its CSP is the one page that allows
`img-src https://cdn.th.gl` (bug 30). Everything else on the page —
Leaflet, CSS, JS, markers — is local and works offline.
Marker/item names use the viewer's own EN/FA strings, copied
verbatim; search matches the active-language name + the normalized
type id, so cross-language search is reduced. Valuable-only shows
68 markers on the ground floor, 83 across all floors.

### 6b. Keycards — static transcription of the th.gl guide

The 19 Zero Dam keycards (`data/keycards.json` +
`schemas/keycards.schema.json`, exactly 19 items) are transcribed from
the th.gl guide «All Zero Dam Keycards»
(`https://deltaforce.th.gl/guides/all-zero-dam-keycards`), checked
2026-12-09/10. The room-to-card mapping is static and effectively 1:1
by name; the feed is not re-fetched or voted on. `status: verified`
means only that the transcription was checked — **the prices are
th.gl guide/reference prices, not live market prices**, and the page
labels them as guide prices. Rarity split: 7 Gold, 6 Purple, 3 Red,
3 Blue; 15 cards have 20 uses, 4 have 1 use (Saeed Black Card opens
any keycard room; the three `???` cards are Gold, guide price 6,000).
The 19 card images are th.gl-derived, copied locally as 96×96 WebP
(77.5 KB total) under `web/assets/img/keycards/`, credited on the
page; nothing is hotlinked. The `lat`/`lng` values in the feed are
Leaflet map coordinates (large integers), not geographic coordinates.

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

## Appendix — draft permission requests (send from Spider's email)

### A. deltaforcetools.gg — `biz@deltaforcetools.gg`

Subject: Permission request: daily door codes for a free non-commercial fan tool

> Hi Delta Force Tools team,
>
> I run Delta Force Tracker, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts). May we republish your six daily door codes, with attribution and a link back to deltaforcetools.gg?
>
> We would fetch the codes page at most 48 times a day from GitHub Actions, with a clear User-Agent identifying the project, and we stop immediately if you ask. The codes are cross-checked against the official HQ Tool Station and a second mirror before publishing.
>
> Thanks for the tool you built — and please let me know either way.
>
> Spider, Delta Force Tracker (github.com/abolppns/delta-force-room-codes)

### B. senseos.gg — `support@senseos.gg`

Subject: Permission request: Delta Force Weapon Builds for a free non-commercial fan tool

> Hi SenseOS team,
>
> I run Delta Force Tracker, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts). May we fetch your Delta Force Weapon Builds pages once a day and show the top builds (weapon, mode, build code, parts) with attribution and a link back to senseos.gg?
>
> We have paused our scheduled fetching until we hear from you. If you offer an API or feed for this data, we will happily use that instead.
>
> Thanks — and please let me know either way.
>
> Spider, Delta Force Tracker (github.com/abolppns/delta-force-room-codes)

### C. aimsector.com — contact form (`https://www.aimsector.com/contact`)

Subject: Permission request: daily door codes for a free non-commercial fan tool

> Hi Aim Sector team,
>
> I run Delta Force Tracker, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts). May we republish your six daily door codes, with attribution and a link back to aimsector.com?
>
> We would fetch the codes page at most 48 times a day from GitHub Actions, with a clear User-Agent, and we stop immediately if you ask.
>
> Thanks for the guides you publish.
>
> Spider, Delta Force Tracker (github.com/abolppns/delta-force-room-codes)

### D. deltaforcebuilds.com — contact email on the Terms page (`deltaforcebuilds.com/terms`, §13 — masked in text fetches, use the mailto link on the live page)

Subject: Permission request: Delta Force weapon builds for a free non-commercial fan tool

> Hi Delta Force Builds team,
>
> I run Delta Force Tracker, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts). May we fetch your public build pages once a day and show the top community builds (weapon, mode, build code, parts) with attribution and a link back to deltaforcebuilds.com?
>
> We fetch at most once a day from GitHub Actions, with a clear User-Agent identifying the project, and we stop immediately if you ask. If you offer an API or feed for this data, we will happily use that instead.
>
> Thanks — and please let me know either way.
>
> Spider, Delta Force Tracker (github.com/abolppns/delta-force-room-codes)

### E. dfloadout.gg — `admin@dfloadout.gg`

Subject: Permission request: daily door codes for a free non-commercial fan tool

> Hi DFLoadout team,
>
> I run Delta Force Tracker, a free, unofficial, non-commercial community tool for Delta Force players (static site on GitHub Pages, no ads, no accounts). May we republish your six daily door codes, with attribution and a link back to dfloadout.gg?
>
> We would fetch the daily passwords page at most 48 times a day from GitHub Actions, with a clear User-Agent identifying the project, and we stop immediately if you ask. The codes are cross-checked against two other sources before publishing.
>
> Thanks for the tool you built — and please let me know either way.
>
> Spider, Delta Force Tracker (github.com/abolppns/delta-force-room-codes)
