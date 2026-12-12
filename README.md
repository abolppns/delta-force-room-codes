# Delta Force Tracker

**A mobile-first Persian/English wiki for Delta Force: today's door codes, map hubs, keycards, operators, databases, builds, and official news — free, unofficial, no account.**

Live site: **https://abolppns.github.io/delta-force-room-codes/**

![Home on a phone (Persian, dark)](docs/screenshots/home-mobile-fa.png)
![Home on desktop (English, light)](docs/screenshots/home-desktop-en.png)
![Top builds on desktop (English, dark)](docs/screenshots/builds-desktop-en.png)

> **Unofficial fan project.** Delta Force Tracker is made by players, for players. It is not affiliated with, endorsed by, or connected to Team Jade, TiMi Studio, or Tencent. Delta Force and all game names, images, and trademarks belong to their owners.

## What it does

- **Door codes** — the six daily door codes (one per Operations map), published only when at least two of three public sources agree. Copy any code with one tap, or copy all six at once.
- **History** — past days' codes, newest first, for reference (a code only works on its own day).
- **Map hubs** — a hub per Operations map (Zero Dam, Layali Grove, Space City, Tide Prison, Brakkesh, AZ3) with overview, loot, codes, bosses, and 1,327 map markers in total.
- **Keycards** — all 100 keycards with rarity, value, and the room each one opens.
- **Operators** — all 18 operators with portraits and their four abilities each, in English and Persian.
- **Databases** — weapons, ammo, fishing, Black Site, collectibles, crafting, gear, and consumables, with filters and pagination.
- **Top builds** — the top community Gunsmith build for each weapon, with its code, parts list, and why it is picked. Filter by class and game mode, or search by weapon.
- **Weapons** — the full catalogue (70 weapons), with new weapons flagged.
- **Global search** — one search across codes, maps, keycards, operators, weapons, and the databases.
- **News** — official announcements from the Steam News API, newest first.
- **Works offline** — the site is a PWA: the last saved data stays available with a clear "you're offline" note.
- **Persian + English** — full RTL/LTR support, Persian is the default, with Persian numbers and times.

## How it updates

There is no server and no database. GitHub Actions fetches public pages and APIs on a schedule, validates the result against a versioned JSON Schema, and commits the JSON files only when the content actually changed. The site reads those files.

| Feed | Schedule | Rule |
|---|---|---|
| Door codes | every 30 min | published only on **2-of-3 agreement** (deltaforcetools.gg + aimsector.com + dfloadout.gg); on disagreement the previous verified codes stay and the feed is marked `conflict` |
| News | every 6 h | official Steam announcements only (20 newest) |
| Weapons / builds | paused | the weapons feed is off (see the build-source note below); the last good content stays published and says so |

**Fail-safe:** on any fetch, parse, or validation failure the previous data is kept, the run exits non-zero, and after 3 consecutive failures an Issue is opened automatically. Garbage is never published. Daily code history lives in `data/history/YYYY-MM.json` (with `data/history/index.json` listing the months). A separate **health check** runs every 6 hours and catches feeds that went stale without a failing run — see `docs/MAINTENANCE.md`.

**Honest limits:** the exact daily reset time is not officially published (observed around midnight UTC) — the site says so and never invents one. There are no live market prices and no boss respawn timer: no reliable public source exists for either.

## Data sources and credits

