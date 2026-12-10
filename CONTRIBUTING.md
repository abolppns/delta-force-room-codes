# Contributing to Delta Force Tracker

Thanks for helping. This is a small, principled project — the rules below
exist so the tool stays honest, legal, and offline-friendly. Please read
them before opening a pull request.

## How to help

- **Report a wrong code** — use the "Wrong door code" issue template (map, code shown, correct code, source, date). We check against the official HQ Tool Station.
- **Report a new weapon** — use the "New weapon" template.
- **Report a bug** — use the "Bug report" template (page, device/browser, what happened, what should have happened, steps).
- **Suggest a feature** — use the "Feature request" template.
- **Add a source** — the most valuable contribution. See below.

## Adding a new source (the <1 hour path)

1. **Check first:** read the source's `robots.txt` and Terms of Use. If they ban scraping or republication, do not add it — open an issue about it instead so we can ask for permission.
2. **Write an adapter** in `scripts/adapters/` (fetch → parse → normalize; structure-based parsing only, never blind regex on raw HTML). An adapter never writes a file, never decides a status, never talks to another adapter.
3. **Save a real page** as a fixture under `tests/fixtures/<source>/` and write a parser test — including a "page changed structure" case (the adapter must return nothing, not garbage).
4. **Register it** in `config/sources.yml` (no core change). Start with `enabled: false` until its terms are confirmed.
5. **Document it** in `docs/SOURCES.md` (terms summary, risk, contact) and the About page credits.
6. **Run the tests** — see below. If the source is a door-code voter, the 2-of-3 voting and freshness rules in `docs/ARCHITECTURE.md` §5 apply unchanged.

See `docs/ARCHITECTURE.md` §10 for the full guide.

## Code rules (non-negotiable)

- **Python 3.12, standard library only** for the pipeline. No new dependencies without a logged reason.
- **No cheats, no game-file access, no memory reading.** Only public web pages and public APIs. No backend, no paid services, no secrets anywhere.
- **Fail-safe:** on any fetch/parse/validation failure, keep the previous data and exit non-zero. Never publish garbage.
- **Frontend:** external text is rendered with `textContent` only — never `innerHTML`. No third-party scripts, no hotlinked images (local webp only, with alt text). Every user-facing string needs both a Persian (`web/i18n/fa.json`) and an English (`web/i18n/en.json`) version, with identical keys.
- **Every bug fixed gets a regression test**, and the bug goes in `docs/BUGS.md`.
- **Respect sources:** clear User-Agent, low request rate, sources credited in the UI and README.

## Running the tests

```bash
python3 -m unittest tests.test_pipeline tests.test_design tests.test_frontend -v
python3 tests/validate.py --all
python3 scripts/generate_feeds.py   # must print "no changes" on a second run
```

The browser tests need Chrome for Testing (`CHROME_PATH` env, or install
via `npx --yes @puppeteer/browsers install chrome@stable`); they skip
gracefully without it, but a PR that touches the frontend should have
them run — CI runs everything on every push.

## Pull requests

- One change per PR, with a clear description of what and why.
- Keep the docs in step: if you change a behavior, update the matching
  doc (`docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/PRODUCT.md`).
- Do not commit `tests/node_modules/`, `__pycache__/`, or `_site/`
  (see `.gitignore`).
- Do not include API keys, tokens, or any secret. There are none in
  this project and there must never be.
