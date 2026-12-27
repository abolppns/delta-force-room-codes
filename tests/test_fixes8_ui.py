#!/usr/bin/env python3
"""Delta Watch — Fixes 8: low-risk quick wins (2026-12-11).

Claude's UI/UX review of the staging source (Fixes 7 included) found
the base solid — no horizontal overflow, no JS errors, no raw i18n
keys — and ranked the fixes. Spider approved building Fixes 8 after
Fixes 7, then Fixes 9. This batch is exactly Claude's "Fixes 8":

  1. Per-page titles + og tags. Every one of the 26 pages had the
     same <title> ("Delta Watch") and app.js only ever set
     document.title = t("app.name"), so browser history, the PWA app
     switcher and tabs all showed one name; index.html had no og:
     tags, so link previews in Telegram/WhatsApp were weak. Now
     every page has a title.<page> key in both languages, app.js
     sets the tab title from the file name ("<page> — <app name>"),
     and every page carries a static <title>, a page-specific meta
     description (already there), og:title / og:description /
     og:type and twitter:card. og:image is deliberately NOT added:
     Spider has not decided the image, and it must be the project's
     own art, never game art — pending his decision.
  2. Persian numbers/times + <bdi>. The countdown built
     "(~21h 32m)" with Latin letters and digits inside Persian text,
     and "last checked: 1 day ago" rendered a Latin digit while the
     rest of the page used Persian digits. One shared helper,
     DFT.fmtNum (Intl.NumberFormat per language), now formats every
     number relativeTime() and the countdown render; the countdown
     uses a new home.countdown_time key with units in the string
     ("{h} ساعت و {m} دقیقه"), no hardcoded h/m. English names that
     start with a neutral character (".300 BLK FMJ", ".357 Revolver")
     had their leading dot jump to the line start in RTL — the name
     elements that render them (crafting recipe + material lines,
     ammo-chart table headers, weapons card titles, search result
     links) now wrap the name in <bdi>. Data is untouched: the names
     really do start with a dot.
  3. Skip-link. No page had one and <main> had no id. Every page
     now starts <body> with <a class="skip-link" href="#main"> and
     id="main"; the link is visually hidden until focused.
  4. Card spacing on home. The codes card and the search card
     touched with no gap on desktop. #home-codes + .card now has a
     top margin (scoped: the grid cards already have their gap).
  5. Home wiki accordions. The home page was a ~4,600px wall of
     static wiki text after the codes/search cards. The five long
     sections (platforms, download size, PC requirements, mobile,
     modes) are now closed <details> accordions whose <summary> is
     the section title; season, what-is and free-to-play stay as
     plain sections. Closed by default.
  6. "Wrong code?" link. Next to each door code (codes page and
     home codes section) a link opens the repo's
     .github/ISSUE_TEMPLATE/wrong-code.yml form with the map, the
     shown code, the valid-from date and the title prefilled — the
     template already existed, only the UI link was missing.

Run from the staging root:

  python3 -m unittest tests.test_fixes8_ui -v

Static checks only (no browser, no full suite — the coordinator runs
those centrally).
"""

import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"

