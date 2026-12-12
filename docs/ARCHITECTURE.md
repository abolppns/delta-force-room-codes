# Delta Force Tracker — Architecture (v1)

**Status: Phase 2 deliverable, 2026-12-10. Schema version: 1.**
The live tool (v0) keeps running until Phase 7 replaces it. This document
describes the rebuild; where v0 and v1 differ, the migration is in
"Migration v0 -> v1" below.

## 1. Overview

A static site on GitHub Pages. Data lives in JSON files under `data/`,
refreshed by GitHub Actions. No backend, no paid services, no secrets.
Python 3.12 standard library only.

```
                    config/sources.yml   (registry: what to fetch, who votes)
                            |
  sources (public web)      v
  DFT / AimSector /   +-----------+     +------------------+
  dfloadout /         | adapters  |     | core             |
  SenseOS / DF Builds | fetch     |---->| fetch (polite)   |
  Steam News API      | parse     |     | vote (2-of-3)    |
                      | normalize |     | validate (schema)|
                      +-----------+     | atomic write     |
                                        | history          |
                                        +--------+---------+
                                                 |
                                        data/*.json (v1, schema_version: 1)
                                        data/history/YYYY-MM.json
                                                 |
                                        web/ (static site, Phase 5)
                                        GitHub Pages
```

The golden rule: **the core never knows a source's URL or page layout.**
All source knowledge lives in `config/sources.yml` + one adapter per source.
Adding a source = adding a registry entry + an adapter, never a core change.

## 2. Repo layout

```
abolppns/delta-force-room-codes/
├── config/
│   └── sources.yml            # source registry (URLs, priority, enabled, voters)
├── schemas/
│   ├── room-codes.schema.json
│   ├── weapons-feed.schema.json
│   ├── news-feed.schema.json
│   └── history.schema.json
├── scripts/
│   ├── core/                  # fetch, vote, validate, write, history (Phase 3)
│   ├── adapters/              # one adapter per source (Phase 3)
│   └── migrate_v0_to_v1.py    # one-off migration (Phase 2)
├── data/
│   ├── room-codes.json        # generated, v1
│   ├── weapons-feed.json      # generated, v1
│   ├── news-feed.json         # generated, v1
│   └── history/
│       └── 2026-12.json       # one entry per published day
├── web/                       # static site (Phase 5)
├── tests/
│   ├── validate.py            # stdlib JSON Schema subset validator
│   └── fixtures/              # saved HTML/JSON per source (Phase 3/6)
├── docs/                      # ROADMAP, PROGRESS, PRODUCT, SOURCES, LEGAL_DRAFT, ...
└── .github/workflows/         # fetch + deploy + CI (Phase 3/5/6)
```

## 3. Data model (v1)

Every feed file carries an envelope:

| Field | Type | Meaning |
|---|---|---|
| `schema_version` | integer (= 1) | Which contract this file follows. Bumped only per the evolution policy (Phase 8). |
| `generated_at` | date-time (UTC) | When this file was last written. Unchanged on no-change runs. |
| `last_success_at` | date-time (UTC) | When the last successful fetch produced this content. |
| `status` | enum | Feed status (see §4). |
| `sources` | array | Per-source provenance: `{id, url, fetched_at, status, source_date?}`. |
| `counts` | object | (weapons/news only) Totals, so the frontend never counts by hand. |

### DoorCode

| Field | Type | Meaning |
|---|---|---|
| `map` | enum | One of the six maps: Zero Dam, Layali Grove, Brakkesh, Space City, Tide Prison, AZ3. |
| `code` | string `^\d{4}$` | The four-digit door code. |
| `valid_from` | date | UTC date these codes apply to (the fetch date). |
| `valid_until` | date \| null | UTC date the codes stop applying. **null = unknown.** The exact daily reset hour is unpublished (observed around midnight UTC); it is never presented as fact. Codes are replaced by the next daily fetch. |
| `sources` | string[] | Source ids that agree on this code (min 1). |
| `status` | enum | Per-code status (see §4). |
| `fetched_at` | date-time | When this code was fetched. |

### Weapon

| Field | Type | Meaning |
|---|---|---|
| `slug` | string | URL-safe id, e.g. `ci-19`. |
| `name` | string | Display name, e.g. `CI-19 Assault Rifle`. |
| `class` | enum | assault, smg, lmg, marksman, sniper, shotgun, pistol, special, other. |
| `season` | string \| null | Season the weapon arrived in (or null). |
| `builds_url` | uri \| null | Source page with this weapon's builds. |
| `image` | string \| null | Local webp path under `assets/img/` (Phase 4). v0 files still carry the source CDN URL — allowed until Phase 4 localizes the images; never hotlink a new image. |
| `note` | string \| null | Free text from the source (e.g. "6 changes"). |

### Build

| Field | Type | Meaning |
|---|---|---|
| `weapon` / `slug` | string | Which weapon this build is for. |
| `mode` | enum | warfare, operations, detonation. **Derived from the code's mode segment — the single source of truth.** The v1 AUG/M16A4 mismatch happened because labels were trusted; labels are kept verbatim in `label` for traceability only and never used for display logic. |
| `tag` / `label` | string | Source's tag and label, verbatim. |
| `code` | string | In-game Gunsmith share code: `<Weapon>-<Mode>-<share id>`. Pattern: `^.{1,80}-(Warfare\|Operations\|Detonation)-[A-Z0-9]{10,30}$`. |
| `modes` | enum[] | Modes the source lists this build for (traceability; display uses `mode`). |
| `parts` | string[] | Attachments as `"Slot: Name"`. May be empty when the source gives none. |
| `url` | uri \| null | Source page for this build. |
| `why` | string \| null | Why this build is ranked (votes, copies, rank). |
| `source` | string | Source id from `config/sources.yml`. |

### NewsItem

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Stable id: the Steam announcement id (trailing number of the URL). |
| `title` / `summary` | string | Rendered with `textContent` only, never `innerHTML`. |
| `url` | uri | Link to the Steam announcement. |
| `date` | date-time | Publication time from Steam. |
| `feed` | string | Steam feed name, e.g. `Community Announcements`. |
| `kind` | enum | news, event, update. Classified by the runner: event = dated in-game event; update = patch/maintenance; news = everything else. |

### History (`data/history/YYYY-MM.json`)

One file per month, one entry per published day:
`{date, status, sources[], codes: {map: code}}`. Written only when that
day's codes were published. Lets the frontend (and future statistics) show
what the code was on any past day.

## 4. Statuses

| Status | Meaning |
|---|---|
| `verified` | 2-of-3 door-code sources agree **and** the sources' own dates equal today's UTC date. (Builds/news: fetched cleanly and validated.) |
| `unverified` | Only one source supplied the data, or agreement could not be checked. Shown with a warning, never as verified. |
| `stale` | A source's own date is not today (UTC), or `last_success_at` is older than the feed's max age. The data is shown as old, with its age. |
| `conflict` | Sources disagree. The previous data is kept and the file is marked `conflict` — never publish a guessed code. |
| `paused` | All sources for this feed are disabled in `config/sources.yml` (e.g. builds while SenseOS permission is pending). The file keeps its previous content and ages into `stale` on the frontend. The runner exits 0 and logs it — a deliberate pause is not a failure. |

## 5. Voting rules (door codes)

1. Each enabled voter adapter returns its six codes plus the date the
   source itself claims for them (`source_date`).
2. A source votes only if its `source_date` equals today's UTC date.
   Otherwise its data is `stale` and it does not vote.
3. A code is published only on **2-of-3 agreement** (deltaforcetools,
   aimsector, dfloadout — see `config/sources.yml`).
4. **Monitors** (`voter: false`, e.g. deltaforce.codes since Phase 8)
   are fetched and logged but never vote: they can never publish,
   outvote, or trigger a conflict, and they never appear in a code's
   `sources` list.
