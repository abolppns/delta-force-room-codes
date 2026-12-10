# Delta Force Tracker — Bug log (Phase 6)

Every bug found during the rebuild, its fix, and the regression test
that proves it stays fixed. Severity: **high** = wrong data shown to
players, a crash, or a security hole; **medium** = a feature broken or
a standard violated; **low** = cosmetic or test-only.

**Current state (2026-12-10): no open bug of any severity in the
rebuild.** The one open high-severity item lives in the *live repo's
old workflow*, not in this codebase — see "Open (not in this codebase)".

---

## Phase 3 — Data pipeline

### 1. HTML parser depth counter broke on void tags — high
The v0 parser counted every start tag as +1 depth, including void
elements (`<img>`, `<br>`, `<meta>`) that never close. It only worked
because deltaforcetools.gg happens to self-close its void tags.
Any source that doesn't would silently merge or drop cards.
**Fix:** `scripts/core/html.py` — `TreeParser` keeps a real open-tag
stack; void elements never enter it and are routed to `on_void`
instead of `on_open`.
**Regression test:** `tests/test_pipeline.py` — a fixture with
non-self-closed void tags: the naive counter fails, `TreeParser`
closes both cards. (Gotcha documented in `html.py`: void elements
NEVER reach `on_open` — an `if tag == "img"` branch there silently
never fires.)

### 2. Circular import in `scripts/adapters/` — high
`BaseAdapter` was defined in `__init__.py` after the imports of the
adapter modules that import it back. Importing the package crashed.
**Fix:** `BaseAdapter` moved to `scripts/adapters/base.py`.
**Regression test:** the suite itself — it fails to collect at all
without this fix.

### 3. SenseOS weapons parser read the slug from the wrong element — high
`data-dfx-open` is on the `<button>`, not the `<li data-dfw-card>`.
The parser read it from the `<li>` and dropped all 70 weapons.
**Fix:** read the slug from the button inside the card.
**Regression test:** `test_pipeline.py` — SenseOS fixture yields
70 weapons.

### 4. SenseOS weapon images always empty — medium
The parser read `<img>` inside `on_open`, but `TreeParser` routes
void elements to `on_void` (see bug 1), so the branch never fired.
**Fix:** read the image in `on_void`.
**Regression test:** `test_pipeline.py` — AK-12 carries its image URL.

### 5. DF Builds `_finish_card` typo — high
`self.card` vs `self._card` crashed every card close, so no DF Builds
build was ever parsed.
**Fix:** the attribute name.
**Regression test:** `test_pipeline.py` — DF Builds fixture yields
69 weapons / 69 top builds.

### 6. DF Builds caliber note never matched — low
The parser split the gun meta on "·", but the page has no separator:
class and caliber are separate spans (`gun-type-badge` /
`gun-caliber`).
**Fix:** read the `gun-caliber` span.
**Regression test:** `test_pipeline.py` — AK-12 note is "5.45×39mm".

### 7. Steam `count=20` shrank the news feed — medium
With `count=20` only 14 of the 20 items are official announcements,
so the first v1 run would have shrunk the feed from 20 items to 14.
**Fix:** `config/sources.yml` — Steam URL now uses `count=50`
(38 official of 50; the adapter keeps the 20 newest).
**Regression test:** `test_pipeline.py` — Steam fixture yields
20 items (kinds 5 news / 10 events / 5 updates).

### 8. Registry source count was 7, the file has 6 — low
A Phase 2 record said "7 sources"; the registry has 6.
**Fix:** the record; the test now asserts 6.
**Regression test:** `test_pipeline.py` registry test.

### 9. Unclosed file in `scripts/core/config.py` — low
`open(...).read()` without a context manager leaked a file handle.
**Fix:** context manager.
**Regression test:** the whole suite runs with
`-W error::ResourceWarning` — it fails on any new leak.

