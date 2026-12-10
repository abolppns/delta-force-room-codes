# Delta Force Tracker — Maintenance guide

How to keep this project alive after launch: monitoring, schema
changes, adding sources and games, optional features, feedback triage,
and upkeep. Written in Phase 8 (2026-12-10).

The governing rules never change: no cheats or game-file access, only
public pages/APIs; no backend, no paid services, no secrets; fail-safe
(keep previous data, exit non-zero, never publish garbage); respect
sources (clear User-Agent, low rate, robots/ToS checked, credits in
the UI and README).

---

## 1. Monitoring — how we know something broke

Two layers, both writing to the same failure counter in
`data/failure-state.json` (one entry per feed: consecutive failures,
last error, open Issue number).

### Layer 1 — the data workflows notice their own failures

Every data workflow (`update-room-codes.yml`, `update-news-feed.yml`,
`update-weapons-feed.yml`) runs the runner, then — always, success or
failure — commits `data/failure-state.json` and calls
`scripts/report_failure.py --feed <name>`. A failed run increments
the feed's counter; a successful run resets it to 0. After **3
consecutive failures** the reporter opens a GitHub Issue titled
`[pipeline] <feed> failing` (label `pipeline-failure`) or comments on
the open one. When the feed recovers, the reporter closes the Issue
with a "recovered" comment.

### Layer 2 — the health check notices what the workflows cannot

`.github/workflows/health-check.yml` runs **every 6 hours** and on
manual dispatch. It runs `scripts/check_health.py`, which reads every
feed file and checks two things:

| Feed | Max age of `last_success_at` | Also unhealthy when |
| --- | --- | --- |
| room-codes | 36 h | status `conflict`, file missing/unreadable, no `last_success_at` |
| news-feed | 48 h | same |
| weapons-feed | 168 h (7 days — daily refresh, may be paused) | same |

This catches the failure mode Layer 1 cannot see: the workflow did
not run at all (schedule missed, Actions disabled, commit step
broken), or a feed aged silently without a failing run. An unhealthy
feed records a failure in the same counter, so the same 3-strike
Issue path fires. A healthy feed records a success (counter reset).

**Optional webhook:** if the `HEALTH_WEBHOOK_URL` repo secret is set
(a Discord or Telegram webhook URL), the health check also POSTs a
short alert there. With no secret configured the step is skipped
silently. The Issue is the primary alert; the webhook is best-effort
(a failed POST only logs a warning and never fails the check). No
secret ever lives in this repo — configure it in the repo's
Settings → Secrets → Actions, and only if you want it.

### When an Issue opens — what to do

1. Read the Issue: it names the feed, the failure count, the last
   error, and the last failure time.
2. Check the workflow run logs (Actions tab) — a changed page layout
   is the most common cause (the parser found 0 codes and failed
   loudly, which is the correct behaviour).
3. Check the source page by hand. If the layout changed, fix the
   adapter (see §3) and add the changed page as a new fixture.
4. If the source is down or its terms changed, disable it in
   `config/sources.yml` (`enabled: false`) and note why in
   `docs/SOURCES.md`. The other voters keep the feed alive.
5. Never edit a feed JSON by hand to "fix" it — the runner is the
   only writer. If the data is wrong, fix the source/adapter and let
   the next run publish.
6. The Issue closes itself when the feed recovers. If it does not,
   the counter is stuck — check that the workflow is actually
   committing `data/failure-state.json`.

---

## 2. Schema evolution — how feeds change without breaking the site

Every feed file carries `schema_version` (currently 1). The rules:

### What counts as a change

- **Patch (no version bump):** clarifying a description, fixing a
  typo in a note, adding an optional field the site ignores. The
  validator accepts unknown fields only when the schema allows them
  (`additionalProperties: false` is the default, so adding a field
  usually means a schema edit — see below).
- **Minor (schema_version stays 1, schema file edited):** adding an
  **optional** field (`required` unchanged), widening an enum with a
  new value the old site renders safely (e.g. a new weapon `class`
  falls back to "other"), adding a new feed file. The old site must
  keep working with the new data — test it against the current
  `web/` before merging.
- **Major (schema_version → 2):** removing or renaming a field,
  changing a field's type, tightening a pattern, adding a `required`
  field, or changing what a status means. The old site may break, so
  a major bump ships with the site change in the same release.

### How to make a change (any size)

1. Edit the schema in `schemas/` first. The schema is the contract;
   the code follows it, not the other way round.