5. On any disagreement: keep the previous data, mark the feed `conflict`,
   log the split (which source said what), exit non-zero.
6. On a single source only: publish with status `unverified`.
7. The official HQ Tool Station is the ground truth for manual
   verification, not a voter: its page is JS-rendered and plain
   `urllib` sees no codes there (verified in Phase 3 — the raw HTML
   is a ~6 KB shell with no 4-digit numbers at all).

## 6. Adapter interface

Every adapter implements the same three steps; the runner calls them in
order. The full contract with docstrings lives in
`scripts/adapters/__init__.py`.

```
fetch() -> bytes
    One polite HTTP GET: timeout from the registry, clear User-Agent,
    retries with backoff, delay between requests.

parse(raw) -> (items, metadata)
    Structure-based parsing only: walk the HTML tree (or JSON), never a
    blind regex on the raw page. metadata holds at least fetched_at (UTC)
    and source_date (the date the source itself claims for this data).

normalize(items) -> list
    Map raw items onto the v1 model (§3). Never invent a field; leave it
    null. Never decide a status — that is the core's job.
```

An adapter never writes a file, never decides a status, and never talks
to another adapter. The runner (Phase 3) calls fetch -> parse -> normalize
for each enabled source, then hands the normalized lists to the core.

## 7. Core pipeline (Phase 3)

```
for each feed:
    sources = enabled sources of this kind, by priority
    results = [adapter.fetch -> parse -> normalize for each source]
    voted   = vote(results)            # §5 for door codes; single-source otherwise
    checked = validate(voted)          # schema + minimum-count sanity checks
    if changed vs previous file: atomic write + history entry
    else: write nothing (no meaningless commits)
    on any failure: keep previous file, exit non-zero, log the cause
```

- **Atomic write:** write to a temp file in the same directory, then
  rename over the target. A crash mid-write never leaves a half file.
- **No-op on no-change:** the file is written only when content actually
  changed — `generated_at` and `last_success_at` update at that moment and
  stay untouched otherwise. So a run that finds nothing new writes nothing
  and commits nothing. `last_success_at` therefore means "last successful
  *update* of this file" (the last time a fetch changed it), not "last
  time a fetch ran" — the workflow log records every run. The frontend
  judges staleness from `last_success_at` plus the feed's max age.
- **Fail-safe:** on fetch, parse, validation, or sanity-check failure the
  previous file stays exactly as it was and the run exits non-zero. Never
  publish garbage.
- **Polite networking:** per-source timeout (20 s), 2 retries with
  backoff, 2 s delay between requests, clear User-Agent identifying the
  project. About 48 requests/day to the code mirrors, 1/day to each build
  source, 4/day to Steam.

### Outcome table (what the runner does per feed)

| Situation | Action | Exit |
|---|---|---|
| Verified/unverified publish, content changed | Atomic write (v1 + v0 mirror) + history entry (room codes) | 0 |
| Verified/unverified, content unchanged | Write nothing (byte-identical file) | 0 |
| Door codes: sources disagree | Keep old codes, rewrite status=`conflict` + `generated_at` only, log the split | 2 |
| All sources stale / failed / unreachable | Keep old codes, rewrite status=`stale` + `generated_at` only | 1 |
| No previous file and no source reachable | Nothing to write (no file is invented) | 1 |
| Validation or minimum-count check fails | Keep old file | 1 |
| All sources for the feed disabled (deliberate pause) | Keep old content, rewrite status=`paused` + `generated_at` only | 0 |
| Single fresh source only (door codes) | Publish as `unverified` | 0 |

`last_success_at` is updated only when content is published; on
conflict/stale/paused rewrites it keeps the previous value. The
frontend judges staleness from `last_success_at` plus the feed's max
age (see below).

### v0 mirrors (transition only — deleted in Phase 7)

The live v0 page reads feed files from the repo root in the v0 shape,
so until Phase 7 replaces the page the runner also writes a v0-shaped
mirror at the repo root from the same voted data (`scripts/core/compat.py`).
The mirror is a generated file, rewritten from the v1 data on every v1
write — never a second source of truth. Status mapping is 1:1
(verified → verified, unverified → unverified, stale → stale,
conflict → conflict, paused → paused). The v0 mirror keeps the live
page refreshing during the transition instead of going stale.

### Failure counter and Issues

Every run records its outcome in `data/failure-state.json`
(`scripts/core/failure.py`): `consecutive_failures`, `last_failure_at`,
`last_error`, `issue_number`. A success resets the counter to 0. At
**3 consecutive failures** `scripts/report_failure.py` (called by the
workflows, `if: always()`) opens a GitHub Issue titled
`[pipeline] <feed> failing` (label `pipeline-failure`) via the `gh`
CLI, or comments on the already-open one; when the feed recovers it
closes the Issue. The reporter never fails the workflow by itself
(no `gh` on a local run → it prints what it would have done, exit 0).
The failure-state file is committed by the workflows (`if: always()`),
so the counter survives across runs.

### Max ages (staleness, for the Phase 5 frontend)

| Feed | Max age | Meaning |
|---|---|---|
| room-codes | 36 h | Codes rotate daily; older than 36 h is stale. |
| weapons-feed | 168 h (7 d) | Builds change with seasons/patches. |
| news-feed | 48 h | News appears a few times a week. |

A feed whose `last_success_at` is older than its max age is shown as
stale even if its `status` field still says `verified` (e.g. the
runner has not run at all).

### Schedules (workflows)

| Feed | Schedule | Rationale |
|---|---|---|
| room codes | every 30 min | Rotation observed around midnight UTC; a 30-min cadence picks up a fresh code within 30 min of the rotation — the 23:30/00:00/00:30/01:00/01:30 UTC reset-window runs are included in it, not separate. |
| news | every 6 h | News appears a few times a week. |
| weapons | daily 03:00 UTC | Builds change with seasons/patches. |

The four data workflows share one `concurrency` group (`data-push`,
`cancel-in-progress: false`) so they serialize instead of racing on
push to main (bug 26, launch day — two pushes were rejected with
"[rejected] main -> main (fetch first)"). CI keeps its own per-ref
group. Minimal permissions (`contents: write` + `issues: write`),
checkout + setup-python 3.12 + run + `tests/validate.py --all` +
commit step with `if: always()` + reporter step with `if: always()`. **The live repo's room-codes
workflow is `.github/workflows/main.yml` (created by hand in the
Actions tab), not `update-room-codes.yml` — it must be deleted when
the new file is uploaded, or both will run and fight over
`room-codes.json`.**

## 8. Schema validation

`tests/validate.py` is a small validator written on the standard library
only. It supports a deliberate subset of JSON Schema — `type`, `required`,
`properties`, `additionalProperties`, `enum`, `pattern`, `format`
(`date-time` / `date` / `uri`), `minimum`, `maximum`, `minLength`,
`maxLength`, `minItems`, `maxItems`, `items`, `anyOf` — and the project
schemas stay inside that subset, so validation runs anywhere Python 3.12
runs, with no installs. CI runs it on every push (Phase 6). A schema change
that needs a keyword outside the subset is a design smell: simplify the
schema instead.

## 9. Migration v0 -> v1

`scripts/migrate_v0_to_v1.py` converts the live v0 feeds. Changes:

- `schema_version: 1` added; `updated_at` becomes `generated_at` +
  `last_success_at` (same value at migration time).
- Per-feed `sources` provenance array added.
- Room codes: per-code `sources` becomes a list of source ids;
  `valid_from` = the UTC date of the fetch; `valid_until` = null (reset
  hour unpublished); the wrong rotation note ("19:35 Tehran time") is
  replaced with the honest one.