# filename -> (fa title, en title). Values reuse the site's own
# labels: nav.* for the section pages, maps.* for the map hubs.
TITLE_PAGES = {
    "index.html": ("کد درهای امروز", "Today's door codes"),
    "codes.html": ("کد درها", "Door codes"),
    "search.html": ("جستجو", "Search"),
    "operations.html": ("عملیات", "Operations"),
    "ops-zero-dam.html": ("زیرو دم", "Zero Dam"),
    "ops-layali-grove.html": ("لیلای گروو", "Layali Grove"),
    "ops-space-city.html": ("اسپیس سیتی", "Space City"),
    "ops-tide-prison.html": ("تاید پریزون", "Tide Prison"),
    "ops-brakkesh.html": ("براکش", "Brakkesh"),
    "ops-az3.html": ("AZ3", "AZ3"),
    "builds.html": ("بیلدها", "Builds"),
    "weapons.html": ("سلاح‌ها", "Weapons"),
    "news.html": ("خبرها", "News"),
    "history.html": ("تاریخچه", "History"),
    "market.html": ("بازار و باس", "Market & boss"),
    "about.html": ("درباره", "About"),
    "operators.html": ("اپراتورها", "Operators"),
    "ammo-chart.html": ("جدول مهمات", "Ammo chart"),
    "fishing.html": ("ماهیگیری", "Fishing"),
    "blacksite.html": ("بلک سایت", "Black Site"),
    "collectibles.html": ("کلکسیون‌ها", "Collectibles"),
    "crafting.html": ("دستورهای ساخت", "Crafting"),
    "gear.html": ("تجهیزات", "Gear"),
    "consumables.html": ("مواد مصرفی", "Consumables"),
    "keycards.html": ("کی‌کارت‌ها", "Keycards"),
    "map.html": ("نقشه", "Map"),
    "warfare.html": ("وارفر", "Warfare"),
    "warfare-zenith-port.html": ("Zenith Port", "Zenith Port"),
    "warfare-ascension.html": ("Ascension", "Ascension"),
    "warfare-trench-lines.html": ("Trench Lines", "Trench Lines"),
    "warfare-threshold.html": ("Threshold", "Threshold"),
    "warfare-shafted.html": ("Shafted", "Shafted"),
    "warfare-the-mog.html": ("The Mog", "The Mog"),
    "warfare-coliseum.html": ("Coliseum", "Coliseum"),
    "warfare-monument.html": ("Monument", "Monument"),
    "warfare-cyclone.html": ("Cyclone", "Cyclone"),
    "warfare-fault.html": ("Fault", "Fault"),
    "warfare-trainwreck.html": ("Trainwreck", "Trainwreck"),
    "warfare-knife-edge.html": ("Knife Edge", "Knife Edge"),
    "warfare-aftershock.html": ("Aftershock", "Aftershock"),
    "warfare-cracked.html": ("Cracked", "Cracked"),
    "assistant.html": ("دستیار دلتا", "Delta Assistant"),
    "rotation.html": ("چرخش نقشه‌ها", "Map rotation"),
    "missions.html": ("مأموریت‌ها", "Missions & Quests"),
    "tools.html": ("ابزارها", "Tools"),
    "squad.html": ("تیم من", "My squad"),
    "community.html": ("جامعه و پیشرفت", "Community"),
}

TITLE_KEYS = {
    "index.html": "title.index",
    "codes.html": "title.codes",
    "rotation.html": "title.rotation",
    "search.html": "title.search",
    "operations.html": "title.operations",
    "ops-zero-dam.html": "title.ops_zero_dam",
    "ops-layali-grove.html": "title.ops_layali_grove",
    "ops-space-city.html": "title.ops_space_city",
    "ops-tide-prison.html": "title.ops_tide_prison",
    "ops-brakkesh.html": "title.ops_brakkesh",
    "ops-az3.html": "title.ops_az3",
    "builds.html": "title.builds",
    "weapons.html": "title.weapons",
    "news.html": "title.news",
    "history.html": "title.history",
    "market.html": "title.market",
    "about.html": "title.about",
    "operators.html": "title.operators",
    "ammo-chart.html": "title.ammo_chart",
    "fishing.html": "title.fishing",
    "blacksite.html": "title.blacksite",
    "collectibles.html": "title.collectibles",
    "crafting.html": "title.crafting",
    "gear.html": "title.gear",
    "consumables.html": "title.consumables",
    "keycards.html": "title.keycards",
    "map.html": "title.map",
    "warfare.html": "title.warfare",
    "warfare-zenith-port.html": "title.warfare_zenith_port",
    "warfare-ascension.html": "title.warfare_ascension",
    "warfare-trench-lines.html": "title.warfare_trench_lines",
    "warfare-threshold.html": "title.warfare_threshold",
    "warfare-shafted.html": "title.warfare_shafted",
    "warfare-the-mog.html": "title.warfare_the_mog",
    "warfare-coliseum.html": "title.warfare_coliseum",
    "warfare-monument.html": "title.warfare_monument",
    "warfare-cyclone.html": "title.warfare_cyclone",
    "warfare-fault.html": "title.warfare_fault",
    "warfare-trainwreck.html": "title.warfare_trainwreck",
    "warfare-knife-edge.html": "title.warfare_knife_edge",
    "warfare-aftershock.html": "title.warfare_aftershock",
    "warfare-cracked.html": "title.warfare_cracked",
    "assistant.html": "title.assistant",
    "missions.html": "title.missions",
    "tools.html": "title.tools",
    "squad.html": "title.squad",
    "community.html": "title.community",
}

