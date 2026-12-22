#!/usr/bin/env python3
"""Tools page (Phase 2, 2026-12-13): loot profit calculator +
marker-based route planner v1.

Covers: the pure math in web/assets/js/tools.js (run in node, no
browser) — amount parsing incl. Persian digits, net/break-even/
margin, stop-count scaling, and route planning over the REAL
data/maps/*.json markers (every stop must be a marker that exists;
no invented safes/extracts on the four sparse maps — the honest
fallback notes must fire instead). Plus the page markup, drawer
nav injection, i18n parity for the tools keys, search-index page
entries and the service-worker shell (cache dft-v37).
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


MAPS = ["zero-dam", "layali-grove", "space-city",
        "tide-prison", "brakkesh", "az3"]
# Maps whose marker data has no safes and no extracts (only sparse
# "locations" markers): fallbacks must be labelled, never invented.
SPARSE_MAPS = {"layali-grove", "tide-prison", "brakkesh", "az3"}


def node_eval(script):
    proc = subprocess.run(
        ["node", "-e", script], cwd=ROOT,
        capture_output=True, text=True)
    if proc.returncode != 0:
        raise AssertionError(f"node failed: {proc.stderr}")
    return json.loads(proc.stdout)


@unittest.skipUnless(shutil.which("node"), "node not available")
class TestToolsPureMath(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = node_eval("""
const fs = require("fs");
const T = require("./web/assets/js/tools.js");
const routes = {};
for (const slug of T.MAPS) {
  const d = JSON.parse(fs.readFileSync("data/maps/" + slug + ".json", "utf8"));
  routes[slug] = {};
  for (const goal of T.GOALS) {
    const p = T.planRoute(d.markers, d.bounds, goal, 15, "med");
    routes[slug][goal] = {
      pool: p.poolSize, notes: p.notes,
      stops: p.stops.map(s => [s.type, s.x, s.y, !!s.isExtract])
    };
  }
}
console.log(JSON.stringify({
  parse: ["۸۵۰٬۰۰۰", "850k", "850,000", "", "abc", "1.5k", "۴۰۰ هزار"]
    .map(s => T.parseAmount(s)),
  calc: T.calcLoot(850000, 400000, 50000),
  calcLoss: T.calcLoot(300000, 400000, 50000),
  calcFree: T.calcLoot(100, 0, 0),
  counts: [10, 15, 25, 40].map(t =>
    ["low", "med", "high"].map(r => T.stopCount(t, r))),
  lowValuableTypes: (() => {
    const d = JSON.parse(fs.readFileSync("data/maps/zero-dam.json", "utf8"));
    return T.planRoute(d.markers, d.bounds, "valuable", 40, "low")
      .stops.map(s => s.type);
  })(),
  routes
}));
""")

    def test_parse_amount(self):
        got = self.out["parse"]
        self.assertEqual(got[:3], [850000, 850000, 850000])
        self.assertEqual(got[3], 0)          # empty means zero
        self.assertIsNone(got[4])            # NaN serialises as null
        self.assertEqual(got[5], 1500)
        self.assertEqual(got[6], 400000)     # Persian digits + هزار

    def test_calc_loot(self):
        c = self.out["calc"]
        self.assertEqual(c["cost"], 450000)
        self.assertEqual(c["net"], 400000)
        self.assertEqual(c["breakEven"], 450000)
        self.assertEqual(c["stillNeed"], 0)
        self.assertAlmostEqual(c["marginPct"], 88.888, places=2)
        loss = self.out["calcLoss"]
        self.assertEqual(loss["net"], -150000)
        self.assertEqual(loss["stillNeed"], 150000)
        # Free run: margin is null (dash in UI), never Infinity.
        self.assertIsNone(self.out["calcFree"]["marginPct"])

    def test_stop_count_scales_with_time_and_risk(self):
        self.assertEqual(self.out["counts"],
                         [[2, 3, 4], [3, 4, 5], [5, 6, 7], [7, 8, 9]])

    def test_low_risk_skips_code_rooms(self):
        self.assertNotIn("code_room", self.out["lowValuableTypes"])

    def test_every_stop_is_a_real_marker(self):
        for slug in MAPS:
            data = load(f"data/maps/{slug}.json")
            real = {(r[0], r[1], r[2]) for r in data["markers"]}
            for goal, route in self.out["routes"][slug].items():
                self.assertTrue(route["stops"], f"{slug}/{goal} empty")
                for typ, x, y, _ in route["stops"]:
                    self.assertIn((typ, x, y), real,
                                  f"{slug}/{goal} invented {typ}")

    def test_goal_types_and_extract_last(self):
        for slug in MAPS:
            routes = self.out["routes"][slug]
            self.assertTrue(all(s[0] == "keycard_room"
                                for s in routes["keycard"]["stops"]), slug)
            if slug not in SPARSE_MAPS:
                self.assertTrue(all(
                    s[0] in ("c_safe", "c_small_safe")
                    for s in routes["safes"]["stops"]), slug)
                last = routes["extract"]["stops"][-1]
                self.assertTrue(last[0].startswith("extract"), slug)
                self.assertTrue(last[3], slug)

    def test_sparse_maps_label_their_fallbacks(self):
        for slug in SPARSE_MAPS:
            routes = self.out["routes"][slug]
            self.assertIn("safes_fallback", routes["safes"]["notes"], slug)
            self.assertIn("no_extract", routes["extract"]["notes"], slug)
            # No extract marker may appear where the data has none.
            self.assertFalse(any(s[0].startswith("extract")
                                 for s in routes["extract"]["stops"]), slug)
        # AZ3 has no high_value markers at all.
        self.assertIn("valuable_partial",
                      self.out["routes"]["az3"]["valuable"]["notes"])


class TestToolsPage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = read("web/tools.html")
        cls.js = read("web/assets/js/tools.js")
        cls.app = read("web/assets/js/app.js")
        cls.sw = read("web/sw.js")

    def test_page_shell_and_modules(self):
        self.assertIn('data-i18n="tools.hub_title"', self.html)
        self.assertIn('src="assets/js/tools.js"', self.html)
        self.assertIn('src="assets/js/app.js"', self.html)
        self.assertIn('href="tools.html" aria-current="page"', self.html)
        # Drawer link + active hub Overview tab.
        self.assertEqual(self.html.count('aria-current="page"'), 2)
        for el_id in ("calc-loot", "calc-gear", "calc-other", "calc-net",
                      "calc-breakeven", "calc-margin", "scenario-save",
                      "scenario-list", "route-map", "route-goal",
                      "route-time", "route-risk", "route-result",
                      "route-copy", "route-save", "favorite-list"):
            self.assertIn(f'id="{el_id}"', self.html, el_id)
        for slug in MAPS:
            self.assertIn(f'value="{slug}"', self.html, slug)
        self.assertNotIn("innerHTML", self.js)
        self.assertNotIn("https://", self.js)

    def test_honest_route_label(self):
        fa = load("web/i18n/fa.json")
        self.assertIn("مسیر پیشنهادی بر اساس نشانگرها، نه مسیر داخل ساختمان",
                      fa["tools"]["route_note"])

    def test_persistence_and_share_keys(self):
        for key in ("dft-tools-calc", "dft-tools-scenarios",
                    "dft-tools-routes"):
            self.assertIn(key, self.js)
        # Route sharing is URL query params, validated against the
        # allowed map/goal/time/risk sets before use.
        self.assertIn("URLSearchParams", self.js)
        self.assertIn('searchParams.set("map"', self.js)
        self.assertIn("MAPS.indexOf", self.js)
        # Markers come from the same files the map pages render.
        self.assertIn('DFT.fetchFeed("maps/" + p.map)', self.js)

    def test_nav_injection_and_title(self):
        self.assertIn('a[href="tools.html"]', self.app)
        self.assertIn('"nav.tools"', self.app)
        self.assertIn('"tools.html": "title.tools"', self.app)

    def test_i18n_parity(self):
        en, fa = load("web/i18n/en.json"), load("web/i18n/fa.json")
        self.assertEqual(set(en["tools"]), set(fa["tools"]))
        self.assertIn("tools", en["nav"])
        self.assertIn("tools", fa["nav"])
        self.assertEqual(en["title"]["tools"], "Tools")
        self.assertEqual(fa["title"]["tools"], "ابزارها")

    def test_sw_shell_and_cache(self):
        self.assertIn('var CACHE = "dft-v43";', self.sw)
        self.assertIn('"./tools.html"', self.sw)
        self.assertIn('"./assets/js/tools.js"', self.sw)

    def test_search_index_entries(self):
        index = load("data/search-index.json")
        tools = [e for e in index["entries"] if e["u"] == "tools.html"]
        names = {e["n"]["en"] for e in tools}
        self.assertEqual(names, {"Tools", "Loot profit calculator",
                                 "Route planner"})
        gen = read("scripts/generate_search_index.py")
        self.assertIn('"tools.html"', gen)


if __name__ == "__main__":
    unittest.main()


class TestRouteMapImage(unittest.TestCase):
    """Route drawn on map + PNG download (2026-12-13)."""

    def test_projection_inside_bounds(self):
        out = node_eval("""