### 10. Test-expectation bugs (tests, not code) — low
Fixed while writing the suite: `content_changed(path, new_data)`
signature, `atomic_write` takes bytes, builds have no `image` /
`season` fields, one complete + one incomplete voter yields
`unverified` (not `verified`), all-sources-fail rewrites the status
to `stale` (codes kept) rather than leaving the file byte-identical.

---

## Phase 4 — UI/UX design and imagery

### 11. Three contrast pairs failed WCAG AA — high
The checker caught them before any user saw them: light `--accent`
as text (2.31:1, needs 4.5), dark `--border-strong` (2.04:1, needs
3.0), light `--border-strong` (1.68:1, needs 3.0).
**Fix:** split the accent into `--accent` (button fill) and
`--accent-text` (text/links; light `#8a6100`, 5.54:1 on white);
borders darkened to `#5a6b7c` (dark, 3.37:1) and `#6e7d8c` (light,
3.90:1).
**Regression test:** `scripts/check_contrast.py` + `test_design.py`
— 48 pairs, 0 failing.

### 12. Wireframes doc overflowed horizontally at 390px — medium
The `.frames` flex items would not shrink below their min-content,
so the document was 735px wide at a 390px viewport.
**Fix:** `min-width: 0` on `.frames > div` + a ≤700px media query
collapsing the desktop frame to one column.
**Regression test:** `test_design.py` asserts the guard CSS is
present; the browser checks assert `scrollWidth == innerWidth` at
390px and 1280px.

### 13. State-frame headers used literal glyphs — low
13 headers showed ☾ / ◍ instead of the SVG icons.
**Fix:** replaced with `<svg><use href="#icon-moon"/>` /
`#icon-globe`.
**Regression test:** `test_design.py` — all 84 `<use>` references
resolve to symbols defined in the file.

---

## Phase 5 — Frontend build

### 14. Inline styles violated the CSP — medium
Four `style="..."` attributes in the HTML violated
`style-src 'self'` and produced console errors on every page load.
**Fix:** moved to `app.css` classes (`.page-note`, `.foot-note`,
`.section-title`).
**Regression test:** `test_frontend.py::test_no_inline_styles` +
the browser smoke test (zero console errors).

### 15. Offline bar did not show when the service worker served data — medium
While offline, `fetch()` "succeeds" from the SW cache, so
`fromCache` was false and the player was never told they were
offline — even though the data was stale.
**Fix:** the bar also shows when `navigator.onLine === false`
(all four screens).
**Regression test:** browser smoke test — offline reload shows the
bar and the last saved codes.

### 16. Builds class filter was broken — high
Top-build entries carry no `class` field (it lives in the `weapons`
array), so every build classified as "other" and the filter showed
nothing for any real class.
**Fix:** `builds.js` looks the class up by slug in the weapons array.
**Regression test:** browser smoke test — class filter narrows
39 builds to 28 assault rifles.

### 17. "Last checked" doubled "ago" / "پیش" — low
`last_checked` was "Last checked {time} ago" while the relative-time
strings already end in "ago" / "پیش" → "Last checked 2 hours ago ago".
**Fix:** both i18n files — "Last checked: {time}" /
"آخرین بررسی: {time}".
**Regression test:** browser smoke test asserts the rendered text.

### 18. `generate_feeds.py` had two bugs — medium
(a) `global SITE_URL` declared after its first use → `SyntaxError`
on every run. (b) `validate_data` called with the wrong signature
(`(name, data)` instead of `(data, schema_path)`).
**Fix:** `global` moved to the top of `main()`; `load_feed` uses
`check_or_raise(data, schema_path)`.
**Regression test:** `test_frontend.py` — generator runs and is
idempotent; CI also runs it.

### 19. Test-expectation bugs (tests, not code) — low
The feed genuinely has 3 AK-12 top builds (one per mode); the smoke
test expected 1. The Persian home heading is "کد درهای امروز", not
"رمز…". Both expectations fixed, not the site.

---

## Phase 6 — Testing and bug fixing