- Builds: `mode` derived from the code's mode segment; `source` id added.
- News: stable `id` derived from the Steam URL (trailing number).
- History: `data/history/2026-12.json` seeded with the two days we can
  verify from the project record — Dec 9 (9669 set, checked live against
  official HQ) and Dec 10 (0713 set, checked live against official HQ +
  both mirrors).

Validation result (2026-12-10): all four v1 files pass
`python3 tests/validate.py --all`, and the validator was negative-tested
(bad code, missing field, unknown field, wrong enum — all correctly
rejected). The v0 files stay untouched in the repo history; the v1 files
are the new canonical feeds under `data/`.

## 10. How to add a new source

Worked example: dfloadout.gg was wired exactly this way in Phase 3
(terms checked first, adapter + fixture + parser test, registry entry,
dry-run, docs). Use the same steps for the next source (e.g.
deltaforce.codes, after its ~2-week probation — see docs/SOURCES.md).

1. **Check first.** Read its robots.txt and terms (see `docs/SOURCES.md`).
   If anything bans automated access, stop — ask permission or drop it.
2. **Write the adapter.** Create `scripts/adapters/dfloadout.py` with
   `fetch` / `parse` / `normalize` per §6. Save a real page as a fixture
   under `tests/fixtures/dfloadout/` and write a parser test against it
   (Phase 6 pattern).
3. **Register it.** Add one entry to `config/sources.yml` (`id`,
   `kind: door-codes`, `url`, `priority`, `enabled: true`, `voter: true`,
   `expected_counts`). No core change, no runner change.
4. **Run it.** `python3 scripts/run.py --feed room-codes --dry-run` first
   (Phase 3 runner), then for real. Check the vote: the new source must
   agree with the other two before anything publishes.
5. **Document it.** Add the source to `docs/SOURCES.md` (robots/terms,
   risk, fallback) and to the credits in `README.md` + the About page.

Time budget: under an hour for a source shaped like the ones we have.
If it takes longer, the adapter is doing core work — stop and simplify.

## 11. How to add a new game

A new game reuses the core, the runner, the workflows, and the frontend
shell, but needs its own data contract — game data is not interchangeable:

1. New schemas under `schemas/` (e.g. `game2-codes.schema.json`).
2. New adapters under `scripts/adapters/` + registry entries with a new
   `kind` (e.g. `game2-codes`).
3. New feed files under `data/` and new sections in `web/`.
4. New rows in `docs/SOURCES.md` (robots/terms per source — the legal
   check is per game, per source, never inherited).

Do not reuse the Delta Force schemas for another game by widening enums.
A new game gets new schemas; shared structure lives in the envelope
(`schema_version`, `generated_at`, `last_success_at`, `status`,
`sources`) only.

## 12. Decisions (Phase 2)

- **Canonical home is the public repo.** The skeleton lives in
  `abolppns/delta-force-room-codes` (staged here under `github-push/public/`).
  The private repo mirrors docs only. Reason: the rebuild IS the public
  repo; duplicating code in both copies would drift.
- **Validator is stdlib-only, subset of JSON Schema.** Reason: validation
  must run in CI and in the Actions runner with zero installs. Schemas
  stay inside the supported subset by design.
- **`valid_until: null` for door codes.** The reset hour is unpublished;
  inventing one would repeat the 19:35 mistake. The frontend shows
  "until the next daily update" instead of a fake time.
- **Display mode comes from the Gunsmith code, never the label.** This
  closes the AUG/M16A4 bug at the data layer, not just in the UI.
- **dfloadout stays disabled** until its terms are confirmed (Phase 2
  check found the codes but no terms page). Voting runs 2-of-2 until then.
  **Phase 3 update: terms confirmed 2026-12-10 (see docs/SOURCES.md §5);
  dfloadout is now enabled as the third voter and voting runs 2-of-3.**
- **SenseOS + DF Builds stay disabled** until their permission requests
  are sent/answered (Phase 1 decisions). The weapons feed keeps its
  previous content and ages into `stale` — the honest state.

## 13. Open issues (for Phase 4)

- The live repo's `room-codes.json` still carries the wrong rotation note
  ("19:35 Tehran") because the corrected script was never verified live
  in the repo — the v1 migration fixes the note, and the v0 mirror
  written by the v1 runner replaces the repo file when the pipeline
  ships (Phase 3/7).
- Weapons images are still SenseOS CDN hotlinks in the v1 file; Phase 4
  localizes them as webp.
- `last_success_at` means "last successful *update*" (§7), not "last fetch
  ran". The frontend judges staleness from `last_success_at` plus the
  max-age table in §7.

Resolved in Phase 3: plain `urllib` cannot see the HQ codes (JS shell
only — fixture + regression test); dfloadout terms confirmed and the
source enabled as third voter.

## 14. Phase 3 notes (2026-12-10)

What was built: `scripts/core/` (config, http, html/TreeParser, vote,
validate, write, failure, compat), `scripts/adapters/` (one per source:
deltaforcetools, aimsector, dfloadout, steam-news, senseos, dfbuilds),
`scripts/run.py` (CLI `--feed/--config/--data-dir/--root-dir/--fixtures/
--dry-run/--today`), `scripts/report_failure.py` (gh-CLI Issues),
`tests/test_pipeline.py` (51 tests, all passing), the three v1
workflows, and `tests/fixtures/` (10 saved pages/responses).

Bugs found while testing against the fixtures (all fixed, all with a
regression test in `tests/test_pipeline.py`):

- **Circular import** in `scripts/adapters/`: `__init__.py` defined
  `BaseAdapter` after importing the adapter modules, which import it
  back. Fixed by moving `BaseAdapter` to `scripts/adapters/base.py`.
- **SenseOS weapons parser dropped every weapon**: it read the slug
  from `data-dfx-open` on the `<li>`, but the slug lives on the inner
  `<button>`. Fixed; 70/70 weapons now parse.
- **SenseOS weapon images were always empty**: the parser read `<img>`
  inside `on_open`, but TreeParser routes void elements to `on_void`,
  never `on_open`. Fixed by moving the branch to `on_void`; the
  gotcha is documented in `scripts/core/html.py` and regression-tested.
- **DF Builds `_finish_card` typo**: `self.card` instead of
  `self._card` — crashed every gun-card close. Fixed.
- **DF Builds caliber note**: the parser split the meta text on "·",
  but the page has no such character — the class and caliber are
  separate spans (`gun-type-badge` / `gun-caliber`). The parser now
  reads the `gun-caliber` span directly.
- **Steam `count=20` shrank the feed**: the Phase 2 registry URL fetched
  20 items total, of which only 14 are official — the v0 feed kept 20
  official items from a `count=50` fetch. The registry URL was corrected
  to `count=50` and the fixture re-fetched (50 items, 38 official).
- **Registry source count**: the Phase 2 record said "7 sources"; the
  registry has 6 (deltaforcetools, aimsector, dfloadout, senseos,
  dfbuilds, steam-news). The test now asserts 6.
- **Unclosed file in `scripts/core/config.py`** (`open(...).read()`
  without a context manager) — surfaced as a ResourceWarning by the
  test suite run with `-W error::ResourceWarning`. Fixed.

Decisions (reversible, logged in `docs/PROGRESS.md`):

- dfloadout terms confirmed → enabled as third voter (see SOURCES.md §5).
- The runner writes v0 mirrors at the repo root until Phase 7 deletes
  them with the old page and old scripts.
- Room codes run every 30 min (the reset-window runs are included in
  that cadence, not separate) — see the schedule table in §7.
- The weapons workflow keeps running while both build sources are
  disabled: the runner exits 0 `paused` and the feed honestly shows
  the pause instead of going silent.
- `config/sources.yml` note for dfloadout records the full terms basis.

