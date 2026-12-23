"""Glass-theme bug regressions (Spider screenshots 2026-12-13 evening).

- has-hero (dark glass header over the home hero) must be home-only:
  soft navigation toggles it by the target page, so light pages never
  keep the dark header / white brand after leaving home.
- Sticky glass header + bottom nav are opaque enough (>=90% surface)
  that scrolled page titles never ghost through.
- Light theme defines its own glass tokens.
- Hero code badge: cache-first codes, honest loading label, no
  bare dashes while the feed is still loading.
- Bottom-nav active pill text uses --on-accent (contrast).
- Cache bumped to dft-v37 so phones drop the mixed shell.
"""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent


def read(p):
    return (ROOT / p).read_text(encoding="utf-8")


class GlassBugs(unittest.TestCase):
    def test_soft_nav_toggles_has_hero(self):
        app = read("web/assets/js/app.js")
        self.assertIn('classList.toggle(\n          "has-hero", !!doc.getElementById("hero-slider"))', app)

    def test_header_and_nav_opaque_enough(self):
        css = read("web/assets/css/app.css")
        self.assertIn("color-mix(in srgb, var(--surface) 94%, transparent)", css)
        self.assertIn("color-mix(in srgb, var(--surface) 90%, transparent)", css)
        self.assertNotIn("color-mix(in srgb, var(--surface) 62%, transparent)", css)
        self.assertNotIn("color-mix(in srgb, var(--surface) 78%, transparent);\n  -webkit-backdrop-filter: blur(20px)", css)

    def test_light_glass_tokens(self):
        tokens = read("web/assets/css/tokens.css")
        # both light blocks (explicit + prefers-color-scheme)
        # v48 light theme: cool mint paper (was warm sand).
        self.assertEqual(tokens.count("--glass-bg: rgb(255 255 255 / 0.86);"), 2)
        self.assertEqual(tokens.count("--glass-line: rgb(63 111 98 / 0.38);"), 2)

    def test_hero_cache_first_and_loading_label(self):
        wiki = read("web/assets/js/wiki.js")
        self.assertIn('DFT.readFeedCache("room-codes")', wiki)
        self.assertIn('DFT.t("common.loading")', wiki)
        app = read("web/assets/js/app.js")
        self.assertIn("readFeedCache: readCache,", app)

    def test_bottom_nav_active_contrast(self):
        css = read("web/assets/css/app.css")
        self.assertIn('.bottom-nav-link[aria-current="page"] span { color: var(--on-accent); }', css)

    def test_cache_bumped(self):
        self.assertIn('var CACHE = "dft-v55";', read("web/sw.js"))


if __name__ == "__main__":
    unittest.main()
