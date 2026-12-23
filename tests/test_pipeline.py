#!/usr/bin/env python3
"""Delta Watch — Phase 3 pipeline tests (stdlib unittest).

Run from the repo root:

  python3 -m unittest tests.test_pipeline -v

Covers: registry parsing, every adapter against the saved fixtures,
the void-tag depth bug (regression), voting + freshness, "page changed
structure" mutated fixtures, the official-HQ urllib limit, the runner
end to end with --fixtures (verified publish, no-op on no-change,
conflict, staleness, failure, paused weapons feed, builds via each
build source), atomic writes, history, the failure counter, the v0
mirrors, and the failure reporter (without the gh CLI).

No network is used: every test reads tests/fixtures/ or a temp copy of
it. The real data/ files are never touched (each runner test gets its
own temp data dir + temp repo root).
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts import check_health  # noqa: E402
from scripts.adapters import create_adapter  # noqa: E402
from scripts.core import compat, failure, validate, vote  # noqa: E402
from scripts.core import write as core_write  # noqa: E402
from scripts.core.config import load_registry  # noqa: E402
from scripts.core.html import TreeParser  # noqa: E402
from scripts.core.http import FetchError  # noqa: E402

FIXTURES = ROOT / "tests" / "fixtures"
TODAY = "2026-12-10"
DEC10_CODES = {
    "Zero Dam": "0713",
    "Layali Grove": "0402",
    "Brakkesh": "0841",
    "Space City": "0239",
    "Tide Prison": "0535",
    "AZ3": "0020",
}


class StubFetcher:
    """Offline fetcher: exact URL match, else longest-prefix match."""

    def __init__(self, mapping):
        self.mapping = dict(mapping)

    def fetch(self, url):
        if url in self.mapping:
            return self.mapping[url]
        for prefix, data in sorted(self.mapping.items(),
                                   key=lambda kv: -len(kv[0])):
            if prefix.endswith("/") and url.startswith(prefix) \
                    and url != prefix:
                return data
        raise FetchError(f"no fixture: {url}")


def fixture(rel):
    return (FIXTURES / rel).read_bytes()


def registry():
    return load_registry(ROOT / "config" / "sources.yml")


def adapter(sid, fetcher):
    return create_adapter(registry().get(sid), fetcher)


def door_fetcher():
    return StubFetcher({
        registry().get("deltaforcetools").url:
            fixture("deltaforcetools/home-2026-12-10.html"),
        registry().get("aimsector").url:
            fixture("aimsector/daily-door-codes-2026-12-10.html"),
        registry().get("dfloadout").url:
            fixture("dfloadout/daily-passwords-2026-12-10.html"),
    })


def door_results(fetcher=None, today=TODAY):
    """Run all three door-code adapters; return vote-style results."""
    fetcher = fetcher or door_fetcher()
    results = []
    for sid in ("deltaforcetools", "aimsector", "dfloadout"):
        try:
            items, meta = adapter(sid, fetcher).run()
            results.append({
                "source_id": sid, "ok": True,
                "codes": {i["map"]: i["code"] for i in items},
                "source_date": meta.get("source_date"),
                "fetched_at": meta.get("fetched_at"),
            })
        except Exception as exc:  # noqa: BLE001 - test helper
            results.append({"source_id": sid, "ok": False, "codes": None,
                            "source_date": None, "error": str(exc)})
    return results


# ---------------------------------------------------------------- registry
class TestRegistry(unittest.TestCase):
    def test_seven_sources(self):
        reg = registry()
        self.assertEqual(len(reg.sources), 7)
        self.assertEqual(reg.timeout, 20)
        self.assertEqual(reg.retries, 2)
        self.assertEqual(reg.delay, 2)
        self.assertIn("DeltaForceTracker", reg.user_agent)

    def test_door_code_voters(self):
        reg = registry()
        voters = [s.id for s in reg.enabled("door-codes") if s.voter]
        # dfloadout terms confirmed in Phase 3: it is the third voter.
        self.assertEqual(voters, ["deltaforcetools", "aimsector", "dfloadout"])

    def test_deltaforcecodes_is_monitor(self):
        # Phase 8 demo: enabled, but voter: false — it is fetched and
        # logged, never counted. A monitor must never appear in voters.
        reg = registry()
        entry = reg.get("deltaforcecodes")
        self.assertTrue(entry.enabled)
        self.assertFalse(entry.voter)
        self.assertEqual(entry.kind, "door-codes")
        self.assertEqual([s.id for s in reg.enabled("door-codes")],
                         ["deltaforcetools", "aimsector", "dfloadout",
                          "deltaforcecodes"])

    def test_build_sources_paused(self):
        reg = registry()
        self.assertEqual(reg.enabled("builds"), [])
        by_id = {s.id: s for s in reg.sources}
        self.assertFalse(by_id["senseos"].enabled)   # Terms §5 ban
        self.assertFalse(by_id["dfbuilds"].enabled)  # permission pending

    def test_steam_enabled(self):
        reg = registry()
        self.assertEqual([s.id for s in reg.enabled("news")], ["steam-news"])
        url = reg.get("steam-news").url
        self.assertIn("count=50", url)  # v0 fetched 50, kept 20 official


# ------------------------------------------------------- workflows (bug 26)
class TestWorkflowConcurrency(unittest.TestCase):
    """BUG 26 (launch day, 2026-12-10): the four data workflows all
    push data commits to main. With a per-workflow concurrency group
    they ran at the same time — the weapons run pushed first and the
    room-codes + news pushes were rejected with "[rejected] main ->
    main (fetch first)". They must share one group so GitHub Actions
    serializes them instead."""

    DATA_WORKFLOWS = ("update-room-codes.yml", "update-news-feed.yml",
                      "update-weapons-feed.yml", "health-check.yml")

    def test_data_workflows_share_one_concurrency_group(self):
        # Small targeted parse (no PyYAML in the repo): the concurrency
        # block, allowing comment lines between the key and the group.
        pattern = re.compile(
            r"concurrency:\s*\n(?:[ \t]*#[^\n]*\n)*\s+group:\s*(\S+)\s*\n"
            r"\s+cancel-in-progress:\s*(false|true)")
        for name in self.DATA_WORKFLOWS:
            text = (ROOT / ".github" / "workflows" / name).read_text()
            match = pattern.search(text)
            self.assertIsNotNone(match, f"{name} has no concurrency block")
            self.assertEqual(match.group(1), "data-push", name)
            self.assertEqual(match.group(2), "false", name)


class TestCiChromePath(unittest.TestCase):
    """BUG 29 (launch day, 2026-12-10): @puppeteer/browsers installs
    Chrome into the step's working directory
    ($GITHUB_WORKSPACE/chrome/linux-<ver>/chrome-linux64/chrome), not
    under ~/.cache/puppeteer. The old CI step searched only the
    cache dir, so its fail-fast check tripped on every run (16-19 s).
    The step must search the install location (keeping the cache dir
    as a fallback)."""

    def test_chrome_install_searches_install_location(self):
        ci = (ROOT / ".github" / "workflows" / "ci.yml"
              ).read_text(encoding="utf-8")
        self.assertIn("$GITHUB_WORKSPACE/chrome", ci)
        self.assertIn(".cache/puppeteer", ci)
        # No bare cache-only find may remain.
        self.assertNotIn("find ~/.cache/puppeteer", ci)


# ------------------------------------------------------------- door parsers
class TestDoorCodeParsers(unittest.TestCase):
    def test_deltaforcetools(self):
        items, meta = adapter("deltaforcetools", door_fetcher()).run()
        self.assertEqual({i["map"]: i["code"] for i in items}, DEC10_CODES)
        self.assertEqual(meta["source_date"], TODAY)

    def test_aimsector(self):
        items, meta = adapter("aimsector", door_fetcher()).run()
        self.assertEqual({i["map"]: i["code"] for i in items}, DEC10_CODES)
        self.assertEqual(meta["source_date"], TODAY)

    def test_dfloadout(self):
        # run(today=...) is required: the M/D vs D/M date order is
        # ambiguous on the Vietnamese site (issue #2) and is resolved
        # against the freshness reference date.
        items, meta = adapter("dfloadout", door_fetcher()).run(today=TODAY)
        self.assertEqual({i["map"]: i["code"] for i in items}, DEC10_CODES)
        self.assertEqual(meta["source_date"], TODAY)
        self.assertEqual(meta.get("warnings") or [], [])

    def test_dfloadout_date_order_resolved_differently(self):
        # Issue #2: the page says "Updated 10/12/26". The M/D reading
        # (2026-10-12) and the D/M reading (2026-12-10) both exist; the
        # D/M reading matches today, so that one wins.
        raw = fixture("dfloadout/daily-passwords-2026-12-10.html").replace(
            b"Updated 12/10/26", b"Updated 10/12/26")
        fetcher = StubFetcher({registry().get("dfloadout").url: raw})
        items, meta = adapter("dfloadout", fetcher).run(today=TODAY)
        self.assertEqual({i["map"]: i["code"] for i in items}, DEC10_CODES)
        self.assertEqual(meta["source_date"], TODAY)  # D/M reading won
        self.assertEqual(meta.get("warnings") or [], [])

    def test_dfloadout_date_neither_reading_matches_today(self):
        # Issue #2: neither interpretation equals today -> source_date
        # is None (the vote then treats the source as stale — the safe
        # failure mode) and a warning names both candidates.
        raw = fixture("dfloadout/daily-passwords-2026-12-10.html").replace(
            b"Updated 12/10/26", b"Updated 5/10/26")
        fetcher = StubFetcher({registry().get("dfloadout").url: raw})
        items, meta = adapter("dfloadout", fetcher).run(today=TODAY)
        self.assertIsNone(meta["source_date"])
        self.assertTrue(any("date order ambiguous" in w
                            for w in meta.get("warnings") or []))

    def test_deltaforcecodes(self):
        # Phase 8 demo adapter: aria-label + visible text must agree.
        fetcher = StubFetcher({
            registry().get("deltaforcecodes").url:
                fixture("deltaforcecodes/home-2026-12-10.html")})
        items, meta = adapter("deltaforcecodes", fetcher).run()
        self.assertEqual({i["map"]: i["code"] for i in items}, DEC10_CODES)
        self.assertEqual(meta["source_date"], TODAY)
        self.assertEqual(meta.get("warnings") or [], [])

    def test_deltaforcecodes_label_text_mismatch_is_skipped(self):
        # aria-label says 0713, the div shows 9999: the item is skipped
        # with a warning — a page change must fail loudly, never guess.
        html = (b'<time datetime="2026-12-10T03:44:46.949Z"></time>'
                b'<div class="code-digits" aria-label="Zero Dam door code: '
                b'0713">9999</div>'
                b'<div class="code-digits" aria-label="Layali Grove door '
                b'code: 0402">0402</div>')
        fetcher = StubFetcher({registry().get("deltaforcecodes").url: html})
        items, meta = adapter("deltaforcecodes", fetcher).run()
        self.assertEqual({i["map"]: i["code"] for i in items},
                         {"Layali Grove": "0402"})
        self.assertEqual(len(meta.get("warnings") or []), 1)


# ------------------------------------------------------------------- steam
class TestSteamParser(unittest.TestCase):
    def test_twenty_official_items(self):
        items, _ = adapter("steam-news", StubFetcher({
            registry().get("steam-news").url:
                fixture("steam/news-2026-12-10.json")})).run()
        self.assertEqual(len(items), 20)
        kinds = {k: sum(1 for i in items if i["kind"] == k)
                 for k in ("news", "event", "update", "security")}
        # Security notices are their own kind since 2026-12-23 so the
        # page can separate weekly penalty posts from events/updates.
        self.assertEqual(kinds, {"news": 0, "event": 10, "update": 5,
                                 "security": 5})
        self.assertEqual(items[0]["id"], "1851095567586660")
        for item in items:
            self.assertTrue(item["title"])
            self.assertTrue(item["url"].startswith("https://"))
            self.assertTrue(item["summary"])
            self.assertRegex(item["date"], r"^\d{4}-\d{2}-\d{2}T")


# ----------------------------------------------------------------- senseos
class TestSenseosParser(unittest.TestCase):
    def _run(self):
        return adapter("senseos", StubFetcher({
            "https://senseos.gg/wiki/delta-force/weapon-builds/":
                fixture("senseos/weapon-builds-2026-12-10.html"),
            "https://senseos.gg/wiki/delta-force/weapons/":
                fixture("senseos/weapons-2026-12-10.html")})).run()

    def test_weapons_and_builds(self):
        data, _ = self._run()
        self.assertEqual(len(data["weapons"]), 70)
        self.assertEqual(len(data["top_builds"]), 39)

    def test_first_build_matches_v0(self):
        data, _ = self._run()
        first = data["top_builds"][0]
        self.assertEqual(first["weapon"], "CI-19 Assault Rifle")
        self.assertEqual(first["mode"], "warfare")
        self.assertEqual(first["code"],
                         "CI-19 Assault Rifle-Warfare-6HLOANO09MFFCME3G7LT2")
        self.assertEqual(len(first["parts"]), 5)
        self.assertEqual(first["source"], "senseos")

    def test_weapon_image_kept(self):
        # The image URL is kept (no NEW hotlink), exactly as the v0 feed
        # carried it; Phase 4 localizes all images.
        data, _ = self._run()
        first = data["weapons"][0]
        self.assertEqual(first["slug"], "ak-12")
        self.assertEqual(first["name"], "AK-12 Assault Rifle")
        self.assertEqual(first["class"], "assault")
        self.assertEqual(first["season"], "Genesis")
        self.assertEqual(first["note"], "6 changes")
        self.assertEqual(
            first["image"],
            "https://senseos.gg/art/games/delta-force/weapons/ak-12.webp")


# ---------------------------------------------------------------- dfbuilds
class TestDfBuildsParser(unittest.TestCase):
    def _run(self):
        return adapter("dfbuilds", StubFetcher({
            "https://deltaforcebuilds.com/":
                fixture("dfbuilds/home-2026-12-10.html"),
            "https://deltaforcebuilds.com/gun/":
                fixture("dfbuilds/gun-21-ak-12-2026-12-10.html")})).run()

    def test_weapons_and_builds(self):
        data, _ = self._run()
        self.assertEqual(len(data["weapons"]), 69)
        self.assertEqual(len(data["top_builds"]), 69)

    def test_top_build_is_first_card(self):
        data, _ = self._run()
        first = data["top_builds"][0]
        self.assertEqual(first["weapon"], "AK-12 Assault Rifle")
        self.assertEqual(first["mode"], "warfare")
        self.assertEqual(first["code"],
                         "AK-12 Assault Rifle-Warfare-6IDLBK803CCHHIL0UAR5G")
        self.assertIn("93 likes", first["why"])
        self.assertEqual(first["parts"], [])  # parts need per-build pages

    def test_caliber_note(self):
        data, _ = self._run()
        self.assertEqual(data["weapons"][0]["note"], "5.45×39mm")


# ------------------------------------------------------- void-tag depth bug
class _CardParser(TreeParser):
    """Minimal card parser: records every div.card open/close + voids."""

    def __init__(self):
        super().__init__()
        self.opened = 0
        self.closed = 0
        self.voids = []

    def on_open(self, tag, attrs):
        if tag == "div" and "card" in (attrs.get("class") or "").split():
            self.opened += 1

    def on_close(self, tag):
        if tag == "div":
            self.closed += 1

    def on_void(self, tag, attrs):
        self.voids.append(tag)


class TestVoidTagDepthBug(unittest.TestCase):
    # A page with NON-self-closed void tags (<img>, <br> without "/>").
    # The v0 counter (every start tag +1, every end tag -1) drifts and
    # never closes the cards; TreeParser must close both.
    HTML = ('<div class="card"><img src="a.png"><br>'
            '<span>hello</span></div>'
            '<div class="card"><img src="b.png">'
            '<span>world</span></div>')

    def test_naive_counter_fails(self):
        depth = 0
        closes = 0
        for token in re.finditer(r"</?([a-z0-9]+)[^>]*>", self.HTML):
            if self.HTML[token.start() + 1] == "/":
                depth -= 1
            else:
                depth += 1
            if token.group(0).startswith("</div>"):
                closes += 1
        self.assertNotEqual(depth, 0)  # drifts: imgs/brs never close
        self.assertEqual(closes, 2)    # the end tags exist...

    def test_tree_parser_closes_both_cards(self):
        parser = _CardParser()
        parser.feed(self.HTML)
        parser.close()
        self.assertEqual(parser.opened, 2)
        self.assertEqual(parser.closed, 2)
        self.assertEqual(parser.depth, 0)
        self.assertEqual(parser.voids, ["img", "br", "img"])

    def test_void_tags_never_reach_on_open(self):
        # Regression for the SenseOS image bug (2026-12-10): an
        # `if tag == "img"` branch inside on_open silently never fires.
        seen_open = []

        class Probe(TreeParser):
            def on_open(self, tag, attrs):
                seen_open.append(tag)

        probe = Probe()
        probe.feed('<div><img src="x.png"><br></div>')
        probe.close()
        self.assertEqual(seen_open, ["div"])
        self.assertNotIn("img", seen_open)


# ------------------------------------------------------------- voting etc.
class TestVote(unittest.TestCase):
    def _result(self, sid, codes, date=TODAY, ok=True):
        return {"source_id": sid, "ok": ok, "codes": codes,
                "source_date": date}

    def test_two_of_three_agree(self):
        outcome, codes, _ = vote.vote_door_codes(
            [self._result("a", DEC10_CODES), self._result("b", DEC10_CODES),
             self._result("c", DEC10_CODES)], TODAY)
        self.assertEqual((outcome, codes), ("verified", DEC10_CODES))

    def test_two_of_two_agree(self):
        outcome, codes, _ = vote.vote_door_codes(
            [self._result("a", DEC10_CODES), self._result("b", DEC10_CODES)],
            TODAY)
        self.assertEqual((outcome, codes), ("verified", DEC10_CODES))

    def test_single_source_not_published(self):
        # v48 (audit sec#6): one voice never publishes.
        outcome, codes, _ = vote.vote_door_codes(
            [self._result("a", DEC10_CODES)], TODAY)
        self.assertEqual((outcome, codes), ("single-source", None))

    def test_two_of_three_majority_outvotes_one(self):
        # v48: a single wrong source can no longer block today's codes.
        other = dict(DEC10_CODES, **{"Zero Dam": "9999"})
        outcome, codes, detail = vote.vote_door_codes(
            [self._result("a", DEC10_CODES), self._result("b", DEC10_CODES),
             self._result("c", other)], TODAY)
        self.assertEqual((outcome, codes), ("verified", DEC10_CODES))
        self.assertEqual(detail["outvoted"], ["c"])
        self.assertIn("split", detail)

    def test_disagreement_without_majority_is_conflict(self):
        other = dict(DEC10_CODES, **{"Zero Dam": "9999"})
        outcome, codes, detail = vote.vote_door_codes(
            [self._result("a", DEC10_CODES), self._result("b", other)], TODAY)
        self.assertEqual(outcome, "conflict")
        self.assertIsNone(codes)
        self.assertIn("split", detail)
        third = dict(DEC10_CODES, **{"AZ3": "1111"})
        outcome, codes, _ = vote.vote_door_codes(
            [self._result("a", DEC10_CODES), self._result("b", other),
             self._result("c", third)], TODAY)
        self.assertEqual((outcome, codes), ("conflict", None))

    def test_stale_date_does_not_vote(self):
        outcome, codes, detail = vote.vote_door_codes(
            [self._result("a", DEC10_CODES, date="2026-12-09"),
             self._result("b", DEC10_CODES, date="2026-12-09"),
             self._result("c", DEC10_CODES, date="2026-12-09")], TODAY)
        self.assertEqual(outcome, "stale")
        self.assertIsNone(codes)
        self.assertEqual(len(detail["stale"]), 3)

    def test_no_data(self):
        outcome, codes, _ = vote.vote_door_codes([], TODAY)
        self.assertEqual((outcome, codes), ("no-data", None))

    def test_incomplete_set_does_not_vote(self):
        # One complete voter + one incomplete: only one source can vote,
        # so nothing is published (v48 2-of-3 rule).
        partial = {"Zero Dam": "0713", "Brakkesh": "0841"}
        outcome, codes, detail = vote.vote_door_codes(
            [self._result("a", DEC10_CODES), self._result("b", partial)],
            TODAY)
        self.assertEqual((outcome, codes), ("single-source", None))
        self.assertEqual(len(detail["incomplete"]), 1)

    def test_failed_source_ignored(self):
        outcome, codes, _ = vote.vote_door_codes(
            [self._result("a", DEC10_CODES), self._result("b", DEC10_CODES),
             self._result("c", None, ok=False)], TODAY)
        self.assertEqual((outcome, codes), ("verified", DEC10_CODES))

    def test_classify_result_mirrors_vote_buckets(self):
        # Issue #26: one classifier for the vote AND the feed's
        # published sources array — the two must never disagree.
        self.assertEqual(
            vote.classify_result(
                {"ok": False, "codes": None, "source_date": None}, TODAY),
            "failed")
        incomplete = {"Zero Dam": "0713"}
        self.assertEqual(
            vote.classify_result(
                {"ok": True, "codes": incomplete,
                 "source_date": TODAY}, TODAY),
            "incomplete")  # incomplete BEFORE stale, like the vote
        self.assertEqual(
            vote.classify_result(
                {"ok": True, "codes": incomplete,
                 "source_date": "2020-01-01"}, TODAY),
            "incomplete")  # stale date + incomplete -> incomplete
        self.assertEqual(
            vote.classify_result(
                {"ok": True, "codes": DEC10_CODES,
                 "source_date": "2026-12-09"}, TODAY),
            "stale")
        self.assertEqual(
            vote.classify_result(
                {"ok": True, "codes": DEC10_CODES, "source_date": TODAY},
                TODAY),
            "ok")


# ------------------------------------------------------- unicode digits (#1)
class TestUnicodeDigits(unittest.TestCase):
    """Issue #1: Python's \\d and str.isdigit() are Unicode-aware, so
    Persian/Arabic-Indic or superscript digits could pass parsing,
    voting, history and schema validation and reach users. Every layer
    must reject them."""

    BAD_CODES = ("۰۷۱۳", "⁰⁷¹٣", "０７۱٣")  # Persian, mixed superscript/Indic, fullwidth

    def test_vote_rejects_non_ascii_digits(self):
        for bad in self.BAD_CODES:
            self.assertFalse(vote.is_complete(
                dict(DEC10_CODES, **{"Zero Dam": bad})), bad)
        # The real codes still pass.
        self.assertTrue(vote.is_complete(DEC10_CODES))

    def test_history_rejects_non_ascii_digits(self):
        for bad in self.BAD_CODES:
            with self.assertRaises(ValueError, msg=bad):
                core_write.update_history(
                    Path(self.mkdtemp()), TODAY, "verified",
                    dict(DEC10_CODES, **{"Zero Dam": bad}), ["a"])

    def test_adapter_regex_is_ascii_only(self):
        from scripts.adapters.common import CODE_RE
        for bad in self.BAD_CODES:
            self.assertIsNone(CODE_RE.match(bad), bad)
        self.assertIsNotNone(CODE_RE.match("0713"))

    def test_schema_validator_pattern_is_ascii_only(self):
        schema = json.loads(
            (ROOT / "schemas" / "room-codes.schema.json").read_text())
        code_schema = (schema["properties"]["codes"]["items"]
                       ["properties"]["code"])
        schema_path = self.mkdtemp() / "code.schema.json"
        schema_path.write_text(json.dumps(code_schema))
        self.assertEqual(validate.validate_data("0713", schema_path), [])
        for bad in self.BAD_CODES:
            self.assertTrue(validate.validate_data(bad, schema_path), bad)

    def mkdtemp(self):
        path = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, path, ignore_errors=True)
        return path


# --------------------------------------------------- mutated page fixtures
class TestMutatedFixtures(unittest.TestCase):
    """A source that changed its page layout must fail loudly, not
    silently publish garbage."""

    def test_dft_without_card_markers(self):
        raw = fixture("deltaforcetools/home-2026-12-10.html")
        mutated = raw.replace(b'data-track-module="daily_codes"', b"")
        items, meta = adapter("deltaforcetools",
                              StubFetcher({registry().get("deltaforcetools").url: mutated})).run()
        self.assertEqual(items, [])  # no cards found at all
        self.assertIsNone(meta.get("source_date"))

    def test_aimsector_without_sections(self):
        raw = fixture("aimsector/daily-door-codes-2026-12-10.html")
        mutated = raw.replace(b'id="door-', b'id="x-')
        items, meta = adapter("aimsector",
                              StubFetcher({registry().get("aimsector").url: mutated})).run()
        self.assertEqual(items, [])

    def test_dfloadout_without_container(self):
        raw = fixture("dfloadout/daily-passwords-2026-12-10.html")
        mutated = raw.replace(b"data-daily-passwords", b"data-nope")
        items, meta = adapter("dfloadout",
                              StubFetcher({registry().get("dfloadout").url: mutated})).run()
        self.assertEqual(items, [])

    def test_steam_all_unofficial(self):
        raw = json.loads(fixture("steam/news-2026-12-10.json"))
        for item in raw["appnews"]["newsitems"]:
            item["feed_type"] = 0
        items, _ = adapter("steam-news", StubFetcher({
            registry().get("steam-news").url:
                json.dumps(raw).encode()})).run()
        self.assertEqual(items, [])

    def test_steam_id_is_last_numeric_path_segment(self):
        # Issue #29: the "first number in the URL" heuristic matched the
        # APP id on steamcommunity/store shapes; the id must be the
        # LAST numeric path segment.
        from scripts.adapters.steam_news import stable_id
        self.assertEqual(
            stable_id("https://steamstore-a.akamaihd.net/news/externalpost/"
                      "steam_community_announcements/1851095567586660"),
            "1851095567586660")
        self.assertEqual(
            stable_id("https://steamcommunity.com/games/2507950/"
                      "announcements/detail/37248959369339344400"),
            "37248959369339344400")
        self.assertEqual(
            stable_id("https://store.steampowered.com/news/app/2507950/"
                      "view/37248959369339344400"),
            "37248959369339344400")
        # No numeric path segment -> None (fail loud, no invented slug).
        self.assertIsNone(
            stable_id("https://example.com/announcements/latest"))

    def test_steam_item_without_id_is_skipped_with_warning(self):
        # Issue #29: an official item whose URL carries no numeric id is
        # dropped with a warning — never published with a slug id.
        raw = json.loads(fixture("steam/news-2026-12-10.json"))
        official = [i for i in raw["appnews"]["newsitems"]
                    if i.get("feed_type") == 1][:3]  # under the KEEP cap
        official[0]["url"] = "https://example.com/announcements/latest"
        raw["appnews"]["newsitems"] = official
        items, meta = adapter("steam-news", StubFetcher({
            registry().get("steam-news").url:
                json.dumps(raw).encode()})).run()
        self.assertEqual(len(items), 2)
        self.assertTrue(any("no announcement id" in w
                            for w in meta.get("warnings") or []))
        self.assertNotIn(official[0]["url"], [i["url"] for i in items])


# ------------------------------------------------------------- official HQ
class TestOfficialHq(unittest.TestCase):
    def test_plain_urllib_sees_no_codes(self):
        # The HQ page is a JS shell; plain urllib cannot see the codes,
        # so HQ stays a manual-verification link, never a fetcher source.
        raw = fixture("hq/events-hq-2026-12-10.html")
        self.assertLess(len(raw), 7000)
        self.assertIsNone(re.search(rb"\d{4}", raw))


# ------------------------------------------------- atomic write + history
class TestCoreWrite(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_atomic_write_and_read(self):
        path = self.tmp / "x.json"
        core_write.atomic_write(path, b'{"a": 1}')
        self.assertEqual(core_write.read_json(path), {"a": 1})
        # No stray temp file left behind.
        self.assertEqual(list(self.tmp.iterdir()), [path])

    def test_content_changed(self):
        path = self.tmp / "x.json"
        self.assertTrue(core_write.content_changed(path, {"a": 1}))
        core_write.atomic_write(path, core_write.canonical_json({"a": 1}))
        self.assertFalse(core_write.content_changed(path, {"a": 1}))
        self.assertTrue(core_write.content_changed(path, {"a": 2}))

    def test_history_upsert_is_idempotent(self):
        hist = self.tmp / "history"
        path = core_write.update_history(hist, TODAY, "verified",
                                         DEC10_CODES, ["a", "b", "c"])
        self.assertIsNotNone(path)
        self.assertEqual(core_write.read_json(path)["days"][0]["codes"],
                         DEC10_CODES)
        again = core_write.update_history(hist, TODAY, "verified",
                                          DEC10_CODES, ["a", "b", "c"])
        self.assertIsNone(again)  # already recorded identically

    def test_history_index_written(self):
        # Phase 8: update_history also writes data/history/index.json
        # (the list of months, so the frontend can fetch them).
        hist = self.tmp / "history"
        core_write.update_history(hist, TODAY, "verified",
                                  DEC10_CODES, ["a", "b", "c"])
        index = core_write.read_json(hist / "index.json")
        self.assertEqual(index, {"schema_version": 1,
                                 "months": ["2026-12"]})
        validate.validate_file(hist / "index.json",
                               ROOT / "schemas" / "history-index.schema.json")
        # A second month joins the list, sorted.
        core_write.update_history(hist, "2027-01-05", "verified",
                                  DEC10_CODES, ["a", "b", "c"])
        index = core_write.read_json(hist / "index.json")
        self.assertEqual(index["months"], ["2026-12", "2027-01"])
        # Writing the index twice with the same months is a no-op.
        self.assertIsNone(core_write.write_history_index(hist))

    def test_history_validated_before_write(self):
        # Issue #3: the full month document (including pre-existing
        # days) is schema-validated BEFORE the atomic write. An invalid
        # payload raises and history stays byte-identical — no
        # write-then-validate ordering that could pollute the file.
        hist = self.tmp / "history"
        hist.mkdir(parents=True)
        bad_old = {"schema_version": 1, "month": "2026-12", "days": [
            # Pre-existing day that violates the schema (no "codes").
            {"date": "2026-12-01", "status": "verified"}]}
        (hist / "2026-12.json").write_text(json.dumps(bad_old))
        with self.assertRaises(validate.ValidationError):
            core_write.update_history(hist, TODAY, "verified",
                                      DEC10_CODES, ["a", "b", "c"])
        self.assertEqual(json.loads((hist / "2026-12.json").read_text()),
                         bad_old)
        # No temp file left behind by the aborted write.
        self.assertEqual([p.name for p in hist.iterdir()], ["2026-12.json"])


# ------------------------------------------------------------- failure state
class TestFailureState(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_counter_and_threshold(self):
        path = self.tmp / "failure-state.json"
        state = failure.load_state(path)
        self.assertEqual(failure.THRESHOLD, 3)
        self.assertFalse(failure.needs_issue(state, "room-codes"))
        for _ in range(2):
            failure.record_failure(state, "room-codes", "boom", "2026-12-10T00:00:00Z")
        self.assertFalse(failure.needs_issue(state, "room-codes"))
        failure.record_failure(state, "room-codes", "boom", "2026-12-10T00:00:00Z")
        self.assertTrue(failure.needs_issue(state, "room-codes"))
        failure.record_success(state, "room-codes")
        self.assertFalse(failure.needs_issue(state, "room-codes"))
        failure.save_state(path, state)
        self.assertEqual(failure.load_state(path), state)


# ------------------------------------------------------------- v0 compat
FROZEN = FIXTURES / "frozen-data"


class TestCompat(unittest.TestCase):
    # Frozen Dec-10 inputs (tests/fixtures/frozen-data/): the live
    # data/ files rotate daily, so mirror-shape assertions must not
    # read them. Same assertions, frozen input.
    def test_room_codes_mirror_shape(self):
        v1 = json.loads((FROZEN / "room-codes.json").read_text())
        mirror = compat.room_codes_v0(v1)
        self.assertEqual(set(mirror), {"updated_at", "source", "status",
                                       "rotation_note", "codes"})
        self.assertEqual({c["map"]: c["code"] for c in mirror["codes"]},
                         DEC10_CODES)
        self.assertEqual(mirror["status"], "verified")

    def test_news_mirror_shape(self):
        v1 = json.loads((FROZEN / "news-feed.json").read_text())
        mirror = compat.news_feed_v0(v1)
        self.assertEqual(len(mirror["items"]), 20)
        self.assertEqual(mirror["counts"]["items"], 20)

    def test_weapons_mirror_shape(self):
        v1 = json.loads((FROZEN / "weapons-feed.json").read_text())
        mirror = compat.weapons_feed_v0(v1)
        self.assertEqual(len(mirror["weapons"]), 70)
        self.assertEqual(len(mirror["top_builds"]), 39)
        self.assertEqual(mirror["new_weapons"], [])


# ------------------------------------------------------------- runner e2e
class RunnerCase(unittest.TestCase):
    """Each test gets a fresh temp repo: temp data/ (copied v1 files) +
    temp root (copied v0 files). The real files are never touched."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.data_dir = self.tmp / "data"
        shutil.copytree(ROOT / "data", self.data_dir)
        # Freeze the three rotating feeds to the Dec-10 fixtures: the
        # live data/ copies change daily ([skip ci] workflows), and
        # "previous codes kept" must mean the frozen previous set.
        for name in ("room-codes.json", "news-feed.json", "weapons-feed.json"):
            shutil.copy2(FROZEN / name, self.data_dir / name)
        # Root v0 mirrors seeded from the same frozen feeds, so a
        # no-change publish does not leave live codes in the mirror.
        for name, fn in (("room-codes.json", compat.room_codes_v0),
                         ("news-feed.json", compat.news_feed_v0),
                         ("weapons-feed.json", compat.weapons_feed_v0)):
            v1 = json.loads((FROZEN / name).read_text())
            (self.tmp / name).write_text(json.dumps(fn(v1)))
        self.fx = self.tmp / "fixtures"
        shutil.copytree(FIXTURES, self.fx)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_runner(self, *args, config=None):
        cmd = [sys.executable, str(ROOT / "scripts" / "run.py"),
               "--data-dir", str(self.data_dir),
               "--root-dir", str(self.tmp),
               "--fixtures", str(self.fx)]
        if config:
            cmd += ["--config", str(config)]
        cmd += list(args)
        return subprocess.run(cmd, capture_output=True, text=True,
                              cwd=str(ROOT), timeout=120)

    def read_v1(self, name):
        return json.loads((self.data_dir / name).read_text())

    def validate_all(self):
        for name, schema in (
                ("room-codes.json", "room-codes.schema.json"),
                ("news-feed.json", "news-feed.schema.json"),
                ("weapons-feed.json", "weapons-feed.schema.json")):
            validate.validate_file(self.data_dir / name,
                                   ROOT / "schemas" / schema)
        for hist in (self.data_dir / "history").glob("*.json"):
            if hist.name == "index.json":
                validate.validate_file(
                    hist, ROOT / "schemas" / "history-index.schema.json")
            else:
                validate.validate_file(hist, ROOT / "schemas" / "history.schema.json")

    def config_with_enabled(self, source_id):
        """A temp registry copy with one extra source enabled."""
        text = (ROOT / "config" / "sources.yml").read_text()
        start = text.index(f"- id: {source_id}")
        end = text.index("- id:", start + 1) if "- id:" in text[start + 1:] \
            else len(text)
        block = text[start:end].replace("enabled: false", "enabled: true", 1)
        path = self.tmp / f"sources-{source_id}.yml"
        path.write_text(text[:start] + block + text[end:])
        return path

    # -- room codes -------------------------------------------------------
    def test_room_codes_verified_publish(self):
        proc = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        v1 = self.read_v1("room-codes.json")
        self.assertEqual(v1["status"], "verified")
        self.assertEqual({c["map"]: c["code"] for c in v1["codes"]},
                         DEC10_CODES)
        # dfloadout is now the third voter: the file gains it. The
        # monitor (deltaforcecodes) is in provenance but never in the
        # per-code sources list — only voters publish.
        self.assertEqual(sorted(s["id"] for s in v1["sources"]),
                         ["aimsector", "deltaforcecodes", "deltaforcetools",
                          "dfloadout"])
        self.assertEqual(v1["codes"][0]["sources"],
                         ["deltaforcetools", "aimsector", "dfloadout"])
        self.assertIn("[monitor] deltaforcecodes: agrees (6/6)", proc.stderr)
        # v0 mirror updated for the live page.
        mirror = json.loads((self.tmp / "room-codes.json").read_text())
        self.assertEqual(mirror["status"], "verified")
        self.assertEqual({c["map"]: c["code"] for c in mirror["codes"]},
                         DEC10_CODES)
        # History recorded for today.
        history = json.loads(
            (self.data_dir / "history" / "2026-12.json").read_text())
        today_entry = [d for d in history["days"] if d["date"] == TODAY]
        self.assertEqual(len(today_entry), 1)
        self.assertEqual(today_entry[0]["codes"], DEC10_CODES)
        self.validate_all()

    def test_room_codes_noop_on_no_change(self):
        self.run_runner("--feed", "room-codes", "--today", TODAY)
        before = (self.data_dir / "room-codes.json").read_bytes()
        proc = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        after = (self.data_dir / "room-codes.json").read_bytes()
        self.assertEqual(before, after)  # byte-identical: nothing written

    def test_provenance_labels_incomplete_source(self):
        # Issue #26: a source that fetched fine but lost one code is
        # "incomplete" in the published sources array — not "failed"
        # (which would suggest a network problem that never happened).
        mutated = (self.fx / "dfloadout" / "daily-passwords-2026-12-10.html"
                   ).read_bytes().replace(b">0713<", b">071<", 1)
        (self.fx / "dfloadout" / "daily-passwords-2026-12-10.html"
         ).write_bytes(mutated)
        proc = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(proc.returncode, 0, proc.stderr)  # 2 fresh voters agree
        v1 = self.read_v1("room-codes.json")
        self.assertEqual(v1["status"], "verified")
        self.assertEqual({c["map"]: c["code"] for c in v1["codes"]},
                         DEC10_CODES)
        statuses = {s["id"]: s["status"] for s in v1["sources"]}
        self.assertEqual(statuses["dfloadout"], "incomplete")
        self.assertEqual(statuses["deltaforcetools"], "ok")
        self.assertEqual(statuses["aimsector"], "ok")
        self.validate_all()  # "incomplete" must pass the schema enum

    def test_monitor_disagreement_does_not_block_publish(self):
        # The monitor disagrees on Zero Dam while the three voters agree:
        # still verified, exit 0 — a monitor can never cause a conflict.
        mutated = (self.fx / "deltaforcecodes" / "home-2026-12-10.html"
                   ).read_bytes().replace(
                       b"door code: 0713\">0713",
                       b"door code: 9999\">9999", 1)
        (self.fx / "deltaforcecodes" / "home-2026-12-10.html"
         ).write_bytes(mutated)
        proc = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        v1 = self.read_v1("room-codes.json")
        self.assertEqual(v1["status"], "verified")
        self.assertEqual({c["map"]: c["code"] for c in v1["codes"]},
                         DEC10_CODES)
        self.assertEqual(v1["codes"][0]["sources"],
                         ["deltaforcetools", "aimsector", "dfloadout"])
        self.assertIn("[monitor] deltaforcecodes: DISAGREES on Zero Dam",
                      proc.stderr)
        self.validate_all()

    def test_monitor_failure_does_not_block_publish(self):
        # The monitor's fixture is gone (fetch fails): still verified.
        (self.fx / "deltaforcecodes" / "home-2026-12-10.html").unlink()
        proc = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        v1 = self.read_v1("room-codes.json")
        self.assertEqual(v1["status"], "verified")
        self.assertIn("[monitor] deltaforcecodes: failed", proc.stderr)
        self.validate_all()

    def _split_three_ways(self):
        """v48: dfloadout AND aimsector each disagree on Zero Dam, so the
        three voters hold three different sets — no 2-of-3 majority."""
        for sub, name, code in (
                ("dfloadout", "daily-passwords-2026-12-10.html", b">9999<"),
                ("aimsector", "daily-door-codes-2026-12-10.html", b">8888<")):
            path = self.fx / sub / name
            path.write_bytes(path.read_bytes().replace(b">0713<", code, 1))

    def _heal_split(self):
        for sub, name, code in (
                ("dfloadout", "daily-passwords-2026-12-10.html", b">9999<"),
                ("aimsector", "daily-door-codes-2026-12-10.html", b">8888<")):
            path = self.fx / sub / name
            path.write_bytes(path.read_bytes().replace(code, b">0713<", 1))

    def test_room_codes_majority_outvotes_one_source(self):
        # v48 2-of-3: dfloadout alone disagrees -> still verified with
        # the two agreeing voters, the odd one logged as outvoted.
        mutated = (self.fx / "dfloadout" / "daily-passwords-2026-12-10.html"
                   ).read_bytes().replace(b">0713<", b">9999<", 1)
        (self.fx / "dfloadout" / "daily-passwords-2026-12-10.html"
         ).write_bytes(mutated)
        proc = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        v1 = self.read_v1("room-codes.json")
        self.assertEqual(v1["status"], "verified")
        self.assertEqual({c["map"]: c["code"] for c in v1["codes"]},
                         DEC10_CODES)
        self.assertEqual(v1["codes"][0]["sources"],
                         ["deltaforcetools", "aimsector"])
        self.assertIn("outvoted", proc.stderr)
        self.validate_all()

    def test_room_codes_single_source_not_published(self):
        # v48: two voters gone -> one voice -> nothing new published.
        (self.fx / "aimsector" / "daily-door-codes-2026-12-10.html").unlink()
        (self.fx / "dfloadout" / "daily-passwords-2026-12-10.html").unlink()
        proc = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(proc.returncode, 1, proc.stderr)
        self.assertIn("single-source", proc.stderr)

    def test_room_codes_conflict_keeps_previous(self):
        # Three voters, three different sets -> conflict, exit 2.
        self._split_three_ways()
        proc = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(proc.returncode, 2, proc.stderr)
        v1 = self.read_v1("room-codes.json")
        self.assertEqual(v1["status"], "conflict")
        self.assertEqual({c["map"]: c["code"] for c in v1["codes"]},
                         DEC10_CODES)  # previous codes kept, never guessed
        self.assertIn("conflict", proc.stderr)
        self.validate_all()

    def test_room_codes_conflict_noop_on_no_change(self):
        # Issue #9: while a conflict persists, a second run with the
        # same disagreeing sources must not write a new feed file — no
        # timestamp-only churn, no commit spam.
        self._split_three_ways()
        first = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(first.returncode, 2, first.stderr)
        self.assertIn("wrote v1 + v0 mirror", first.stderr)  # conflict starts
        before = (self.data_dir / "room-codes.json").read_bytes()
        second = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(second.returncode, 2, second.stderr)
        self.assertIn("conflict unchanged; nothing written", second.stderr)
        self.assertNotIn("wrote v1 + v0 mirror", second.stderr)
        self.assertEqual((self.data_dir / "room-codes.json").read_bytes(),
                         before)  # byte-identical: nothing written
        # A real change (the disagreement ends) still writes.
        self._heal_split()
        third = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(third.returncode, 0, third.stderr)
        self.assertIn("wrote v1 + v0 mirror", third.stderr)

    def test_room_codes_stale_keeps_previous(self):
        # Tomorrow: every source's own date is yesterday -> stale, exit 1.
        proc = self.run_runner("--feed", "room-codes", "--today", "2026-12-11")
        self.assertEqual(proc.returncode, 1, proc.stderr)
        v1 = self.read_v1("room-codes.json")
        self.assertEqual(v1["status"], "stale")
        self.assertEqual({c["map"]: c["code"] for c in v1["codes"]},
                         DEC10_CODES)
        self.validate_all()

    def test_room_codes_source_failure_keeps_previous(self):
        # All fixtures missing -> every voter fails -> exit 1. The codes
        # are kept, but the file is marked stale (status + generated_at
        # change; last_success_at and the codes do not).
        before = self.read_v1("room-codes.json")
        shutil.rmtree(self.fx)
        proc = self.run_runner("--feed", "room-codes", "--today", TODAY)
        self.assertEqual(proc.returncode, 1, proc.stderr)
        after = self.read_v1("room-codes.json")
        self.assertEqual(after["status"], "stale")
        self.assertEqual({c["map"]: c["code"] for c in after["codes"]},
                         DEC10_CODES)
        self.assertEqual(after["last_success_at"],
                         before["last_success_at"])
        self.assertNotEqual(after["generated_at"],
                            before["generated_at"])
        self.validate_all()

    def test_room_codes_dry_run_writes_nothing(self):
        before = {p.name: p.read_bytes()
                  for p in self.data_dir.rglob("*") if p.is_file()}
        proc = self.run_runner("--feed", "room-codes", "--today", TODAY,
                               "--dry-run")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        after = {p.name: p.read_bytes()
                 for p in self.data_dir.rglob("*") if p.is_file()}
        self.assertEqual(before, after)

    # -- news --------------------------------------------------------------
    def test_news_publish(self):
        proc = self.run_runner("--feed", "news-feed", "--today", TODAY)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        v1 = self.read_v1("news-feed.json")
        self.assertEqual(v1["status"], "verified")
        self.assertEqual(v1["counts"]["items"], 20)
        self.assertEqual(v1["items"][0]["id"], "1851095567586660")
        mirror = json.loads((self.tmp / "news-feed.json").read_text())
        self.assertEqual(len(mirror["items"]), 20)
        self.validate_all()

    # -- builds ------------------------------------------------------------
    def test_weapons_paused_keeps_previous(self):
        # Both build sources disabled (SenseOS ToS pause + DF Builds
        # permission pending): exit 0, content kept, status paused.
        proc = self.run_runner("--feed", "weapons-feed", "--today", TODAY)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        v1 = self.read_v1("weapons-feed.json")
        self.assertEqual(v1["status"], "paused")
        self.assertEqual(v1["counts"], {"weapons": 70, "top_builds": 39,
                                        "new_weapons": 0})
        self.assertEqual(
            sorted(s["id"] for s in v1["sources"]),
            ["dfbuilds", "senseos"])
        self.assertTrue(all(s["status"] == "disabled"
                            for s in v1["sources"]))
        self.validate_all()

    def test_weapons_via_senseos_fixtures(self):
        proc = self.run_runner("--feed", "weapons-feed", "--today", TODAY,
                               config=self.config_with_enabled("senseos"))
        self.assertEqual(proc.returncode, 0, proc.stderr)
        v1 = self.read_v1("weapons-feed.json")
        self.assertEqual(v1["status"], "verified")
        self.assertEqual(v1["counts"]["weapons"], 70)
        self.assertEqual(v1["counts"]["top_builds"], 39)
        self.assertEqual(v1["top_builds"][0]["weapon"], "CI-19 Assault Rifle")
        self.validate_all()

    def test_weapons_via_dfbuilds_fixtures(self):
        proc = self.run_runner("--feed", "weapons-feed", "--today", TODAY,
                               config=self.config_with_enabled("dfbuilds"))
        self.assertEqual(proc.returncode, 0, proc.stderr)
        v1 = self.read_v1("weapons-feed.json")
        self.assertEqual(v1["status"], "verified")
        self.assertEqual(v1["counts"]["weapons"], 69)
        self.assertEqual(v1["counts"]["top_builds"], 69)
        self.assertEqual(v1["top_builds"][0]["weapon"], "AK-12 Assault Rifle")
        self.validate_all()

    # -- failure state ------------------------------------------------------
    def test_failure_state_records_runs(self):
        self.run_runner("--feed", "room-codes", "--today", TODAY)
        state = failure.load_state(self.data_dir / "failure-state.json")
        self.assertEqual(
            state["feeds"]["room-codes"]["consecutive_failures"], 0)
        self.run_runner("--feed", "room-codes", "--today", "2026-12-11")
        state = failure.load_state(self.data_dir / "failure-state.json")
        self.assertEqual(
            state["feeds"]["room-codes"]["consecutive_failures"], 1)
        self.run_runner("--feed", "room-codes", "--today", TODAY)
        state = failure.load_state(self.data_dir / "failure-state.json")
        self.assertEqual(
            state["feeds"]["room-codes"]["consecutive_failures"], 0)


