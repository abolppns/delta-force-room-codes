#!/usr/bin/env python3
"""Delta Watch — mockup-13 identity + home hero slider tests.

Run from the repo root:

  python3 -m unittest tests.test_identity_slider -v

Static checks (no browser): the identity tokens exist in both
themes, the home hero has six slides + six poster buttons with no
dots/arrows, the slider JS guards auto-advance behind
prefers-reduced-motion and pauses on hover/touch/focus, the code
badge copies from the shared room-codes feed, the numbered section
heads / poster row / tiles are present, and the service worker
cache was bumped with the hero banners precached.
"""

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class TestIdentityTokens(unittest.TestCase):
    def test_tactical_tokens_both_themes(self):
        css = read("web/assets/css/tokens.css")
        for token in ("--accent: #00c896", "--clip-card", "--clip-btn",
                      "--clip-tag", "--clip-nav", "--grid-line",
                      "--stencil-num"):
            self.assertIn(token, css, token)
        # Dark ink base and a light paper adaptation both exist.
        self.assertIn("--bg: #000000", css)
        self.assertIn("--bg: #eef6f3", css)  # v48 mint light theme
        self.assertIn(':root[data-theme="light"]', css)
        self.assertIn("@media (prefers-color-scheme: light)", css)

    def test_identity_components_in_app_css(self):
        css = read("web/assets/css/app.css")
        for token in (".hero-slider {", ".hero-poster.on", ".sec-head {",
                      ".poster-row {", ".tile-grid {", ".has-hero .site-header",
                      "clip-path: var(--clip-nav)",
                      "repeating-linear-gradient(45deg"):
            self.assertIn(token, css, token)


class TestHeroSlider(unittest.TestCase):
    def setUp(self):
        self.html = read("web/index.html")
        self.js = read("web/assets/js/wiki.js")

    def test_six_slides_and_posters_no_dots_arrows(self):
        self.assertEqual(self.html.count('class="hero-slide"')
                         + self.html.count('class="hero-slide on"'), 6)
        self.assertEqual(self.html.count('class="hero-poster'), 6)
        for slug in ("zero-dam", "layali-grove", "space-city",
                     "tide-prison", "brakkesh", "az3"):
            self.assertIn(f"assets/img/maps/{slug}-banner.webp", self.html)
        # Mockup rule: no dots, no arrows.
        for bad in ("hero-dot", "hero-arrow", "hero-prev", "hero-next"):
            self.assertNotIn(bad, self.html)
            self.assertNotIn(bad, self.js)

    def test_reduced_motion_guard(self):
        self.assertIn('matchMedia("(prefers-reduced-motion: reduce)")',
                      self.js)
        # start() must refuse to auto-advance under reduced motion.
        self.assertIn("if (reduced.matches || timer) return;", self.js)

    def test_pause_and_select_handlers(self):
        for token in ('"mouseenter"', '"touchstart"', '"focusin"',
                      '"click"', "aria-pressed", "centerStrip"):
            self.assertIn(token, self.js, token)

    def test_badge_copies_from_shared_feed(self):
        self.assertIn('id="hero-codebadge"', self.html)
        # Codes arrive via the shared renderer's onData hook (same
        # feed load as the codes section, incl. auto-refresh).
        self.assertIn("onData: function (result)", self.js)
        self.assertIn("hero.setCodes(result.data.codes", self.js)
        self.assertIn("DFT.copyText", self.js)
        self.assertNotIn("innerHTML", self.js)
        # No invented codes in markup: badge starts as a placeholder.
        self.assertIn('id="hero-code" dir="ltr">----<', self.html)


class TestHomeSections(unittest.TestCase):
    def test_numbered_heads_posters_tiles(self):
        html = read("web/index.html")
        for idx in ("01", "02", "03", "04", "05"):
            self.assertIn(f'class="sec-idx" aria-hidden="true">{idx}<', html)
        self.assertIn('class="poster-row"', html)
        self.assertNotIn('class="tile-grid"', html)  # duplicated main-sections removed
        # Existing features stay: codes, copy-all, search, accordions.
        for token in ('id="home-codes-list"', 'id="home-copy-all"',
                      'action="search.html"'):
            self.assertIn(token, html, token)
        self.assertEqual(html.count("<details"), 0)  # wiki accordions moved to About

    def test_new_i18n_keys_both_languages(self):
        for lang in ("en", "fa"):
            d = json.loads(read(f"web/i18n/{lang}.json"))
            for key in ("hero_today_code", "hero_sub", "hero_map_link",
                        "hero_region", "hero_select", "codes_sub",
                        "operators_count", "sections_title", "view_all"):
                self.assertIn(key, d["home"], f"{lang} home.{key}")
            self.assertIn("primary", d["nav"], f"{lang} nav.primary")


class TestServiceWorkerBump(unittest.TestCase):
    def test_cache_v10_and_banners_precached(self):
        sw = read("web/sw.js")
        self.assertIn('var CACHE = "dft-v59";', sw)
        for slug in ("zero-dam", "layali-grove", "space-city",
                     "tide-prison", "brakkesh", "az3"):
            self.assertIn(f"./assets/img/maps/{slug}-banner.webp", sw)


if __name__ == "__main__":
    unittest.main()
