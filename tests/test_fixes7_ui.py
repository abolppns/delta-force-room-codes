#!/usr/bin/env python3
"""Delta Watch — Fixes 7: UI/UX batch 1 (2026-12-11).

Spider asked what UI/UX work to do; the parent proposed ideas, ranked
them, and Spider approved building the top batch — four items:

  1. Today's door codes on the home page + visible auto-check status.
     The wiki home's codes card was only a link to the codes page;
     it now renders the same six codes from the same feed, with the
     same status line (chip + last-checked) and the same banners.
     The render logic lives once in web/assets/js/codes-shared.js;
     codes.js and wiki.js are thin wrappers around
     DFT.renderDoorCodes(). The status line uses only real fields
     from data/room-codes.json: top-level `status` and
     `last_success_at` (falling back to `generated_at`) — nothing
     is invented.
  2. Global search. scripts/generate_search_index.py builds
     data/search-index.json (1,565 entries incl. 14 Warfare maps, compact) from the
     static reference data; search.html + web/assets/js/search.js
     filter it client-side by substring on the name in both
     languages (plus operator real names), grouped by type. Map
     markers are NOT in the index: a marker carries no
     human-readable name, only an icon id, so it cannot be searched
     by name.
  3. Bottom navigation for phones. Built by app.js (initShell) so
     every page gets it from the one shared core: Home, Codes, Map,
     Operators, Search — 60px tall plus the Android gesture safe
     area, aria-current on the active page, hidden on wide screens.
     The music player bar sits directly above it when enabled, never
     over it; the toast and the page bottom padding move up with the
     stack.
  4. Copy all codes with one tap. A button on the codes page and on
     the new home codes section copies all six codes as one message
     (page title, then one "Map name: CODE" line per map, in the
     current language), via DFT.copyText with a toast confirmation.

Run from the staging root:

  python3 -m unittest tests.test_fixes7_ui -v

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

EXPECTED_COUNTS = {
    "keycard": 100,
    "operator": 18,
    "weapon": 70,
    "ammo": 124,
    "fish": 27,
    "blacksite": 11,
    "collectible": 816,
    "crafting": 232,
    "gear": 115,
    "consumable": 38,
    "warfare": 14,
    # 19 page entries: 8 original + missions + tools/calculator/route
    # + Phase 4 squad + v48 the six Operations map pages (audit M3).
    "page": 19,
}


def _flat(d, prefix=""):
    out = {}
    for k, v in d.items():
        if isinstance(v, dict):
            out.update(_flat(v, prefix + k + "."))
        else:
            out[prefix + k] = v
    return out


class TestSearchIndex(unittest.TestCase):
    def test_index_exists_and_counts(self):
        path = ROOT / "data" / "search-index.json"
        self.assertTrue(path.exists(), "search index missing — run scripts/generate_search_index.py")
        index = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(index["schema_version"], 1)
        self.assertEqual(len(index["entries"]), 1584)
        counts = {}
        for entry in index["entries"]:
            counts[entry["t"]] = counts.get(entry["t"], 0) + 1
        self.assertEqual(counts, EXPECTED_COUNTS)

    def test_index_shape_and_targets(self):
        index = json.loads((ROOT / "data" / "search-index.json").read_text())
        seen = set()
        for entry in index["entries"]:
            self.assertTrue(entry["n"]["en"] and entry["n"]["fa"],
                            f"entry without a name: {entry}")
            self.assertIn(entry["t"], EXPECTED_COUNTS, entry)
            self.assertRegex(entry["u"], r"^[a-z0-9-]+\.html$")
            self.assertTrue((WEB / entry["u"]).exists(),
                            f"search target missing: {entry['u']}")
            # Aliases exist only on operators (real names) and pages.
            if "a" in entry:
                self.assertIn(entry["t"], ("operator", "page"), entry)
                for alias in entry["a"]:
                    self.assertTrue(alias)
                    if entry["t"] == "operator":
                        self.assertNotIn(
                            alias, (entry["n"]["en"], entry["n"]["fa"]))
            key = (entry["n"]["en"], entry["n"]["fa"], entry["t"], entry["u"])
            self.assertNotIn(key, seen, f"duplicate entry: {key}")
            seen.add(key)
        # Every operator matches by real name too.
        ops = [e for e in index["entries"] if e["t"] == "operator"]
        self.assertEqual(len(ops), 18)
        self.assertTrue(all("a" in e and len(e["a"]) >= 1 for e in ops),
                        "operators must carry real-name aliases")

    def test_index_excludes_markers(self):
        # Markers have no names (only icon ids like "c_ammo_crate"),
        # so they cannot be searched by name and are not in the index.
        index = json.loads((ROOT / "data" / "search-index.json").read_text())
        types = {e["t"] for e in index["entries"]}
        self.assertNotIn("marker", types)
        self.assertNotIn("room", types)
        self.assertEqual(sum(1 for e in index["entries"]
                             if e["n"]["en"].startswith("c_")), 0)

    def test_index_validates(self):
        proc = subprocess.run(
            [sys.executable, "tests/validate.py",
             "schemas/search-index.schema.json", "data/search-index.json"],
            capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)

    def test_generator_is_idempotent(self):
        proc = subprocess.run(
            [sys.executable, "scripts/generate_search_index.py"],
            capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("no changes", proc.stdout)


class TestHomeCodes(unittest.TestCase):
    def test_home_codes_section(self):
        html = (WEB / "index.html").read_text(encoding="utf-8")
        for node in ("home-codes-list", "home-statusbar", "home-banner-slot",
                     "home-offline-bar", "home-countdown", "home-copy-all"):
            self.assertIn(f'id="{node}"', html, f"index.html misses #{node}")
        # The copy-all button starts disabled (no data yet) and the
        # "See today's codes" link stays — the smoke test asserts on it.
        self.assertIn('id="home-copy-all"', html)
        self.assertIn('data-i18n="home.copy_all"', html)
        # Drawer + codes card + the mockup-13 section head's
        # "view all" link.
        self.assertEqual(html.count('href="codes.html"'), 3,
                         "home must link codes.html exactly 3 times "
                         "(drawer + section head + card; dashboard duplicates removed)")
        self.assertIn('data-i18n="wiki.codes_link"', html)
        # Home search box: plain GET form to the results page.
        self.assertIn('action="search.html" method="get"', html)
        self.assertIn('name="q"', html)
        self.assertIn('data-i18n-placeholder="search.placeholder"', html)

    def test_shared_renderer(self):
        shared = (WEB / "assets" / "js" / "codes-shared.js").read_text(encoding="utf-8")
        self.assertIn("function renderDoorCodes", shared)
        self.assertIn("DFT.renderDoorCodes = renderDoorCodes", shared)
        # Status line uses only real feed fields — no invented values.
        self.assertIn("data.status", shared)
        self.assertIn("data.last_success_at || data.generated_at", shared)
        self.assertIn("MAP_SLUGS", shared)
        # Copy-all builds one "Map name: CODE" line per code.
        self.assertIn("copyAllText", shared)
        self.assertIn('": " + code.code', shared)
        self.assertIn('DFT.t("home.all_copied")', shared)
        for page, module in (("codes.html", "codes.js"), ("index.html", "wiki.js")):
            html = (WEB / page).read_text(encoding="utf-8")
            js = (WEB / "assets" / "js" / module).read_text(encoding="utf-8")
            self.assertIn('src="assets/js/codes-shared.js"', html, page)
            self.assertIn("DFT.renderDoorCodes({", js, module)
            self.assertIn("DFT.onLanguageChange", js, module)
        # No duplicated render logic left in the thin wrappers.
        for module in ("codes.js", "wiki.js"):
            js = (WEB / "assets" / "js" / module).read_text(encoding="utf-8")
            self.assertNotIn("renderCodes", js.replace("renderDoorCodes", ""), module)
            self.assertNotIn("MAP_SLUGS", js, module)

    def test_copy_all_on_codes_page(self):
        html = (WEB / "codes.html").read_text(encoding="utf-8")
        self.assertIn('id="copy-all"', html)
        self.assertIn('data-i18n="home.copy_all"', html)
        self.assertIn('src="assets/js/codes-shared.js"', html)


class TestSearchPage(unittest.TestCase):
    def test_search_shell(self):
        html = (WEB / "search.html").read_text(encoding="utf-8")
        for token in ('http-equiv="Content-Security-Policy"',
                      'rel="manifest"', 'href="assets/css/app.css"',
                      'src="assets/js/app.js"', 'src="assets/js/search.js"',
                      'id="toast"', 'id="search-input"', 'id="results"',
                      'id="results-count"', 'action="search.html"',
                      'href="search.html" aria-current="page"'):
            self.assertIn(token, html, f"search.html misses {token}")
        self.assertNotIn("onclick=", html)
        self.assertNotIn("style=", html)

    def test_search_js(self):
        js = (WEB / "assets" / "js" / "search.js").read_text(encoding="utf-8")
        self.assertIn('DFT.fetchFeed("search-index")', js)
        self.assertIn("PER_GROUP = 20", js)
        for group in EXPECTED_COUNTS:
            self.assertIn(f'"{group}"', js, f"search.js misses group {group}")
        # Arabic Yeh/Kaf fold to Persian forms for matching.
        self.assertIn("\\u064A", js)
        self.assertIn("\\u0643", js)
        self.assertIn('"search.no_results"', js)
        self.assertIn('"search.hint"', js)
        self.assertNotIn("innerHTML", js)
        proc = subprocess.run(["node", "--check",
                               str(WEB / "assets" / "js" / "search.js")],
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)

    def test_drawer_search_link_everywhere(self):
        for path in sorted(p for p in WEB.glob("*.html") if p.name != "miniapp.html"):  # standalone Telegram page
            html = path.read_text(encoding="utf-8")
            self.assertIn('href="search.html"', html, f"{path.name} misses drawer Search link")
            # tools.html hub also carries a Search tool card.
            expected = 2 if path.name == "tools.html" else 1
            self.assertEqual(html.count('href="search.html"'), expected, path.name)


class TestBottomNav(unittest.TestCase):
    def test_bottom_nav_built_in_app_js(self):
        js = (WEB / "assets" / "js" / "app.js").read_text(encoding="utf-8")
        self.assertIn("BOTTOM_NAV", js)
        self.assertIn('"bottom-nav"', js)
        self.assertIn("has-bottom-nav", js)
        for href, key in (("index.html", "nav.home"),
                          ("operations.html", "nav.operations"),
                          ("codes.html", "nav.codes"),
                          ("builds.html", "nav.loadout"),
                          ("assistant.html", "nav.assistant")):
            self.assertIn(f'href: "{href}"', js, href)
            self.assertIn(f'"{key}"', js, key)
        self.assertIn('setAttribute("aria-current", "page")', js)
        self.assertNotIn("innerHTML", js)

    def test_bottom_nav_css(self):
        css = (WEB / "assets" / "css" / "app.css").read_text(encoding="utf-8")
        self.assertIn(".bottom-nav {", css)
        self.assertIn(".bottom-nav-link {", css)
        self.assertIn("min-height: 60px", css)
        self.assertIn("env(safe-area-inset-bottom", css)
        # Hidden on wide screens; the desktop layout keeps the drawer.
        self.assertIn("@media (min-width: 720px) {\n  .bottom-nav { display: none; }", css)
        # The music bar sits above the nav when enabled (mobile only),
        # never over it — and the toast + page padding follow the stack.
        # Mockup-13 floating nav: 12px float + ~78px bar = 90px stack; music bar clears it at 96px
        # (was a flush 60px bar before the identity pass).
        self.assertIn("body.has-bottom-nav .music-bar { bottom: calc(96px", css)
        self.assertIn("body.has-bottom-nav.has-music { padding-bottom: calc(196px", css)
        self.assertIn("body.has-bottom-nav .toast { bottom: calc(120px", css)
        self.assertIn("body.has-bottom-nav.has-music .toast { bottom: calc(214px", css)
        # The music-bar lift rule must live ONLY inside the mobile
        # (max-width: 719px) block — on desktop the bar stays at
        # bottom: 0 and the nav is display:none.
        m = re.search(r"@media \(max-width: 719px\) \{(.+?)\n\}\n", css, re.S)
        self.assertIsNotNone(m, "mobile stacking media query missing")
        self.assertIn("body.has-bottom-nav .music-bar { bottom: calc(96px",
                      m.group(1))
        outside = css[:m.start()] + css[m.end():]
        self.assertNotIn("body.has-bottom-nav .music-bar", outside)

    def test_home_search_and_results_css(self):
        css = (WEB / "assets" / "css" / "app.css").read_text(encoding="utf-8")
        for token in (".home-search {", ".home-codes-actions",
                      ".codes-actions", ".search-result {"):
            self.assertIn(token, css, f"app.css misses {token}")


class TestI18nAndServiceWorker(unittest.TestCase):
    def test_new_keys_exist_in_both_languages(self):
        en = json.loads((WEB / "i18n" / "en.json").read_text())
        fa = json.loads((WEB / "i18n" / "fa.json").read_text())
        en_keys, fa_keys = set(_flat(en)), set(_flat(fa))
        for key in ("nav.search", "home.copy_all", "home.all_copied",
                    "search.title", "search.subtitle", "search.placeholder",
                    "search.button", "search.hint", "search.no_results",
                    "search.results_count", "search.more_in_group"):
            self.assertIn(key, en_keys, f"missing in en: {key}")
            self.assertIn(key, fa_keys, f"missing in fa: {key}")
        # Persian strings start with a Persian word (RTL rule).
        import re as _re
        for key in ("nav.search", "home.copy_all", "home.all_copied",
                    "search.title", "search.subtitle", "search.placeholder",
                    "search.button", "search.hint", "search.no_results",
                    "search.more_in_group"):
            value = _flat(fa)[key]
            first = value[0]
            self.assertTrue("\u0600" <= first <= "\u06FF" or first in "«",
                            f"fa {key} does not start Persian: {value!r}")
        # The orphaned wiki.codes_body is gone from both files.
        self.assertNotIn("wiki.codes_body", en_keys)
        self.assertNotIn("wiki.codes_body", fa_keys)

    def test_service_worker_precache(self):
        sw = (WEB / "sw.js").read_text(encoding="utf-8")
        self.assertIn('CACHE = "dft-v62"', sw)
        for entry in ('"./search.html"', '"./assets/js/search.js"',
                      '"./assets/js/codes-shared.js"',
                      '"../data/search-index.json"'):
            self.assertIn(entry, sw, f"SW misses precache {entry}")
        for match in re.findall(r'"((?:\./|\.\./)[^"]+)"', sw):
            rel = match[2:] if match.startswith("./") else match[3:]
            if rel == "":
                continue
            base = ROOT if rel.startswith("data/") else WEB
            self.assertTrue((base / rel).exists(), f"SW precaches missing {rel}")


if __name__ == "__main__":
    unittest.main()
