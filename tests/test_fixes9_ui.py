#!/usr/bin/env python3
"""Delta Force Tracker — Fixes 9: pagination + compact cards (2026-12-11).

Claude's UI/UX review (P1, long pages) measured the list pages at
390px: crafting ~108,000px (232 recipes), gear ~59,600px, weapons
~37,800px, fishing ~33,500px, Black Site ~26,400px, operators
~25,300px, builds ~16,500px, news ~10,900px — only collectibles
paginated (50/page, still ~20,200px tall). Spider approved building
Fixes 9 after Fixes 8. This batch is exactly Claude's "Fixes 9":

  1. Pagination: the collectibles PAGE_SIZE + "show more" pattern
     becomes a shared helper in app.js (DFT.LIST_PAGE_SIZE = 20,
     DFT.renderShowMore) and is used on crafting, gear, weapons,
     fishing, blacksite, builds, news and operators. Filtering or
     searching resets to the first batch. Collectibles keeps its own
     prev/next pager at 40/page — it already paginates (lowered
     from 50: 50 compact cards measured 9,591px at 390px, over
     the ~8,000px budget).
  2. Compact cards: every card is two-state — compact (name + small
     image + 2-3 key fields) with the rest inside a native
     <details class="card-details"> (DFT.cardDetails() in app.js),
     closed by default. News cards get the same treatment (their
     summary + read-more link move into the details); collectibles
     cards too, and the browser-default paragraph margins inside
     card rows are zeroed (they made the row 82px tall, taller
     than the 64px thumb), so the 40-per-page first load fits
     the ~8,000px acceptance as well.
  3. Sticky filter: the search + chip toolbars of every list page
     are wrapped in <div class="list-tools">, sticky below the
     header (top 60px: the header is 61px — 8px padding + 44px
     buttons + 1px border — the 1px overlap hides the seam), and
     the "N results" count line sits directly under it. The count
     pattern crafting already had is generalized: weapons, builds,
     news and operators get a #count element and a *.count key.
  4. Back-to-top: one floating button built by app.js (initShell)
     on every page, shown only after scrolling past 800px, sitting
     above the bottom nav (and above the music bar when it is on),
     with a new own icon-arrow-up symbol in the sprite.
  5. Operators: only the headshot shows in the compact card; the
     landscape render moves into the details with the description
     and the abilities. The 2-column grid is unchanged.

Acceptance: no list page exceeds ~8,000px on first load at 390px
(checked in the browser smoke test, not here).

Run from the staging root:

  python3 -m unittest tests.test_fixes9_ui -v

Static checks only (no browser, no full suite — the coordinator runs
those centrally).
"""

import json
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"

# The eight list pages that get the shared pager, and the JS module
# that renders each one. Collectibles is listed separately: it keeps
# its own pager and only gets the compact cards + sticky bar.
PAGED_PAGES = {
    "crafting.html": ("crafting.js", "#recipes"),
    "gear.html": ("gear.js", "#gear"),
    "weapons.html": ("weapons.js", "#weapons"),
    "fishing.html": ("fishing.js", "#fish"),
    "blacksite.html": ("blacksite.js", "#facilities"),
    "builds.html": ("builds.js", "#builds"),
    "news.html": ("news.js", "#news"),
    "operators.html": ("operators.js", "#operators"),
}
LIST_PAGES = dict(PAGED_PAGES)
LIST_PAGES["collectibles.html"] = ("collectibles.js", "#items")

NEW_KEYS = (
    "common.show_more",
    "common.details",
    "common.back_to_top",
    "weapons.count",
    "builds.count",
    "news.count",
    "operators.count",
)


def _flat(d, prefix=""):
    out = {}
    for k, v in d.items():
        if isinstance(v, dict):
            out.update(_flat(v, prefix + k + "."))
        else:
            out[prefix + k] = v
    return out


def _is_persian_first(value):
    # A leading "{n} " placeholder is not a word: check the first
    # real character after it (all *.count keys start with "{n} ").
    v = re.sub(r"^\{[^}]*\}\s*", "", value)
    first = v[0]
    return "\u0600" <= first <= "\u06FF" or first in "«"


