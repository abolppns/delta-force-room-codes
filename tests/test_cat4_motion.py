"""Category 4 / issue #42 motion polish tests."""
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class TestCat4Motion(unittest.TestCase):
    def test_skeleton_shimmer_uses_token(self):
        css = read("web/assets/css/app.css")
        self.assertIn("--skeleton-shine", css)
        self.assertIn("dft-shimmer", css)

    def test_animations_guarded_by_no_preference(self):
        css = read("web/assets/css/app.css")
        block = css.split("Category 4 / issue #42")[1]
        self.assertIn("@media (prefers-reduced-motion: no-preference)", block)
        # global kill switch still present
        self.assertIn("prefers-reduced-motion: reduce", read("web/assets/css/tokens.css"))

    def test_copy_pulse_and_check_icon(self):
        self.assertIn("dft-copied-pulse", read("web/assets/css/app.css"))
        js = read("web/assets/js/codes-shared.js")
        self.assertIn('classList.add("copied")', js)
        self.assertIn('icon-check', js)

    def test_drawer_fade_and_focus_trap(self):
        css = read("web/assets/css/app.css")
        self.assertIn(".drawer-backdrop.show", css)
        js = read("web/assets/js/app.js")
        self.assertIn('backdrop.classList.add("show")', js)
        self.assertIn('e.key === "Tab"', js)

    def test_theme_view_transition_with_fallback(self):
        js = read("web/assets/js/app.js")
        self.assertIn("document.startViewTransition", js)
        self.assertIn("prefers-reduced-motion: reduce", js)

    def test_back_to_top_transition_not_display(self):
        css = read("web/assets/css/app.css")
        self.assertIn(".back-to-top.show { opacity: 1; visibility: visible;", css)

    def test_content_visibility_and_lazy_decoding(self):
        self.assertIn("content-visibility: auto", read("web/assets/css/app.css"))
        for page in (ROOT / "web").glob("ops-*.html"):
            self.assertIn('decoding="async"', page.read_text(encoding="utf-8"), page.name)

    def test_sw_cache_bumped(self):
        self.assertIn('CACHE = "dft-v10"', read("web/sw.js"))


if __name__ == "__main__":
    unittest.main()
