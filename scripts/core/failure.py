"""Delta Force Tracker — failure state (Phase 3).

The runner records every run's outcome per feed in data/failure-state.json
(committed by the workflows, so the counter survives across runs):

  { "version": 1,
    "feeds": { "<feed>": {
        "consecutive_failures": 0,
        "last_failure_at": "<iso>" | null,
        "last_error": "<text>" | null,
        "issue_number": <int> | null } } }

A success resets the counter. A failure increments it. When the counter
reaches the threshold (3), scripts/report_failure.py opens (or updates)
a GitHub Issue — the runner itself never talks to GitHub.
"""

import json
from pathlib import Path

from .write import atomic_write, canonical_json, read_json

THRESHOLD = 3


def load_state(path):
    """Read the failure-state file; missing/corrupt -> an empty state."""
    data = read_json(path)
    if not isinstance(data, dict) or data.get("version") != 1:
        return {"version": 1, "feeds": {}}
    feeds = data.get("feeds")
    if not isinstance(feeds, dict):
        return {"version": 1, "feeds": {}}
    return {"version": 1, "feeds": feeds}


def _entry(state, feed):
    feeds = state.setdefault("feeds", {})
    entry = feeds.setdefault(feed, {
        "consecutive_failures": 0,
        "last_failure_at": None,
        "last_error": None,
        "issue_number": None,
    })
    return entry


def record_success(state, feed):
    """A feed run succeeded (or was a deliberate pause): reset the counter."""
    entry = _entry(state, feed)
    entry["consecutive_failures"] = 0
    entry["last_failure_at"] = None
    entry["last_error"] = None
    # issue_number is kept: the Issue stays as a record, and the reporter
    # closes it when it sees the counter back at 0.
    return entry


def record_failure(state, feed, error, now_iso):
    """A feed run failed: increment the counter. Returns the new count."""
    entry = _entry(state, feed)
    entry["consecutive_failures"] = int(entry.get("consecutive_failures") or 0) + 1
    entry["last_failure_at"] = now_iso
    entry["last_error"] = str(error)[:500]
    return entry["consecutive_failures"]


def save_state(path, state):
    """Atomically write the failure-state file."""
    atomic_write(path, canonical_json(state))


def needs_issue(state, feed, threshold=THRESHOLD):
    """True when a feed's failure counter reached the threshold."""
    entry = state.get("feeds", {}).get(feed) or {}
    return int(entry.get("consecutive_failures") or 0) >= threshold
