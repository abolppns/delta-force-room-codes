#!/usr/bin/env python3
"""Delta Force Tracker — pipeline failure reporter (Phase 3).

Called by the update workflows (always, after the runner). It reads
data/failure-state.json and talks to GitHub with the `gh` CLI (which is
pre-installed on Actions runners and uses the workflow's GITHUB_TOKEN —
no extra secrets):

  * When a feed's consecutive-failure counter reaches the threshold (3),
    open a GitHub Issue titled "[pipeline] <feed> failing", or comment
    on the already-open one with the latest failure.
  * When the counter is back at 0 and an Issue is still open, close it
    with a "recovered" comment.

The Issue number is stored back into the failure-state file, so later
runs update the same Issue instead of opening a new one. If `gh` is
missing (local runs), the script prints what it would have done and
exits 0 — reporting must never fail the workflow by itself.
"""

import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts.core import failure  # noqa: E402

LABEL = "pipeline-failure"


def run_gh(*args, check=True):
    """Run `gh ...`, return stdout. Raises on failure (unless check=False)."""
    result = subprocess.run(
        ["gh", *args], capture_output=True, text=True, timeout=60)
    if check and result.returncode != 0:
        raise RuntimeError(f"gh {' '.join(args)} failed: {result.stderr.strip()}")
    return result.stdout


def find_open_issue(feed):
    """The open pipeline-failure Issue for this feed, or None."""
    out = run_gh("issue", "list", "--label", LABEL, "--state", "open",
                 "--json", "number,title")
    for issue in json.loads(out or "[]"):
        if feed in issue.get("title", ""):
            return issue["number"]
    return None


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--feed", required=True,
                    choices=["room-codes", "weapons-feed", "news-feed",
                             "all"])
    ap.add_argument("--state", default=str(ROOT / "data" / "failure-state.json"))
    ap.add_argument("--threshold", type=int, default=failure.THRESHOLD)
    args = ap.parse_args(argv)

    # --feed all (used by the Phase 8 health-check workflow): report
    # each feed in turn. A feed that needs no Issue is a no-op, and a
    # gh failure on one feed must not stop the others.
    feeds = (["room-codes", "weapons-feed", "news-feed"]
             if args.feed == "all" else [args.feed])
    worst = 0
    for feed in feeds:
        worst = max(worst, _report_one(args, feed))
    return worst


def _report_one(args, feed):
    state = failure.load_state(args.state)
    entry = state.get("feeds", {}).get(feed) or {}
    count = int(entry.get("consecutive_failures") or 0)
    issue_number = entry.get("issue_number")
    last_error = entry.get("last_error") or "unknown error"
    last_at = entry.get("last_failure_at") or "unknown time"

    # Below the threshold there is nothing to file — and no need for gh.
    if 0 < count < args.threshold:
        print(f"[ok] report_failure: {feed} failures={count} "
              f"(below threshold {args.threshold}); no issue filed")
        return 0

    try:
        run_gh("--version", check=True)
    except (OSError, RuntimeError) as exc:
        print(f"[warn] report_failure: gh CLI unavailable ({exc}); "
              f"feed={feed} failures={count} — no Issue filed")
        return 0

    try:
        return _report_with_gh(args, feed, state, entry, count,
                               issue_number, last_error, last_at)
    except (OSError, RuntimeError) as exc:
        # Reporting must never fail the workflow by itself.
        print(f"[warn] report_failure: gh failed ({exc}); "
              f"feed={feed} failures={count} — no Issue filed")
        return 0


def _report_with_gh(args, feed, state, entry, count, issue_number,
                    last_error, last_at):
    """The gh-dependent half of main(): close, open or update an Issue."""
    if count == 0:
        number = issue_number or find_open_issue(feed)
        if number:
            body = (f"Recovered: `{feed}` is succeeding again. "
                    f"Closing this Issue automatically.")
            run_gh("issue", "comment", str(number), "--body", body)
            run_gh("issue", "close", str(number))
            print(f"[ok] report_failure: closed issue #{number} ({feed} recovered)")
            entry["issue_number"] = None
            failure.save_state(args.state, state)
        else:
            print(f"[ok] report_failure: {feed} healthy, no open issue")
        return 0

    body = (f"The `{feed}` pipeline has failed {count} times in a row.\n\n"
            f"- Last failure: {last_at}\n"
            f"- Last error: `{last_error}`\n\n"
            f"The previous data is still published (fail-safe: nothing was "
            f"overwritten). Check the workflow run logs, then the source "
            f"pages — a changed page layout is the most common cause.\n"
            f"See docs/SOURCES.md for the source's robots.txt / terms.")
    number = issue_number or find_open_issue(feed)
    if number:
        run_gh("issue", "comment", str(number), "--body", body)
        print(f"[ok] report_failure: updated issue #{number} ({feed}, {count} failures)")
    else:
        out = run_gh("issue", "create",
                     "--title", f"[pipeline] {feed} failing ({count} consecutive failures)",
                     "--label", LABEL, "--body", body)
        url = out.strip()
        number = int(url.rstrip("/").rsplit("/", 1)[-1])
        print(f"[ok] report_failure: opened issue #{number} ({feed}, {count} failures)")
        entry["issue_number"] = number
        failure.save_state(args.state, state)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
