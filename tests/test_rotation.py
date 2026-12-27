#!/usr/bin/env python3
"""Operations map rotation (Season Aurora, 2026-12-13).

Covers: data/rotation.json validity + provenance (dezmathio MIT
transcription cross-checked against timesaver.gg's reading of the
official graphic; UTC is an assumption and must stay labelled as
one), the pure schedule math in web/assets/js/rotation.js (run in
node, no browser), the rotation page + home widget markup, drawer
nav on every page that has one (builds.html is owned by another
change and miniapp.html has no drawer), i18n parity, and the
service-worker shell entries without a cache bump.
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def load(rel):
    return json.loads(read(rel))


MAP_KEYS = {"zero_dam", "layali", "space_city", "tide_prison",
            "brakkesh", "az3"}
VARIANTS = {"Easy", "Normal", "Hard"}


class TestRotationData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = load("data/rotation.json")

    def test_season_and_provenance(self):
        data = self.data
        self.assertEqual(data["season"]["id"], "S12")
        self.assertEqual(data["season"]["name_en"], "Season Aurora")
        self.assertEqual(data["timezone"], "UTC")
        # The graphic prints no time zone: UTC must stay an
        # explicitly labelled assumption, never a silent fact.
        self.assertEqual(data["timezone_confidence"], "assumed")
        self.assertIn("does not print a time zone",
                      data["timezone_note_en"])
        self.assertTrue(data["verified_at"])
        self.assertTrue(data["confidence"])
        self.assertIn("verify in game", data["stale_notice_en"])
        urls = [s["url"] for s in data["sources"]]
        self.assertTrue(any("dezmathio" in u for u in urls), urls)
        self.assertTrue(any("timesaver.gg" in u for u in urls), urls)
        dez = [s for s in data["sources"] if "dezmathio" in s["url"]][0]
        self.assertEqual(dez["license"], "MIT")

    def test_permanent_maps(self):
        got = {(m["map"], m["variant"]) for m in self.data["permanent"]}
        self.assertEqual(got, {
            ("Zero Dam", "Easy"), ("Layali Grove", "Easy"),
            ("Zero Dam", "Normal"), ("Brakkesh", "Normal"),
            ("AZ3", "Normal"), ("Space City", "Normal"),
        })

    def test_rotating_blocks_cover_the_day(self):
        rotating = self.data["rotating"]
        self.assertEqual(rotating["block_hours"], 2)
        blocks = rotating["blocks"]
        self.assertEqual([b["start_utc"] for b in blocks],
                         list(range(0, 24, 2)))
        for block in blocks:
            got = {(m["map"], m["variant"]) for m in block["maps"]}
            if block["start_utc"] % 4 == 0:
                self.assertEqual(
                    got, {("AZ3", "Easy"), ("Tide Prison", "Hard")},
                    block)
            else:
                self.assertEqual(got, {("Space City", "Hard")}, block)

    def test_weekend_maps_and_days(self):
        weekend = self.data["weekend"]
        # JS getUTCDay numbering: Friday=5, Saturday=6, Sunday=0.
        self.assertEqual(sorted(weekend["days_utc"]), [0, 5, 6])
        got = {(m["map"], m["variant"]) for m in weekend["maps"]}
        self.assertEqual(got, {("Layali Grove", "Normal"),
                               ("Brakkesh", "Hard")})
        self.assertIn("subject to change", weekend["note_en"])

    def test_every_entry_is_renderable(self):
        entries = (self.data["permanent"] + self.data["weekend"]["maps"]
                   + [m for b in self.data["rotating"]["blocks"]
                      for m in b["maps"]])
        for entry in entries:
            self.assertIn(entry["map_key"], MAP_KEYS, entry)
            self.assertIn(entry["variant"], VARIANTS, entry)
            self.assertTrue(entry["map"], entry)


@unittest.skipUnless(shutil.which("node"), "node not available")
class TestRotationLogic(unittest.TestCase):
    """stateAt() from rotation.js, exercised in node at fixed
    instants (the module exports its pure math for exactly this)."""

    def state(self, iso):
        script = (
            "const r = require(%s); const d = require(%s);"
            "const s = r.stateAt(d, new Date(%s));"
            "console.log(JSON.stringify({"
            " utcDay: s.utcDay, isWeekend: s.isWeekend,"
            " active: s.activeRotating.map(m => m.map + ' ' + m.variant),"
            " next: s.nextRotating.map(m => m.map + ' ' + m.variant),"
            " countdownMin: s.countdownMs / 60000,"
            " weekendActive: s.weekendActive.length,"
            " opens: s.weekendOpensAt && s.weekendOpensAt.toISOString(),"
            " closes: s.weekendClosesAt && s.weekendClosesAt.toISOString(),"
            " timeline: s.timeline.length,"
            " current: s.timeline.filter(t => t.isCurrent)"
            "   .map(t => t.startUtc),"
            " past: s.timeline.filter(t => t.isPast).length }));"
        ) % (json.dumps(str(ROOT / "web/assets/js/rotation.js")),
             json.dumps(str(ROOT / "data/rotation.json")),
             json.dumps(iso))
        out = subprocess.run(["node", "-e", script], capture_output=True,
                             text=True, timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr)
        return json.loads(out.stdout)

    def test_sunday_space_city_block_weekend_open(self):
        # 2026-12-13 is a Sunday; 10:47 UTC is the 10-12 block.
        s = self.state("2026-12-13T10:47:00Z")
        self.assertEqual(s["utcDay"], 0)
        self.assertTrue(s["isWeekend"])
        self.assertEqual(s["active"], ["Space City Hard"])
        self.assertEqual(s["next"], ["AZ3 Easy", "Tide Prison Hard"])
        self.assertEqual(s["countdownMin"], 73)
        self.assertEqual(s["weekendActive"], 2)
        self.assertEqual(s["closes"], "2026-12-14T00:00:00.000Z")
        self.assertEqual(s["timeline"], 12)
        self.assertEqual(s["current"], [10])
        self.assertEqual(s["past"], 5)

    def test_monday_rollover_weekend_closed(self):
        s = self.state("2026-12-14T00:30:00Z")
        self.assertEqual(s["utcDay"], 1)
        self.assertFalse(s["isWeekend"])
        self.assertEqual(s["active"], ["AZ3 Easy", "Tide Prison Hard"])
        self.assertEqual(s["weekendActive"], 0)
        self.assertEqual(s["opens"], "2026-12-18T00:00:00.000Z")
        self.assertEqual(s["current"], [0])
        self.assertEqual(s["past"], 0)

    def test_block_boundary_and_friday_opening(self):
        s = self.state("2026-12-18T00:00:00Z")  # Friday, block start
        self.assertTrue(s["isWeekend"])
        self.assertEqual(s["active"], ["AZ3 Easy", "Tide Prison Hard"])
        self.assertEqual(s["countdownMin"], 120)
        s = self.state("2026-12-18T23:59:00Z")
        self.assertEqual(s["active"], ["Space City Hard"])
        self.assertEqual(s["countdownMin"], 1)
        self.assertEqual(s["closes"], "2026-12-21T00:00:00.000Z")


class TestRotationUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.page = read("web/rotation.html")
        cls.js = read("web/assets/js/rotation.js")
        cls.index = read("web/index.html")
        cls.css = read("web/assets/css/app.css")

    def test_page_follows_shell_template(self):
        for token in ('id="drawer"', 'data-i18n="rotation.title"',
                      'id="rotation-root"',
                      'src="assets/js/app.js"',
                      'src="assets/js/rotation.js"',
                      "Content-Security-Policy",
                      'aria-current="page" data-i18n="nav.rotation"'):
            self.assertIn(token, self.page, token)
        # Same CSP as the page it was copied from.
        codes = read("web/codes.html")
        csp = lambda html: html.split(
            'http-equiv="Content-Security-Policy" content="', 1)[1] \
            .split('"', 1)[0]
        self.assertEqual(csp(self.page), csp(codes))

    def test_home_widget(self):
        # The duplicated home rotation widget was removed; the live
        # operations center is the single home rotation surface.
        self.assertNotIn('id="home-rotation"', self.index)
        for token in ('id="v4-ops"', 'id="v4-ops-body"',
                      'href="rotation.html"',
                      'src="assets/js/rotation.js"'):
            self.assertIn(token, self.index, token)
        # wiki.js still loads (codes + hero) and rotation.js chains
        # onLanguageChange instead of replacing it.
        self.assertIn('src="assets/js/wiki.js"', self.index)
        self.assertIn("var prev = DFT.onLanguageChange", self.js)

    def test_drawer_nav_everywhere_with_a_drawer(self):
        # miniapp.html has no drawer at all; every other page,
        # builds.html included, carries the rotation link.
        for page in sorted((ROOT / "web").glob("*.html")):
            if page.name == "miniapp.html":
                continue
            html = page.read_text(encoding="utf-8")
            self.assertIn('href="rotation.html"', html, page.name)
            self.assertIn('data-i18n="nav.rotation"', html, page.name)

    def test_js_contract(self):
        self.assertNotIn("innerHTML", self.js)
        self.assertIn('DFT.fetchFeed("rotation")', self.js)
        self.assertIn("30 * 1000", self.js)          # auto-update
        # Region timezone selector: persisted, Tehran default.
        self.assertIn('id="rotation-tz"', self.page)
        self.assertIn('"dft-rotation-tz"', self.js)
        self.assertIn('"Asia/Tehran"', self.js)
        for zone in ("tehran", "local", "utc", "europe", "na_east",
                     "na_west", "asia", "dubai", "oceania"):
            self.assertIn(f'value="{zone}"', self.page, zone)
            self.assertIn(f"tz_{zone}", read("web/i18n/fa.json"), zone)
        self.assertIn("visibilitychange", self.js)   # day rollover
        self.assertIn('"Asia/Tehran"', self.js)      # Tehran column
        self.assertIn("getUTCDay", self.js)          # UTC decisions
        self.assertIn(".rotation-chip", self.css)
        self.assertIn(".rotation-table", self.css)
        self.assertIn(".home-rotation", self.css)

    def test_sw_shell_and_cache_bump(self):
        sw = read("web/sw.js")
        self.assertIn('"./rotation.html"', sw)
        self.assertIn('"./assets/js/rotation.js"', sw)
        self.assertIn('var CACHE = "dft-v59"', sw)
        # Rotation schedule precached layout-aware (no ../ escape
        # above the live subpath), like the search index.
        self.assertIn('"./data/rotation.json"', sw)
        self.assertIn("ROTATION_DATA", sw)

    def test_page_title_registered(self):
        self.assertIn('"rotation.html": "title.rotation"',
                      read("web/assets/js/app.js"))

    def test_i18n_parity_and_persian_first(self):
        fa, en = load("web/i18n/fa.json"), load("web/i18n/en.json")
        self.assertEqual(sorted(fa["rotation"]), sorted(en["rotation"]))
        self.assertIn("rotation", fa["nav"])
        self.assertIn("rotation", en["nav"])
        self.assertIn("rotation", fa["title"])
        self.assertIn("rotation", en["title"])
        self.assertEqual(fa["rotation"]["home_title"],
                         "الان چه نقشه‌ای فعاله؟")
        # RTL rule: every Persian string starts with a Persian word
        # (or a placeholder), never a Latin word.
        for key, value in fa["rotation"].items():
            first = value.lstrip("{ ").split(" ")[0]
            self.assertFalse(first.isascii() and first.isalpha(),
                             f"fa rotation.{key} starts Latin: {value}")


if __name__ == "__main__":
    unittest.main()
