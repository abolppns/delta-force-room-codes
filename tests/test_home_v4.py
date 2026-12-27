"""Home v4 (2026-12-27): operations center, discovery chain,
daily discovery, my-operation checklist and archive counts."""

import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEB = ROOT / "web"


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class TestHomeV4(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index = read("web/index.html")
        cls.js = read("web/assets/js/home-v4.js")
        cls.css = read("web/assets/css/home-v4.css")
        cls.sw = read("web/sw.js")

    def test_sections_present(self):
        for marker in ("v4-ops-body", "v4-chain-list",
                       "v4-changed-list", "v4-discovery-body",
                       "v4-my-operation", "v4-op-checklist",
                       "v4-continue-body", "v4-counts"):
            self.assertIn(marker, self.index, marker)

    def test_assets_linked_and_precached(self):
        self.assertIn("assets/css/home-v4.css", self.index)
        self.assertIn("assets/js/home-v4.js", self.index)
        self.assertIn('"./assets/css/home-v4.css"', self.sw)
        self.assertIn('"./assets/js/home-v4.js"', self.sw)
        self.assertIn('var CACHE = "dft-v62";', self.sw)

    def test_real_feeds_no_innerhtml(self):
        for feed in ("room-codes", "rotation", "operators",
                     "keycards", "weapon-stats", "gear", "news-feed"):
            self.assertIn('"%s"' % feed, self.js, feed)
        self.assertNotIn("innerHTML", self.js)
        self.assertIn("textContent", self.js)

    def test_my_operation_local_only(self):
        self.assertIn("dft-my-operation", self.js)
        self.assertIn("localStorage", self.js)

    def test_i18n_keys_both_languages(self):
        fa = json.loads(read("web/i18n/fa.json"))["home"]
        en = json.loads(read("web/i18n/en.json"))["home"]
        v4_fa = {k for k in fa if k.startswith("v4_")}
        v4_en = {k for k in en if k.startswith("v4_")}
        self.assertEqual(v4_fa, v4_en)
        self.assertEqual(len(v4_fa), 68)

    def test_compact_hero_and_opaque_nav(self):
        self.assertIn("min-height: 372px", self.css)
        self.assertIn("96%", self.css)
        self.assertIn("prefers-reduced-motion", self.css)


if __name__ == "__main__":
    unittest.main()
