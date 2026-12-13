"""Single source of truth for feed staleness thresholds (#37.8).

news-feed is 336 h (14 days), not 48 h: `last_success_at` means "last
successful *update*" (scripts/core/write.py) — a run that finds no new
official announcement writes nothing, so the timestamp only moves when
Steam publishes, and official announcements arrive a few times a week
with multi-day gaps (observed 3-5 days in Dec 2026). At 48 h the health
check recorded false failures during a normal quiet stretch
(2026-12-13: last item 2026-12-10, failure at 57.7 h). Run failures are
still caught fast by the news workflow's own reporter (3 failed runs);
this threshold only backstops a workflow that stopped running entirely.
"""

MAX_AGE_HOURS = {"room-codes": 36, "weapons-feed": 168, "news-feed": 336}