### 20. Link `href` assigned directly from feed data — medium (defense in depth)
`builds.js` and `news.js` set `link.href = <feed URL>`. The schema
validator already rejects `javascript:` URLs (verified: it rejects
`javascript:alert(1)`), so this was not exploitable through the
pipeline — but a tampered feed file could still have produced a
`javascript:` link.
**Fix:** `app.js` gains `safeUrl()` (only `http:`/`https:` pass) and
`externalLink()`; both screens use it. All external links keep
`target="_blank" rel="noopener"`.
**Regression test:** `render_states.mjs` XSS scenario (a tampered
feed with a `javascript:` URL renders as plain text, zero
`javascript:` hrefs) + `test_frontend.py::test_links_use_safe_url`.

### 21. XSS test selector matched the wrong card — low (test only)
`document.querySelector("#news .card a")` returns the first link in
*any* card, so it matched the second card's link when the first
(tampered) card correctly had none. The site was right; the
assertion was wrong.
**Fix:** scope to the first card —
`document.querySelector("#news .card").querySelector("a")`.
**Regression test:** the XSS scenario itself (now passing).

## Phase 8 — Maintenance and extension

### 22. The runner ignored the registry's `voter` flag — high
`config/sources.yml` has carried `voter: true/false` per source
since Phase 2, and ARCHITECTURE.md §5 describes voting as "2-of-3
among the three voters" — but `run_room_codes` passed **every**
enabled source to `vote_door_codes`, so any enabled source voted.
It never mattered while all three enabled door-code sources were
voters. Adding the first non-voting monitor (deltaforce.codes)
would have silently made it a fourth voter.
**Fix:** `run_room_codes` splits results into voters and monitors:
only voters go to the vote, monitors are logged by the new
`_log_monitors`, and `agreeing` (the per-code `sources` list) is
computed from voters only. Provenance still lists every fetched
source.
**Regression tests:** `test_deltaforcecodes_is_monitor` (registry),
`test_monitor_disagreement_does_not_block_publish` (monitor
disagrees, voters agree → verified, exit 0),
`test_monitor_failure_does_not_block_publish` (monitor fetch fails
→ verified, exit 0).

### 23. SW cache test pinned the old cache version — low (test only)
`test_service_worker_precache_exists` asserted
`CACHE = "dft-v1"`. Adding the history page legitimately bumped the
cache to `dft-v2` (the shell changed — that is what the version is
for).
**Fix:** the test now asserts the `dft-vN` pattern and the current
version `dft-v2`, so the next shell change only needs a version
bump in one place (the test names the current version).

### 24. `validate_all` validated the history index as a month file — medium (test only)
`RunnerCase.validate_all` validated every `data/history/*.json`
against `history.schema.json`. Phase 8 added `index.json` to that
directory (a different shape: `{"months": [...]}`), so every runner
test that calls `validate_all` would fail.
**Fix:** `index.json` is validated against the new
`schemas/history-index.schema.json`; month files keep the old
schema.
**Regression test:** `test_history_index_written` (index written,
validates, second month joins the list, re-write is a no-op).

### 25. `tests/validate.py --all` still validated the history index as a month file — medium (found in parent verification, 2026-12-10)
Bug 24 fixed the same mistake in the test helper
(`RunnerCase.validate_all`), but the shipped CLI `tests/validate.py
--all` still validated every `data/history/*.json` against
`history.schema.json` — so it failed on `index.json` (`missing required
field 'month'`, `unexpected field 'months'`), and the CI step that runs
it would have been red on first push.
**Fix:** `--all` routes `index.json` to
`schemas/history-index.schema.json`; month files keep the old schema.
**Regression test:** the CI step itself (`python3 tests/validate.py
--all` in `.github/workflows/ci.yml`) — verified here after the fix:
all 5 files OK.

---

## Launch day — 2026-12-10 (after the v1 push)

