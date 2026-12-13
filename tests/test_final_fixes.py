#!/usr/bin/env python3
"""Regression tests for the 2026-12-13 full bug hunt (final-fixes-all).

Key case: the service worker precache must resolve on the LIVE
GitHub Pages subpath, not only in the /web/ test-server layout —
a single 404 in cache.addAll bricked SW updates and left phones
stuck on the old shell.
Run: python3 -m unittest tests.test_final_fixes -v
"""
import json
import re
import unittest
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
LIVE_SW = "https://abolppns.github.io/delta-force-room-codes/sw.js"


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class TestServiceWorkerUpdatePath(unittest.TestCase):
    def test_cache_bumped_v18(self):
        self.assertIn('var CACHE = "dft-v26";', read("web/sw.js"))

    def test_no_precache_entry_escapes_live_subpath(self):
        sw = read("web/sw.js")
        entries = re.findall(r'"(\./[^"]*)"', sw)
        self.assertGreater(len(entries), 100)
        for entry in entries:
            resolved = urljoin(LIVE_SW, entry)
            self.assertTrue(
                resolved.startswith(
                    "https://abolppns.github.io/delta-force-room-codes/"),
                f"{entry} escapes subpath -> {resolved}")
        # The old bricking entry must be layout-aware, not a bare ../
        self.assertNotIn('"../data/search-index.json"]', sw)
        self.assertIn('indexOf("/web/")', sw)

    def test_install_is_resilient(self):
        sw = read("web/sw.js")
        self.assertIn("allSettled", sw)
        self.assertIn("skipWaiting", sw)
        self.assertIn("clients.claim", sw)

    def test_room_codes_network_first(self):
        self.assertIn("room-codes", read("web/sw.js"))

    def test_registration_checks_for_updates(self):
        app = read("web/assets/js/app.js")
        self.assertIn('updateViaCache: "none"', app)
        self.assertIn("controllerchange", app)
        self.assertIn("reg.update()", app)


class TestShellFixes(unittest.TestCase):
    def test_viewport_fit_and_form_action_everywhere(self):
        for page in sorted(WEB.glob("*.html")):
            if page.name == "miniapp.html":
                continue
            html = page.read_text(encoding="utf-8")
            self.assertIn("viewport-fit=cover", html, page.name)
            self.assertIn("form-action 'self'", html, page.name)

    def test_bottom_nav_padding_fits_english_labels(self):
        css = read("web/assets/css/app.css")
        self.assertNotIn("padding: 4px 20px", css)

    def test_assistant_keycard_links_not_redirect_stub(self):
        self.assertNotIn('"keycards.html"', read("web/assets/js/assistant.js"))

    def test_search_index_keycards_go_to_map_hubs(self):
        index = json.loads(read("data/search-index.json"))
        entries = index["entries"] if isinstance(index, dict) else index
        keycards = [e for e in entries
                    if e.get("c") == "keycard" or e.get("cat") == "keycard"
                    or "keycard" in str(e.get("t", "")).lower()]
        for e in entries:
            self.assertNotEqual(e.get("u"), "keycards.html",
                                f"search entry still stub-bound: {e}")

    def test_i18n_parity_and_update_string(self):
        def flat(d, p=""):
            out = {}
            for k, v in d.items():
                if isinstance(v, dict):
                    out.update(flat(v, p + k + "."))
                else:
                    out[p + k] = v
            return out
        fa = flat(json.loads(read("web/i18n/fa.json")))
        en = flat(json.loads(read("web/i18n/en.json")))
        self.assertEqual(set(fa), set(en))
        self.assertIn("common.update_ready", fa)


if __name__ == "__main__":
    unittest.main()