Acceptance check (2026-12-10): `python3 -m unittest
tests.test_pipeline` — **51 tests, all passing** (run with
`-W error::ResourceWarning`, no warnings). The runner was exercised
end-to-end with `--fixtures --today 2026-12-10` in temp dirs: verified
publish (3 voters agree), no-op on no-change (byte-identical file),
conflict (exit 2, previous codes kept), staleness (exit 1, previous
codes kept), total source failure (exit 1), dry-run (nothing written),
news publish (20 items), weapons paused (exit 0, content kept), and
builds via each build source offline (SenseOS 70/39, DF Builds 69/69).
Every runner output was validated against its schema with
`tests/validate.py --all`.

## 15. Phase 5 notes (2026-12-10)

### Frontend shape (decision: multi-page, no build step)
`/web` is 5 plain HTML pages (`index`, `builds`, `weapons`, `news`,
`about`) sharing `assets/js/app.js` (i18n, theme, data loading with
offline fallback, status chips, toast, copy) plus one small screen
module per page. No framework, no build chain — the whole site is
148 KB, and the only "build" is copying files (see Deploy below).
A single-page app was rejected: separate pages need no JS for
navigation and degrade gracefully.

### Data paths
Pages are deployed at the site root (see Deploy), but in local
development they live under `web/`. `app.js` computes `DATA_BASE`
from `location.pathname` (`../data/` under `/web/`, `data/` at the
root). The deploy staging copies `data/` next to the pages, so the
same-origin fetch works in both places. Never hard-code an absolute
`/data/` path — GitHub Pages serves the repo under a project path
(`abolppns.github.io/delta-force-room-codes/`).

### Rendering rules (enforced by tests)
- External text is rendered with `textContent` / `createElement`
  only. `tests/test_frontend.py` fails the build on any `innerHTML`
  in web JS, any inline `style=` in web HTML, any `onclick=`, and
  any `http(s)://` URL in web JS/HTML (the w3.org SVG namespace
  identifier is the only exception — it is not a fetch).
- Every page carries a strict CSP meta (`default-src 'self'` etc.).
  Inline styles are banned because they violate `style-src 'self'`
  (caught by the browser smoke test — 3 violations, all fixed by
  moving the styles into `app.css`).
- The feed's SenseOS CDN image URLs are never rendered as `<img>`
  (no hotlinking). Weapons use the class SVG placeholder.
- The displayed build mode always comes from the feed's `mode`
  field (derived from the Gunsmith code segment), never from a
  label. The `why` strings are verbatim source quotes and can
  disagree with the code-derived mode (e.g. G18's "in Operations"
  text on a Warfare code) — the badge is authoritative.

### PWA
`web/sw.js` (cache `dft-v1`): cache-first for the shell and assets,
stale-while-revalidate for `/data/` and `/feeds/`. `manifest.webmanifest`
(Persian-first, `dir: rtl`) + 3 PIL-generated PNG icons (own "D"
design, no game art). Offline fallback has two layers: the service
worker cache, then the app's own `localStorage` copy. The offline bar
shows when the data came from cache OR `navigator.onLine === false`
(the SW can serve data while the browser is offline, so the cache
flag alone is not enough).

### RSS
`scripts/generate_feeds.py` (stdlib only, atomic writes, no-op on
no-change) reads the v1 feeds and writes `feeds/news.xml` (20 items)
and `feeds/weapons.xml` (new weapons only; 0 items while none are
new — a valid empty channel). The news and weapons workflows run it
after `run.py` and commit the outputs. The room-codes workflow does
not (no RSS for codes).

### Deploy
`.github/workflows/deploy-pages.yml`: stages `web/` + `data/` +
`feeds/` into `_site/` and publishes with `actions/deploy-pages`.
Triggers on pushes to `web/**`, `data/**`, `feeds/**` (so a data
update redeploys the site within minutes) and on manual dispatch.
One-time setup (Spider, repo Settings → Pages → Source:
"GitHub Actions").

### Acceptance check (2026-12-10)
- Lighthouse 13.8.0, mobile profile, local server: **performance 92,
  accessibility 100, best-practices 100, SEO 100** (all ≥ 90).
  Lighthouse 13 has no standalone PWA category; installability is
  covered by the manifest + SW tests and the offline smoke check.
  (Chrome-launcher could not start Chrome in this VM; Lighthouse was
  run against a manually launched Chrome with `--headless=new
  --no-sandbox --disable-gpu` on port 9333.)
- `python3 -m unittest tests.test_frontend tests.test_design
  tests.test_pipeline`: **77 tests, OK** (51 pipeline + 14 design +
  12 frontend, including the 22-check real-browser smoke test:
  6 codes render in Persian RTL, copy toast, language/theme toggles,
  filters, search, 70 weapons, 20 news items, feed-health table,
  offline reload keeps the last saved codes, zero console errors).
- Screenshots reviewed: home mobile 390px, builds desktop 1280px.

## 16. Phase 7 notes (2026-12-10)

### Release shape
The repo root now carries the release documents: `README.md` (live
link, screenshots, sources, JSON examples, local run, layout),
`LICENSE.md` (MIT), `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
`SECURITY.md`, `CHANGELOG.md`, `README-setup-fa.md` (Persian release
guide), `docs/RELEASE.md` (checklist + announcement texts), and four
issue templates (wrong code, new weapon, bug, feature). The About
page carries the disclaimer, source credits, takedown info with the
GitHub Issues link, and the public feed-health Status table.

### What was deleted — and what was not
- Deleted from staging: the three v0 scraper scripts
  (`scripts/fetch_room_codes.py`, `fetch_news_feed.py`,
  `fetch_weapons_feed.py`). The v1 pipeline replaces them.
- NOT deleted (deviation from the prompt pack, logged in
  `docs/RELEASE.md`): the v0 mirror files at the repo root
  (`room-codes.json`, `news-feed.json`, `weapons-feed.json`) and the
  mirror-writing code (`scripts/core/compat.py`, the runner's mirror
  step). The live v0 artifact page reads the root `room-codes.json`;
  deleting the mirrors before the new site is deployed would break
  the live tool. They are deleted in a follow-up once the new site
  is live and the old page is retired.
- The live repo's `.github/workflows/main.yml` and the old weapons
  workflow must be deleted by Spider on upload (see RELEASE.md) —
  otherwise they run alongside the new workflows.

### Fresh-clone verification (2026-12-10)
The tree was copied to a temp dir and the README instructions run
from there: `scripts/run.py --feed all --fixtures tests/fixtures
--today 2026-12-10 --dry-run` exits 0 (verified publish, weapons
paused, news no-change); `python3 -m http.server` serves all 5
pages + `data/room-codes.json` + `feeds/news.xml` (all HTTP 200);
`scripts/generate_feeds.py` prints "no changes" on re-run; the full
suite (79 tests) passes from the temp copy. The real GitHub Actions
runs remain for Spider (step 4 of RELEASE.md).

## 17. Phase 8 notes (2026-12-10)

### The voter flag is now honoured (bug fix, docs/BUGS.md bug 22)
The registry has carried a `voter` field since Phase 2, but the
runner ignored it: every enabled door-codes source voted. Phase 8
wired it in `run_room_codes`: only `voter: true` results go to
`vote_door_codes`; `voter: false` results are monitors — fetched,
recorded in the feed's `sources` provenance, and logged by
`_log_monitors` (`agrees (6/6)` / `DISAGREES on …` / `stale` /
`failed` / `incomplete`), but they can never publish, outvote, or
trigger a conflict, and they never appear in a code's `sources`
list. The first monitor is deltaforce.codes (see docs/SOURCES.md
and docs/MAINTENANCE.md §3, the worked example of adding a source).

### Health monitoring
`scripts/check_health.py` + `.github/workflows/health-check.yml`
(every 6 h): checks every feed's status and the age of
`last_success_at` against the max ages (room-codes 36 h, news-feed
48 h, weapons-feed 168 h). Unhealthy feeds record a failure in
`data/failure-state.json`, so the existing 3-strike Issue path
(`scripts/report_failure.py`, which now also accepts `--feed all`)
fires. Optional `HEALTH_WEBHOOK_URL` repo secret for a
Discord/Telegram alert; the Issue is the primary alert.

### History index
`scripts/core/write.py::update_history` now also writes
`data/history/index.json` (`{"schema_version": 1, "months": [...]}`,
schema `schemas/history-index.schema.json`) so the frontend can
fetch month files without listing a directory. The history page
(`web/history.html` + `web/assets/js/history.js`) reads the index,
then each month file, newest first. The SW cache bumped to `dft-v2`
(the shell changed). The site now has 6 pages.

### Maintenance
`docs/MAINTENANCE.md` is the runbook: monitoring, schema evolution
policy, add-a-source / add-a-game processes, the optional-features
process (history page is the worked example), feedback triage, the
prioritised backlog, and the dependency/workflow upkeep schedule.

## 18. Features1 port notes (2026-12-10 — Phase 8 → Phase 2 loop)

Spider checked the live site and asked why the old single-file page's
features were missing; he chose to add all of them, in order: (1) map,
(2) keycards, (3) market prices + boss. The site now has 9 pages; the
SW cache bumped to `dft-v3`.

### New pages and data files
- `web/map.html` + `web/assets/js/map.js` + `web/assets/css/map.css`
  + vendored Leaflet 1.9.4 (`web/assets/leaflet/`, BSD-2-Clause).
  The 581 markers, floor switcher, search + fly-to, category
  toggles, route drawing, and valuable-only filter are ported from
  the standalone viewer; the map is built only after
  `DFT.fetchFeed("map-tiles")` resolves (error state + retry on
  failure).
- `data/map-tiles.json` (`schemas/map-tiles.schema.json`) — the tile
  template, icon sprite, and 6 floor overlays, all URLs locked to
  `^https://cdn\.th\.gl/` by schema pattern. This is the one
  documented hotlink in the project (the tile set is too large to
  vendor); the map page needs a connection and says so on the page.
  Its CSP is the one exception to the strict rule:
  `img-src 'self' data: https://cdn.th.gl`. See bug 30.