# --------------------------------------------------------- failure reporter
class TestReportFailure(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _run_reporter(self, state_content, feed="room-codes"):
        state_path = self.tmp / "failure-state.json"
        state_path.write_text(json.dumps(state_content))
        # A PATH without `gh`: reporting must never crash the workflow.
        env = dict(os.environ)
        env["PATH"] = str(self.tmp)  # empty dir, no gh binary
        return subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "report_failure.py"),
             "--feed", feed, "--state", str(state_path)],
            capture_output=True, text=True, env=env, timeout=60)

    def test_below_threshold_no_gh_needed(self):
        state = {"version": 1, "feeds": {"room-codes": {
            "consecutive_failures": 1, "last_failure_at": "2026-12-10T00:00:00Z",
            "last_error": "boom", "issue_number": None}}}
        proc = self._run_reporter(state)
        self.assertEqual(proc.returncode, 0, proc.stderr)

    def test_healthy_no_issue(self):
        state = {"version": 1, "feeds": {"room-codes": {
            "consecutive_failures": 0, "last_failure_at": None,
            "last_error": None, "issue_number": None}}}
        proc = self._run_reporter(state)
        self.assertEqual(proc.returncode, 0, proc.stderr)

    def test_above_threshold_without_gh_exits_zero(self):
        state = {"version": 1, "feeds": {"room-codes": {
            "consecutive_failures": 3, "last_failure_at": "2026-12-10T00:00:00Z",
            "last_error": "boom", "issue_number": None}}}
        proc = self._run_reporter(state)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("gh CLI unavailable", proc.stdout + proc.stderr)

    def test_feed_all_reports_every_feed(self):
        # Phase 8: --feed all (health-check workflow) reports each feed
        # in turn, without gh, and still exits 0.
        state = {"version": 1, "feeds": {
            "room-codes": {"consecutive_failures": 3,
                           "last_failure_at": "2026-12-10T00:00:00Z",
                           "last_error": "boom", "issue_number": None},
            "news-feed": {"consecutive_failures": 0,
                          "last_failure_at": None, "last_error": None,
                          "issue_number": None}}}
        proc = self._run_reporter(state, feed="all")
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out = proc.stdout + proc.stderr
        self.assertIn("room-codes", out)
        self.assertIn("news-feed", out)


