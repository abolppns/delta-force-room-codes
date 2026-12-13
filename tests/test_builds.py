#!/usr/bin/env python3
"""Delta Force Tracker — Builds section upgrade (2026-12-13).

The 39 build codes are the pre-refusal SenseOS snapshot of
2026-12-10 (docs/SOURCES.md §3/3b: weapon data refused, images only;
DF Builds disabled pending permission — no permitted live source).
This batch adds a tag filter, a dated stale warning naming that
blocker, per-build source + date + link, and clear-filters, on top
of the existing search / class / mode filters and one-tap copy.

The pure filter logic in builds.js is exercised for real under node
against the shipped feed; expected counts are computed independently
in Python from the same feed, never copied from the JS. Static
checks pin the stale warning, provenance line and copy feedback.

Run from the staging root:

  python3 -m unittest tests.test_builds -v
"""

import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"

NODE_SCRIPT = r"""
const fs = require("fs");
const path = require("path");
const root = process.argv[1];
const B = require(path.join(root, "web/assets/js/builds.js"));
const feed = JSON.parse(fs.readFileSync(
  path.join(root, "data/weapons-feed.json"), "utf-8"));
const builds = feed.top_builds, weapons = feed.weapons;
const n = (opts) => B.filterBuilds(builds, opts, weapons).length;
console.log(JSON.stringify({
  total: n({}),
  search_weapon: n({ query: "ci-19" }),
  search_tag_word: n({ query: "budget" }),
  mode_operations: n({ modeFilter: "operations" }),
  mode_warfare: n({ modeFilter: "warfare" }),
  mode_detonation: n({ modeFilter: "detonation" }),
  tag_budget: n({ tagFilter: "Budget" }),
  tag_and_mode: n({ tagFilter: "Budget", modeFilter: "operations" }),
  class_sniper: n({ classFilter: "sniper" }),
  no_match: n({ query: "zzz-no-such-weapon" }),
  tags: B.availableTags(builds),
  snapshot: B.snapshotDate(feed),
  snapshot_source: B.snapshotDate(feed, "senseos"),
  snapshot_unknown_source: B.snapshotDate(feed, "nope"),
  snapshot_empty: B.snapshotDate(null),
}));
"""


def feed():
    return json.loads((ROOT / "data" / "weapons-feed.json")
                      .read_text(encoding="utf-8"))


def modes_of(build):
    modes = list(build.get("modes") or [])
    if build.get("mode") and build["mode"] not in modes:
        modes.append(build["mode"])
    return modes


