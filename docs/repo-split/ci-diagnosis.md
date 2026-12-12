# CI diagnosis — the 5 pre-existing failures (reproduced 2026-12-12 in /tmp copy of staging)

Exact CI command (`python3 -W error::ResourceWarning -m unittest tests.test_pipeline tests.test_design tests.test_frontend`):
**124 tests, 5 failures** — exactly the known set. `tests/validate.py --all` passes (22 files OK).
Full suite (all 23 modules): 409 tests, 10 failures + 8 errors + 2 skipped (see §3 — CI does not run those modules).

## 1. Four failures: daily-code mirror tests coupled to live data
`test_room_codes_mirror_shape`, `test_room_codes_conflict_keeps_previous`, `test_room_codes_stale_keeps_previous`,
`test_room_codes_source_failure_keeps_previous` (all `tests/test_pipeline.py`).

Root cause: the tests hard-code `DEC10_CODES` (2026-12-10 codes: 0713/0402/0841/0239/0535/0020) and assert the
*previous* codes are kept — but "previous" is copied from the real `data/room-codes.json` (`RunnerCase.setUp`
copytree of `data/`, `TestCompat` reads it directly). That file rotated (staging now 6311/6501/2507/6725/2792/4440),
so "kept previous" correctly keeps the new codes and the assertion against Dec-10 fails. The pipeline behaviour
is right; the test fixture is wrong. It will fail again every rotation until fixed — and data workflows commit
new codes with `[skip ci]`, so it surfaces on the next human push, looking like that push broke CI.

Proper fix (do not weaken): seed the temp data dir with a frozen fixture feed (e.g.
`tests/fixtures/room-codes-dec10.json` with DEC10_CODES + verified status) instead of copying live `data/`;
`TestCompat` should build its v1 dict in-code/from the same fixture, not read live data. Keep every assertion
as-is. Same pattern lurks in `test_news_mirror_shape` (asserts exactly 20 items) and
`test_weapons_mirror_shape` (70/39) — freeze those inputs too before they bite.

## 2. One failure: browser smoke (`test_frontend.TestBrowserSmoke`)
Not an environment problem in staging: Chrome + puppeteer-core run, 180 checks pass, then it crashes.
Root cause: redesign inserted `.sec-head` divs between `#home-codes` and the next `.card`, so
`document.querySelector("#home-codes + .card")` is null and `getComputedStyle(null)` throws uncaught —
the whole smoke dies at the first stale selector instead of reporting checks.

Experiment (patched only that selector in the /tmp copy) revealed the backlog hiding behind the crash —
9 FAILs + a later uncaught timeout at `browser_smoke.mjs:1014`:
- Live-data coupling again: home/codes/hub code checks expect Dec-10 codes; history expects 2 day cards, got 4.
  Fix: read expected codes/days from `data/room-codes.json` + `data/history/` at runtime, or serve fixture data.
- Stale expectations vs intentional changes: bottom nav now 6 links (assistant added), not 5; theme toggle
  one click now goes dark→light (cinematic default), smoke expects →dark.
- **Music / cache note:** staging `sw.js` is `dft-v12`; live site is still **dft-v11 because the seamless-music
  package is not pushed yet**. Smoke's "music: reload stays off" expects pre-seamless behaviour; staging code
  intentionally restores bar+pressed=true on reload (resume intent). So this FAIL is a stale test vs the
  unpushed feature — update the check to the seamless contract (bar restored, preference stored, playback
  resumes/continues) in the same package that pushes dft-v12; do not judge live dft-v11 music by staging,
  and do not push seamless without this smoke update or CI stays red.
- Possible real regression: `collectibles.html` first-load height 8362px > 8000px budget (Fixes 9). Verify
  on device; fix layout/pagination, don't just raise the budget without Spider's OK.
- Robustness: wrap each evaluate/selector so a missing element is a FAIL line, not a crash that hides the rest.

## 3. Coverage gap CI doesn't see
CI runs 3/23 modules. The other 20, run locally: extra 6 failures + 8 errors, almost all because tests read
files **outside the repo** (`/fixes2/i18n-*.json`, `/thgl-additions/i18n-*.json`, `translate_names` module,
a SOURCES mirror) — they only pass in Spider's workspace layout, never in a fresh clone/CI.
Proper fix: move those i18n fragments/fixtures into `tests/fixtures/` and point tests there, then add all
modules to `ci.yml`. Until then "CI green" ≠ "suite green" (382/387-style counts come from local runs).

## 4. Order of fixes
1. Freeze pipeline-test inputs (§1) — unblocks CI immediately, no behaviour change.
2. Smoke: null-safe checks + runtime-derived codes/history + 6-link nav + theme cycle + seamless music contract.
3. Collectibles height: confirm/fix.
4. Vendor out-of-repo fixtures, expand CI to all modules.
Never delete/skip/loosen an assertion to go green; each fix keeps the original intent.