### 26. Concurrent data workflows raced on push — high
Spider pushed the tree from his phone and ran the workflows by hand.
The "Update room codes" run (48506491901) and "Update news feed" run
(48506527830) both failed at `git push` with `! [rejected] main ->
main (fetch first)`. The "Update weapons feed" run had pushed commit
`a398488` at 08:38:37Z while the other two were mid-run; their pushes
(08:38:39 and 08:38:43) were rejected. The pipelines themselves
worked — both built correct commits that were never pushed.
**Cause:** each data workflow had its own concurrency group
(`room-codes` / `news-feed` / `weapons-feed` / `health-check`), so
nothing stopped them running at the same time. Scheduled runs could
collide the same way (room codes every 30 min, news + health check
every 6 h, weapons daily 03:00 UTC).
**Fix:** all four share `concurrency: group: data-push,
cancel-in-progress: false`, so GitHub Actions serializes them
(queued, not cancelled). `ci.yml` keeps its own per-ref group;
`deploy-pages.yml` pushes nothing to main and is untouched.
**Regression test:** `tests/test_pipeline.py` —
`TestWorkflowConcurrency` asserts all four files declare group
`data-push` with `cancel-in-progress: false`.

### 27. CI failed 3 of 91 tests on environment issues — medium (test/CI only, no product bug)
CI run 48505776982 (first run, on the v1 push) failed three tests,
all setup/environment, none in the site or pipeline:
(a) `TestPwa.test_manifest` ERROR — `ModuleNotFoundError: No module
named 'PIL'`. The ubuntu-latest runner has no Pillow and CI never
installed it.
(b) `TestBrowserSmoke.test_browser_smoke` and
`TestRenderStates.test_render_states` FAIL — `Failed to launch the
browser process: spawn . EACCES`. The CI step wrote an empty
`CHROME_PATH` (`find` matched nothing); `Path(os.environ.get(
"CHROME_PATH", <default>))` returned `Path("")` == `Path(".")`, and
`CHROME.exists()` is True for a directory, so the skip did not
trigger — the test passed `CHROME_PATH="."` to node and puppeteer
tried to spawn ".".
**Fix:** (a) `tests/test_frontend.py` reads PNG width/height from
the IHDR chunk with stdlib `struct` (offsets 16-24); same
assertions, no Pillow anywhere now. (b) `CHROME = Path(
os.environ.get("CHROME_PATH") or <VM default>)`, both browser-test
skipUnless use `CHROME.is_file()`; both `.mjs` scripts fail fast
with a clear message when the resolved Chrome is not a file; the
CI "Install Chrome for Testing" step fails fast when the binary is
not found instead of writing an empty `CHROME_PATH`.
**Regression test:** the three tests themselves — they pass in this
VM (the VM Chrome path exists) and skip cleanly where it does not.

### 28. Visited nav tabs stayed amber — low (found on Spider's phone check, 2026-12-10)
After moving between pages, every visited nav tab kept the amber
accent color and the real current tab (text color + amber underline)
looked less active than the rest. The brand link had the same problem.
**Cause:** the global rule `a:visited { color: var(--accent-text);
}` outranks `.nav-link` (specificity 0,1,1 vs 0,1,0), so a visited
nav link kept the accent color forever; `.nav-link[aria-current=
"page"]` (0,2,0) still won for the current tab, but only its
underline marked it.
**Fix:** the visited rule now excludes the header chrome —
`a:not(.nav-link):not(.brand):visited` — so content links (news,
about) still turn amber when visited, while nav and brand keep their
own colors.
**Regression test:** `tests/test_design.py` —
`TestAppCss.test_visited_links_do_not_recolor_nav` asserts there is
no bare `a:visited` rule in `web/assets/css/app.css` and that the
visited selector excludes `.nav-link` and `.brand`.

