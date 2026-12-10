# Delta Force Tracker — Roadmap

**Project:** Delta Force Tracker — a free, public, unofficial community tool for players of Delta Force (Team Jade).
**Repo:** `abolppns/delta-force-room-codes` (public). Static site on GitHub Pages; data in JSON feeds refreshed by GitHub Actions.
**What it shows:** daily door/room codes per map, weapon catalogue with top Gunsmith build codes, official news.

## Non-negotiable rules

- No cheats, no memory reading, no game-file access. Only public web pages and public APIs.
- No backend server, no paid services, no secrets. Python 3.12 standard library for scripts where possible.
- Respect sources: clear User-Agent, low request rate, robots.txt / ToS checked, sources credited in UI and README.
- Fail-safe: on any fetch / parse / validation failure keep the previous data, exit non-zero, never publish garbage.
- Data is separate from code. Every JSON feed has a versioned JSON Schema. Adding a source = adding an adapter, not editing the core.
- Mobile-first, RTL/LTR (Persian + English), accessible (WCAG AA), works offline (PWA).
- Never hotlink third-party images. Only own or licensed assets, stored locally as webp, with alt text.
- Render external text with `textContent`, never `innerHTML`.

## Phases

- [x] **Phase 1 — Define and research** — done 2026-12-10 (PRODUCT.md, SOURCES.md, LEGAL_DRAFT.md).
  - Deliverables: scope statement; user needs; source inventory with ToS/robots verdict per source; success criteria.
  - Acceptance: every source the tool will use has a written ToS/robots check; scope approved by Spider.
- [x] **Phase 2 — Architecture and data contract** — done 2026-12-10 (schemas, sources.yml, ARCHITECTURE.md, v1 migration validated).
  - Deliverables: repo layout; module boundaries; versioned JSON Schemas for room-codes, weapons, news feeds; adapter interface; fail-safe write contract; PWA/offline approach.
  - Acceptance: schemas validate the current live feeds; no feed ships without a schema.
- [x] **Phase 3 — Data pipeline** — done 2026-12-10 (core, 6 adapters, runner, failure reporter, 51 tests, 3 v1 workflows, fixtures).
  - Deliverables: three scrapers rebuilt as adapters on one shared core (fetch → validate → atomic write; two-source verification for room codes; non-zero exit on failure); GitHub Actions workflows; run log.
  - Acceptance: all three feeds regenerate end-to-end; tamper and failure tests pass; no garbage published on failure.
- [x] **Phase 4 — UI/UX design and imagery** — done 2026-12-10 (DESIGN.md, wireframes, tokens, icons, i18n fa/en, contrast 48/48 AA).
  - Deliverables: mobile-first layouts for all sections; design tokens; RTL/LTR rules; WCAG AA checklist; asset inventory (own/licensed webp, local, with alt text).
  - Acceptance: no hotlinked images remain; every image local webp with alt text.
- [x] **Phase 5 — Frontend build** — done 2026-12-10 (5 pages, PWA, RSS, deploy workflow; Lighthouse mobile 92/100/100/100; 77 tests OK).
  - Deliverables: static site reading all three feeds live; status bars + stale fallbacks; PWA (service worker, offline cache); `textContent`-only rendering of external text.
  - Acceptance: all sections render from live feeds; works offline; no `innerHTML` for external text.
- [x] **Phase 6 — Testing and bug fixing** — done 2026-12-10 (79 tests OK, CI workflow, BUGS.md, security review; no open high-severity bug in the rebuild).
  - Deliverables: test suite; regression test for every fixed bug; accessibility audit; mobile + desktop checks; lint.
  - Acceptance: tests and lint pass; known v1/v2 bugs (mode/code mismatch, RTL drawer) have regression tests.
- [x] **Phase 7 — Release** — deliverables done 2026-12-10 (README, LICENSE, CONTRIBUTING, CoC, issue templates, SECURITY, CHANGELOG, RELEASE checklist, screenshots; fresh-clone check passed; tags NOT created — Spider runs them). Acceptance "live site verified on phone and desktop" is pending Spider's upload + phone check (RELEASE.md steps 4–5) — it cannot be verified from this VM.
  - Deliverables: GitHub Pages publish; README with credits and sources; version tag.
  - Acceptance: live site verified on phone and desktop.
- [x] **Phase 8 — Maintenance and extension** — done 2026-12-10 (MAINTENANCE.md, health-check workflow, demo adapter deltaforce.codes as non-voting monitor, history page, backlog; 91 tests OK).
  - Deliverables: runbook (schedules, monitoring, failure response); adapter guide for adding a source; extension backlog (maps, prices, boss timer — only if a reliable source exists).
  - Acceptance: runbook written; adding a source needs no core edit — proved end-to-end with the deltaforce.codes monitor adapter (one pre-existing core bug found and fixed: the runner ignored the `voter` flag).

## Backlog (Phase 8, 2026-12-10 — prioritised)

From `docs/MAINTENANCE.md` §6. **P0 (before/at launch):** upload staged files + run the four workflows once; disable the old "Update weapons feed" workflow (SenseOS Terms §5 — the one open high-severity item); delete the live repo's `main.yml` when `update-room-codes.yml` is uploaded; enable GitHub Pages (Source "GitHub Actions"); tag v0.9.0, then v1.0.0 after feedback. **P1 (soon after launch):** send the five permission requests; phone check of the deployed site + cross-browser check; decide the deltaforce.codes probation (promote to voter after a clean ~2-week run + terms check); retire the v0 root mirror JSONs and the old artifact page once the new site is live. **P2 (later):** build comparison; push notifications (needs a delivery design first); community code reports (needs an abuse/storage design); a second game; local webp weapon art once licensed/permitted art exists.

