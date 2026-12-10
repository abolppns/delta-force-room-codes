# Changelog

All notable changes to Delta Force Tracker. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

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