### 29. CI still red: Chrome installed to the working directory, not the cache — medium (test/CI only, found from the CI #3 log, 2026-12-10)
After the bug-27 fix, CI runs #2 (95e6a34) and #3 (9bbf4fe) failed
in 16-19 s at the "Install Chrome for Testing" step, before any test
ran. The log showed the installer reporting
`chrome@160.0.8195.19 /home/runner/work/delta-force-room-codes/
delta-force-room-codes/chrome/linux-160.0.8195.19/chrome-linux64/
chrome` and then `find: '/home/runner/.cache/puppeteer': No such
file or directory`.
**Cause:** `@puppeteer/browsers install` puts Chrome in the step's
working directory (`$GITHUB_WORKSPACE/chrome/...`); `~/.cache/
puppeteer` is only puppeteer's own default cache dir, not the CLI's.
The fail-fast check from bug 27 worked as designed — it just looked
in the wrong place.
**Fix:** the CI step now searches both locations —
`find "$GITHUB_WORKSPACE/chrome" "$HOME/.cache/puppeteer" -name
chrome -type f` — keeping the fail-fast check. `.gitignore` also
gains `*.zip` and `chrome/`: the fix1 zip was downloaded inside the
repo checkout and `git add -A` committed it (it is not deployed by
Pages, but it does not belong in the repo); remove it with `rm
fix1.zip` on the next push.
**Regression test:** `tests/test_pipeline.py` —
`TestCiChromePath.test_chrome_install_searches_install_location`
asserts `ci.yml` searches `$GITHUB_WORKSPACE/chrome`, keeps
`.cache/puppeteer` as fallback, and has no bare cache-only find.

---

## Features1 port — 2026-12-10 (Phase 8 → Phase 2 feedback loop)

### 30. Map tile URLs in `map.js` broke `test_no_external_urls` — medium (found during the features1 port, 2026-12-10)

The ported map page carries its tile template, icon sprite, and
floor-overlay URLs as `https://cdn.th.gl/...` strings. The existing
`test_no_external_urls` forbids ANY `https://` string in any web JS
file, so the ported `map.js` failed it. Weakening the test with an
allowlist would have let the next hotlink slip through silently, and
the project rule is "data separate from code".
**Fix:** the three URLs moved to a data file,
`data/map-tiles.json` (envelope + `schemas/map-tiles.schema.json`,
URLs locked to `^https://cdn\.th\.gl/` by pattern), and `map.js`
loads them with `DFT.fetchFeed("map-tiles")` before calling
`initMap()`; on missing/bad data the page shows an error state with
a retry button instead of a half-built map. The hotlink itself is
documented honestly (see `docs/SOURCES.md` §6): the tile set is too
large to vendor, so the map page needs a connection.
**Regression test:** `tests/test_frontend.py` —
`TestMap.test_map_js_has_no_external_urls` asserts `map.js` has no
`https://` and fetches `map-tiles`; `TestMap.test_tile_config_feed`
asserts the feed's URLs are cdn.th.gl-only.

---

## Phase 9 Part 1 — 2026-12-10

### 31. Drawer focus failed on open: visibility transition kept it hidden — low (found during the Phase 9 Part 1 browser tests, 2026-12-10)

The new drawer hides with `visibility: hidden` + a `transform` /
`visibility` transition. `openDrawer()` calls `focus()` on the first
drawer link immediately after adding `.open` — but a transitioning
`visibility` flips discretely, so at that moment the drawer was
still computed-hidden and `focus()` was a no-op: keyboard focus
stayed on the hamburger button, and the next Tab landed on the brand
link outside the drawer.
**Fix:** the visibility flip is now instant on open
(`transition: transform …, visibility 0s` on `.drawer.open`, so
`focus()` works) and delayed 150ms on close
(`visibility 0s linear 150ms` on `.drawer`, so the slide-out is
still visible before the drawer leaves the tab order).
**Regression test:** `tests/render_states.mjs` — the keyboard
drawer section (Enter on the hamburger opens the drawer, Tab reaches
a drawer link, Esc closes it and focus returns to the button).

---

## Bugfix 1 — phone check, 2026-12-10

Spider checked the live Phase 9A site on his phone and found 7 bugs
(screenshots 1–5). All fixed below; the zip is
`delta-force-tracker-bugfix1.zip`.

