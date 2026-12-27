"""Grouped drawer menu (2026-12-27).

The flat 30-link drawer needed a long scroll. Links are regrouped in
the shared core by player job (daily / maps / database / tools /
settings), each group collapsible. These tests pin the contract:
every current destination appears exactly once across the groups
(plus the single About row), group labels exist in both languages,
and the collapsible/accessibility hooks are present.
"""

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


EXPECTED = {
    "index.html", "codes.html", "rotation.html", "missions.html",
    "news.html", "history.html",
    "operations.html", "ops-zero-dam.html", "ops-layali-grove.html",
    "ops-space-city.html", "ops-tide-prison.html", "ops-brakkesh.html",
    "ops-az3.html", "warfare.html",
    "operators.html", "weapons.html", "builds.html", "gear.html",
    "ammo-chart.html", "collectibles.html", "crafting.html",
    "consumables.html", "fishing.html", "blacksite.html", "market.html",
    "tools.html", "squad.html", "assistant.html", "search.html",
    "about.html",
}


class DrawerGroupsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.js = read("web/assets/js/app.js")
        cls.css = read("web/assets/css/app.css")

    def test_every_destination_exactly_once(self):
        block = self.js.split("var DRAWER_GROUPS = [", 1)[1].split("];", 1)[0]
        hrefs = re.findall(r'"([a-z0-9-]+\.html)"', block)
        # About keeps its own single row outside the groups.
        self.assertEqual(sorted(hrefs), sorted(EXPECTED - {"about.html"}))
        self.assertEqual(len(hrefs), len(set(hrefs)), "duplicate destination")

    def test_group_labels_both_languages(self):
        for lang in ("fa", "en"):
            nav = json.loads(read(f"web/i18n/{lang}.json"))["nav"]
            for key in ("daily", "maps", "database", "tools", "settings"):
                self.assertIn(key, nav, f"{lang} nav.{key}")
                self.assertTrue(nav[key].strip())

    def test_collapsible_accessibility_hooks(self):
        for token in ("drawer-group-toggle", "aria-expanded",
                      "aria-controls", "drawer-group-body",
                      "drawer-collapsible"):
            self.assertIn(token, self.js)
        self.assertIn(".drawer-group-body[hidden]", self.css)
        self.assertIn("prefers-reduced-motion", self.css)

    def test_daily_group_open_by_default(self):
        self.assertIn('{ key: "nav.daily", open: true', self.js)

    def test_symmetric_map_modes(self):
        # Operations and Warfare share one shape: a mode row each,
        # expanding only its own maps, opening one closes the other.
        for token in ("WARFARE_MAPS", "drawer-mode-toggle",
                      "drawer-mode-body", "nav.all_operations",
                      "nav.all_warfare"):
            self.assertIn(token, self.js)
        block = self.js.split("var WARFARE_MAPS = [", 1)[1].split("];", 1)[0]
        hrefs = re.findall(r'"(warfare-[a-z-]+\.html)"', block)
        self.assertEqual(len(hrefs), 14)
        self.assertEqual(len(hrefs), len(set(hrefs)))
        for lang in ("fa", "en"):
            nav = json.loads(read(f"web/i18n/{lang}.json"))["nav"]
            for key in ("operations", "warfare", "all_operations",
                        "all_warfare"):
                self.assertTrue(nav[key].strip(), f"{lang} nav.{key}")
        self.assertIn(".drawer-mode-body[hidden]", self.css)
        self.assertIn(".drawer-mode-toggle.is-open", self.css)

    def test_cache_pin(self):
        self.assertIn('var CACHE = "dft-v63";', read("web/sw.js"))


if __name__ == "__main__":
    unittest.main()
