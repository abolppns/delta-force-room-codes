#!/usr/bin/env python3
"""Delta Watch — pipeline runner (Phase 3).

Runs one feed (or all feeds): for each enabled source, fetch -> parse ->
normalize, then the core votes / validates / writes atomically — only
when the content actually changed. On any failure the previous file is
kept exactly as it was and the run exits non-zero. Never publishes garbage.

Exit codes:
  0  ok — published, no change, or a deliberate pause (all sources
     disabled). A pause is logged, not a failure.
  1  fetch / parse / validation failure, or all sources stale.
     Previous data kept.
  2  door-code sources disagree (conflict). Previous data kept, the feed
     is marked `conflict`, the split is logged.

Usage:
  python3 scripts/run.py --feed room-codes
  python3 scripts/run.py --feed all --dry-run
  python3 scripts/run.py --feed weapons-feed --fixtures tests/fixtures
  python3 scripts/run.py --feed room-codes --today 2026-12-10

--fixtures runs fully offline against saved pages (tests + local checks):
registry URLs are mapped onto fixture files, and any /gun/<id> URL onto
the saved gun-page fixture. --today overrides "today" (UTC) so fixture
dates vote as fresh.
"""

import argparse
import copy
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts.adapters import create_adapter  # noqa: E402
from scripts.core import compat, failure, validate, vote, write as core_write  # noqa: E402
from scripts.core.config import ConfigError, load_registry  # noqa: E402
from scripts.core.translate import translate_fa  # noqa: E402
from scripts.core.http import FetchError, PoliteFetcher  # noqa: E402

FEEDS = {
    "room-codes": {
        "schema": "room-codes.schema.json",
        "file": "room-codes.json",
        "kind": "door-codes",
    },
    "weapons-feed": {
        "schema": "weapons-feed.schema.json",
        "file": "weapons-feed.json",
        "kind": "builds",
    },
    "news-feed": {
        "schema": "news-feed.schema.json",
        "file": "news-feed.json",
        "kind": "news",
    },
}

# Max age after which a feed's last_success_at counts as stale on the
# frontend (Phase 5 reads these constants from the feed files' own
# max-age table; they are documented here for the runner's log lines).
from scripts.core.feedmeta import MAX_AGE_HOURS  # noqa: E402,F401  (single source, #37.8)

# Fixtures were captured on FIXTURE_TODAY; offline runs/tests must pass
# --today FIXTURE_TODAY so fixture dates vote as fresh (#37.9).
FIXTURE_TODAY = "2026-12-10"

# --fixtures manifest: registry URL -> fixture file (relative to the
# fixtures dir). Gun pages map by URL prefix (see FixtureFetcher).
FIXTURE_FILES = {
    "https://deltaforcetools.gg/":
        f"deltaforcetools/home-{FIXTURE_TODAY}.html",
    "https://www.aimsector.com/games/deltaforce/daily-door-codes":
        f"aimsector/daily-door-codes-{FIXTURE_TODAY}.html",
    "https://dfloadout.gg/en/mat-khau-hang-ngay":
        f"dfloadout/daily-passwords-{FIXTURE_TODAY}.html",
    "https://deltaforce.codes/":
        f"deltaforcecodes/home-{FIXTURE_TODAY}.html",
    "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2507950&count=50&maxlength=1000":
        f"steam/news-{FIXTURE_TODAY}.json",
    "https://senseos.gg/wiki/delta-force/weapon-builds/":
        f"senseos/weapon-builds-{FIXTURE_TODAY}.html",
    "https://senseos.gg/wiki/delta-force/weapons/":
        f"senseos/weapons-{FIXTURE_TODAY}.html",
    "https://deltaforcebuilds.com/":
        f"dfbuilds/home-{FIXTURE_TODAY}.html",
}
FIXTURE_PREFIXES = {
    "https://deltaforcebuilds.com/gun/":
        f"dfbuilds/gun-21-ak-12-{FIXTURE_TODAY}.html",
}


