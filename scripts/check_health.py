#!/usr/bin/env python3
"""Delta Watch — health check (Phase 8).

The data workflows already record a failure when a run fails. This
script covers the case they cannot see: the workflow did not run at
all (Actions disabled, schedule missed, commit step broken), or a feed
went stale without a failing run. It reads every feed file, checks its
status and the age of last_success_at against the feed's max age
(ARCHITECTURE.md §7), and:

  * prints one line per feed (healthy / stale / missing / bad status),
  * records a failure in data/failure-state.json for each unhealthy
    feed (so the normal Issue path in scripts/report_failure.py opens
    an Issue after 3 consecutive bad checks), and a success for each
    healthy feed (resetting the counter),
  * exits 0 when every feed is healthy, 1 otherwise,
  * optionally POSTs a short alert to a webhook URL (Discord/Telegram
    compatible JSON: {"text": ...}) when --webhook-url is given. The
    workflow passes it from the HEALTH_WEBHOOK_URL repo secret, if
    Spider configures one; with no secret the step is skipped and the
    Issue is the only alert. No secret ever lives in this repo.

Run locally:

  python3 scripts/check_health.py --data-dir data
  python3 scripts/check_health.py --data-dir data --webhook-url https://...

Max ages (ARCHITECTURE.md §7): room-codes 36 h, weapons-feed 168 h
(7 days — the feed only refreshes daily and may be paused), news-feed
336 h (14 days — official announcements are sparse and
`last_success_at` only moves on a new item, see feedmeta.py). A feed is
also unhealthy when its status is "conflict" or when its file is
missing or unreadable.

Room codes get one sharper check (2026-12-13, reviewer suggestion):
codes rotate around midnight UTC, so if every code's valid_from is
before today (UTC) and the 90-minute grace after midnight has
passed, the rotation was missed — unhealthy immediately, instead of
waiting for the 36 h max age. With the hourly health workflow and
the 3-failure Issue threshold, a missed rotation opens an Issue
within about 3 hours, and the codes workflow itself already files
after 3 failed runs (~90 minutes).
"""

import argparse
import os
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts.core import failure  # noqa: E402
from scripts.core.feedmeta import MAX_AGE_HOURS  # noqa: E402
from scripts.core.write import atomic_write, canonical_json, read_json  # noqa: E402

FEEDS = {name: {"file": f"{name}.json", "max_age_hours": hours}
         for name, hours in MAX_AGE_HOURS.items()}

BAD_STATUSES = ("conflict",)


def _parse_time(value):
    """Parse an ISO-8601 UTC timestamp; None when unparseable."""
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def check_feeds(data_dir, now=None):
    """Check every feed. Returns {feed: (healthy, reason)}.

    Pure except for the filesystem reads: no state is written here,
    so tests can call it directly.
    """
    now = now or datetime.now(timezone.utc)
    result = {}
    for feed, spec in FEEDS.items():
        path = Path(data_dir) / spec["file"]
        data = read_json(path)
        if data is None:
            result[feed] = (False, f"missing file: {spec['file']}")
            continue
        status = data.get("status")
        if status == "paused":
            # Intentionally switched off (e.g. weapons feed): a paused
            # feed is a decision, not an outage — never a failure,
            # however old last_success_at gets.
            result[feed] = (True, "status paused (intentionally off)")
            continue
        if status in BAD_STATUSES:
            result[feed] = (False, f"status is {status}")
            continue
        if feed == "room-codes":
            valid_froms = [c.get("valid_from")
                           for c in data.get("codes") or []
                           if isinstance(c, dict)]
            today = now.date().isoformat()
            grace_passed = (now.hour, now.minute) >= (1, 30)
            if (valid_froms and grace_passed
                    and all(v and v < today for v in valid_froms)):
                result[feed] = (
                    False,
                    f"codes not rotated: valid_from {max(valid_froms)} "
                    f"is before today {today} (UTC), status {status}")
                continue
        last_success = _parse_time(data.get("last_success_at"))
        if last_success is None:
            result[feed] = (False, "no last_success_at")
            continue
        age_hours = (now - last_success).total_seconds() / 3600
        if age_hours > spec["max_age_hours"]:
            result[feed] = (
                False,
                f"last_success_at is {age_hours:.1f}h old "
                f"(max {spec['max_age_hours']}h), status {status}")
            continue
        result[feed] = (True, f"status {status}, "
                         f"last success {age_hours:.1f}h ago")
    return result


def post_webhook(url, message, timeout=10):
    """POST {"text": message} to a webhook URL. Raises on failure."""
    payload = json.dumps({"text": message}).encode("utf-8")
    request = urllib.request.Request(
        url, data=payload,
        headers={"Content-Type": "application/json",
                 "User-Agent": "DeltaForceTracker/1.0"},
        method="POST")
    with urllib.request.urlopen(request, timeout=timeout) as resp:
        return resp.status


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default="data")
    parser.add_argument("--webhook-url",
                        default=os.environ.get("HEALTH_WEBHOOK_URL") or None,
                        help="Optional alert webhook (Discord/Telegram). "
                             "Default: $HEALTH_WEBHOOK_URL (the workflow "
                             "passes the secret via env, not argv).")
    parser.add_argument("--now", default=None,
                        help="ISO-8601 UTC 'now' override (tests / "
                             "replaying a check); default: real clock.")
    parser.add_argument("--state-file", default=None,
                        help="Failure-state file (default: "
                             "<data-dir>/failure-state.json).")
    args = parser.parse_args(argv)

    data_dir = Path(args.data_dir)
    state_path = Path(args.state_file) if args.state_file \
        else data_dir / "failure-state.json"
    now = _parse_time(args.now) if args.now else datetime.now(timezone.utc)
    if now is None:
        parser.error(f"--now is not ISO-8601: {args.now}")
    now_iso = now.isoformat().replace("+00:00", "Z")

    results = check_feeds(data_dir, now=now)
    state = failure.load_state(state_path)
    unhealthy = []
    for feed, (healthy, reason) in results.items():
        if healthy:
            print(f"[ok] {feed}: {reason}")
            failure.record_success(state, feed)
        else:
            print(f"[error] {feed}: {reason}")
            count = failure.record_failure(state, feed, reason, now_iso)
            print(f"[error] {feed}: consecutive failures: {count}")
            unhealthy.append((feed, reason, count))
    failure.save_state(state_path, state)

    if unhealthy and args.webhook_url:
        lines = ["Delta Watch health alert:"]
        for feed, reason, count in unhealthy:
            lines.append(f"- {feed}: {reason} (failure #{count})")
        try:
            status = post_webhook(args.webhook_url, "\n".join(lines))
            print(f"[ok] webhook posted (HTTP {status})")
        except (urllib.error.URLError, OSError) as exc:
            # The webhook is best-effort: the Issue path is the alert
            # that matters. Never fail the check itself over it.
            print(f"[warn] webhook failed: {exc}", file=sys.stderr)
    return 1 if unhealthy else 0


if __name__ == "__main__":
    raise SystemExit(main())
