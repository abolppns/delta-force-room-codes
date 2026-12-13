import glob, os, re, unittest
ROOT = os.path.join(os.path.dirname(__file__), "..")
def read(p):
    with open(os.path.join(ROOT, p), encoding="utf-8") as f: return f.read()

class AnalyticsTest(unittest.TestCase):
    def test_enabled_with_spider_site_code(self):
        cfg = read("web/assets/js/analytics-config.js")
        self.assertIn('siteCode: "delta-force-tracker"', cfg)
        js = read("web/assets/js/analytics.js")
        self.assertIn("if (!code", js)
        self.assertIn("doNotTrack", js)
        self.assertNotIn("localStorage.", js)
        self.assertNotIn("document.cookie", js)
    def test_pages_load_and_csp(self):
        pages = [p for p in glob.glob(os.path.join(ROOT, "web/*.html"))
                 if not p.endswith("miniapp.html")]
        self.assertGreaterEqual(len(pages), 40)
        for p in pages:
            t = open(p, encoding="utf-8").read()
            self.assertIn("analytics-config.js", t, p)
            self.assertIn("analytics.js", t, p)
            self.assertIn("https://gc.zgo.at", t, p)
            self.assertIn("https://*.goatcounter.com", t, p)
    def test_soft_nav_event(self):
        self.assertIn("dft:pageview", read("web/assets/js/app.js"))
        self.assertIn("dft:pageview", read("web/assets/js/analytics.js"))
    def test_cache_and_guide(self):
        self.assertIn('var CACHE = "dft-v25";', read("web/sw.js"))
        self.assertTrue(os.path.exists(os.path.join(ROOT, "docs/analytics-fa.md")))

if __name__ == "__main__":
    unittest.main()
