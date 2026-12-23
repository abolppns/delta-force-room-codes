"""Soft navigation (seamless music) + all-rights-reserved license."""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


class SoftNav(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.js = (WEB / "assets/js/app.js").read_text(encoding="utf-8")

    def test_soft_nav_present(self):
        self.assertIn("function initSoftNav()", self.js)
        self.assertIn("initSoftNav();", self.js)
        self.assertIn("history.pushState", self.js)
        self.assertIn("popstate", self.js)

    def test_map_pages_excluded(self):
        self.assertIn("ops-[^\\/]+|map|miniapp", self.js)

    def test_fallback_full_navigation(self):
        self.assertIn("window.location.href = url.href", self.js)

    def test_sw_cache_bumped(self):
        sw = (WEB / "sw.js").read_text(encoding="utf-8")
        self.assertIn('var CACHE = "dft-v50";', sw)


class License(unittest.TestCase):
    def test_all_rights_reserved(self):
        lic = (ROOT / "LICENSE.md").read_text(encoding="utf-8")
        self.assertIn("All Rights Reserved", lic)
        self.assertIn("abolppns", lic)
        self.assertIn("docs/SOURCES.md", lic)
        self.assertNotIn("Permission is hereby granted", lic)

    def test_readme_license_section(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("all rights reserved", readme.lower())
        self.assertNotIn("[MIT](LICENSE.md)", readme)

    def test_footer_copyright(self):
        pages = [p for p in WEB.glob("*.html")
                 if 'class="site-footer"' in p.read_text(encoding="utf-8")]
        self.assertGreaterEqual(len(pages), 26)
        for p in pages:
            self.assertIn("© 2026 abolppns", p.read_text(encoding="utf-8"),
                          p.name)


if __name__ == "__main__":
    unittest.main()
