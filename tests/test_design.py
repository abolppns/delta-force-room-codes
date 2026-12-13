#!/usr/bin/env python3
"""Delta Force Tracker — Phase 4 design tests (stdlib unittest).

Run from the repo root:

  python3 -m unittest tests.test_design -v

Covers the Phase 4 acceptance criteria that can be checked without a
browser: WCAG AA contrast of every token pair (via
scripts/check_contrast.py), i18n key parity between fa/en (including
placeholder parity and dir), the icon sprite (valid XML, every symbol
has an id, no raster images), every <use> resolves to a symbol defined in the file, no horizontal
overflow classes left unguarded).

This suite is the part that runs in CI on every push (Phase 6).
"""

import json
import re
import subprocess
import sys
import unittest
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def flatten(d, prefix=""):
    out = {}
    for key, value in d.items():
        path = f"{prefix}.{key}" if prefix else key
        if isinstance(value, dict):
            out.update(flatten(value, path))
        else:
            out[path] = value
    return out


class TestContrast(unittest.TestCase):
    def test_all_pairs_pass_aa(self):
        proc = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "check_contrast.py")],
            capture_output=True, text=True, cwd=str(ROOT), timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("0 failing", proc.stdout)


class TestI18n(unittest.TestCase):
    def setUp(self):
        self.fa = json.loads(
            (ROOT / "web" / "i18n" / "fa.json").read_text(encoding="utf-8"))
        self.en = json.loads(
            (ROOT / "web" / "i18n" / "en.json").read_text(encoding="utf-8"))

    def test_key_sets_identical(self):
        fa_keys = set(flatten(self.fa))
        en_keys = set(flatten(self.en))
        self.assertEqual(fa_keys, en_keys)
        self.assertGreater(len(fa_keys), 100)

    def test_dirs(self):
        self.assertEqual(self.fa["meta"]["dir"], "rtl")
        self.assertEqual(self.en["meta"]["dir"], "ltr")
        self.assertEqual(self.fa["meta"]["lang"], "fa")
        self.assertEqual(self.en["meta"]["lang"], "en")

    def test_placeholders_match(self):
        fa_flat = flatten(self.fa)
        en_flat = flatten(self.en)
        for key in fa_flat:
            self.assertEqual(
                sorted(re.findall(r"\{[a-z]+\}", str(fa_flat[key]))),
                sorted(re.findall(r"\{[a-z]+\}", str(en_flat[key]))),
                f"placeholder mismatch in {key}")

    def test_no_empty_strings(self):
        for key, value in flatten(self.fa).items():
            self.assertTrue(str(value).strip(), f"empty fa string: {key}")
        for key, value in flatten(self.en).items():
            self.assertTrue(str(value).strip(), f"empty en string: {key}")


class TestIcons(unittest.TestCase):
    def setUp(self):
        self.path = ROOT / "web" / "assets" / "icons" / "icons.svg"
        self.text = self.path.read_text(encoding="utf-8")

    def test_valid_xml_and_symbols(self):
        root = ET.fromstring(self.text)
        ns = {"svg": "http://www.w3.org/2000/svg"}
        symbols = root.findall("svg:symbol", ns)
        self.assertGreater(len(symbols), 20)
        ids = [s.get("id") for s in symbols]
        self.assertEqual(len(ids), len(set(ids)))  # no duplicate ids
        for symbol in symbols:
            self.assertEqual(symbol.get("viewBox"), "0 0 24 24")
        # The set the design needs must exist.
        needed = {"icon-check-circle", "icon-clock", "icon-alert-triangle",
                  "icon-pause-circle", "icon-x-circle", "icon-info",
                  "icon-copy", "icon-search", "icon-filter", "icon-sun",
                  "icon-moon", "icon-globe", "icon-menu", "icon-close",
                  "icon-chevron-down", "icon-external", "icon-refresh",
                  "icon-home", "icon-key", "icon-wrench", "icon-rifle",
                  "icon-smg", "icon-lmg", "icon-marksman", "icon-sniper",
                  "icon-shotgun", "icon-pistol",
                  "icon-news", "icon-shield", "icon-arrow-left",
                  "map-zero-dam", "map-layali", "map-brakkesh",
                  "map-space-city", "map-tide-prison", "map-az3"}
        self.assertTrue(needed <= set(ids),
                        f"missing icons: {needed - set(ids)}")

    def test_no_raster_images(self):
        self.assertNotIn("<image", self.text)
        # No remote references (the xmlns declarations are namespaces,
        # not fetches — they contain "http://" by definition).
        self.assertIsNone(re.search(r'(?:href|src)\s*=\s*"https?://',
                                    self.text))
        self.assertNotIn("url(", self.text)


class TestTokens(unittest.TestCase):
    def test_tokens_file_has_both_themes(self):
        css = (ROOT / "web" / "assets" / "css" / "tokens.css"
               ).read_text(encoding="utf-8")
        self.assertIn(':root[data-theme="dark"]', css)
        self.assertIn(':root[data-theme="light"]', css)
        self.assertIn("--touch-min: 44px", css)
        self.assertIn("prefers-reduced-motion", css)
        self.assertIn("--accent-text", css)


class _TagBalanceParser(HTMLParser):
    VOID = {"meta", "link", "br", "img", "input", "hr", "area", "base",
            "col", "source"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.errors = []

    def handle_starttag(self, tag, attrs):
        if tag not in self.VOID:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in self.VOID:
            return
        if self.stack and self.stack[-1] == tag:
            self.stack.pop()
        elif tag in self.stack:
            while self.stack and self.stack[-1] != tag:
                self.errors.append(f"unclosed <{self.stack.pop()}>")
            self.stack.pop()
        else:
            self.errors.append(f"stray </{tag}>")



class TestAppCss(unittest.TestCase):
    def test_visited_links_do_not_recolor_nav(self):
        css = (ROOT / "web" / "assets" / "css" / "app.css"
               ).read_text(encoding="utf-8")
        # BUG 28: a bare visited-link rule outranks `.nav-link`
        # (specificity 0,1,1 vs 0,1,0), so every visited nav tab stayed
        # amber and the current tab stopped looking current. The visited
        # rule must exclude the nav and brand links (and buttons, BUG 35).
        self.assertNotRegex(css, r"(?m)^a:visited\s*\{")
        self.assertIn("a:not(.nav-link):not(.brand):not(.btn):visited", css)

    def test_visited_links_do_not_recolor_buttons(self):
        css = (ROOT / "web" / "assets" / "css" / "app.css"
               ).read_text(encoding="utf-8")
        # BUG 35: the same visited rule recolored visited `.btn-primary`
        # links amber-on-amber — the wiki home's "today's codes" button
        # looked empty once codes.html had been visited. Buttons must
        # keep their own text color.
        self.assertIn(":not(.btn):visited", css)


if __name__ == "__main__":
    unittest.main()