- `web/keycards.html` + `web/assets/js/keycards.js` +
  `data/keycards.json` (`schemas/keycards.schema.json`, exactly 19
  items) + 19 local th.gl-derived images
  (`web/assets/img/keycards/kc-*.webp`, 77.5 KB). Prices are guide
  prices, not live; the feed is static reference data, never
  re-fetched or voted on. Rarity filter + en/fa search.
- `web/market.html` + `web/assets/js/market.js` — no data file and
  no fetch: three tracker links (dfloadout / deltaforcetools /
  arenyze) with methodology notes, a dated Heart of Africa spread
  example, and the Saeed boss section. The tracker URLs live in the
  HTML, not in JS, because `test_no_external_urls` forbids scheme
  URLs in JS files. The words "timer", "countdown", and "10 min"
  must stay out of these two files and the `market.*` i18n strings
  (a test greps for them — no respawn timer is ever shown).

### i18n
`web/i18n/en.json` + `fa.json` grew from 139 keys (Phase 4) to 292:
`nav.map`/`nav.keycards`/`nav.market`, `keycards.*` (18),
`market.*` (38), `map.*` (81: 22 static + 5 floors + 8 groups +
46 names). Map marker/item names are the viewer's own EN/FA
strings, copied verbatim (e.g. "Bird Nest" / "آشیانه پرنده",
"Safe" / "گاوصندوق"); search matches the active-language name +
the normalized type id, so cross-language search is reduced
(English queries mostly still work in the Persian UI; Persian
queries in the English UI do not match). The nav on all 9 pages is
one canonical 9-link block (codes, builds, weapons, news, history,
map, keycards, market, about), each page marking itself with
`aria-current="page"`.

## 19. Phase 9 Part 1 — hub structure, drawer nav (2026-12-10)

Part 1 of the Phase 9 expansion (plan v2, hub structure). The site
now has 15 pages; the SW cache bumped to `dft-v4`.

### Pages
- `web/index.html` — game wiki home (static; `web/assets/js/wiki.js`
  is a minimal screen module). `wiki.*` i18n keys, checked
  2026-12-10 (see `docs/SOURCES.md` §7).
- `web/codes.html` — today's door codes (the old `index.html`
  content; `web/assets/js/home.js` renamed to `codes.js`). The codes
  stay one tap from home: the wiki has a prominent codes card.
- `web/operations.html` — Operations mode hub (static; `ops.js`):
  mode overview, the 6 map cards, and the shared explainers written
  ONCE here (`#door-codes`, `#keycards-explainer`) plus the global
  Master Keycard. Map hubs link to these sections, never copy them.
- `web/ops-<slug>.html` × 6 — one template: map overview + key
  areas + loot note, today's code for that map (via
  `DFT.fetchFeed("room-codes")`, filtered by map, same status/copy
  UI as the codes page), the interactive map (generic engine markup,
  `data-map="<slug>"`), the map's keycards (via
  `DFT.fetchFeed("keycards")`, filtered by map), and the boss section.
  All six share `web/assets/js/hub.js`. Zero Dam's hub reuses the
  existing map + keycards; the boss detail moved there from
  `market.html` (its `market.boss_*` i18n keys are reused on the hub).
- `web/map.html` + `web/keycards.html` — redirects to
  `ops-zero-dam.html` (meta refresh + plain fallback link, strict
  CSP, no inline scripts). Removed from `PAGES` in the tests; a
  dedicated redirect test asserts the refresh target + fallback link.
- `web/market.html` — prices + tracker links only; boss moved out,
  replaced by a link to the Operations hub.

### Drawer nav
The flat 9-link bar is replaced by a hierarchical drawer on ALL
pages (`#nav-toggle` hamburger in the header, `#drawer` +
`#drawer-backdrop`): Home, Today's codes, Operations (hub + 6 map
links), Warfare (one disabled "coming soon" entry — no Warfare maps
are invented), Builds, Weapons, News, History, Market & boss, About.
CSS in `app.css` (`.drawer`, `.nav-link`, `.nav-sub`,
`.nav-disabled`); JS in `app.js` `initShell` (shared — no per-page
nav JS): Esc closes, focus returns to the button, focus moves to the
first drawer link on open, backdrop click closes, clicking a link
closes. RTL: the drawer slides from the inline-start side — LTR
`translateX(-100%)`, RTL `translateX(100%)`, both open at 0 (same
pattern as the v2.0 drawer bug). The visibility flip is instant on
open (so `focus()` works) and delayed 150ms on close (so the
slide-out is visible before the drawer leaves the tab order) — bug 31.
`aria-current="page"` stays on the current page's link; the drawer
is `visibility: hidden` while closed, so its links are unreachable
by keyboard until opened.

### Data
- `data/keycards.json` — 99 cards (Zero Dam 19, Layali Grove 22,
  Space City 15, Tide Prison 15, Brakkesh 19, AZ3 9). Schema allows
  `null` rarity (Ghroth Judgment Card) and `null` guide_price (AZ3
  Master Keycard); `map` enum covers all six slugs.
- `data/map-tiles.json` + `schemas/map-tiles.schema.json` DELETED —
  stale Zero Dam-only tile config, unread since the generic engine.
- `data/maps/<slug>.json` (6 files, 1,327 markers) unchanged; the
  engine (`map-engine.js`) fetches them at runtime, never precached.
- i18n grew from 292 keys to 436: `wiki.*`, `ops.*`, `hub.*`,
  `nav.operations` / `nav.warfare` / `nav.coming_soon` / `nav.menu`,
  `keycards.price_not_listed`, `keycards.rarities.none`,
  `market.boss_link_*`, `common.redirect_*`. Identical key sets in
  en/fa (enforced by `TestI18n` + `TestNewPagesI18n`).