const fs = require("fs");
const T = require("./web/assets/js/tools.js");
const res = {};
for (const slug of T.MAPS) {
  const d = JSON.parse(fs.readFileSync("data/maps/" + slug + ".json", "utf8"));
  const plan = T.planRoute(d.markers, d.bounds, "valuable", 15, "high");
  res[slug] = plan.stops.map(s => T.projectStop(s, d.bounds, d.transformation));
}
console.log(JSON.stringify(res));
""")
        for slug, pts in out.items():
            self.assertTrue(pts, slug)
            for pt in pts:
                self.assertIsNotNone(pt, slug)
                self.assertTrue(-0.02 <= pt["u"] <= 1.02, (slug, pt))
                self.assertTrue(-0.02 <= pt["v"] <= 1.02, (slug, pt))

    def test_download_ui_and_csp(self):
        html = read("web/tools.html")
        self.assertIn('id="route-download"', html)
        self.assertIn("https://cdn.th.gl", html)
        js = read("web/assets/js/tools.js")
        for needle in ("drawRouteMap", "downloadRouteImage",
                       "route-map-canvas", "toBlob", "image/png"):
            self.assertIn(needle, js)
        for lang in ("fa", "en"):
            tools = load(f"web/i18n/{lang}.json")["tools"]
            for key in ("download_image", "route_map_alt",
                        "route_image_saved", "image_credit"):
                self.assertIn(key, tools, (lang, key))