2. If the change is major, bump `schema_version` in the schema's
   `enum` and write a migration script
   `scripts/migrate_vX_to_vY.py` (stdlib only), following the pattern
   of `scripts/migrate_v0_to_v1.py`: read the old file, build the new
   shape, validate the result, write atomically. Old files stay
   untouched in git history; the new files are the canonical feeds.
3. Update `tests/validate.py --all` expectations if needed, and add a
   test that the old shape is rejected (or migrated) and the new
   shape validates.
4. Update `docs/ARCHITECTURE.md` (§1–§2, the data model) and the
   `CHANGELOG.md`.
5. Run the full suite (`python3 -m unittest tests.test_pipeline
   tests.test_design tests.test_frontend`) and the fresh-clone check
   in `docs/RELEASE.md` before uploading.

### Backwards compatibility promise

A feed file with a newer `schema_version` than the site understands
must never crash the site: `fetchFeed` returns the JSON, and every
screen renders only the fields it knows, ignoring the rest. If a
major change removes a field a screen needs, the screen must be
updated in the same release — never ship data the live site cannot
render.

---

## 3. Adding a source — the process (and the worked example)

Adding a source means adding an adapter + a registry entry + a
fixture + tests + docs. **No core change** (nothing in `scripts/core/`
or `scripts/run.py`) is needed for a new **voting** source or a new
builds/news source. A new **non-voting monitor** also needs no core
change since Phase 8 (the `voter` flag is now honoured by the runner
— see the note at the end of this section).

Time budget: under an hour for a source shaped like the ones we have.
The worked example below took ~40 minutes, most of it reading the
page and writing the tests.

### Step-by-step

1. **Check robots.txt and Terms first.** Fetch
   `<site>/robots.txt` and read the Terms/ToS page end-to-end (use
   the live browser or `curl`; a text fetch is enough for the legal
   text). Record: is there a scraping/automation ban? A republication
   ban? A contact for permission? Governing law? If the Terms ban
   scraping, **stop** — the source goes in `config/sources.yml` as
   `enabled: false` with a note (like SenseOS), and a permission
   request is drafted in `docs/SOURCES.md` for the maintainer to send.
   Never fetch a source on a schedule before this check.
2. **Fetch the page once, live, and save it as a fixture** under
   `tests/fixtures/<source>/` (e.g. `home-2026-12-10.html`). Use the
   project's User-Agent. One fetch, by hand — this is research, not
   scraping.
3. **Write the adapter** in `scripts/adapters/<source>.py`, following
   the `BaseAdapter` interface (`docs/ARCHITECTURE.md` §6) and the
   shape of `aimsector.py` (the simplest door-code adapter):
   - Structure-based parsing only: walk the HTML tree with
     `TreeParser` (void-safe — see `docs/BUGS.md` bug 1); never a
     blind regex on the raw page. Gotcha: void elements (`img`, `br`,
     `meta`) never reach `on_open` — they go to `on_void`.
   - Cross-check two independent signals where the page offers them
     (e.g. an `aria-label` code vs the visible code) and skip +
     warn on disagreement — a page change must fail loudly, not
     publish a guessed mapping.
   - `source_date` is the date the source itself claims for the data
     (a `<time datetime>`, a dated stamp, a card date). If the page
     carries no date, return `None` — the core then treats the data
     as stale, which is the safe default.
   - Never invent a field; leave it null. Never decide a status —
     that is the core's job. Never write a file.
4. **Register it** in `scripts/adapters/__init__.py` (`ADAPTERS`) and
   in `config/sources.yml`: `id`, `kind`, `url`, `priority`,
   `enabled`, `voter` (door codes only), `expected_counts`, and a
   `note` recording the terms basis and the date it was checked.
   - A **voter** (`voter: true`) counts toward the 2-of-3 door-code
     vote. Only enable as a voter after the terms check AND a clean
     run against the official HQ.
   - A **monitor** (`voter: false`) is fetched every run, recorded
     in the feed's `sources` provenance, and its agreement is logged
     (`[monitor] <id>: agrees (6/6)` / `DISAGREES on …`), but it can
     never publish, outvote, or trigger a conflict. Use this for a
     source on probation.
   - A **disabled** source (`enabled: false`) is never fetched.
5. **Add the fixture mapping** in `scripts/run.py` (`FIXTURE_FILES`)
   so the offline tests can find the saved page.
6. **Write the tests** in `tests/test_pipeline.py`:
   - Parser test: the adapter returns the expected data from the
     fixture (all six codes + the source date).
   - A mutated-fixture test: change the page structure (remove the
     markers, change a code) and assert the adapter returns nothing
     rather than garbage.
   - A runner test if the source changes voting behaviour (a monitor
     disagreeing must not block a publish; a monitor failing must
     not block a publish).
