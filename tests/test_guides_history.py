#!/usr/bin/env python3
"""Code-room route guides + last-7-days codes table (2026-12-13).

Guides live on codes.html (rendered by codes.js, shared renderer and
index.html untouched); the table lives on history.html (history.js).
The guide text is our own, from data we already have: code_room
markers in data/maps/*.json, hub key areas and the door-code
explainer. Only Zero Dam and Space City carry code_room markers
(2 each, ground layer); the other four maps have none, and no
in-building route is verifiable from our data for any map — so every
card must carry the pending state, never invented steps. These tests
pin the guide claims to the marker data so a future data refresh
that adds/removes markers fails here instead of silently lying.
"""

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

PENDING_FA = "مسیر دقیق داخل ساختمان هنوز معلوم نیست"

# slug -> (guides.verified_* suffix, ops page)
MAPS = {
    "zero-dam": ("zero_dam", "ops-zero-dam.html"),
    "layali-grove": ("layali", "ops-layali-grove.html"),
    "brakkesh": ("brakkesh", "ops-brakkesh.html"),
    "space-city": ("space_city", "ops-space-city.html"),
    "tide-prison": ("tide_prison", "ops-tide-prison.html"),
    "az3": ("az3", "ops-az3.html"),
}

FA_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def load(rel):
    return json.loads(read(rel))


class TestGuideClaimsMatchMapData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fa = load("web/i18n/fa.json")
        cls.en = load("web/i18n/en.json")
        cls.codes_js = read("web/assets/js/codes.js")

    def test_marker_flags_match_data(self):
        # GUIDES entries in codes.js: slug + marker flag, in order.
        entries = re.findall(
            r'slug: "([a-z0-9-]+)", key: "([a-z0-9_]+)".*?'
            r'page: "([a-z0-9.-]+)", marker: (true|false)',
            self.codes_js, re.S)
        self.assertEqual(len(entries), 6, entries)
        for slug, key, page, marker in entries:
            self.assertEqual((key, page), MAPS[slug], slug)
            data = load(f"data/maps/{slug}.json")
            rooms = [m for m in data["markers"] if m[0] == "code_room"]
            self.assertEqual(marker == "true", bool(rooms),
                             f"{slug}: guide marker flag vs data")
            if rooms:
                self.assertEqual(len(rooms), 2, slug)
                self.assertTrue(all(m[4] == "ground" for m in rooms),
                                slug)
                # Verified text states the count, both languages.
                self.assertIn("۲", self.fa["guides"][f"verified_{key}"])
                self.assertIn("2", self.en["guides"][f"verified_{key}"])
            else:
                # Verified text states how many markers were checked.
                total = str(len(data["markers"]))
                self.assertIn(total.translate(FA_DIGITS),
                              self.fa["guides"][f"verified_{key}"], slug)
                self.assertIn(total,
                              self.en["guides"][f"verified_{key}"], slug)

    def test_every_guide_is_pending(self):
        self.assertEqual(self.fa["guides"]["pending_badge"], PENDING_FA)
        # Player-facing rewrite (2026-12-15): step text no longer
        # repeats the badge verbatim, but must still say the exact
        # in-building route is unknown and is not guessed.
        step = self.fa["guides"]["step_pending"]
        self.assertIn("هنوز دقیق نمی\u200cدونیم", step)
        self.assertIn("حدس نمی\u200cزنیم", step)
        self.assertIn("not known yet",
                      self.en["guides"]["pending_badge"].lower())
        self.assertIn("won't guess",
                      self.en["guides"]["step_pending"].lower())
        # The pending step is rendered on every card, marker or not.
        self.assertIn('DFT.t("guides.step_pending")', self.codes_js)
        self.assertIn('DFT.t("guides.pending_badge")', self.codes_js)

    def test_no_copied_guide_source(self):
        for rel in ("web/assets/js/codes.js", "web/codes.html",
                    "web/i18n/fa.json", "web/i18n/en.json"):
            self.assertNotIn("dfcarry", read(rel).lower(), rel)

    def test_guide_i18n_parity_and_rtl(self):
        self.assertEqual(set(self.fa["guides"]),
                         set(self.en["guides"]))
        for key, value in self.fa["guides"].items():
            self.assertTrue(value.strip(), key)
            # Persian-first lines stay right-aligned (Spider's rule).
            self.assertRegex(value, r"^[\u0600-\u06ff]", key)
        for key in ("table_title", "table_days", "table_map",
                    "table_note", "table_no_code"):
            self.assertIn(key, self.fa["history"], key)
            self.assertIn(key, self.en["history"], key)
            self.assertRegex(self.fa["history"][key],
                             r"^[\u0600-\u06ff]", key)
        self.assertIn("{n}", self.fa["history"]["table_days"])
        self.assertIn("{n}", self.en["history"]["table_days"])

    def test_areas_keys_exist(self):
        for areas in re.findall(r'areas: "(hub\.areas_[a-z_]+)"',
                                self.codes_js):
            section, key = areas.split(".")
            self.assertIn(key, self.fa[section], areas)
            self.assertIn(key, self.en[section], areas)


class TestGuideUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.codes_html = read("web/codes.html")
        cls.codes_js = read("web/assets/js/codes.js")
        cls.css = read("web/assets/css/app.css")

    def test_section_and_anchors(self):
        self.assertIn('id="code-guides"', self.codes_html)
        self.assertIn('data-i18n="guides.title"', self.codes_html)
        self.assertIn('data-i18n="guides.intro"', self.codes_html)
        self.assertIn('href="history.html#last-7-days"',
                      self.codes_html)
        for slug, (_, page) in MAPS.items():
            self.assertIn(f'slug: "{slug}"', self.codes_js)
            self.assertIn(f'page: "{page}"', self.codes_js)
            self.assertTrue((ROOT / "web" / page).is_file(), page)
        self.assertIn('"#guide-" + guide.slug', self.codes_js)
        self.assertIn('"guide-" + guide.slug', self.codes_js)

    def test_textcontent_only_and_card_links(self):
        self.assertNotIn("innerHTML", self.codes_js)
        # Guide link injected per code card on this page only; the
        # shared renderer (index.html) is not modified for it.
        self.assertIn("guide-card-link", self.codes_js)
        self.assertIn("MutationObserver", self.codes_js)
        self.assertIn('DFT.t("guides.card_link")', self.codes_js)
        self.assertNotIn("guide-card-link",
                         read("web/assets/js/codes-shared.js"))

    def test_guide_css(self):
        for cls in (".guide-card", ".guide-steps", ".guide-badges",
                    ".guide-card-link"):
            self.assertIn(cls, self.css)


class TestLast7DaysTable(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.history_html = read("web/history.html")
        cls.history_js = read("web/assets/js/history.js")
        cls.css = read("web/assets/css/app.css")

    def test_section_and_rendering(self):
        self.assertIn('id="last-7-days"', self.history_html)
        self.assertIn('data-i18n="history.table_title"',
                      self.history_html)
        self.assertIn('id="history-table"', self.history_html)
        self.assertNotIn("innerHTML", self.history_js)
        # At most the 7 most recent recorded days, newest first
        # (days is sorted descending in load()).
        self.assertIn("days.slice(0, 7)", self.history_js)
        self.assertIn("renderTable()", self.history_js)
        # Past-code labelling on the table itself, not only notes.
        self.assertIn('DFT.t("history.past_badge")', self.history_js)
        self.assertIn('DFT.t("history.table_days"',
                      self.history_js)
        self.assertIn("DFT.fmtNum(recent.length)", self.history_js)
        # Persian date/number pattern, codes stay Latin + ltr.
        self.assertIn('"fa-IR"', self.history_js)
        self.assertIn('setAttribute("dir", "ltr")', self.history_js)
        self.assertIn('scope = "row"', self.history_js)
        self.assertIn('scope = "col"', self.history_js)

    def test_table_css_mobile_scroll(self):
        self.assertIn(".history-table-wrap", self.css)
        self.assertIn("overflow-x: auto", self.css)
        self.assertIn(".history-table tbody th", self.css)
        self.assertIn("position: sticky", self.css)

    def test_history_data_shape_for_table(self):
        index = load("data/history/index.json")
        days = []
        for month in index["months"]:
            days.extend(load(f"data/history/{month}.json")["days"])
        self.assertTrue(days, "history data exists")
        maps = {"Zero Dam", "Layali Grove", "Brakkesh", "Space City",
                "Tide Prison", "AZ3"}
        for day in days:
            self.assertEqual(set(day["codes"]), maps, day["date"])
            for code in day["codes"].values():
                # 4-char strings: leading zeros survive the table.
                self.assertIsInstance(code, str)
                self.assertRegex(code, r"^\d{4}$")


if __name__ == "__main__":
    unittest.main()