class TestSharedPager(unittest.TestCase):
    def test_list_page_size_and_helper(self):
        js = (WEB / "assets" / "js" / "app.js").read_text(encoding="utf-8")
        self.assertIn("var LIST_PAGE_SIZE = 20;", js)
        self.assertIn("function renderShowMore", js)
        # The button label carries how many are left in the next batch.
        self.assertIn('"common.show_more"', js)
        self.assertIn("Math.min(pageSize || LIST_PAGE_SIZE", js)
        # The pager clears itself when everything is shown.
        self.assertIn("if (shown >= total) return;", js)
        self.assertIn("LIST_PAGE_SIZE: LIST_PAGE_SIZE", js)
        self.assertIn("renderShowMore: renderShowMore", js)
        self.assertNotIn("innerHTML", js)

    def test_card_details_helper(self):
        js = (WEB / "assets" / "js" / "app.js").read_text(encoding="utf-8")
        self.assertIn("function cardDetails", js)
        self.assertIn('"card-details"', js)
        self.assertIn('"summary"', js)
        self.assertIn('"common.details"', js)
        self.assertIn("cardDetails: cardDetails", js)
        self.assertNotIn("innerHTML", js)


class TestPaginationInModules(unittest.TestCase):
    def test_each_paged_module_uses_the_helper(self):
        for page, (module, _) in PAGED_PAGES.items():
            js = (WEB / "assets" / "js" / module).read_text(encoding="utf-8")
            self.assertIn("var shownCount = DFT.LIST_PAGE_SIZE;", js,
                          f"{module} misses shownCount")
            self.assertIn(".slice(0, shownCount)", js,
                          f"{module} does not slice the list")
            self.assertIn("DFT.renderShowMore(", js,
                          f"{module} does not render the show-more button")
            # Filtering/searching resets to the first batch: the
            # declaration plus at least one reset in a handler.
            self.assertGreaterEqual(
                js.count("shownCount = DFT.LIST_PAGE_SIZE"), 2,
                f"{module} never resets shownCount on filter/search")
            # The button advances by one batch and re-renders.
            self.assertIn("shownCount += DFT.LIST_PAGE_SIZE;", js, module)
            self.assertNotIn("innerHTML", js, module)

    def test_collectibles_keeps_its_own_pager(self):
        # Fixes 9 lowered the page size from 50 to 40: 50 compact
        # cards measured 9,591px tall at 390px, over the ~8,000px
        # first-load budget; 40 cards measure ~7,100px.
        js = (WEB / "assets" / "js" / "collectibles.js").read_text(encoding="utf-8")
        self.assertIn("var PAGE_SIZE = 40;", js)
        self.assertIn(".slice(start, start + PAGE_SIZE)", js)
        # No show-more helper here — its prev/next pager stays.
        self.assertNotIn("renderShowMore", js)
        self.assertNotIn("shownCount", js)


class TestCompactCards(unittest.TestCase):
    def test_each_card_builder_uses_details(self):
        for page, (module, _) in LIST_PAGES.items():
            js = (WEB / "assets" / "js" / module).read_text(encoding="utf-8")
            if module != "news.js":  # poster cards show the summary
                self.assertIn("DFT.cardDetails()", js,
                              f"{module} does not build a details section")
            self.assertNotIn("innerHTML", js, module)

    def test_card_row_margins_zeroed(self):
        # The browser-default <p> margins (1em top/bottom) made a
        # compact card row 82px tall — taller than the 64px thumb —
        # and pushed a 50-card collectibles page to 9,591px at 390px.
        css = (WEB / "assets" / "css" / "app.css").read_text(encoding="utf-8")
        self.assertIn(".weapon-row .weapon-info p { margin: 0; }", css)

    def test_operators_shot_moves_into_details(self):
        js = (WEB / "assets" / "js" / "operators.js").read_text(encoding="utf-8")
        # The headshot thumb is built in the compact row (before the
        # details); the landscape render is built after cardDetails().
        head_pos = js.index('thumb.classList.add("head")')
        details_pos = js.index("DFT.cardDetails()")
        shot_pos = js.index('"operator-shot"')
        self.assertLess(head_pos, details_pos,
                        "headshot must be in the compact part")
        self.assertLess(details_pos, shot_pos,
                        "landscape render must be inside the details")
        # Abilities + description are inside the details too.
        self.assertLess(details_pos,
                        js.index("details.appendChild(abilitiesSection(op))"),
                        "abilities must be inside the details")

    def test_weapons_stats_move_into_details(self):
        js = (WEB / "assets" / "js" / "weapons.js").read_text(encoding="utf-8")
        # The stats block is appended to the details, never directly
        # to the card — so it renders collapsed, not in the compact
        # header. (Source order is stats first, then details: the
        # block is computed, then placed inside the details.)
        self.assertIn("details.appendChild(stats)", js)
        self.assertNotIn("card.appendChild(stats)", js)
        # The view-build link stays in the compact part.
        link_pos = js.index('"weapons.view_build"')
        details_pos = js.index("DFT.cardDetails()")
        self.assertLess(link_pos, details_pos,
                        "view-build link must stay compact")

    def test_builds_parts_move_into_details(self):
        js = (WEB / "assets" / "js" / "builds.js").read_text(encoding="utf-8")
        details_pos = js.index("DFT.cardDetails()")
        self.assertLess(details_pos, js.index('"builds.parts_title"'),
                        "parts list must be inside the details")
        # The build code + copy button stay in the compact part.
        self.assertLess(js.index('"build-code"'), details_pos,
                        "build code must stay compact")