| Data | Sources |
|---|---|
| Door codes | [deltaforcetools.gg](https://deltaforcetools.gg/), [aimsector.com](https://www.aimsector.com/games/deltaforce/daily-door-codes), [dfloadout.gg](https://dfloadout.gg/en/mat-khau-hang-ngay) — checked against the official [Delta Force HQ Tool Station](https://www.playdeltaforce.com/events/hq/). [deltaforce.codes](https://deltaforce.codes/) is a non-voting monitor: fetched every run, logged, never decides anything. |
| Builds | [SenseOS](https://senseos.gg/) and [DF Builds](https://deltaforcebuilds.com/) (see note below) |
| News | [Steam News API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2507950) (app 2507950, no key) |

**Build-source note:** SenseOS's Terms ban scraping. We asked: image use was permitted (with credit, recorded in `docs/SOURCES.md`), weapon data was refused — so the weapons feed stays **off** and keeps its last good content. DF Builds is wired as a second source and stays disabled pending permission. See `docs/SOURCES.md` for the full audit, risk ratings, and permission status of every source.

Map icons and interface icons are drawn by us. Operator portraits and map/boss art are stored locally with credit — the site never hotlinks other sites' images (the documented exception is `cdn.th.gl` map tiles).

## JSON output (public, no key needed)

The feeds are plain JSON under `data/` — free for anyone to read:

`data/room-codes.json` (excerpt):
```json
{
  "schema_version": 1,
  "status": "verified",
  "generated_at": "2026-12-10T01:08:33Z",
  "codes": [
    {
      "map": "Zero Dam",
      "code": "0713",
      "valid_from": "2026-12-10",
      "valid_until": null,
      "sources": ["deltaforcetools", "aimsector"],
      "status": "verified"
    }
  ]
}
```

`data/weapons-feed.json` (excerpt — one top build):
```json
{
  "schema_version": 1,
  "status": "verified",
  "counts": { "weapons": 70, "top_builds": 39, "new_weapons": 0 },
  "top_builds": [
    {
      "weapon": "CI-19 Assault Rifle",
      "slug": "ci-19",
      "mode": "warfare",
      "code": "CI-19 Assault Rifle-Warfare-6HLOANO09MFFCME3G7LT2",
      "parts": ["Muzzle: Sandstorm Vertical Compensator", "..."],
      "source": "senseos"
    }
  ]
}
```

`data/news-feed.json` (excerpt):
```json
{
  "schema_version": 1,
  "status": "verified",
  "counts": { "items": 20, "events": 10, "updates": 5 },
  "items": [
    {
      "id": "1851095567586660",
      "title": "G.T.I. Security | Notice of penalties for violations",
      "url": "https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1851095567586660",
      "date": "2026-12-07T09:25:41Z",
      "kind": "news"
    }
  ]
}
```

Schemas live in `schemas/`; RSS feeds for news and new weapons in `feeds/` (`news.xml`, `weapons.xml`). The feed status of each feed (last good update, state) is shown on the About page of the site.

## Run it locally

Requirements: Python 3.12 and a browser. No build step, no dependencies to install (the pipeline is standard-library only).

```bash
git clone https://github.com/abolppns/delta-force-room-codes.git
cd delta-force-room-codes

# The site (serves web/ + data/):
python3 -m http.server 8000
# open http://localhost:8000/web/index.html

# The pipeline, offline, against saved fixtures:
python3 scripts/run.py --feed all --fixtures tests/fixtures --today 2026-12-10 --dry-run

# The pipeline, live (fetches the real sources):
python3 scripts/run.py --feed room-codes

# Tests (350+ tests, incl. real-browser checks — needs Chrome for Testing):
python3 -m unittest discover -s tests -v

# RSS feeds:
python3 scripts/generate_feeds.py
```

## Project layout

```
config/sources.yml      source registry (what to fetch, who votes, enabled?)
schemas/                versioned JSON Schemas for every feed
scripts/core/           fetcher, HTML parser, voting, validation, atomic writes
scripts/adapters/       one adapter per source (fetch -> parse -> normalize)
scripts/run.py          the pipeline runner (vote -> validate -> write)
scripts/check_health.py staleness monitor (see docs/MAINTENANCE.md §1)
scripts/generate_feeds.py  RSS generator (news + new weapons)
scripts/report_failure.py  opens/updates a GitHub Issue after 3 failures
data/                   the published feeds + data/history/YYYY-MM.json
web/                    the static site (HTML/CSS/JS, PWA, fa/en)
feeds/                  RSS (news.xml, weapons.xml)
tests/                  fixtures + test suites + browser smoke tests
docs/                   PRODUCT.md, SOURCES.md, ARCHITECTURE.md, DESIGN.md,
                        BUGS.md, ROADMAP.md, PROGRESS.md, RELEASE.md,
                        MAINTENANCE.md
.github/workflows/      data updates, health check, site deploy, CI
```

Adding a source means adding an adapter + a registry entry + a fixture + a test — never a core change. See `docs/ARCHITECTURE.md` §10 and `MAINTENANCE.md` (Phase 8).

## Recent changes

- **2026-12-12 — big move:** seamless music (soft navigation, music no longer cuts between pages) + all-rights-reserved license, 16 Telegram news drafts approved (24 approved total, 19 rejected), Warfare hub + 14 «در حال تکمیل» map pages, assistant hybrid model wiring (GLM-4.7-Flash via Cloudflare Workers AI proxy, **disabled by default** — Iran eligibility unconfirmed), BotFather + private-repo guides, CI root-cause fixes (frozen pipeline fixtures, runtime-derived browser smoke). SW cache `dft-v13`.

- **2026-12-12 — data-pipeline hardening:** ASCII-only digit validation at every layer, history validated before it is written, a no-change guard for conflict runs, dfloadout date-order resolution, one shared provenance status vocabulary, and stable Steam news ids (PR #45, #46).
- **2026-12-12 — pipeline cleanup + motion polish:** the core no longer depends on `tests/`, the hand-rolled YAML parser and retry/`Retry-After` handling were fixed, and the site gained skeleton shimmer, copy feedback on the code itself, a fading drawer backdrop with focus trap, a soft theme transition, and staggered card entrances — all respecting `prefers-reduced-motion`.
- **2026-12-11 — photos + Fixes 7–9:** operator renders, map banners, boss photos, and an og:image; door codes and global search on the home page, bottom navigation, per-page titles/Open Graph, Persian numbers, pagination, and compact tap-to-expand cards.

## Roadmap

- **Telegram Mini App** — a codes page for use inside Telegram (`web/miniapp.html`); bot menu connection is the remaining step (`docs/BOTFATHER-FA.md`, starting with finding the bot username via `/mybots`).
- **Telegram news + assistant** — categorized, deduplicated news from six public Telegram channels (draft-approved before publishing) and a site-data assistant page; see `docs/telegram-news-fa.md` and `docs/ai-assistant.md`.
- **Warfare maps** — hub + 14 map pages shipped as an honest «در حال تکمیل» skeleton (typographic cards, no invented data); filling them waits on in-game screenshots (`docs/warfare-screenshots-fa.md`).
- **Mobile map controls and header settings**, then a local Vazirmatn font, manifest shortcuts, and favorites.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports and new-source suggestions are welcome as GitHub Issues — use the templates (wrong code, new weapon, bug, feature).

## License

Copyright (c) 2026 abolppns (Spider). **All rights reserved** — see [LICENSE.md](LICENSE.md). No copying, redistribution, or reuse of the code, design, data compilations, or summaries without prior written permission. Game assets, game names, trademarks, and third-party data belong to their respective owners and are credited in `docs/SOURCES.md`.

## Takedown and contact

If you own content shown here and want it removed, open an issue at <https://github.com/abolppns/delta-force-room-codes/issues> — we answer within 7 days.