## 18. th.gl additions (2026-12-10)

Nine new static feeds, same envelope as §3 (`schema_version`,
`generated_at`, `last_success_at`, `status`, `sources`):
`data/operators.json` (18), `data/weapon-stats.json` (70, 69 with
stats), `data/ammo-chart.json` (124 rounds), `data/fishing.json`
(27), `data/blacksite.json` (11 facilities), `data/collectibles.json`
(816), `data/crafting.json` (232), `data/gear.json` (115),
`data/consumables.json` (38) — each with a versioned schema under
`schemas/` and registered in `tests/validate.py` SCHEMA_FOR (21
feeds validate). Eight new pages (`web/operators.html`,
`web/ammo-chart.html`, `web/fishing.html`, `web/blacksite.html`,
`web/collectibles.html`, `web/crafting.html`, `web/gear.html`,
`web/consumables.html`) + 8 JS modules, sharing the site shell
(status bar, banner slot, offline bar, drawer, toast). Drawer nav
gains a "Database" group on all 25 pages; `aria-current="page"` is
now set per page (each page marks its own link), so drawer blocks
differ by exactly that attribute — the verbatim-drawer tests
normalize it before comparing. i18n 458 → 686 keys, identical sets.
SW cache `dft-v6`; the precache list adds the 8 pages + 8 JS + the
Emergency Access Card image (data files are not precached —
stale-while-revalidate, as with the other feeds).
`data/keycards.json` 99 → 100 (Emergency Access Card, `map`/`uses`
null, schema allows null). Space City hub lists two bosses;
Brakkesh keeps Blue Eagle with a disagreement note (see
SOURCES.md §8). Tests: 204 total (112 baseline + 92 new: 11
operators + 16 weapons + 20 fishing/blacksite + 16 collectibles +
29 crafting/gear); browser smoke extended to the 8 new pages
(counts + 390px overflow + collectibles pager + operators class
filter + drawer Database links; one real layout bug found and
fixed — the 10-column ammo table overflowed 390px, now scrolls
inside its container) and render_states gained an operators empty
state. Full record: `docs/SOURCES.md` §8, `docs/CHANGELOG.md`.

## 19. Fixes2 — operator abilities + own Database icons (2026-12-10)

Spider phone-checked the pushed th.gl additions site: the Database
section had no images anywhere, and the operators page was too thin
(only name/age/height/nationality). Two fixes in staging, no push
yet. (1) Operator abilities: `data/operators.json` schema v2 adds an
`abilities` array per operator (name, kind, description, cooldown_s
/ duration_s / charges, all number-or-null) — 40 abilities across 11
operators; th.gl publishes no ability data at all (re-checked
2026-12-10), so the data comes from the Delta Force Fandom wiki
(operator pages + Tactical Gear / Gadgets / Traits index tables),
with D-Wolf's four abilities cross-checked against Spider's in-game
screenshots (match exactly). Only 2 numbers are published anywhere
(Stinger Smokescreen cooldown 45 s, Nox Silent Assault base duration
25 s); every other cooldown/duration/charge is null and renders as
«اعلام نشده». 7 operators have no published abilities in the checked
sources and honestly say so. i18n 686 → 697 keys. (2) Own icons:
`web/assets/icons/icons.svg` 38 → 72 symbols (same 24×24, 1.8px
stroke style) — one per collectibles category (11), one fish per
rarity tier (6), one per gear slot (4), one per consumables type (2),
one shared bullet for ammo, one per Black Site facility group (9 for
11), one craft fallback — wired into the 7 Database renderers
(fishing, collectibles, gear, consumables, ammo-chart, blacksite,
crafting); operators page already had class icons. No game art copied
or hotlinked; real photos still need the th.gl permission drafted in
SOURCES.md appendix F. Tests: 8 new abilities tests + 13 new icons
tests. SW cache bump to `dft-v7` happens with the music toggle
(Fixes2 item 3), which also touches the same sprite and shell files.
Full record: `docs/SOURCES.md` §8, `docs/CHANGELOG.md`.

Music player (Fixes 2 item 3, Phase 9 Part 4; Fixes 6 playlist):
the header music toggle is wired in the shared core
(`web/assets/js/app.js`, `initMusic()` / `setMusic()`). Choice is
stored in localStorage under `dft-music` (`"on"`/`"off"`, default
off when absent). The fixed player bar is built with
`createElement`/`textContent` only and appears only while music is
enabled; it holds one shared `<audio>` element (no controls,
`preload="none"`, volume 0.7) playing two local MP3s supplied by
Spider — `web/assets/audio/theme.mp3` (2:51) then
`web/assets/audio/theme-2.mp3` (4:52) — advancing on the audio
`ended` event and looping back to the first track. On load the
player attempts to play the first track, but browsers block audible
autoplay without a user gesture, so the attempt is best-effort and
its rejection is caught silently; the toggle is the reliable start
and shows the real state (on only while audio is actually playing).
No third-party player remains: the CSP `frame-src` allowance was
removed from all 25 pages with Fixes 6, and `test_no_external_urls`
allows zero external URLs in JS. The service worker (`web/sw.js`)
runtime-caches both tracks on first fetch (explicit `isAudioRequest`
branch; neither track is precached), so the playlist also works
offline after one play. i18n keys live under `music.*`
(`toggle_label`, `player_title`, `note`, `close`, `offline_note`,
`on`, `off`); the toggle button uses
`data-i18n-aria="music.toggle_label"` and `aria-pressed` state.
Tests in `tests/test_fixes2_music.py` (rewritten for Fixes 6);
browser smoke covers the toggle (off by default, enabling starts
the first track, track advance and loop-back, close turns it off,
offline shows the note with no playback). SW cache `dft-v8`. Full
record: `docs/SOURCES.md` §9, `docs/CHANGELOG.md`.

## 20. Fixes 7 — codes on home, global search, bottom nav, copy-all codes (2026-12-11)

Spider asked what UI/UX work to do; the top batch was approved and
built in staging (live HEAD `8bcc2cce`, Fixes 6 — so this zip is a
Fixes 7-only diff).

Home codes (single source of truth). The wiki home's codes card was
only a link to the codes page; it now renders the same six codes from
the same feed, with the same status line, banners and countdown. The
render logic lives once in `web/assets/js/codes-shared.js` —
`DFT.renderDoorCodes(cfg)` takes the element ids (any may be null)
and returns `{copyAllText}`; `codes.js` and `wiki.js` are thin
wrappers that pass their own ids and re-render on language change
(`DFT.onLanguageChange` re-runs the render; the copy-all button is
wired via `onclick`, not `addEventListener`, so re-rendering never
double-wires it). The status line uses only real fields from
`data/room-codes.json`: top-level `status` + `last_success_at`
(falling back to `generated_at`), and per-code `status` /
`valid_from` / `fetched_at` — nothing is invented. Copy-all builds
one formatted message (page title, then one "Map name: CODE" line
per map, in the current language, Latin digits) and copies it via
`DFT.copyText` (clipboard API with a textarea fallback), with a
toast confirmation (`home.all_copied`).

Global search. `scripts/generate_search_index.py` (stdlib only)
builds `data/search-index.json` from the static reference data:
`schemas/search-index.schema.json` pins the shape (`n: {en, fa}`,
`t: type`, `u: target page`, optional `a: aliases` — only operators
carry aliases, their real names). 1,565 entries (incl. 14 Warfare maps), 166 KB compact:
keycard 100, operator 18, weapon 70, ammo 124, fish 27, blacksite
11, collectible 816, crafting 232, gear 115, consumable 38.
`generated_at` is the newest source `generated_at`; re-running the
generator is idempotent ("no changes"). Map markers are NOT in the
index: a marker carries no human-readable name, only an icon id
(e.g. `c_ammo_crate`), so it cannot be searched by name — rooms are
found through their keycard. `web/search.html` + `web/assets/js/search.js`
fetch the index (cached by the SW), match by substring on both name
fields plus aliases (Arabic Yeh/Kaf folded to Persian, tatweel
dropped, lower-cased), group results by type (20 per group, with a
"more in group" line), and link plain pages (no anchors — target
pages do not support them). A search box on the home page submits a
GET form to `search.html?q=...`; the drawer gains a Search entry on
all 26 pages. Validation: the index is in `tests/validate.py`
`SCHEMA_FOR` (22 files OK with `--all`).

