#!/usr/bin/env python3
"""Friend-audit fixes: Layali Grove map view + route planner stops.

Map: every map's bounds project to the same 512x512 square at zoom 0
and Layali's valuable-only default still shows 67 of its 96 markers,
so the "over-zoomed, blurry, one marker" report was the initial
view (integer zoom snap flooring the fit, 64px cluster cells
collapsing the sparse markers, zoom allowed to 12 over native-2
tiles), not the filter or Layali-specific config. The engine now
fits fractionally, clusters in 44px cells with real single markers,
caps zoom one level past native, and guards the valuable default
against ever hiding nearly everything.

Route planner: stops carry a reason code; keycard stops are
enriched with the real room name/guide price/local photo ONLY on
an exact coordinate match in data/keycards.json (Zero Dam only in
current data); the line is dotted and labelled a suggested order,
in the list, on the canvas and in the downloaded PNG legend.
"""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAPS = ["zero-dam", "layali-grove", "space-city",
        "tide-prison", "brakkesh", "az3"]


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def load(rel):
    return json.loads(read(rel))


def node_eval(script):
    proc = subprocess.run(["node", "-e", script], cwd=ROOT,
                          capture_output=True, text=True)
    if proc.returncode != 0:
        raise AssertionError(f"node failed: {proc.stderr}")
    return json.loads(proc.stdout)


class TestMapInitialView(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = read("web/assets/js/map-engine.js")

    def test_all_maps_same_geometry_layali_not_special(self):
        # The fix must be view logic, not a Layali data hack: all
        # bounds are 512px squares and Layali valuable share is high.
        for slug in MAPS:
            d = load(f"data/maps/{slug}.json")
            t, b = d["transformation"], d["bounds"]
            self.assertAlmostEqual(abs(t[0] * (b[1][1] - b[0][1])), 512,
                                   places=4, msg=slug)
            self.assertAlmostEqual(abs(t[2] * (b[1][0] - b[0][0])), 512,
                                   places=4, msg=slug)
        layali = load("data/maps/layali-grove.json")
        valuable = set(layali["valuable"])
        shown = sum(1 for r in layali["markers"]
                    if r[0] in valuable and r[4] == "ground")
        self.assertEqual(shown, 67)
        self.assertEqual(len(layali["markers"]), 96)

    def test_fractional_fit_whole_map(self):
        self.assertIn("zoomSnap: 0.1", self.engine)
        self.assertIn("function fitWholeMap()", self.engine)
        self.assertIn("map.fitBounds(BOUNDS", self.engine)
        # Settle-refit, cancelled by real interaction / focus link.
        self.assertIn("userTouchedMap", self.engine)
        self.assertIn("if (!userTouchedMap) { fitWholeMap();",
                      self.engine)

    def test_zoom_capped_past_native(self):
        self.assertIn("(data.max_native_zoom || 0) + 1", self.engine)
        self.assertIn("Math.max(3, Math.min(data.max_zoom || 12,",
                      self.engine)

    def test_valuable_default_guard_keeps_all_current_maps_on(self):
        self.assertIn("var valuableOnly = true", self.engine)
        self.assertIn("groundValuable / groundRows.length < 0.05",
                      self.engine)
        for slug in MAPS:
            d = load(f"data/maps/{slug}.json")
            valuable = set(d["valuable"])
            ground = [r for r in d["markers"] if r[4] == "ground"]
            shown = sum(1 for r in ground if r[0] in valuable)
            self.assertGreaterEqual(shown, 8, slug)
            self.assertGreaterEqual(shown / len(ground), 0.05, slug)

    def test_clusters_smaller_and_single_is_real_marker(self):
        self.assertIn("var cell = 44;", self.engine)
        self.assertIn("rows.length === 1", self.engine)
        self.assertIn("popupContent(r[0], r[4], r[3])", self.engine)

    def test_manual_route_line_dotted_and_labelled(self):
        self.assertIn('dashArray: "1 12"', self.engine)
        self.assertIn("tools.route_line_note", self.engine)


@unittest.skipUnless(shutil.which("node"), "node not available")
class TestRouteStops(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.js = read("web/assets/js/tools.js")
        cls.out = node_eval("""
const fs = require("fs");
const T = require("./web/assets/js/tools.js");
const cards = JSON.parse(
  fs.readFileSync("data/keycards.json", "utf8")).cards;
const res = {};
for (const slug of T.MAPS) {
  const d = JSON.parse(
    fs.readFileSync("data/maps/" + slug + ".json", "utf8"));
  const p = T.planRoute(d.markers, d.bounds, "keycard", 25, "med");
  T.enrichStops(p.stops, cards, slug);
  res[slug] = p.stops.map(s => ({
    type: s.type, reason: s.reason, floor: s.floor,
    card: s.card ? {name: s.card.name.en,
                    price: s.card.guidePrice,
                    image: s.card.image} : null
  }));
}
const exact = [{type: "keycard_room", x: -785997, y: 367598},
               {type: "keycard_room", x: -785996, y: 367598}];
T.enrichStops(exact, cards, "zero-dam");
const remote = [{type: "keycard_room", x: 1, y: 2}];
T.enrichStops(remote, [{map: "zero-dam", lat: 1, lng: 2,
  name: {en: "X"}, image: "https://example.invalid/x.png",
  guide_price: 5}], "zero-dam");
console.log(JSON.stringify({res,
  exact: exact.map(s => !!s.card),
  remoteImage: remote[0].card.image}));
""")

    def test_every_stop_has_reason_and_floor(self):
        for slug, stops in self.out["res"].items():
            self.assertTrue(stops, slug)
            for s in stops:
                self.assertEqual(s["reason"], "keycard_room", slug)
                self.assertTrue(s["floor"], slug)

    def test_enrichment_exact_match_only(self):
        self.assertEqual(self.out["exact"], [True, False])
        # Zero Dam stops get real rooms/prices/local photos...
        zd = [s for s in self.out["res"]["zero-dam"] if s["card"]]
        self.assertTrue(zd)
        for s in zd:
            self.assertTrue(s["card"]["name"])
            self.assertIsInstance(s["card"]["price"], int)
            self.assertTrue(
                s["card"]["image"].startswith("assets/img/keycards/"))
        # ...other maps' cards have no coordinates, so no borrowing.
        for slug in MAPS:
            if slug == "zero-dam":
                continue
            self.assertFalse(
                any(s["card"] for s in self.out["res"][slug]), slug)

    def test_remote_image_never_kept(self):
        self.assertIsNone(self.out["remoteImage"])
        self.assertNotIn("https://", self.js)
        self.assertNotIn("innerHTML", self.js)

    def test_stop_display_and_legend_share_titles(self):
        for needle in ("stopTitle(plan, s, i)", "stopMeta(plan, s, i)",
                       "stopReasonText(s)", "routeLineNote()",
                       'DFT.fetchFeed("keycards")',
                       "enrichStops(plan.stops, cards, p.map)"):
            self.assertIn(needle, self.js)
        # Downloaded legend reuses the same helpers as the list.
        legend = self.js.split("var ly = headH + mapH", 1)[1]
        self.assertIn("stopTitle(plan, s, i)", legend)
        self.assertIn("stopMeta(plan, s, i)", legend)
        self.assertIn("stopReasonText(s)", legend)
        self.assertIn('DFT.t("tools.route_note")', legend)

    def test_canvas_line_dotted_not_solid(self):
        self.assertIn("ctx.setLineDash([0.1,", self.js)
        self.assertIn("ctx.setLineDash([])", self.js)


if __name__ == "__main__":
    unittest.main()
