#!/usr/bin/env python3
"""Warfare section (big-move 2026-12-12): hub + 14 map pages.

Honest skeleton only — typographic cards, «در حال تکمیل» everywhere,
no invented map data or images. Data file keeps every unknown null
until Spider's screenshots land (docs/warfare-screenshots-fa.md).
"""

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
MAPS = ["zenith-port", "ascension", "trench-lines", "threshold",
        "shafted", "the-mog", "coliseum", "monument", "cyclone",
        "fault", "trainwreck", "knife-edge", "aftershock", "cracked"]


class TestWarfarePages(unittest.TestCase):
    def test_hub_and_14_map_pages_exist(self):
        self.assertTrue((WEB / "warfare.html").exists())
        for slug in MAPS:
            self.assertTrue((WEB / f"warfare-{slug}.html").exists(), slug)

    def test_hub_cards_link_every_map(self):
        hub = (WEB / "warfare.html").read_text(encoding="utf-8")
        self.assertEqual(hub.count('class="wf-card"'), 14)
        for slug in MAPS:
            self.assertIn(f'href="warfare-{slug}.html"', hub, slug)
        self.assertIn("در حال تکمیل", hub)
        self.assertIn('id="wf-map-search"', hub)

    def test_map_pages_honest_no_invented_data(self):
        for slug in MAPS:
            html = (WEB / f"warfare-{slug}.html").read_text(encoding="utf-8")
            self.assertIn("در حال تکمیل", html, slug)
            self.assertIn('href="warfare.html"', html, slug)
            # No invented image: only Coliseum has a (Spider-supplied,
            # confidently assigned) poster; the rest stay typographic.
            main = html.split("<main", 1)[1]
            if slug == "coliseum":
                self.assertIn("warfare-coliseum-banner.webp", main)
            else:
                self.assertNotIn("<img", main, slug)
            self.assertIn("assets/css/warfare.css", html, slug)
            self.assertIn("assets/js/warfare.js", html, slug)

    def test_drawer_hub_only_no_sublinks(self):
        for page in WEB.glob("*.html"):
            if page.name == "miniapp.html":
                continue
            html = page.read_text(encoding="utf-8")
            drawer = html.split('id="drawer"', 1)[1].split("</nav>", 1)[0]
            self.assertIn('href="warfare.html"', drawer, page.name)
            self.assertNotIn('href="warfare-', drawer, page.name)
            self.assertNotIn("nav-disabled", drawer, page.name)

    def test_data_file_unknowns_stay_null(self):
        data = json.loads((ROOT / "data" / "warfare-maps.json")
                          .read_text(encoding="utf-8"))
        self.assertEqual([m["id"] for m in data["maps"]], MAPS)
        for m in data["maps"]:
            self.assertEqual(m["status"], "incomplete", m["id"])
            self.assertIsNone(m["name_fa"], m["id"])
            if m["id"] == "coliseum":
                self.assertEqual(
                    m["image"],
                    "assets/img/maps/warfare-coliseum-banner.webp")
            else:
                self.assertIsNone(m["image"], m["id"])
            self.assertIsNone(m["vehicles"], m["id"])  # unknown, not none
            self.assertEqual(m["modes"], [], m["id"])
            if m["id"] != "coliseum":
                self.assertEqual(m["sources"], [], m["id"])
        # 18 unassigned posters await Spider mapping — never guessed.
        un = data["unassigned_posters"]
        self.assertEqual(len(un), 18)
        self.assertTrue(all(u["map"] is None for u in un))
        for u in un:
            self.assertTrue((WEB / u["file"]).exists(), u["file"])

    def test_i18n_parity_and_titles(self):
        def flat(d, prefix=""):
            out = {}
            for k, v in d.items():
                if isinstance(v, dict):
                    out.update(flat(v, prefix + k + "."))
                else:
                    out[prefix + k] = v
            return out

        fa = flat(json.loads((WEB / "i18n" / "fa.json").read_text()))
        en = flat(json.loads((WEB / "i18n" / "en.json").read_text()))
        self.assertEqual(set(fa), set(en))
        self.assertIn("warfare.hub_title", fa)
        self.assertIn("title.warfare", fa)
        for slug in MAPS:
            self.assertIn("title.warfare_" + slug.replace("-", "_"), fa)

    def test_sw_precache_and_cache_bump(self):
        sw = (WEB / "sw.js").read_text(encoding="utf-8")
        self.assertIn('var CACHE = "dft-v38";', sw)
        self.assertIn('"./warfare.html"', sw)
        for slug in MAPS:
            self.assertIn(f'"./warfare-{slug}.html"', sw, slug)
        self.assertIn('"./assets/css/warfare.css"', sw)
        self.assertIn('"./assets/js/warfare.js"', sw)
        self.assertIn('"./assets/js/assistant-config.js"', sw)

    def test_css_uses_tokens_no_copied_values(self):
        css = (WEB / "assets" / "css" / "warfare.css").read_text(
            encoding="utf-8")
        self.assertIn("var(--accent)", css)
        self.assertIn("var(--surface)", css)
        self.assertIn("prefers-reduced-motion", css)
        # No hard-coded hex colours: tokens.css is the single source.
        import re
        self.assertEqual(re.findall(r"#[0-9a-fA-F]{3,8}\b", css), [])

    def test_search_index_has_warfare_entries(self):
        index = json.loads((ROOT / "data" / "search-index.json")
                           .read_text(encoding="utf-8"))
        wf = [e for e in index["entries"] if e["t"] == "warfare"]
        self.assertEqual(len(wf), 14)
        self.assertEqual({e["u"] for e in wf},
                         {f"warfare-{s}.html" for s in MAPS})


if __name__ == "__main__":
    unittest.main()