### 32. Map: floor-switcher panel opens over the category panel — medium

At 390px the `.leaflet-control-layers` panel (category toggles) grew
to the full map width, so the `.floorctl` panel sat on top of it and
the right side of the category rows (technology, military, medical,
tools/boxes, bags/clothing loot) was hidden and unreadable.
**Fix:** `web/assets/css/map.css` caps the layers panel at
`min(50vw, 300px)`, lets long label rows wrap (`min-width: 0` on the
spans), caps the list height with its own scroll
(`min(40vh, 380px)`), and caps `.floorctl` at `34vw`. The fa
`map.floors.ground` string was shortened to "همکف" to save width.
**Regression test:** `tests/browser_smoke.mjs` — the map overlap
checks (layers panel vs floor panel bounding boxes must not
intersect).

### 33. Map: help text covers the Leaflet zoom buttons — medium

The `.map-topbar` help card sat over the `+` / `−` zoom control at
390px. The first fix (moving the whole bar `left: 64px`) was reverted:
it narrowed the bar so its buttons wrapped to two rows, the bar grew
to 244px tall, and the smoke test's route click landed on a button
instead of the map. **Fix:** in the `≤480px` media query the
`.map-card` gets `margin-left: 54px` (44px zoom strip + 10px gap);
desktop needs no change (the card is max-width 72%, its left edge is
always past the zoom strip). The revert reason is recorded in a
comment in `map.css`.
**Regression test:** `tests/browser_smoke.mjs` — the map overlap
checks (help card vs zoom control must not intersect) plus the route
check, which caught the first fix's regression.

### 34. Map tiles never render — only markers on a dark background — high

The map showed markers and the icon sprite but no tile imagery on any
screen size, since the standalone viewer — never caught because the
headless tests excuse tile loads in the offline VM (see bug 30) and
only assert Leaflet init. The tile URLs are valid (`0/0/0` → 200,
`4/8/8` → 200, all six maps) and the tile layer requests the right
tiles, so this was not a CRS or URL problem. **Root cause:**
cdn.th.gl hotlink-protects `/map-tiles/`: a tile request whose
`Referer` is our site (or any non-th.gl host) is answered **403**,
while the same URL with no `Referer` is **200** (verified with curl,
with and without the live site's `Referer` and a mobile Chrome
user-agent; the sprite path is not protected the same way, which is
why markers always loaded). A wrong turn was taken and reverted
during diagnosis: dividing the transformation by 256 (on the
assumption that `CRS.Simple` scales by `256 · 2^zoom`) shrinks the
map to a 32px speck at zoom 4 — the vendored Leaflet 1.9.4's
`CRS.Simple` scale is `2^zoom`, so the th.gl transformation is passed
verbatim on purpose, and a comment in `map-engine.js` now records
why. The same 403 also hit the indoor floor-plan overlays
(`layer_*.webp` under `/map-tiles/`).
**Fix:** `web/assets/js/map-engine.js` — the tile layer gets
`referrerPolicy: "no-referrer"` (a Leaflet 1.9.4 option), so the
browser sends no `Referer` and the CDN serves the tiles. Leaflet's
`ImageOverlay` has no such option, so floor plans are built from an
`<img>` whose `referrerPolicy` is set before `src` (Leaflet uses a
supplied `<img>` element as-is).
**Regression test:** `tests/browser_smoke.mjs` — "map: tile requests
send no Referer (bug 34)" records every `/map-tiles/` request's
`Referer` header and asserts none was sent (30 requests in the run).
The header is what decides 403 vs 200 on a real network; the VM
proxy still fails the requests themselves, so no response assertion
is possible here. Verified separately: with the fix, all tile and
overlay requests carry no `Referer`; curl confirms a Referer-free
tile URL is 200 and a github.io-Referer one is 403.

### 35. Wiki home: amber "today's codes" button renders empty — medium