class TestListToolsHtml(unittest.TestCase):
    def test_sticky_wrapper_and_pager_and_count(self):
        # The search + chip toolbars must sit INSIDE <div
        # class="list-tools"> (a regex cannot prove nesting — the
        # toolbar divs nest chip-row divs — so parse the page).
        from html.parser import HTMLParser

        class Checker(HTMLParser):
            def __init__(self):
                super().__init__()
                self.stack = []
                self.toolbar_inside = 0
                self.toolbar_total = 0
                self.pager = False
                self.count = False

            def handle_starttag(self, tag, attrs):
                d = dict(attrs)
                if tag == "div":
                    self.stack.append(d.get("class", ""))
                    if "toolbar" in d.get("class", ""):
                        self.toolbar_total += 1
                        if "list-tools" in self.stack:
                            self.toolbar_inside += 1
                    if d.get("id") == "pager":
                        self.pager = True
                if tag == "p" and d.get("id") == "count":
                    self.count = True

            def handle_endtag(self, tag):
                if tag == "div" and self.stack:
                    self.stack.pop()

        for page in LIST_PAGES:
            html = (WEB / page).read_text(encoding="utf-8")
            c = Checker()
            c.feed(html)
            # The collectibles pager is itself a .toolbar div AFTER
            # the list — it is not inside list-tools, so the counts
            # differ by exactly one there.
            expected_inside = c.toolbar_total - (
                1 if page == "collectibles.html" else 0)
            self.assertGreater(c.toolbar_total, 0, f"{page}: no toolbar")
            self.assertEqual(c.toolbar_inside, expected_inside,
                             f"{page}: toolbars outside list-tools")
            self.assertTrue(c.pager, f"{page} misses a #pager slot")
            self.assertTrue(c.count, f"{page} misses a #count line")

    def test_collectibles_pager_unchanged(self):
        html = (WEB / "collectibles.html").read_text(encoding="utf-8")
        self.assertIn('<div id="pager" class="toolbar" aria-live="polite">',
                      html)


class TestStickyAndBackToTopCss(unittest.TestCase):
    def test_list_tools_sticky(self):
        css = (WEB / "assets" / "css" / "app.css").read_text(encoding="utf-8")
        m = re.search(r"\.list-tools \{(.*?)\}", css, re.S)
        self.assertIsNotNone(m, "no .list-tools rule")
        body = m.group(1)
        self.assertIn("position: sticky", body)
        # Header is 61px (8px padding + 44px buttons + 1px border);
        # the 1px overlap hides the seam.
        self.assertIn("top: 60px", body)
        self.assertIn("background: var(--bg)", body)
        # Toolbars inside the sticky bar lose their own bottom margin
        # (the wrapper's padding carries the spacing instead).
        self.assertIn(".list-tools .toolbar {", css)
        self.assertIn("margin-bottom: 0", css)

    def test_card_details_summary(self):
        css = (WEB / "assets" / "css" / "app.css").read_text(encoding="utf-8")
        m = re.search(r"\.card-details summary \{(.*?)\}", css, re.S)
        self.assertIsNotNone(m, "no .card-details summary rule")
        body = m.group(1)
        self.assertIn("cursor: pointer", body)
        self.assertIn("min-height: 44px", body)
        self.assertIn("var(--accent-text)", body)

    def test_back_to_top_button(self):
        css = (WEB / "assets" / "css" / "app.css").read_text(encoding="utf-8")
        m = re.search(r"\.back-to-top \{(.*?)\}", css, re.S)
        self.assertIsNotNone(m, "no .back-to-top rule")
        body = m.group(1)
        self.assertIn("position: fixed", body)
        self.assertIn("visibility: hidden", body)  # #42: fade, not display toggle
        self.assertIn("var(--surface-2)", body)
        self.assertIn(".back-to-top.show {", css)
        # Above the bottom nav on phones, and above the music bar too.
        self.assertIn("body.has-bottom-nav .back-to-top {", css)
        self.assertIn("body.has-bottom-nav.has-music .back-to-top {", css)
        self.assertIn("env(safe-area-inset-bottom", css)