class FixtureFetcher:
    """Offline fetcher: registry URLs -> saved fixture files."""

    def __init__(self, fixtures_dir):
        self.dir = Path(fixtures_dir)

    def fetch(self, url):
        rel = FIXTURE_FILES.get(url)
        if rel is None:
            for prefix, pref_rel in FIXTURE_PREFIXES.items():
                if url.startswith(prefix):
                    rel = pref_rel
                    break
        if rel is None:
            raise FetchError(f"no fixture for {url}")
        path = self.dir / rel
        if not path.exists():
            raise FetchError(f"fixture missing: {path}")
        return path.read_bytes()


def log(msg):
    print(msg, file=sys.stderr)


def utcnow_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def today_utc(today_override=None):
    if today_override:
        return today_override
    return datetime.now(timezone.utc).date().isoformat()


class Runner:
    def __init__(self, registry, data_dir, root_dir, dry_run=False,
                 today=None):
        self.registry = registry
        self.data_dir = Path(data_dir)
        self.root_dir = Path(root_dir)
        self.dry_run = dry_run
        self.today = today_utc(today)
        self.now = utcnow_iso()

    # -- feed plumbing ---------------------------------------------------
    def _v1_path(self, feed):
        return self.data_dir / FEEDS[feed]["file"]

    def _v0_path(self, feed):
        return self.root_dir / FEEDS[feed]["file"]

    def _schema_path(self, feed):
        return ROOT / "schemas" / FEEDS[feed]["schema"]

    def _write_feed(self, feed, new_data, reason):
        """Validate, then atomically write v1 + v0 mirror. Returns True."""
        validate.check_or_raise(new_data, self._schema_path(feed))
        if self.dry_run:
            log(f"[dry-run] {feed}: would write ({reason})")
            return True
        core_write.atomic_write(
            self._v1_path(feed), core_write.canonical_json(new_data))
        mirror = compat.CONVERTERS[feed](new_data)
        core_write.atomic_write(
            self._v0_path(feed), core_write.canonical_json(mirror))
        log(f"[ok] {feed}: wrote v1 + v0 mirror ({reason})")
        return True

    def _previous(self, feed):
        return core_write.read_json(self._v1_path(feed))

    def _envelope(self, feed, status, sources, previous):
        """Base v1 envelope; last_success_at is kept unless publishing."""
        return {
            "schema_version": 1,
            "generated_at": self.now,
            "last_success_at": (previous or {}).get("last_success_at", self.now),
            "status": status,
            "sources": sources,
        }

    # -- room codes ------------------------------------------------------
    def run_room_codes(self, fetcher):
        feed = "room-codes"
        sources = self.registry.enabled("door-codes")
        results = []
        for entry in sources:
            try:
                adapter = create_adapter(entry, fetcher)
                # `today` is forwarded only to adapters that opt in
                # (accepts_today) — the dfloadout adapter needs it to
                # resolve the M/D vs D/M date-order ambiguity (#2).
                items, metadata = adapter.run(today=self.today)
                codes = {i["map"]: i["code"] for i in items}
                results.append({
                    "source_id": entry.id, "ok": True, "codes": codes,
                    "source_date": metadata.get("source_date"),
                    "fetched_at": metadata.get("fetched_at", self.now),
                    "voter": entry.voter,
                })
                log(f"[ok] {entry.id}: {len(codes)} codes, "
                    f"source_date={metadata.get('source_date')}")
                for warning in metadata.get("warnings") or []:
                    log(f"[warn] {entry.id}: {warning}")
            except Exception as exc:  # noqa: BLE001 - one source failing
                # must not kill the other voters.
                results.append({
                    "source_id": entry.id, "ok": False, "codes": None,
                    "source_date": None, "fetched_at": self.now,
                    "error": str(exc), "voter": entry.voter,
                })
                log(f"[warn] {entry.id}: failed: {exc}")

        # Only voters decide the outcome (ARCHITECTURE.md §5). Monitors
        # (voter: false) are fetched, recorded in provenance, and their
        # agreement is logged — they can never publish, outvote, or
        # trigger a conflict. The voter flag existed in the registry
        # since Phase 2 but the runner ignored it until Phase 8, when
        # the first monitor (deltaforcecodes) was added.
        voter_results = [r for r in results if r["voter"]]
        monitor_results = [r for r in results if not r["voter"]]
        outcome, codes, detail = vote.vote_door_codes(voter_results, self.today)
        self._log_monitors(monitor_results, codes)
        provenance = []
        for res in results:
            # One shared classifier for vote + provenance (#26): the
            # published sources array must use the same vocabulary as
            # the vote detail (ok / stale / incomplete / failed).
            status = vote.classify_result(res, self.today)
            provenance.append({
                "id": res["source_id"],
                "url": self.registry.get(res["source_id"]).url,
                "fetched_at": res["fetched_at"],
                "status": status,
                **({"source_date": res["source_date"]}
                   if res.get("source_date") else {}),
            })
        previous = self._previous(feed)

        if detail.get("outvoted"):
            log(f"[warn] {feed}: outvoted by the 2-of-3 majority: "
                f"{detail['outvoted']} (split: {detail.get('split')})")
        if outcome in ("verified", "unverified"):
            agreeing = [r["source_id"] for r in voter_results
                        if r["ok"] and r.get("source_date") == self.today
                        and vote.is_complete(r["codes"])
                        and r["codes"] == codes]
            changed = self._codes_changed(previous, codes, outcome, agreeing)
            if not changed:
                log(f"[ok] {feed}: no change ({outcome}); nothing written")
                # The history entry may still be missing (e.g. the file
                # predates history); record it if so — update_history is
                # a no-op when the day is already recorded identically.
                self._record_history(outcome, codes, agreeing)
                return 0
            new_data = self._envelope(feed, outcome, provenance, previous)
            new_data["last_success_at"] = self.now
            new_data["rotation_note"] = compat.ROTATION_NOTE
            new_data["codes"] = [
                {
                    "map": m,
                    "code": codes[m],
                    "valid_from": self.today,
                    "valid_until": None,
                    "sources": agreeing,
                    "status": outcome,
                    "fetched_at": self.now,
                }
                for m in vote.MAPS
            ]
            self._write_feed(feed, new_data, f"{outcome}, {len(agreeing)} sources agree")
            self._record_history(outcome, codes, agreeing)
            return 0

        if outcome == "conflict":
            log(f"[error] {feed}: sources disagree: {detail.get('split')}")
            if previous is not None:
                new_data = copy.deepcopy(previous)
                new_data["status"] = "conflict"
                new_data["sources"] = provenance
                for code in new_data["codes"]:
                    code["status"] = "conflict"
                # No-change guard (issue #9): a persisting conflict must
                # not produce a commit on every scheduled run. Compare
                # with the volatile timestamps (generated_at + per-source
                # fetched_at) removed; write only when something real
                # changed (e.g. a different source state, not just time).
                if self._volatile_changed(previous, new_data):
                    new_data["generated_at"] = self.now
                    self._write_feed(feed, new_data,
                                     "conflict, previous data kept")
                else:
                    log(f"[skip] {feed}: conflict unchanged; nothing written")
            return 2

        # stale / no-data / single-source: keep the previous file, mark
        # it stale if we have one. "single-source" = exactly one fresh
        # voter; one voice never publishes (2-of-3 rule, vote.py).
        log(f"[error] {feed}: no fresh majority ({outcome}); "
            f"fresh={detail['fresh']}, stale={detail['stale']}, "
            f"failed={detail['failed']}, incomplete={detail['incomplete']}")
        if previous is not None and previous.get("status") != "stale":
            new_data = copy.deepcopy(previous)
            new_data["status"] = "stale"
            new_data["generated_at"] = self.now
            new_data["sources"] = provenance
            for code in new_data["codes"]:
                code["status"] = "stale"
            self._write_feed(feed, new_data, "all sources stale, previous data kept")
        return 1

    def _log_monitors(self, monitor_results, winning_codes):
        """Log what the non-voting monitors saw. Informational only:
        a monitor can never change the outcome, the published codes, or
        the exit code. A disagreeing monitor is a signal to check the
        sources by hand (official HQ), not a conflict."""
        for res in monitor_results:
            sid = res["source_id"]
            if not res["ok"]:
                log(f"[monitor] {sid}: failed ({res.get('error')})")
                continue
            codes = res.get("codes") or {}
            if not vote.is_complete(codes):
                log(f"[monitor] {sid}: incomplete "
                    f"({len(codes)} maps); ignored")
                continue
            if res.get("source_date") != self.today:
                log(f"[monitor] {sid}: stale "
                    f"(source_date={res.get('source_date')}); ignored")
                continue
            if winning_codes is None:
                log(f"[monitor] {sid}: fresh but no winning codes to "
                    f"compare (voters produced none)")
                continue
            differing = [m for m in vote.MAPS
                         if codes[m] != winning_codes[m]]
            if not differing:
                log(f"[monitor] {sid}: agrees (6/6)")
            else:
                log(f"[monitor] {sid}: DISAGREES on "
                    f"{', '.join(differing)} — check the official HQ")

    def _codes_changed(self, previous, codes, outcome, agreeing):
        if previous is None:
            return True
        old_codes = {c["map"]: c["code"] for c in previous.get("codes", [])}
        if old_codes != codes:
            return True
        if previous.get("status") != outcome:
            return True
        old_sources = sorted(
            {s for c in previous.get("codes", []) for s in c.get("sources", [])})
        return old_sources != sorted(agreeing)

    @staticmethod
    def _volatile_changed(old, new):
        """True when two feed envelopes differ beyond volatile timestamps.

        Used by the conflict branch (issue #9): generated_at and the
        per-source fetched_at change on every run by design, so they are
        stripped from both sides before comparing canonical JSON. If the
        remaining state is identical, a persisting conflict writes
        nothing instead of committing timestamp-only churn.
        """
        def normalized(doc):
            data = copy.deepcopy(doc or {})
            data.pop("generated_at", None)
            for src in data.get("sources") or []:
                if isinstance(src, dict):
                    src.pop("fetched_at", None)
            return core_write.canonical_json(data)
        return normalized(old) != normalized(new)

    def _record_history(self, status, codes, sources):
        if self.dry_run:
            log("[dry-run] room-codes: would record history")
            return
        # update_history() schema-validates the month document BEFORE the
        # atomic write (issue #3), so a ValidationError is raised before
        # anything lands on disk — no write-then-validate ordering.
        path = core_write.update_history(
            self.data_dir / "history", self.today, status, codes, sources,
            fetched_at=self.now)
        if path is None:
            log("[ok] room-codes: history already recorded for today")
            return
        log(f"[ok] room-codes: history updated ({path})")

    # -- builds ----------------------------------------------------------
    def run_builds(self, fetcher):
        feed = "weapons-feed"
        entries = self.registry.enabled("builds")
        all_build_sources = [s for s in self.registry.sources
                             if s.kind == "builds"]
        previous = self._previous(feed)

        if not entries:
            # Deliberate pause: both build sources disabled (permission
            # pending). Keep the previous content, mark paused, exit 0.
            log(f"[paused] {feed}: all build sources disabled "
                f"({', '.join(s.id for s in all_build_sources)}); "
                f"keeping previous content")
            if previous is not None and previous.get("status") != "paused":
                new_data = copy.deepcopy(previous)
                new_data["status"] = "paused"
                new_data["generated_at"] = self.now
                new_data["sources"] = [
                    {"id": s.id, "url": s.url, "fetched_at": self.now,
                     "status": "disabled"}
                    for s in all_build_sources
                ]
                self._write_feed(feed, new_data, "paused, previous content kept")
            return 0

        data = None
        used = None
        provenance = []
        for entry in entries:
            try:
                adapter = create_adapter(entry, fetcher)
                data, metadata = adapter.run()
                used = entry
                provenance.append({
                    "id": entry.id, "url": entry.url,
                    "fetched_at": metadata.get("fetched_at", self.now),
                    "status": "ok",
                })
                log(f"[ok] {entry.id}: {len(data['weapons'])} weapons, "
                    f"{len(data['top_builds'])} top builds")
                break
            except Exception as exc:  # noqa: BLE001 - try the next source
                provenance.append({
                    "id": entry.id, "url": entry.url,
                    "fetched_at": self.now, "status": "failed",
                })
                log(f"[warn] {entry.id}: failed: {exc}")

        if data is None:
            log(f"[error] {feed}: all enabled build sources failed")
            if previous is not None and previous.get("status") != "stale":
                new_data = copy.deepcopy(previous)
                new_data["status"] = "stale"
                new_data["generated_at"] = self.now
                new_data["sources"] = provenance
                self._write_feed(feed, new_data, "all sources failed, previous kept")
            return 1

        # Minimum-count sanity checks (from the registry).
        need_weapons = used.expected_counts.get("weapons", 60)
        need_builds = used.expected_counts.get("top_builds", 20)
        if len(data["weapons"]) < need_weapons:
            log(f"[error] {feed}: only {len(data['weapons'])} weapons "
                f"(need {need_weapons}); keeping previous")
            return 1
        if len(data["top_builds"]) < need_builds:
            log(f"[error] {feed}: only {len(data['top_builds'])} top builds "
                f"(need {need_builds}); keeping previous")
            return 1

        old_slugs = {w["slug"] for w in (previous or {}).get("weapons", [])}
        new_weapons = [w["slug"] for w in data["weapons"]
                       if w["slug"] not in old_slugs] if old_slugs else []
        counts = {
            "weapons": len(data["weapons"]),
            "top_builds": len(data["top_builds"]),
            "new_weapons": len(new_weapons),
        }
        changed = self._builds_changed(previous, data, counts)
        if not changed:
            log(f"[ok] {feed}: no change; nothing written")
            return 0
        new_data = self._envelope(feed, "verified", provenance, previous)
        new_data["last_success_at"] = self.now
        new_data["counts"] = counts
        new_data["weapons"] = data["weapons"]
        new_data["top_builds"] = data["top_builds"]
        new_data["new_weapons"] = new_weapons
        self._write_feed(feed, new_data, f"verified via {used.id}")
        return 0

    def _builds_changed(self, previous, data, counts):
        if previous is None:
            return True
        if previous.get("status") != "verified":
            return True
        old_weapons = {w["slug"] for w in previous.get("weapons", [])}
        new_weapons = {w["slug"] for w in data["weapons"]}
        if old_weapons != new_weapons:
            return True
        old_codes = sorted(b["code"] for b in previous.get("top_builds", []))
        new_codes = sorted(b["code"] for b in data["top_builds"])
        return old_codes != new_codes

    # -- news ------------------------------------------------------------
    def run_news(self, fetcher):
        feed = "news-feed"
        entries = self.registry.enabled("news")
        previous = self._previous(feed)
        if not entries:
            log(f"[paused] {feed}: no news source enabled")
            return 0
        entry = entries[0]
        try:
            adapter = create_adapter(entry, fetcher)
            items, metadata = adapter.run()
        except Exception as exc:  # noqa: BLE001 - keep previous, exit 1
            log(f"[error] {feed}: {entry.id} failed: {exc}")
            if previous is not None and previous.get("status") != "stale":
                new_data = copy.deepcopy(previous)
                new_data["status"] = "stale"
                new_data["generated_at"] = self.now
                new_data["sources"] = [{
                    "id": entry.id, "url": entry.url,
                    "fetched_at": self.now, "status": "failed",
                }]
                self._write_feed(feed, new_data, "source failed, previous kept")
            return 1

        need = entry.expected_counts.get("items", 10)
        if len(items) < need:
            log(f"[error] {feed}: only {len(items)} items (need {need}); "
                f"keeping previous")
            return 1
        counts = {
            "items": len(items),
            "events": sum(1 for i in items if i["kind"] == "event"),
            "updates": sum(1 for i in items if i["kind"] == "update"),
        }
        # Persian translation (2026-12-23): reuse the previous feed's
        # translation by id; translate only new items, and only when
        # the workflow opts in (offline tests never touch network).
        old_by_id = {i["id"]: i
                     for i in (previous or {}).get("items", [])}
        for item in items:
            old = old_by_id.get(item["id"]) or {}
            item["title_fa"] = old.get("title_fa") or ""
            item["summary_fa"] = old.get("summary_fa") or ""
            if os.environ.get("DFT_TRANSLATE_NEWS"):
                if not item["title_fa"]:
                    item["title_fa"] = translate_fa(item["title"], "en")
                if not item["summary_fa"]:
                    item["summary_fa"] = translate_fa(
                        item["summary"][:220], "en")
        changed = True
        if previous is not None and previous.get("status") == "verified":
            old_sig = [(i["id"], i.get("kind"), bool(i.get("title_fa")))
                       for i in previous.get("items", [])]
            new_sig = [(i["id"], i["kind"], bool(i.get("title_fa")))
                       for i in items]
            changed = old_sig != new_sig
        if not changed:
            log(f"[ok] {feed}: no change; nothing written")
            return 0
        new_data = self._envelope(feed, "verified", [{
            "id": entry.id, "url": entry.url,
            "fetched_at": metadata.get("fetched_at", self.now),
            "status": "ok",
        }], previous)
        new_data["last_success_at"] = self.now
        new_data["counts"] = counts
        new_data["items"] = items
        self._write_feed(feed, new_data, f"verified, {len(items)} items")
        return 0

    # -- driver ----------------------------------------------------------
    def run(self, feeds, fetcher):
        """Run the requested feeds. Returns the worst exit code."""
        state_path = self.data_dir / "failure-state.json"
        state = failure.load_state(state_path)
        worst = 0
        for feed in feeds:
            try:
                if feed == "room-codes":
                    code = self.run_room_codes(fetcher)
                elif feed == "weapons-feed":
                    code = self.run_builds(fetcher)
                elif feed == "news-feed":
                    code = self.run_news(fetcher)
                else:
                    raise ValueError(f"unknown feed: {feed}")
            except validate.ValidationError as exc:
                log(f"[error] {feed}: validation failed: {exc}")
                code = 1
            except Exception as exc:  # noqa: BLE001 - any unexpected crash
                # is a failure too: keep previous data, exit non-zero.
                log(f"[error] {feed}: unexpected error: {exc!r}")
                code = 1
            if code == 0:
                failure.record_success(state, feed)
            else:
                count = failure.record_failure(
                    state, feed, f"exit {code}", self.now)
                log(f"[warn] {feed}: consecutive failures: {count}")
            worst = max(worst, code)
        if not self.dry_run:
            failure.save_state(state_path, state)
        return worst


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--feed", default="all",
                    choices=["all", "room-codes", "weapons-feed", "news-feed"])
    ap.add_argument("--config", default=str(ROOT / "config" / "sources.yml"))
    ap.add_argument("--data-dir", default=str(ROOT / "data"))
    ap.add_argument("--root-dir", default=str(ROOT))
    ap.add_argument("--fixtures", default=None,
                    help="run offline against saved pages in DIR")
    ap.add_argument("--dry-run", action="store_true",
                    help="fetch + validate, write nothing")
    ap.add_argument("--today", default=None,
                    help="override today's UTC date (YYYY-MM-DD), for tests")
    args = ap.parse_args(argv)

    try:
        registry = load_registry(args.config)
    except ConfigError as exc:
        log(f"[error] {exc}")
        return 1

    if args.fixtures:
        fetcher = FixtureFetcher(args.fixtures)
    else:
        fetcher = PoliteFetcher(
            registry.user_agent, timeout=registry.timeout,
            retries=registry.retries, delay=registry.delay)

    feeds = (["room-codes", "weapons-feed", "news-feed"] if args.feed == "all"
             else [args.feed])
    runner = Runner(registry, args.data_dir, args.root_dir,
                    dry_run=args.dry_run, today=args.today)
    return runner.run(feeds, fetcher)


if __name__ == "__main__":
    raise SystemExit(main())