Bottom navigation. Built by the shared core (`web/assets/js/app.js`,
`initShell`) so every page gets it from one place: Home, Codes,
Map, Operators, Search — 60px tall plus `env(safe-area-inset-bottom)`,
`aria-current="page"` on the active item (the Map item is current on
every `ops-*.html` hub, `operations.html` and the old `map.html`
redirect). The labels use `data-i18n` so the language toggle
re-translates them. Hidden at >= 720px, where the drawer stays the
navigation. Coexistence with the music player bar (Fixes 6) is by
stacking, mobile only (`@media (max-width: 719px)`): the nav stays
at `bottom: 0` (z-index 40, below the drawer's 60 and the music
bar's 50); when music is on the bar sits at
`bottom: calc(60px + safe-area)`; body bottom padding grows to
`calc(60px + safe-area)` without music and `calc(170px + safe-area)`
with it (60px nav + the 110px the music bar already reserves); the
toast lifts to 84px / 194px above the bottom. Desktop rules are
untouched: the music bar stays at `bottom: 0`, the toast at 24px.

Service worker. `web/sw.js` precaches the new files
(`./search.html`, `./assets/js/search.js`,
`./assets/js/codes-shared.js`, `../data/search-index.json`) and the
cache stays `dft-v8`: the sw.js byte change triggers a
service-worker update whose install re-runs `addAll` into the
existing cache, so the new entries land there without a bump.
The index entry uses `../data/...`, not `./data/...`: the index is
data, not web/, and the SW sits at /web/sw.js in the test server
but at /sw.js on live (deploy-pages.yml copies data/ to the site
root) — a `./data/...` entry resolves to /web/data/... in the test
server, 404s, and fails the whole addAll, so the SW never installs
and the offline reload shows no codes (found by the smoke test).
`test_service_worker_precache_exists` resolves `data/` entries
against the repo root, since the index is data, not web/.

i18n 704 → 714 keys (11 new: `nav.search`, `home.copy_all`,
`home.all_copied`, `search.{title, subtitle, placeholder, button,
hint, no_results, results_count, more_in_group}`; orphaned
`wiki.codes_body` removed from both files). Tests:
`tests/test_fixes7_ui.py` (16 tests: index counts/shape/targets,
generator idempotency, home codes section, shared renderer,
copy-all, search page + JS, drawer link on all 26 pages, bottom
nav build + CSS stacking, i18n keys + Persian-first rule, SW
precache) plus the browser smoke updates (home 6 code cards +
status line + copy-all toast, search page incl. Persian query and
no-results, home search-box submit, drawer Search link, bottom nav
visible at 390px with 5 links and `aria-current` moving, no overlap
with the music bar when music is on, hidden at 1280px). Full record:
`docs/SOURCES.md` §9, `docs/CHANGELOG.md`.

## 21. Fixes 8 — per-page titles, Persian numbers, skip-link, home accordions, wrong-code link (2026-12-11)

Claude's UI/UX review of the staging source (Fixes 7 included) found
the base solid — no horizontal overflow, no JS errors, no raw i18n
keys — and ranked the fixes. Spider approved building Fixes 8 after
Fixes 7, then Fixes 9. This batch is Claude's "Fixes 8 (low-risk,
quick wins)".