## Feedback loop

User feedback from Phase 8 flows back into Phase 2 (architecture) — the design is a loop, not a one-way line. See the phase diagram.

**First loop, 2026-12-10 (features1 port).** After the v1 launch,
Spider checked the live site and found the old single-file page's
features missing; he chose "add all of them, in order" — (1) map,
(2) keycards, (3) market prices + boss. Ported into the site as three
new pages (`web/map.html`, `web/keycards.html`, `web/market.html`) +
two new data files (`data/keycards.json`, `data/map-tiles.json`) with
schemas, 9 nav links on every page, SW cache `dft-v3`, 103 tests OK
(was 94) + browser smoke 37 checks + render states 25 checks. One
new bug found and fixed with a regression test (bug 30: map tile
URLs vs `test_no_external_urls`). Shipped as
`delta-force-tracker-features1.zip` for Spider to push via Termux.
See `docs/PROGRESS.md` and `docs/SOURCES.md` §6 for the full record.

**Second loop, 2026-12-10 (Phase 9 Part 1).** The hub-structure
expansion, Part 1 only (Warfare hubs, shared content and music are
Parts 2–4, not built): wiki home (`index.html`), today's codes moved
to `codes.html` (one tap from home), Operations hub with the shared
door-code/keycard explainers written once, six map hubs on one
template (overview, loot + key areas, today's code for that map,
interactive map, that map's keycards, boss), keycards extended 19 →
99 with 81 new local images, Saeed moved from the market page to
the Zero Dam hub, hierarchical drawer nav replacing the flat bar on
all pages, `map.html`/`keycards.html` as redirects to the Zero Dam
hub, SW cache `dft-v4`, i18n 292 → 436 keys, stale
`data/map-tiles.json` removed. 110 tests OK (was 106) + browser
smoke + render states pass. One new bug found and fixed with a
regression test (bug 31: drawer focus vs visibility transition).
Shipped as a staging tree for the coordinator to zip (no push yet).
See `docs/PROGRESS.md` and `docs/SOURCES.md` §6–§7 for the record.

**Third loop, 2026-12-10 (th.gl additions).** Spider asked for
everything the site lacked from deltaforce.th.gl, "add all in
order": 8 new Database pages (operators 18, ammo chart 124 rounds,
fishing 27, Black Site 11, collectibles 816, crafting 232, gear 115,
consumables 38) + 9 new feeds with schemas, boss corrections (Space
City has two bosses; Brakkesh keeps Blue Eagle with a disagreement
note), weapon stats on the weapons page, keycards 99 → 100
(Emergency Access Card). Drawer gains a Database group on all 25
pages with per-page `aria-current`; i18n 458 → 686 keys; SW cache
`dft-v6`. Left out deliberately: attachments (975), map-embed
iframe, tooltips script, live prices, interactive tools,
copyrighted art. 204 tests OK (was 112) + `tests/validate.py
--all` 21 files OK + browser smoke 86 checks + render states pass.
One layout bug found and fixed in integration (ammo table overflow
at 390px). A th.gl permission request is drafted in
`docs/SOURCES.md` appendix F (not sent). Shipped as a staging tree
for the coordinator to zip (no push yet) — the zip also carries the
unpushed Bugfix 1 files, so one push covers both. See
`docs/PROGRESS.md` and `docs/SOURCES.md` §8 for the record.

**Fourth loop, 2026-12-10 (Fixes2, in staging).** Spider phone-checked the pushed th.gl additions site: Database pages had no images anywhere, and the operators page was too thin. Fixes2: (1) operator abilities with cooldown/duration (schema v2, 40 abilities, Fandom wiki source — th.gl publishes none; only 2 numbers published anywhere, the rest «اعلام نشده»), (2) own SVG icons on the 7 Database pages (34 new symbols, 38 → 72, no game art copied), (3) music toggle (Phase 9 Part 4, YouTube embed, opt-in default-off). See `docs/PROGRESS.md` and `docs/SOURCES.md` §8 for the record.

## Working protocol

- One phase at a time, in order. After each phase: short report (done / decisions / risks / next phase), docs updated, then continue to the next phase.
- **One "continue" from Spider authorizes all remaining phases in order — no per-phase permission needed.** (Protocol change, 2026-12-10, Spider's decision.)
- Blocked? Decide yourself when the choice is reversible (log it in PROGRESS.md, report it, Spider can change it later). Stop and wait only when the choice is irreversible (delete, publish, send, pay, change live data). (Protocol refinement, 2026-12-10, Spider's decision.)

## Current phase

**All 8 phases done — 2026-12-10, plus Phase 9 Part 1 and the th.gl additions in staging.**
The rebuild is complete in staging; what remains is Spider's launch steps in `docs/RELEASE.md` (upload, delete old files, enable Pages, run workflows once, phone check, tag v0.9.0, fix + tag v1.0.0, announce) and the backlog in the section above (`docs/MAINTENANCE.md` §6). Phase 9 Part 1 (wiki home, Operations hub, 6 map hubs, drawer nav), Bugfix 1 (bugs 32–38), and the th.gl additions (8 Database pages, 9 feeds) are built and tested in staging, awaiting the coordinator's push zip and Spider's push; Fixes2 (operator abilities, own Database icons, music toggle = Phase 9 Part 4) is built and tested in staging too. Parts 2–3 (Warfare, shared content) are not started.
