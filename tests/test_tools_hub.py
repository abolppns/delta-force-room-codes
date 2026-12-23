"""Tools hub overview (approved polished mockup 2026-12-14).

The hub sits above the existing calculator + route planner on
tools.html: tabs, live rotation timers from the shared rotation
math, today's codes from the room-codes feed with stale labelling,
organized tool cards and a next-step card. These tests pin the
structure, the real-data wiring, i18n parity and the cache bump so
the hub can never silently turn into invented sample data.
"""

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class ToolsHubTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = read("web/tools.html")
        cls.js = read("web/assets/js/tools-hub.js")
        cls.css = read("web/assets/css/app.css")
        cls.en = json.loads(read("web/i18n/en.json"))
        cls.fa = json.loads(read("web/i18n/fa.json"))

    def test_hub_sections_present(self):
        for marker in ('id="hub-live-body"', 'id="hub-codes-body"',
                       'class="hub-tabs"', "hub-tools-grid",
                       'data-i18n="tools.hub_next_step"'):
            self.assertIn(marker, self.html)

    def test_tabs_link_to_real_pages(self):
        for href in ("tools.html", "rotation.html", "operations.html",
                     "builds.html", "missions.html"):
            self.assertIn(f'class="hub-tab', self.html)
            self.assertIn(f'href="{href}"', self.html)
        self.assertIn('hub-tab is-on" href="tools.html" '
                      'aria-current="page"', self.html)

    def test_existing_tools_preserved(self):
        for marker in ('id="calc-loot"', 'id="route-map"',
                       'id="scenario-save"', 'id="route-download"',
                       'src="assets/js/tools.js"'):
            self.assertIn(marker, self.html)

    def test_real_data_wiring(self):
        self.assertIn('src="assets/js/rotation.js"', self.html)
        self.assertIn('src="assets/js/tools-hub.js"', self.html)
        self.assertIn("DFT.rotation.stateAt", self.js)
        self.assertIn('fetchFeed("rotation")', self.js)
        self.assertIn('fetchFeed("room-codes")', self.js)
        # Stale codes are labelled old, never shown as today's.
        self.assertIn("valid_from < today", self.js)
        self.assertIn("home.stale_badge", self.js)
        # Safe rendering only.
        self.assertNotIn("innerHTML", self.js)

    def test_i18n_parity_for_hub_keys(self):
        en = {k for k in self.en["tools"] if k.startswith("hub_")}
        fa = {k for k in self.fa["tools"] if k.startswith("hub_")}
        self.assertTrue(en)
        self.assertEqual(en, fa)
        for key in en:
            self.assertTrue(self.en["tools"][key].strip())
            self.assertTrue(self.fa["tools"][key].strip())

    def test_glass_styles_and_cache(self):
        for cls in (".hub-tabs", ".hub-live-row", ".hub-timer-value",
                    ".hub-codes-grid", ".hub-tools-grid", ".hub-task"):
            self.assertIn(cls, self.css)
        sw = read("web/sw.js")
        self.assertIn('var CACHE = "dft-v50";', sw)
        self.assertIn('"./assets/js/tools-hub.js"', sw)


if __name__ == "__main__":
    unittest.main()