The button in the «کد درهای امروز» card showed as a large empty amber
rectangle. The label key existed and the text was present — the text
was invisible: `app.css` had `a:not(.nav-link):not(.brand):visited
{ color: var(--accent-text); }` (specificity 0,3,1), which outranks
`.btn-primary` (0,1,0), and in the dark theme `--accent` and
`--accent-text` are both `#f5a524`, so a visited button got amber text
on an amber button. Spider had visited `codes.html`, so the wiki
button looked empty.
**Fix:** the visited rule is now
`a:not(.nav-link):not(.brand):not(.btn):visited` — buttons keep their
own colors.
**Regression test:** `tests/test_design.py` —
`test_visited_links_do_not_recolor_buttons`, and
`tests/browser_smoke.mjs` — the wiki visited-button check (revisits
the home page after visiting the codes page in dark theme and asserts
the link has text and its computed color differs from its
background).

### 36. Weapons page: season / changes text in English and scrambled — medium

`weapons.js` rendered the raw feed `season` + `note` inside a Persian
RTL sentence, so the two Latin runs scrambled under the bidi
algorithm ("فصل: 6 · Genesis changes", "فصل: No changes yet" on
AKS-74). The feed data itself is correct (season names only;
notes are "No changes yet" or "N change(s)").
**Fix:** `web/assets/js/weapons.js` renders both fields through
`seasonText()` / `noteText()` ("Not stated" → a translated string,
"No changes yet" → «بدون تغییر», "N change(s)" → a Persian-plural
template with Persian digits); new i18n keys
`weapons.season_not_stated`, `weapons.changes_none`,
`weapons.changes_one`, `weapons.changes_count` in both `en.json`
and `fa.json`.
**Regression test:** `tests/test_frontend.py` —
`test_bugfix1_translations_and_class_icons` (no raw `+ weapon.season`
/ `+ weapon.note` in `weapons.js`), and `tests/browser_smoke.mjs` —
the fa re-visit check asserts all 70 weapon rows show the translated
season/note in Persian.

### 37. Builds page: "why this build" and tags in English — medium