Per-page titles. Every page had the same `<title>` ("Delta Force
Tracker") and `app.js` only ever set `document.title =
t("app.name")`. Now every page has a `title.<page>` key in both
languages (26 keys; values reuse the site's own labels — `nav.*` for
the section pages, `maps.*` for the map hubs), `app.js` keeps a
`PAGE_TITLES` map keyed by file name and sets the tab title to
"<page> — <app name>" (`pageTitle()`), and every page carries a
static page-specific `<title>` plus `og:title` / `og:description` /
`og:type` / `twitter:card`. The static head metadata stays English
(as the existing per-page meta descriptions are, and the
`og:description` reuses them verbatim); the live tab title follows
the UI language via `app.js`. `og:image` is deliberately NOT added:
Spider has not decided the image, and it must be the project's own
art, never game art.

Persian numbers and times. The countdown built "(~21h 32m)" with
Latin letters and digits inside Persian text, and "last checked: 1
day ago" rendered a Latin digit while the rest of the page used
Persian digits. One shared helper, `DFT.fmtNum`, now formats every
number `relativeTime()` and the countdown render: pure numbers go
through `Intl.NumberFormat` (`fa-IR` / `en-US`), mixed strings get
their digits swapped, so a Latin fragment never leaks into a Persian
sentence. `faNum` is now the same formatter (the Database pages
still call it). The countdown uses a new `home.countdown_time` key
with the units in the string ("{h} ساعت و {m} دقیقه"), no hardcoded
h/m. Codes stay Latin — they are rendered directly, never through
the formatter.

`<bdi>` for dot-leading names. English names that start with a
neutral character (".300 BLK FMJ", ".357 Revolver") had their leading
dot jump to the line start in RTL. The name elements that render them
now wrap the name in `<bdi>`: crafting recipe headings and material
lines ("2× .300 BLK FMJ"), ammo-chart round headers and caliber group
headers, weapons card titles, search result links. Data is untouched:
the names really do start with a dot.

Skip link. No page had one and `<main>` had no id. Every page now
starts `<body>` with `<a class="skip-link" href="#main">` (label from
`nav.skip_link`) and `<main id="main">`; the link is visually hidden
until focused (theme tokens, `top: -48px` → `top: 8px` on focus).
The three `test_drawer_copied_verbatim` tests were updated to slice
to `"\n<main id=\"main\">"` — the drawer comparison itself is
unchanged.

Home layout. The codes card and the search card touched with no gap:
`#home-codes + .card` now has `margin-top: var(--space-4)`, scoped —
cards inside `.cards` grids already have their gap. The five long
wiki sections (platforms, download size, PC requirements, mobile,
modes) are now closed `<details>` accordions whose `<summary>` is the
section title; season, what-is and free-to-play stay plain sections.
(One build bug, caught before delivery: the conversion script first
inserted each `</details>` before the next `<summary>`, which nested
the accordions inside each other — the summaries ended up outside
their own `<details>`. Repaired by moving each `</details>` before
the next `<details>` opening, and verified that every `<summary>` is
the first child of its `<details>`.)

"Wrong code?" link. Next to each door code (codes page and home
codes section) a link opens the repo's
`.github/ISSUE_TEMPLATE/wrong-code.yml` form with the map, the shown
code, the valid-from date and the title prefilled from the real feed
values. `test_no_external_urls` allows exactly that one navigation
URL, and only in `codes-shared.js` — the rule still bans every other
external URL in JS (a navigation link loads nothing; the About page
already links the same tracker as static HTML).

i18n 714 → 743 keys (29 new: `title.*` × 26, `home.countdown_time`,
`home.wrong_code`, `nav.skip_link`). `test_frontend.py` collects i18n
refs with a prefix regex — `title` was added to it, so the new keys
are covered by the central parity test. SW cache stays `dft-v8`
(`sw.js` untouched — no new precache entries). Tests:
`tests/test_fixes8_ui.py` (18 tests: titles + og tags, fmtNum +
countdown, skip link, home spacing + accordions, wrong-code link,
`<bdi>`, i18n parity) plus the browser smoke updates (tab titles in
both languages, og tags, skip link, 5 closed accordions with the
first opening on click, card gap, Persian digits in the countdown
and last-checked lines, prefilled wrong-code links, `<bdi>` on the
crafting / ammo-chart / weapons pages). Full record:
`docs/SOURCES.md` §9, `docs/CHANGELOG.md`.

## 22. Fixes 9 — pagination, compact cards, sticky filter, back-to-top (2026-12-11)

Claude's UI/UX review (P1, long pages) measured the list pages at
390px: crafting ~108,000px (232 recipes), gear ~59,600px, weapons
~37,800px, fishing ~33,500px, Black Site ~26,400px, operators
~25,300px, builds ~16,500px, news ~10,900px — only collectibles
paginated (50/page, still ~20,200px tall). Spider approved building
Fixes 9 after Fixes 8. Acceptance: no list page taller than
~8,000px on first load.

Pagination. The collectibles `PAGE_SIZE` + "show more" pattern is
now a shared helper in `app.js`: `DFT.LIST_PAGE_SIZE = 20` and
`DFT.renderShowMore(pagerEl, total, shown, onMore)`, which renders
a button labelled `common.show_more` ("Show {n} more" — the
remaining count of the next batch, so the label never promises more
than the next batch holds) and clears the slot when everything is
shown. Crafting, gear, weapons, fishing, Black Site, builds, news
and operators render `.slice(0, shownCount)` and advance by one
batch per click; every filter-chip and search handler resets
`shownCount` to the first batch. Collectibles keeps its own
prev/next pager.

Compact cards. Every card is two-state: compact (name + small
image + 2–3 key fields) with the rest inside a native
`<details class="card-details">` built by `DFT.cardDetails()`
(`<summary>` reads `common.details`), closed by default. Crafting
shows the row only, materials / raw materials / stations in the
details; gear the row + weight·price line; weapons the row +
view-build link, stats in the details; fishing the row, tiers /
distribution / bait / rods / tags / ecology in the details;
Black Site the row + max level·Tekniq total, level blocks in the
details; builds the top row + meta + code + copy button, parts /
why / source in the details; news badge + title + date, summary +
read-more in the details; operators the headshot row + facts line,
landscape render + description + abilities in the details;
collectibles the row, stats table + sources in the details. One
new icon, `icon-arrow-up`, joins the sprite (73 → 74 symbols).

Two measurements changed the plan. First, a collectibles card
measured 160px tall: the info `<p class="muted">` carried the
browser-default 1em top/bottom margins, so the row was 82px tall —
taller than the 64px thumb. `.weapon-row .weapon-info p { margin: 0; }`
tightens every compact card row to the thumb height (card ~140px).
Second, even after that trim, 50 collectibles cards measured
9,591px at 390px, over the budget — so collectibles' `PAGE_SIZE`
went 50 → 40 (≈7,100px first load). Both changes are pinned by
tests with the reason in the comment, not silently.

Sticky filter. The search + chip toolbars of every list page are
wrapped in `<div class="list-tools">`, `position: sticky; top: 60px`
(the header is 61px — the 1px overlap hides the seam), with the
"N results" count line directly under it. Crafting already had a
count ("232 recipes"); weapons, builds, news and operators gained
a `#count` element and a `*.count` key, and the pattern is
generalized: every list page shows its total. `test_frontend.py`
collects i18n refs with a prefix regex — `builds|news` was added
to it, so the new count keys are covered by the central parity test.

Back-to-top. `app.js` `initShell` builds a fixed button (icon
`icon-arrow-up`, label `common.back_to_top`, 48×48px circle) that
appears when `window.scrollY > 800` and scrolls to the top
(`behavior: "smooth"`, `"auto"` under reduced motion). On phones it
sits above the bottom nav (and above the music bar when it is on);
on desktop with music it sits at `bottom: 126px`. The button is
exposed on `DFT` with the other two helpers.

i18n 743 → 750 keys (7 new: `common.show_more`, `common.details`,
`common.back_to_top`, `weapons.count`, `builds.count`, `news.count`,
`operators.count`). SW cache stays `dft-v8` (`sw.js` untouched).
Tests: `tests/test_fixes9_ui.py` (19 tests: shared helper,
pagination per module, collectibles pager kept, compact details per
module, operators render in details, sticky filter + count lines,
back-to-top, i18n parity, row-margin trim) plus the browser smoke
updates (first-load card counts + heights ≤ 8,000px on all 9 list
pages, show-more growth 20 → 40, filter reset, details open/close,
sticky bar position while scrolling, back-to-top appear/click/hide,
operators portraits opened from the details). First-load heights
measured at 390px: crafting 3,944, gear 4,855, weapons 4,932,
fishing 4,927, Black Site 3,207, builds 6,687, news 4,615,
operators 5,423, collectibles 7,172. Full record: `docs/SOURCES.md`
§9, `docs/CHANGELOG.md`.

## 23. Photo batch — operator renders, map banners, boss photos, og-image (2026-12-11)

Spider approved all three uses of his photos once the set was
complete. Sources and permission are recorded in `docs/SOURCES.md`
§10 (SenseOS image use permitted by email as reported by Spider
2026-12-11, weapon data refused and untouched; the rest is cropped
from photos Spider supplied). Every image is local, WebP (og-image
PNG), at most 800px wide and 120 KB; total added weight
1,143,169 bytes, of which the og-image is 366 KB (fetched by
crawlers only, never by visitors).

Operator renders. The 9 operators who had only a headshot (Gizmo,
Martelo, Morse, N-Two, Raptor, Toxik, Vlinder, Tempest, Rover) gain
a landscape render at `web/assets/img/operators/<slug>.webp`
(772x518, 2x the 386x259 display size), so all 18 operators carry
`images: [headshot, render]` and the Fixes 9 compact card shows the
render inside the expanded details for everyone. The 9 new renders
join the service-worker precache (parity with the existing 27);
cache stays `dft-v8`.

Map banners. Each Operations hub opens with
`<figure class="map-banner">`: a 960x540 banner
(`web/assets/img/maps/<slug>-banner.webp`, SenseOS map art for Zero
Dam / Layali Grove / Space City / Brakkesh, wallpaper crops for
Tide Prison / AZ3), `height: clamp(120px, 30vw, 200px)` with
`object-fit: cover` so the interactive map is not pushed further
down on phones, and the page `<h1>` overlaid on a bottom gradient
inside `<figcaption>` (the overview paragraph stays in
`.page-head` below). Banners are lazy-loaded and runtime-cached,
not precached.

Boss photos. Each hub's boss section carries
`<figure class="boss-photo">` (`web/assets/img/bosses/<slug>.webp`,
at most 800px wide, `aspect-ratio: 8 / 5` cover, max-width 520px):
Saeed above the Zero Dam info cards, Reis / Warden / Blue Eagle
inside their boss cards, Desmoulins and Hudson inside their two
Space City cards. AZ3/H1000 has no confirmed photo and stays
without one — the AZ3 banner officer is never labelled H1000.
Every crop was viewed before shipping: no caption text, logo or UI
remains in frame.

Alt text is i18n: a new `data-i18n-alt` handler in `app.js`
`applyStrings` (mirroring `data-i18n-placeholder`) sets `alt` from
`hub.banner_alt_*` / `hub.boss_photo_alt_*` keys (12 new keys,
750 → 762, parity kept; static English alt in the HTML as the
pre-JS fallback).

og-image. `web/assets/img/og-image.png` (1200x630) composites the
Warden wallpaper darkened under a navy gradient with the site
title, Persian tagline and chips (PIL, Vazirmatn, 256-colour
quantized). All 26 pages gain `og:image` + `twitter:image`
(absolute `https://abolppns.github.io/delta-force-room-codes/...`
URL) and `twitter:card` upgrades `summary` →
`summary_large_image`, closing the one Fixes 8 item left open for
Spider's decision.