# The five wiki sections that became accordions on the home page,
# with the i18n key of their section title (now the <summary>).
WIKI_ACCORDIONS = (
    ("wiki.platforms_title", ("wiki.platforms_pc", "wiki.platforms_no")),
    ("wiki.size_title", ("wiki.size_pc", "wiki.size_console")),
    ("wiki.req_title", ("wiki.req_min_title", "wiki.req_rec_title")),
    ("wiki.mobile_title", ("wiki.mobile_min", "wiki.mobile_note")),
    ("wiki.modes_title", ("wiki.modes_ops_title", "wiki.modes_note")),
)

NEW_KEYS = (
    "home.countdown_time",
    "home.wrong_code",
    "nav.skip_link",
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
    first = value[0]
    return "\u0600" <= first <= "\u06FF" or first in "«"


class TestPageTitles(unittest.TestCase):
    def test_title_keys_exist_in_both_languages(self):
        en = json.loads((WEB / "i18n" / "en.json").read_text())
        fa = json.loads((WEB / "i18n" / "fa.json").read_text())
        en_keys, fa_keys = set(_flat(en)), set(_flat(fa))
        # Fixes 9 added 7 keys (common.show_more, common.details,
        # common.back_to_top, weapons/builds/news/operators.count).
        # Mockup-13 identity added 14 (home.hero_*/codes_sub/
        # operators_count/sections_title/tile_*/view_all, nav.primary).
        # Phase 2 tools page added 70 keys (tools.* 68 + nav.tools +
        # title.tools). Phase 4 squad page added 87 (squad.* 85 +
        # nav.squad + title.squad). v48 audit fixes added 3
        # (tools.hub_timer_ms/_hms/_aria); the total is the current count.
        self.assertEqual(len(en_keys), 1420, f"en key count {len(en_keys)}")
        self.assertEqual(len(fa_keys), 1420, f"fa key count {len(fa_keys)}")
        for page, key in TITLE_KEYS.items():
            self.assertIn(key, en_keys, f"missing in en: {key}")
            self.assertIn(key, fa_keys, f"missing in fa: {key}")
            fa_value, en_value = TITLE_PAGES[page]
            self.assertEqual(_flat(fa)[key], fa_value, key)
            self.assertEqual(_flat(en)[key], en_value, key)
        # Persian titles start with a Persian word (RTL rule) — except
        # AZ3, whose established fa name is the Latin "AZ3" itself
        # (maps.az3), and the 14 Warfare map pages, whose names stay
        # English in both languages until Spider confirms Persian
        # spellings (no invented transliteration).
        for page, key in TITLE_KEYS.items():
            if page == "ops-az3.html" or page.startswith("warfare-"):
                continue
            self.assertTrue(_is_persian_first(_flat(fa)[key]),
                            f"fa {key} does not start Persian: {_flat(fa)[key]!r}")

    def test_app_js_sets_page_title(self):
        js = (WEB / "assets" / "js" / "app.js").read_text(encoding="utf-8")
        # The old line — one bare app name on every page — must be gone.
        self.assertNotIn('document.title = t("app.name");', js)
        self.assertIn("PAGE_TITLES", js)
        self.assertIn("pageTitle", js)
        for page, key in TITLE_KEYS.items():
            self.assertIn(f'"{page}": "{key}"', js, f"PAGE_TITLES misses {page}")
        # Title = page title + app name, so the tab shows both.
        # v48: a missing translation falls back to the app name alone.
        self.assertIn('page + " — " + app', js)
        # v48: an empty title (i18n not loaded yet) keeps the static one.
        self.assertIn("var title = pageTitle();", js)
        self.assertIn("if (title) document.title = title;", js)
        self.assertNotIn("innerHTML", js)

    def test_static_titles_and_og_tags(self):
        pages = sorted(p.name for p in WEB.glob("*.html") if p.name != "miniapp.html")  # standalone Telegram page
        self.assertEqual(pages, sorted(TITLE_PAGES), "page list changed")
        for page in pages:
            html = (WEB / page).read_text(encoding="utf-8")
            title = re.search(r"<title>(.*?)</title>", html)
            self.assertIsNotNone(title, f"{page} misses <title>")
            expected = TITLE_PAGES[page][1] + " — Delta Watch"
            self.assertEqual(title.group(1), expected, page)
            # Static head metadata stays English (as the existing
            # per-page meta descriptions are); the live tab title
            # follows the UI language via app.js.
            og_title = re.search(r'<meta property="og:title" content="([^"]*)"', html)
            self.assertIsNotNone(og_title, f"{page} misses og:title")
            self.assertEqual(og_title.group(1), expected, page)
            desc = re.search(r'<meta name="description" content="([^"]*)"', html)
            self.assertIsNotNone(desc, f"{page} misses meta description")
            og_desc = re.search(r'<meta property="og:description" content="([^"]*)"', html)
            self.assertIsNotNone(og_desc, f"{page} misses og:description")
            self.assertEqual(og_desc.group(1), desc.group(1), page)
            self.assertIn('<meta property="og:type" content="website">', html, page)
            # Photo batch (2026-12-11): Spider chose the photo
            # og-image, so the card upgraded and og:image shipped.
            self.assertIn(
                '<meta name="twitter:card" content="summary_large_image">',
                html, page)
            self.assertIn(
                '<meta property="og:image" content="https://abolppns.'
                'github.io/delta-force-room-codes/assets/img/og-image.png">',
                html, page)


class TestNumberFormatting(unittest.TestCase):
    def test_fmt_num_helper(self):
        js = (WEB / "assets" / "js" / "app.js").read_text(encoding="utf-8")
        self.assertIn("function fmtNum", js)
        self.assertIn("Intl.NumberFormat", js)
        self.assertIn("fa-IR", js)
        # relativeTime formats its numbers through the helper, so
        # "last checked: 1 day ago" no longer renders a Latin digit
        # inside Persian text.
        m = re.search(r"function relativeTime\(iso\) \{(.+?)\n  \}", js, re.S)
        self.assertIsNotNone(m, "relativeTime missing")
        self.assertIn("fmtNum(", m.group(1))
        self.assertNotIn("{ n: 1 }", m.group(1))
        self.assertNotIn("{ n: diffMin }", m.group(1))
        self.assertIn("fmtNum: fmtNum", js)
        # faNum stays as the thin wrapper the Database pages call.
        self.assertIn("function faNum", js)
        self.assertNotIn("innerHTML", js)

    def test_countdown_uses_units_key(self):
        js = (WEB / "assets" / "js" / "codes-shared.js").read_text(encoding="utf-8")
        self.assertIn('"home.countdown_time"', js)
        self.assertIn("DFT.fmtNum(left.h)", js)
        self.assertIn("DFT.fmtNum(left.m)", js)
        # No hardcoded Latin h/m fragments in the countdown anymore.
        self.assertNotIn('"h "', js)
        self.assertNotIn('"m)"', js)
        self.assertNotIn('"~"', js)
        self.assertNotIn("innerHTML", js)
        en = _flat(json.loads((WEB / "i18n" / "en.json").read_text()))
        fa = _flat(json.loads((WEB / "i18n" / "fa.json").read_text()))
        self.assertIn("{h}", fa["home.countdown_time"])
        self.assertIn("{m}", fa["home.countdown_time"])
        self.assertTrue(_is_persian_first(fa["home.countdown_time"]),
                        fa["home.countdown_time"])
        self.assertIn("{h}", en["home.countdown_time"])
        self.assertIn("{m}", en["home.countdown_time"])

    def test_new_keys_exist_in_both_languages(self):
        en = _flat(json.loads((WEB / "i18n" / "en.json").read_text()))
        fa = _flat(json.loads((WEB / "i18n" / "fa.json").read_text()))
        for key in NEW_KEYS:
            self.assertIn(key, en, f"missing in en: {key}")
            self.assertIn(key, fa, f"missing in fa: {key}")
            self.assertTrue(_is_persian_first(fa[key]),
                            f"fa {key} does not start Persian: {fa[key]!r}")
        self.assertEqual(fa["home.wrong_code"], "کد اشتباهه؟")
        self.assertEqual(en["home.wrong_code"], "Wrong code?")
        self.assertEqual(fa["nav.skip_link"], "پرش به محتوا")
        self.assertEqual(en["nav.skip_link"], "Skip to content")


class TestSkipLink(unittest.TestCase):
    def test_skip_link_first_in_body_every_page(self):
        for path in sorted(p for p in WEB.glob("*.html") if p.name != "miniapp.html"):  # standalone Telegram page
            html = path.read_text(encoding="utf-8")
            body = html.split("<body>", 1)[1]
            first_tag = body.lstrip()[:80]
            self.assertTrue(
                first_tag.startswith('<a class="skip-link" href="#main"'),
                f"{path.name}: skip link is not the first element of body: {first_tag!r}")
            self.assertIn('data-i18n="nav.skip_link"', html, path.name)
            self.assertIn('<main id="main"', html, path.name)
            self.assertEqual(html.count("<main"), 1, path.name)

    def test_skip_link_css(self):
        css = (WEB / "assets" / "css" / "app.css").read_text(encoding="utf-8")
        self.assertIn(".skip-link {", css)
        self.assertIn(".skip-link:focus {", css)
        # Hidden off-screen until focused; uses theme tokens.
        self.assertIn("var(--surface)", css)
        self.assertIn("top: -", css)


class TestHomeLayout(unittest.TestCase):
    def test_home_card_spacing_css(self):
        css = (WEB / "assets" / "css" / "app.css").read_text(encoding="utf-8")
        # Scoped to the home cards: the grid cards already have their
        # gap, so a global .card + .card rule would be wrong here.
        self.assertIn("#home-codes + .card {", css)
        self.assertIn("margin-top: var(--space-4)", css)

    def test_wiki_accordions(self):
        html = (WEB / "about.html").read_text(encoding="utf-8")
        self.assertIn('id="game"', html)
        self.assertEqual(html.count("<details"), 5,
                         "about-the-game must have exactly 5 wiki accordions")
        for title_key, content_keys in WIKI_ACCORDIONS:
            # The section title is now the <summary>, not an <h2>.
            m = re.search(
                r'<details[^>]*>\s*<summary[^>]*data-i18n="' + title_key + r'"',
                html)
            self.assertIsNotNone(m, f"accordion missing for {title_key}")
            self.assertNotIn(f'<h2 class="section-title spaced" data-i18n="{title_key}"', html)
            for key in content_keys:
                self.assertIn(f'data-i18n="{key}"', html, key)
            # Closed by default — no "open" attribute on any details.
        self.assertNotIn("<details open", html)
        # Season, what-is and free-to-play stay plain sections.
        for key in ("wiki.season_title", "wiki.what_title", "wiki.free_title"):
            self.assertIn(f'<h2 class="section-title spaced" data-i18n="{key}"', html, key)

    def test_accordion_css(self):
        css = (WEB / "assets" / "css" / "app.css").read_text(encoding="utf-8")
        self.assertIn(".wiki-details summary {", css)
        self.assertIn("cursor: pointer", css)


class TestWrongCodeLink(unittest.TestCase):
    def test_wrong_code_link_in_shared_renderer(self):
        js = (WEB / "assets" / "js" / "codes-shared.js").read_text(encoding="utf-8")
        # The repo's issue form already exists; this only links to it.
        self.assertIn("wrong-code.yml", js)
        self.assertIn("issues/new", js)
        self.assertIn("wrong-code-link", js)
        self.assertIn('"home.wrong_code"', js)
        # Prefill: map, shown code, valid-from date, title — all real
        # feed values, URL-encoded, never invented.
        self.assertIn("encodeURIComponent(code.map)", js)
        self.assertIn("encodeURIComponent(code.code)", js)
        self.assertIn("encodeURIComponent(code.valid_from)", js)
        self.assertIn('"[wrong code] "', js)
        self.assertNotIn("innerHTML", js)
        # The link is built per code card, so both pages get it
        # (codes.html and index.html share this renderer).
        self.assertIn("card.appendChild(wrong)", js)

    def test_issue_template_exists(self):
        template = ROOT / ".github" / "ISSUE_TEMPLATE" / "wrong-code.yml"
        self.assertTrue(template.exists(), "wrong-code issue template missing")
        text = template.read_text(encoding="utf-8")
        for field in ("id: map", "id: shown", "id: correct", "id: source", "id: date"):
            self.assertIn(field, text, field)


class TestBdiNames(unittest.TestCase):
    def test_dot_names_wrapped_in_bdi(self):
        # Data really does start names with a dot (".300 BLK FMJ",
        # ".357 Revolver"); in RTL the dot jumps to the line start
        # unless the name is isolated in <bdi>.
        for module in ("crafting.js", "ammo-chart.js", "weapons.js", "search.js"):
            js = (WEB / "assets" / "js" / module).read_text(encoding="utf-8")
            self.assertIn('DFT.el("bdi"', js, f"{module} misses <bdi> wrapping")
            self.assertNotIn("innerHTML", js, module)

    def test_crafting_material_lines(self):
        js = (WEB / "assets" / "js" / "crafting.js").read_text(encoding="utf-8")
        # The "2× .300 BLK FMJ" line: count text, then the name in <bdi>.
        self.assertIn("materialList", js)
        m = re.search(r"function materialList\(materials\) \{(.+?)\n  \}", js, re.S)
        self.assertIsNotNone(m, "materialList missing")
        self.assertIn('"bdi"', m.group(1))


class TestI18nParity(unittest.TestCase):
    def test_no_orphan_or_missing_keys(self):
        en = _flat(json.loads((WEB / "i18n" / "en.json").read_text()))
        fa = _flat(json.loads((WEB / "i18n" / "fa.json").read_text()))
        self.assertEqual(set(en), set(fa), "en/fa key sets differ")

    def test_title_keys_referenced_by_frontend_test(self):
        # test_frontend.py collects i18n refs with a prefix regex —
        # "title" must be in it, or the new keys are never verified.
        text = (ROOT / "tests" / "test_frontend.py").read_text(encoding="utf-8")
        self.assertIn("|title|warfare)", text)

    def test_js_syntax(self):
        for module in ("app.js", "codes-shared.js", "crafting.js",
                       "ammo-chart.js", "weapons.js", "search.js"):
            proc = subprocess.run(["node", "--check",
                                   str(WEB / "assets" / "js" / module)],
                                  capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, f"{module}: {proc.stderr}")


if __name__ == "__main__":
    unittest.main()