class TestBackToTopJs(unittest.TestCase):
    def test_button_built_in_init_shell(self):
        js = (WEB / "assets" / "js" / "app.js").read_text(encoding="utf-8")
        self.assertIn('"back-to-top"', js)
        self.assertIn('"common.back_to_top"', js)
        self.assertIn('"icon-arrow-up"', js)
        # Shown only after substantial scrolling.
        self.assertIn("window.scrollY > 800", js)
        self.assertIn('classList.toggle("show"', js)
        self.assertIn("window.scrollTo({ top: 0", js)
        self.assertNotIn("innerHTML", js)

    def test_arrow_up_icon_in_sprite(self):
        svg = (WEB / "assets" / "icons" / "icons.svg").read_text(encoding="utf-8")
        m = re.search(r'<symbol id="icon-arrow-up" viewBox="0 0 24 24"[^>]*>(.*?)</symbol>',
                      svg, re.S)
        self.assertIsNotNone(m, "icon-arrow-up missing from the sprite")
        self.assertIn('stroke-width="1.8"', m.group(0),
                      "icon-arrow-up must follow the sprite style")


class TestI18n(unittest.TestCase):
    def test_new_keys_exist_in_both_languages(self):
        en = _flat(json.loads((WEB / "i18n" / "en.json").read_text()))
        fa = _flat(json.loads((WEB / "i18n" / "fa.json").read_text()))
        self.assertEqual(len(en), 1153, f"en key count {len(en)}")
        self.assertEqual(len(fa), 1153, f"fa key count {len(fa)}")
        self.assertEqual(set(en), set(fa), "en/fa key sets differ")
        for key in NEW_KEYS:
            self.assertIn(key, en, f"missing in en: {key}")
            self.assertIn(key, fa, f"missing in fa: {key}")
            self.assertTrue(_is_persian_first(fa[key]),
                            f"fa {key} does not start Persian: {fa[key]!r}")
        self.assertEqual(fa["common.show_more"], "نمایش {n} مورد بیشتر")
        self.assertEqual(en["common.show_more"], "Show {n} more")
        self.assertEqual(fa["common.details"], "جزئیات")
        self.assertEqual(en["common.details"], "Details")
        self.assertEqual(fa["common.back_to_top"], "بازگشت به بالا")
        self.assertEqual(en["common.back_to_top"], "Back to top")
        self.assertEqual(fa["weapons.count"], "{n} سلاح")
        self.assertEqual(en["weapons.count"], "{n} weapons")
        self.assertEqual(fa["builds.count"], "{n} بیلد")
        self.assertEqual(en["builds.count"], "{n} builds")
        self.assertEqual(fa["news.count"], "{n} خبر")
        self.assertEqual(en["news.count"], "{n} news items")
        self.assertEqual(fa["operators.count"], "{n} اپراتور")
        self.assertEqual(en["operators.count"], "{n} operators")

    def test_frontend_test_covers_new_count_keys(self):
        # test_frontend.py collects i18n refs with a prefix regex —
        # "builds" and "news" must be in it, or the new count keys
        # are never verified by the central parity test.
        text = (ROOT / "tests" / "test_frontend.py").read_text(encoding="utf-8")
        self.assertIn("builds|news", text)

    def test_js_syntax(self):
        for module in ("app.js", "crafting.js", "gear.js", "weapons.js",
                       "fishing.js", "blacksite.js", "builds.js", "news.js",
                       "operators.js", "collectibles.js"):
            proc = subprocess.run(["node", "--check",
                                   str(WEB / "assets" / "js" / module)],
                                  capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, f"{module}: {proc.stderr}")


if __name__ == "__main__":
    unittest.main()