7. **Document it** in `docs/SOURCES.md` (robots/ToS verdict, risk,
   permission contact, fallback) and in `docs/ARCHITECTURE.md` if
   the data shape is new.
8. **Verify:** `python3 scripts/run.py --feed <feed> --fixtures
   tests/fixtures --today <today> --dry-run` first, then for real in
   a temp data dir; then the full test suite.
9. **Ship:** the workflow picks the new source up on its next run
   (no workflow change needed). Watch the first two runs.

### Worked example — deltaforce.codes (Phase 8, 2026-12-10)

The demo that proved this process: deltaforce.codes as a non-voting
monitor for door codes.

- **Terms check:** `robots.txt` says `Allow: /`. No terms page was
  found; the page names no source. Phase 1 had put it on probation
  (it showed completely different codes on 2026-12-09). Verdict:
  monitor only, never a voter, until a clean ~2-week run AND a terms
  check. Risk LOW as a monitor (read-only, never published).
- **Page shape (verified live 2026-12-10):** one
  `<div class="code-digits" aria-label="Zero Dam door code: 0713">0713</div>`
  per map, plus `<time dateTime="2026-12-10T03:44:46.949Z">`. All six
  codes matched the official set that day.
- **Adapter:** `scripts/adapters/deltaforcecodes.py` — keys on the
  `code-digits` div, map from the `aria-label`, code from the div
  text, skips + warns when the two disagree.
- **Registry:** `enabled: true, voter: false, priority: 4`, with the
  probation note in `config/sources.yml`.
- **Tests:** parser (6/6 + date), label/text mismatch (item skipped,
  1 warning), runner: monitor disagrees → still verified, exit 0;
  monitor fails → still verified, exit 0; provenance lists the
  monitor, the per-code `sources` list has only the 3 voters.
- **Core change the demo required:** one. The `voter` flag existed
  in the registry since Phase 2, but the runner ignored it — every
  enabled source voted (`docs/BUGS.md` bug 22). The demo wired it:
  `run_room_codes` now votes only on `voter: true` results and logs
  monitors separately (`_log_monitors`). Future monitors need no
  core change.

### Promoting a monitor to voter

When the probation is over (clean run + terms check): set
`voter: true` in `config/sources.yml`, update `docs/SOURCES.md`
(the verdict and the date), and check the vote maths — with 4 voters
the rule stays "publish on 2+ agreeing" (ARCHITECTURE.md §5), so no
code change is needed. Run the full suite and watch the first runs.

---

## 4. Adding a new game

Do not reuse the Delta Force schemas for another game by widening
enums. Per game, per source:

1. New schemas in `schemas/` (`<game>-*.schema.json`), new feed
   files under `data/`, new adapters + registry entries with a new
   `kind`, new sections in `web/`.
2. A fresh legal check per game and per source (robots/Terms) in
   `docs/SOURCES.md` — never inherit a verdict from another game.
3. New fixtures + parser tests, following §3.
4. The core (vote/validate/write/failure) is game-agnostic and is
   reused unchanged; only the adapters, schemas, and frontend
   change.

---

## 5. Optional features — one at a time

Each optional feature ships as its own small project: a design note,
tests, and docs — never bundled with another change. Candidates, in
the order they are most likely to be wanted:

1. **History/statistics page — DONE in Phase 8.** Design note:
   the data already existed (`data/history/YYYY-MM.json`, written
   since Phase 3) but the site could not list a directory, so the
   runner now also writes `data/history/index.json` (the list of
   months; `schemas/history-index.schema.json`). The page
   (`web/history.html` + `web/assets/js/history.js`) fetches the
   index, then each month file, newest first; each day is a card
   with a status chip, the six codes, and a copy button. States:
   loading skeletons, empty (no days yet), error (index
   unreachable). A note under the title says a code only works on
   its own day. No new source, no user input, no account. Tests:
   `test_history_index_written` (pipeline), the index validated in
   `validate_all`, and the browser smoke test (2 day cards render,
   both code sets present). The SW cache bumped to `dft-v2`.
2. **Build comparison** — pick two builds side by side (parts,
   mode, source). Needs a design note on the selection UI first;
   the data is already in `weapons-feed.json`.
3. **Push notifications** — needs a design note on opt-in and on
   what triggers a notification (new codes? new weapons?) and a
   decision about the delivery mechanism (GitHub Actions cannot
   push to browsers by itself; this one needs real design work,
   not just code).
