# Test fixtures (Phase 3)

Saved pages / API responses used by `tests/test_pipeline.py` and by
`scripts/run.py --fixtures` (offline runs). Nothing here is fetched at
runtime by the pipeline; the runner only reads these files when
`--fixtures` is passed.

## Provenance

All files were fetched live once on 2026-12-10 (UTC) with the project's
User-Agent, from the public pages/APIs listed in `config/sources.yml`.

| File | Source | What it proves |
|---|---|---|
| `deltaforcetools/home-2026-12-10.html` | deltaforcetools.gg/ | Daily-code cards (`data-track-module="daily_codes"`, `card_name`, code + `YYYY/MM/DD` date). Codes: the verified Dec 10 set (0713/0402/0841/0239/0535/0020). |
| `aimsector/daily-door-codes-2026-12-10.html` | aimsector.com daily codes page | `<section id="door-N">` + `<h2>` map names + `font-mono` code + `<time datetime>` stamp. Same Dec 10 codes. |
| `dfloadout/daily-passwords-2026-12-10.html` | dfloadout.gg daily passwords | `data-daily-passwords` strip: "Updated 12/10/26, 7:00 AM" + Vietnamese map names + `dp-item__code`. Same Dec 10 codes. |
| `dfloadout/terms-2026-10-31.html` | dfloadout.gg Terms of Use | The terms as read for the Phase 3 check (bot ban is scoped to spam/fake interaction/ranking manipulation; no scraping ban). Kept for the record. |
| `steam/news-2026-12-10.json` | Steam News API, app 2507950, count=50 | 50 items, 38 official (`feed_type == 1`); the adapter keeps the 20 newest official items. |
| `senseos/weapon-builds-2026-12-10.html` | senseos.gg weapon builds index | Top-build cards (`dbt-fw`, `dbt-flabel`, `dbt-why`, `data-df-code`, `dbt-part` titles, `dbt-mode-*`). |
| `senseos/weapons-2026-12-10.html` | senseos.gg weapons list | 70 weapon cards (`data-dfw-card`, `data-dfx-open`, `dfw-name`, `dfw-meta`). |
| `dfbuilds/home-2026-12-10.html` | deltaforcebuilds.com/ | 69 gun cards in 7 class sections (`gun-card`, `gun-name`, `gun-meta`). |
| `dfbuilds/gun-21-ak-12-2026-12-10.html` | deltaforcebuilds.com/gun/21 | 91 feed-cards for AK-12; the first (93 likes) is the top build. |
| `hq/events-hq-2026-12-10.html` | playdeltaforce.com/events/hq/ | The official HQ page as plain urllib sees it: a ~6 KB JS shell with NO codes — the runner test that HQ cannot be a fetcher source. |

## Notes

- SenseOS fixtures were fetched **once** to write the adapter's parser
  tests. The scheduled SenseOS fetcher stays PAUSED (Terms §5 bans
  scraping); the adapter is disabled in `config/sources.yml` and the
  runner never fetches senseos.gg on a schedule.
- Fixture dates are 2026-12-10. Offline runs must pass
  `--today 2026-12-10` so the sources' own dates vote as fresh.
- "Page changed structure" fixtures (mutated copies) live in the test
  suite's setup, not here — they are generated from these files by the
  tests themselves (see `tests/test_pipeline.py`).
