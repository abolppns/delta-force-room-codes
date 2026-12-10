# Delta Force — Daily Room Codes Feed

Public JSON feed of the daily "password room" door codes for Delta Force
Operations maps, updated automatically by GitHub Actions.

## Files

| File | What it is |
|---|---|
| `room-codes.json` | The live feed. The v2.0 page reads this file (see `FEED_URL`). |
| `scripts/fetch_room_codes.py` | The scraper (Python stdlib only, no secrets, no API keys). |
| `.github/workflows/update-room-codes.yml` | Runs the scraper every 30 minutes and commits `room-codes.json` when it changes. |

## How it works

1. The scraper reads the two public mirror pages
   (`deltaforcetools.gg` and `aimsector.com`) and extracts the
   (map name → 4-digit code) pairs from their page structure.
2. Both sources must agree on all 6 maps — if they disagree, nothing is
   written and the previous `room-codes.json` is kept. If only one source
   is reachable, its codes are written with status `"unverified"`.
3. The workflow commits the new `room-codes.json`; the page fetches it from
   `https://raw.githubusercontent.com/<user>/<repo>/main/room-codes.json`.

## Feed format

```json
{
  "updated_at": "2026-12-09T23:22:22Z",
  "source": "deltaforcetools.gg + aimsector.com",
  "status": "verified",
  "rotation_note": "Codes rotate daily around 19:35 Tehran time (00:05 Beijing).",
  "codes": [
    { "map": "Zero Dam", "code": "9669", "fetched_at": "...", "source": "...", "status": "verified" }
  ]
}
```

## Setup

See [README-setup-fa.md](README-setup-fa.md) (Persian, step by step).

## License

MIT. The codes themselves are facts published by the mirror sites; the
official source of truth is the Delta Force HQ Tool Station
(`playdeltaforce.com/events/hq`).