# ------------------------------------------------------------ health check
class TestHealthCheck(unittest.TestCase):
    """Phase 8: scripts/check_health.py — staleness the data workflows
    cannot see (a workflow that never ran, a feed ageing silently)."""

    NOW = datetime(2026, 12, 10, 4, 0, 0, tzinfo=timezone.utc)

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.data_dir = self.tmp / "data"
        shutil.copytree(ROOT / "data", self.data_dir)
        # Freeze last_success_at: NOW is pinned to Dec 10, the live
        # feeds move on daily.
        for name in ("room-codes.json", "news-feed.json",
                     "weapons-feed.json"):
            shutil.copy2(FROZEN / name, self.data_dir / name)
        self.state_path = self.tmp / "failure-state.json"

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _set_last_success(self, name, value):
        path = self.data_dir / name
        data = json.loads(path.read_text())
        data["last_success_at"] = value
        path.write_text(json.dumps(data))

    def test_all_healthy(self):
        # Real data: last success 2026-12-10 01:08 UTC, ~3 h before NOW.
        results = check_health.check_feeds(self.data_dir, now=self.NOW)
        self.assertEqual({f: ok for f, (ok, _) in results.items()},
                         {"room-codes": True, "weapons-feed": True,
                          "news-feed": True})

    def test_stale_room_codes(self):
        self._set_last_success("room-codes.json", "2026-12-08T01:08:33Z")
        results = check_health.check_feeds(self.data_dir, now=self.NOW)
        ok, reason = results["room-codes"]
        self.assertFalse(ok)
        self.assertIn("max 36h", reason)
        self.assertTrue(results["news-feed"][0])
        self.assertTrue(results["weapons-feed"][0])

    def test_news_quiet_stretch_is_healthy(self):
        # 2026-12-13 false alarm: no new official announcement since
        # Dec 10, so last_success_at was 57.7 h old and the old 48 h
        # threshold recorded failures during a normal quiet stretch.
        self._set_last_success("news-feed.json", "2026-12-07T20:00:00Z")
        ok, _ = check_health.check_feeds(
            self.data_dir, now=self.NOW)["news-feed"]
        self.assertTrue(ok)
        # Beyond 14 days it is still caught.
        self._set_last_success("news-feed.json", "2026-11-20T04:00:00Z")
        ok, reason = check_health.check_feeds(
            self.data_dir, now=self.NOW)["news-feed"]
        self.assertFalse(ok)
        self.assertIn("max 336h", reason)

    def test_paused_feed_is_healthy_however_old(self):
        # 2026-12-18 false alarm: the weapons feed is intentionally
        # paused (status "paused"), but its ageing last_success_at
        # crossed 168 h and health recorded failures + failure-state
        # commits. A paused feed is a decision, not an outage.
        path = self.data_dir / "weapons-feed.json"
        data = json.loads(path.read_text())
        data["status"] = "paused"
        data["last_success_at"] = "2026-11-01T00:00:00Z"
        path.write_text(json.dumps(data))
        ok, reason = check_health.check_feeds(
            self.data_dir, now=self.NOW)["weapons-feed"]
        self.assertTrue(ok)
        self.assertIn("paused", reason)

    def test_missing_file_is_unhealthy(self):
        (self.data_dir / "news-feed.json").unlink()
        ok, reason = check_health.check_feeds(
            self.data_dir, now=self.NOW)["news-feed"]
        self.assertFalse(ok)
        self.assertIn("missing file", reason)

    def test_conflict_status_is_unhealthy(self):
        path = self.data_dir / "weapons-feed.json"
        data = json.loads(path.read_text())
        data["status"] = "conflict"
        path.write_text(json.dumps(data))
        ok, reason = check_health.check_feeds(
            self.data_dir, now=self.NOW)["weapons-feed"]
        self.assertFalse(ok)
        self.assertIn("conflict", reason)

    def test_main_records_failures_and_exits_one(self):
        self._set_last_success("room-codes.json", "2026-12-08T01:08:33Z")
        cmd = [sys.executable, str(ROOT / "scripts" / "check_health.py"),
               "--data-dir", str(self.data_dir),
               "--now", "2026-12-10T04:00:00Z",
               "--state-file", str(self.state_path)]
        for expected in (1, 2):
            proc = subprocess.run(cmd, capture_output=True, text=True,
                                  timeout=60)
            self.assertEqual(proc.returncode, 1, proc.stdout + proc.stderr)
            state = failure.load_state(self.state_path)
            self.assertEqual(
                state["feeds"]["room-codes"]["consecutive_failures"],
                expected)
            # Healthy feeds stay at 0.
            self.assertEqual(
                state["feeds"]["news-feed"]["consecutive_failures"], 0)


if __name__ == "__main__":
    unittest.main()