The feed's `top_builds[].why` strings are English source text in
exactly three patterns ("Ranked number N for {role} in {mode} at its
source", "Copied N times at its source", "N votes at its source"),
and the tags are a closed English set; both were rendered verbatim
into the Persian UI.
**Fix:** `web/assets/js/builds.js` renders them through `whyText()`
/ `tagText()` with translated templates, roles, and tags (Persian
digits; attachment part names stay English by design, as proper
names); new i18n keys `builds.why_ranked`, `builds.why_copied`,
`builds.why_votes`, `builds.roles.*`, `builds.tags.*` in both
`en.json` and `fa.json`. The why paragraph now has class `muted why`
for testability.
**Regression test:** `tests/test_frontend.py` —
`test_bugfix1_translations_and_class_icons` (no raw
`createTextNode(build.why)` / `+ build.tag` in `builds.js`), and
`tests/browser_smoke.mjs` — the fa re-visit check asserts all 39
builds show a translated why and tags.

### 38. Weapon images missing — not a code breakage; class icons added — low

Spider said weapon pictures used to show and now none do. Diagnosis:
nothing broke — `weapons.js` never read a per-weapon image; every
card always rendered the same `icon-rifle` symbol from `icons.svg`
in a 64×64 box, and `weapons.js` / `icons.svg` are byte-identical
between the pre-9A tree and staging. The old single-file page had no
weapon `<img>` tags either. Spider was most likely comparing against
the keycards page (81 real local WebP images in Phase 9A) or SenseOS
itself. Real per-weapon art needs the un-done Phase 4 localization
(blocked on the SenseOS permission question); hotlinking is forbidden.
**Fix (improvement, not a restore):** six new line-art class symbols
in `icons.svg` (`icon-smg`, `icon-lmg`, `icon-marksman`,
`icon-sniper`, `icon-shotgun`, `icon-pistol`, same stroke style as
`icon-rifle`), a `DFT.classIcon(cls)` helper in `app.js` (fallback
`icon-rifle`), and `weapons.js` / `builds.js` now show the icon for
the weapon's class instead of the same rifle everywhere; `DFT.faNum()`
added for Persian digits. No real weapon art was invented or
hotlinked.
**Regression test:** `tests/test_design.py` — `TestIcons` needs the
6 new icon ids; `tests/browser_smoke.mjs` — the fa re-visit check
asserts all 70 `.weapon-thumb svg use` hrefs resolve in `icons.svg`
with ≥6 distinct icons.

---

## Known, not fixed (deliberate)

- **G18's `why` text disagrees with its code.** The feed's `why`
  string says "Ranked number 1 for Secondary in Operations" while
  its Gunsmith code is Warfare. The `why` strings are verbatim
  SenseOS quotes; editing source data would be dishonest. The mode
  badge (derived from the code) is authoritative. Same pattern as the
  AUG/M16A4 labels fixed at the data layer in Phase 2.
- **Actions are pinned to major tags, not SHAs** (`actions/checkout@v4`
  etc.). All are official `actions/*` actions; SHA-pinning would be
  stricter but is not the norm for official actions. Noted, not changed.
- **The tile version pin** from the v1 audit could not be fixed (no
  public API) — carries over from the old page; the rebuild has no map
  tiles of its own.
- **The render-states script does not cover the history page's
  empty/error states.** The page reuses the same `stateBox` /
  skeleton components tested on the other screens, and the browser
  smoke test covers its happy path (2 day cards render). A dedicated
  history-state scenario was not added in Phase 8.
- **The map search-results list rows are ~30px tall** (8px padding +
  13px font), below the 44px touch minimum the rest of the map page
  meets. They are list rows, not primary controls, and the standalone
  viewer had the same sizing; not changed in the features1 port.
- **The browser smoke test visits the map page after the
  zero-failed-requests gate**, because its tiles load from
  cdn.th.gl and fail in an offline VM by design (see bug 30). Only
  Leaflet initialization is gated there; tile loading is covered by
  the static tests, the docs, and Spider's phone check.

## Open (not in this codebase)

- **HIGH — the old "Update weapons feed" workflow in the live repo
  still scrapes SenseOS on a schedule**, in direct conflict with
  SenseOS Terms §5 (explicit scraping/automated-access ban). Flagged
  in Phase 1; the new `update-weapons-feed.yml` (Phase 3) replaces it
  and exits 0 `paused`. Only Spider can disable the old workflow in
  the GitHub Actions UI (or delete it when uploading the new files).
  This is the one open high-severity item for the project, and it is
  operational, not a bug in this rebuild.
- The live repo's `main.yml` will fight the new
  `update-room-codes.yml` unless deleted on upload (both would run).
  Also Spider-only.

## Security review (Phase 6, 2026-12-10)

- **XSS paths:** no `innerHTML`, `document.write`, or `eval` in any
  web JS (enforced by `test_frontend.py`); all external text via
  `textContent` / `createElement`; links via `safeUrl` (bug 20).
- **CSP:** strict meta on all 6 pages (`default-src 'self'`, no inline
  scripts/styles); zero console errors in the browser tests. The
  features1 port adds 3 pages (9 total): the map page's CSP is the
  one exception — it allows `img-src 'self' data: https://cdn.th.gl`
  for the documented tile hotlink (bug 30); the other two new pages
  keep the strict CSP.
- **Dependencies:** shipped Python is stdlib-only (verified by AST
  scan of all scripts); the tests are stdlib-only too since bug 27a
  (the manifest test reads PNG sizes from the IHDR chunk instead of
  Pillow). Shipped JS has zero dependencies (puppeteer-core is test-only).
- **Workflows:** CI `contents: read`; data workflows `contents: write`
  + `issues: write` (the minimum for committing data and filing
  failure Issues); deploy `contents: read` + `pages: write` +
  `id-token: write` (the minimum for Pages). No secrets anywhere, no
  `pull_request_target`, no third-party actions.