class TestBuildsFilterLogic(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        proc = subprocess.run(
            ["node", "-e", NODE_SCRIPT, str(ROOT)],
            capture_output=True, text=True, timeout=60)
        if proc.returncode != 0:
            raise AssertionError("node failed: " + proc.stderr)
        cls.out = json.loads(proc.stdout)
        cls.feed = feed()
        cls.builds = cls.feed["top_builds"]

    def test_counts_match_feed(self):
        b = self.builds
        self.assertEqual(self.out["total"], len(b))
        self.assertEqual(self.out["search_weapon"],
                         sum(1 for x in b if "ci-19" in
                             (x["weapon"] + " " + x["slug"]).lower()))
        self.assertGreater(self.out["search_weapon"], 0)
        for mode in ("operations", "warfare", "detonation"):
            self.assertEqual(
                self.out["mode_" + mode],
                sum(1 for x in b if mode in modes_of(x)), mode)
        self.assertEqual(self.out["tag_budget"],
                         sum(1 for x in b if x.get("tag") == "Budget"))
        self.assertEqual(
            self.out["tag_and_mode"],
            sum(1 for x in b if x.get("tag") == "Budget"
                and "operations" in modes_of(x)))
        classes = {w["slug"]: (w.get("class") or "other").lower()
                   for w in self.feed["weapons"]}
        self.assertEqual(
            self.out["class_sniper"],
            sum(1 for x in b if classes.get(x["slug"], "other") == "sniper"))
        self.assertEqual(self.out["no_match"], 0)

    def test_search_matches_tag_word(self):
        self.assertEqual(
            self.out["search_tag_word"],
            sum(1 for x in self.builds if x.get("tag") == "Budget"))

    def test_available_tags_from_data_only(self):
        expected = sorted({x["tag"] for x in self.builds if x.get("tag")})
        self.assertEqual(sorted(self.out["tags"]), expected)
        self.assertNotIn("", self.out["tags"])

    def test_snapshot_date_is_the_2026_12_10_fetch(self):
        self.assertEqual(self.out["snapshot"], "2026-12-10")
        self.assertEqual(self.out["snapshot_source"], "2026-12-10")
        # Unknown source falls back to the feed date; no data, no date
        # is invented.
        self.assertEqual(self.out["snapshot_unknown_source"], "2026-12-10")
        self.assertEqual(self.out["snapshot_empty"], "")


class TestBuildsHonestyUi(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.js = (WEB / "assets" / "js" / "builds.js").read_text(
            encoding="utf-8")
        cls.html = (WEB / "builds.html").read_text(encoding="utf-8")
        cls.i18n = {lang: json.loads(
            (WEB / "i18n" / f"{lang}.json").read_text(encoding="utf-8"))
            for lang in ("en", "fa")}

    def test_stale_warning_present_and_dated(self):
        self.assertIn("builds.stale_warning", self.js)
        self.assertIn("banner-warning", self.js)
        for lang in ("en", "fa"):
            warn = self.i18n[lang]["builds"]["stale_warning"]
            self.assertIn("{date}", warn, lang)
        en = self.i18n["en"]["builds"]["stale_warning"].lower()
        self.assertIn("paused", en)
        self.assertNotIn("permission", en)
        self.assertIn("may stop working", en)

    def test_per_build_source_date_link(self):
        self.assertIn("builds.source_on", self.js)
        self.assertIn("builds.view_source", self.js)
        self.assertIn("DFT.externalLink(build.url", self.js)
        for lang in ("en", "fa"):
            self.assertIn("{source}", self.i18n[lang]["builds"]["source_on"])
            self.assertIn("{date}", self.i18n[lang]["builds"]["source_on"])

    def test_copy_feedback_success_and_failure(self):
        # Success toast only via DFT.copyText (app.js shows
        # common.copy_failed when the copy actually fails).
        self.assertIn("DFT.copyText(build.code", self.js)
        self.assertIn("builds.build_copied", self.js)
        app = (WEB / "assets" / "js" / "app.js").read_text(encoding="utf-8")
        self.assertIn("common.copy_failed", app)
        for lang in ("en", "fa"):
            self.assertTrue(self.i18n[lang]["common"]["copy_failed"])

    def test_tag_filter_and_clear_filters_wired(self):
        self.assertIn('id="tag-chips"', self.html)
        self.assertIn('id="clear-filters"', self.html)
        self.assertIn("availableTags", self.js)
        self.assertIn("builds.tag_all", self.js)
        self.assertIn("builds.clear_filters", self.html)

    def test_builds_i18n_parity(self):
        en = self.i18n["en"]["builds"]
        fa = self.i18n["fa"]["builds"]
        self.assertEqual(sorted(en), sorted(fa))
        for key in ("stale_title", "stale_warning", "tag_all",
                    "filter_tag", "clear_filters", "source_on",
                    "view_source"):
            self.assertTrue(en[key] and fa[key], key)
            # Persian lines start with a Persian word (RTL rule).
            self.assertTrue("\u0600" <= fa[key][0] <= "\u06ff",
                            (key, fa[key]))

    def test_feed_still_paused_snapshot(self):
        data = feed()
        self.assertEqual(data["status"], "paused")
        self.assertEqual(len(data["top_builds"]), 39)
        self.assertTrue(all(b["source"] == "senseos"
                            for b in data["top_builds"]))


if __name__ == "__main__":
    unittest.main()