4. **Community "this code worked / didn't" reports** — needs a
   design note on abuse (anyone can vote a code down), on storage
   (no backend — reports would need a third-party form or a GitHub
   Issue template), and on what the vote actually changes (nothing
   automatic — the vote is the only publisher).

Do not start a feature until its design note exists and the previous
feature's tests are green.

---

## 6. Feedback triage and backlog

Feedback arrives as GitHub Issues (the templates in
`.github/ISSUE_TEMPLATE/` sort it: wrong code, new weapon, bug,
feature). Triage rules:

- **Wrong code:** check the official HQ first. If the feed is
  wrong, the voting or a source is the problem — treat as a bug,
  not a data edit. If the feed is right and the reporter misread
  the map, answer with the map name and close.
- **New weapon:** verify it in the game or on a build source, then
  it appears automatically on the next weapons run (no manual
  entry). If it does not appear, the adapter missed it — a bug.
- **Bug:** reproduce, write a failing test first, fix, run all
  tests, log in `docs/BUGS.md` and `docs/PROGRESS.md` (the Phase 6
  protocol).
- **Feature:** put it in the backlog below with a priority; do not
  start it in the same session as the triage.

### Backlog (Phase 8, 2026-12-10 — prioritised)

**P0 — before or at launch:**
- Spider uploads the staged files and runs the four workflows once
  (`docs/RELEASE.md` steps 1–5); the ROADMAP Phase 7 acceptance
  ("live site verified on phone and desktop") is still pending this.
- Disable the old "Update weapons feed" workflow in the live repo
  (SenseOS Terms §5 conflict — the one open high-severity item).
- Delete the live repo's `.github/workflows/main.yml` when the new
  `update-room-codes.yml` is uploaded (or both run).
- Enable GitHub Pages (Settings → Pages → Source "GitHub Actions").
- Tag v0.9.0 after the soft launch, v1.0.0 after feedback.

**P1 — soon after launch:**
- Send the permission requests (drafts in `docs/SOURCES.md`
  appendix): deltaforcetools.gg, SenseOS, AimSector contact form,
  DF Builds (mailto link on its Terms page), dfloadout.gg. If
  SenseOS refuses, DF Builds alone carries the builds feed; if DF
  Builds also refuses, the builds feed stays paused.
- Phone check of the deployed site (thumb reach, Persian fonts,
  PWA install prompt on Android, offline behaviour on a phone
  network) and cross-browser check (Firefox/Safari — only Chromium
  was available in the build VM).
- Decide the deltaforce.codes probation: promote to voter after a
  clean ~2-week run + terms check, or keep it a monitor.
- Retire the v0 root mirror JSONs and the old artifact page once
  the new site is live (Phase 7 deviation — the runner keeps
  writing them until then).

**P2 — later:**
- Build comparison (see §5).
- Push notifications (see §5 — needs a delivery design first).
- Community code reports (see §5 — needs an abuse/storage design).
- A second game, following §4 (only after this game is stable).
- Weapons-feed images: local webp art once licensed/permitted art
  exists (Phase 4 decision — never hotlink).

---

## 7. Dependency and workflow upkeep

No dependencies are shipped (Python stdlib only, zero JS runtime
dependencies), so there is almost nothing to update — but the
workflow files still age. Schedule:

- **Monthly:** check the pinned major versions in
  `.github/workflows/` (`actions/checkout@v4`,
  `actions/setup-python@v5`, `actions/deploy-pages@v4` — update the
  major only when the changelog says the old one is deprecated;
  never pin to a SHA without recording why). Check the Python
  version in the workflows against the current 3.12 — bump only
  when the runner images drop it.
- **Monthly:** re-run the full test suite locally and confirm the
  browser tests still pass against the installed Chrome for
  Testing (the CI workflow installs it fresh each run; if the
  install step breaks, pin a known-good version in `ci.yml`).
- **Quarterly:** re-check each source's robots.txt and Terms for
  changes (a ban added after launch is the most likely legal risk).
  Record the check date in `docs/SOURCES.md`.
- **Quarterly:** review the failure-state history — a source that
  fails often is a candidate for replacement, even if it recovers.
- **After any GitHub Actions outage or runner-image change:** run
  each workflow manually once and confirm the feeds still publish.

---

## 8. What this guide does not cover

- **Secrets:** there are none. If a future feature needs one (a
  webhook URL is the only current example), it lives as a repo
  secret, never in a file, and the code must work with it unset.
- **The old v0 tool:** the artifact page and its baked-in codes are
  outside this repo. Once the new site is live, the page should be
  retired or pointed at the new site — that is a decision for the
  maintainer, not a maintenance task.
