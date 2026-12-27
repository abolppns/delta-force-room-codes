"""Chain for every map, ready draft, one-step codes (2026-12-27)."""

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class DeepseekThreeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.home = read("web/assets/js/home-v4.js")
        cls.app = read("web/assets/js/app.js")
        cls.index = read("web/index.html")

    def test_chain_generated_for_all_six_maps(self):
        for slug in ("zero-dam", "layali-grove", "space-city",
                     "tide-prison", "brakkesh", "az3"):
            self.assertIn('slug: "%s"' % slug, self.home)
        self.assertIn("function chainFor", self.home)
        self.assertIn("v4-chain-maps", self.index)
        # Only Zero Dam and Space City carry code-room markers in
        # data/maps/*.json; the rest are honest gaps (marker: null).
        self.assertEqual(self.home.count("marker: null"), 4)
        self.assertIn('marker: "-776416,318866"', self.home)
        self.assertIn('marker: "-469376,647843"', self.home)
        self.assertIn("v4_chain_map_unconfirmed", self.home)

    def test_ready_draft_not_zeroes(self):
        self.assertIn("function draftOperation", self.home)
        self.assertIn("activeRotating", self.home)
        self.assertIn("v4-op-draft-start", self.index)
        self.assertIn("v4_continue_draft", self.home)

    def test_codes_one_step_everywhere(self):
        self.assertIn('{ href: "codes.html", icon: "icon-clock"',
                      self.app)
        self.assertIn("drawer-pinned-codes", self.app)
        self.assertIn("nav.codes_today", self.app)

    def test_new_strings_both_languages(self):
        for lang in ("fa", "en"):
            data = json.loads(read("web/i18n/%s.json" % lang))
            self.assertIn("codes_today", data["nav"])
            for key in ("v4_chain_code_missing",
                        "v4_chain_map_unconfirmed",
                        "v4_chain_keycard_none",
                        "v4_chain_keycard_none_sub",
                        "v4_op_draft_note", "v4_op_draft_start",
                        "v4_continue_draft"):
                self.assertIn(key, data["home"], "%s %s" % (lang, key))
                self.assertTrue(data["home"][key].strip())

    def test_cache_pin(self):
        self.assertIn('var CACHE = "dft-v62";', read("web/sw.js"))


if __name__ == "__main__":
    unittest.main()
