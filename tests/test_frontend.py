#!/usr/bin/env python3
"""Delta Force Tracker — Phase 5 frontend tests (stdlib unittest).

Run from the repo root:

  python3 -m unittest tests.test_frontend -v

Static checks (fast, run everywhere) plus the real-browser smoke test
(tests/browser_smoke.mjs — needs Chrome for Testing at the path used
by the visualize skill; skipped with a clear message when it is not
installed, e.g. on a GitHub Actions runner without it).

Static checks:
  - every JS file passes node --check
  - no innerHTML anywhere in web JS (textContent only — XSS rule)
  - no external URLs in web JS/HTML (same-origin only; the w3.org SVG
    namespace identifier is allowed — it is not a fetch)
  - no inline style= attributes in web HTML (strict CSP style-src)
  - all 5 pages carry a CSP meta, the manifest link, both CSS files,
    app.js and their screen module, and the toast element
  - manifest is valid JSON; its icons exist on disk at the right size
  - RSS feeds parse; news has 20 items; weapons feed is valid with 0
    items (no new weapons yet)
  - generate_feeds.py is idempotent (second run writes nothing)
  - the deploy staging (web + data + feeds, like deploy-pages.yml)
    contains the shell, the data files, and the feeds
  - every path the service worker precaches exists in web/
"""

import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
CHROME = Path(os.environ.get("CHROME_PATH") or
              "/home/hatch/.agent-browser/browsers/chrome-158.0.8127.107/chrome")


def _png_size(path):
    """Width/height of a PNG, read from its IHDR chunk (stdlib only).

    PNG layout: 8-byte signature, then the IHDR chunk — 4-byte length,
    4-byte type "IHDR", then width and height as big-endian uint32 at
    file offsets 16-24. BUG 27a: the old code used Pillow here, which
    the ubuntu-latest CI runner does not have (ModuleNotFoundError).
    """
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR":
        raise ValueError(f"{path} is not a PNG")
    width, height = struct.unpack(">II", data[16:24])
    return (width, height)

PAGES = ["index.html", "builds.html", "weapons.html", "news.html",
         "history.html", "about.html", "keycards.html", "market.html",
         "map.html"]
PAGE_JS = {
    "index.html": "home.js",
    "builds.html": "builds.js",
    "weapons.html": "weapons.js",
    "news.html": "news.js",
    "history.html": "history.js",
    "about.html": "about.js",
    "keycards.html": "keycards.js",
    "market.html": "market.js",
    "map.html": "map.js",
}


class TestJavaScript(unittest.TestCase):
    def test_node_check(self):
        for path in sorted((WEB / "assets" / "js").glob("*.js")):
            proc = subprocess.run(["node", "--check", str(path)],
                                  capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, f"{path}: {proc.stderr}")

    def test_no_inner_html(self):
        for path in (WEB / "assets" / "js").glob("*.js"):
            text = path.read_text(encoding="utf-8")
            self.assertNotIn("innerHTML", text, f"{path} uses innerHTML")

    def test_links_use_safe_url(self):
        # Every href built from feed data must go through safeUrl
        # (defense in depth against javascript: URLs). app.js must
        # define it; builds.js and news.js must use externalLink.
        app = (WEB / "assets" / "js" / "app.js").read_text(encoding="utf-8")
        self.assertIn("function safeUrl", app)
        self.assertIn('parsed.protocol === "http:"', app)
        self.assertIn('parsed.protocol === "https:"', app)
        for name in ("builds.js", "news.js"):
            text = (WEB / "assets" / "js" / name).read_text(encoding="utf-8")
            self.assertIn("externalLink", text, name)
            self.assertNotIn("link.href = ", text, name)
        for path in (WEB / "assets" / "js").glob("*.js"):
            text = path.read_text(encoding="utf-8")
            self.assertNotIn("document.write", text, str(path))
            self.assertNotIn("eval(", text, str(path))

    def test_no_external_urls(self):
        # No third-party RESOURCE loads (scripts, styles, images, fetches).
        # A plain <a href="https://..."> navigation (e.g. the GitHub
        # Issues link on the About page) loads nothing and is allowed.
        # The w3.org SVG namespace string is an identifier, not a fetch.
        for path in (WEB / "assets" / "js").glob("*.js"):
            text = path.read_text(encoding="utf-8")
            text = text.replace("http://www.w3.org/2000/svg", "")
            self.assertNotIn("http://", text, f"{path} has an http:// URL")
            self.assertNotIn("https://", text, f"{path} has an https:// URL")
        for path in WEB.glob("*.html"):
            html = path.read_text(encoding="utf-8")
            for tag in ("script", "link", "img", "iframe", "source"):
                for m in re.finditer(rf"<{tag}\b[^>]*", html):
                    self.assertNotIn("http://", m.group(0), f"{path} loads http://")
                    self.assertNotIn("https://", m.group(0), f"{path} loads https://")
            self.assertNotIn("url(", html, f"{path} has a CSS url()")

    def test_no_inline_styles(self):
        for path in WEB.glob("*.html"):
            self.assertNotIn("style=", path.read_text(encoding="utf-8"),
                             f"{path} has an inline style attribute")


class TestPages(unittest.TestCase):
    def test_shell_elements(self):
        for page in PAGES:
            html = (WEB / page).read_text(encoding="utf-8")
            self.assertIn('http-equiv="Content-Security-Policy"', html, page)
            self.assertIn("default-src 'self'", html, page)
            self.assertIn('rel="manifest"', html, page)
            self.assertIn('href="assets/css/tokens.css"', html, page)
            self.assertIn('href="assets/css/app.css"', html, page)
            self.assertIn('src="assets/js/app.js"', html, page)
            self.assertIn(f'src="assets/js/{PAGE_JS[page]}"', html, page)
            self.assertIn('id="toast"', html, page)

    def test_csp_blocks_inline_scripts(self):
        # No <script> without src, no onclick= handlers.
        for page in PAGES:
            html = (WEB / page).read_text(encoding="utf-8")
            self.assertNotIn("onclick=", html, page)
            self.assertNotRegex(html, r"<script(?![^>]*src=)", page)


class TestPwa(unittest.TestCase):
    def test_manifest(self):
        manifest = json.loads((WEB / "manifest.webmanifest").read_text())
        self.assertEqual(manifest["name"], "Delta Force Tracker")
        self.assertEqual(manifest["display"], "standalone")
        self.assertEqual(manifest["start_url"], ".")
        for icon in manifest["icons"]:
            path = WEB / icon["src"]
            self.assertTrue(path.exists(), f"missing icon {icon['src']}")
            size = int(icon["sizes"].split("x")[0])
            self.assertEqual(_png_size(path), (size, size), icon["src"])

    def test_service_worker_precache_exists(self):
        sw = (WEB / "sw.js").read_text(encoding="utf-8")
        # Cache name is versioned (dft-vN); bump it whenever the shell
        # changes so old installs pick up the new files. Phase 8 added
        # the history page, so the cache is dft-v2; the features1 port
        # (map, keycards, market) bumped it to dft-v3.
        self.assertRegex(sw, r'CACHE = "dft-v\d+"')
        self.assertIn('CACHE = "dft-v3"', sw)
        for match in re.findall(r'"(\./[^"]+)"', sw):
            rel = match[2:]  # strip "./"
            if rel == "":
                continue
            self.assertTrue((WEB / rel).exists(), f"SW precaches missing {rel}")


class TestFeeds(unittest.TestCase):
    def test_rss_parses(self):
        news = ET.parse(ROOT / "feeds" / "news.xml").getroot()
        self.assertEqual(news.tag, "rss")
        items = news.find("channel").findall("item")
        self.assertEqual(len(items), 20)
        for item in items:
            self.assertTrue(item.find("title").text)
            self.assertTrue(item.find("link").text.startswith("https://"))
            self.assertTrue(item.find("guid").text.startswith("news-"))
        weapons = ET.parse(ROOT / "feeds" / "weapons.xml").getroot()
        self.assertEqual(len(weapons.find("channel").findall("item")), 0)

    def test_generator_idempotent(self):
        proc = subprocess.run([sys.executable, "scripts/generate_feeds.py"],
                              capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("no changes", proc.stdout)


class TestDeployStaging(unittest.TestCase):
    def test_stage_like_workflow(self):
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp) / "_site"
            shutil.copytree(WEB, site)
            (site / ".gitkeep").unlink(missing_ok=True)
            shutil.copytree(ROOT / "data", site / "data")
            shutil.copytree(ROOT / "feeds", site / "feeds")
            for rel in ("index.html", "builds.html", "weapons.html",
                        "news.html", "about.html", "sw.js",
                        "manifest.webmanifest",
                        "data/room-codes.json", "data/weapons-feed.json",
                        "data/news-feed.json", "feeds/news.xml",
                        "feeds/weapons.xml"):
                self.assertTrue((site / rel).exists(), f"missing {rel}")
            self.assertFalse(list(site.rglob(".gitkeep")))


class TestBrowserSmoke(unittest.TestCase):
    # BUG 27b: exists() is True for a directory — an empty CHROME_PATH
    # used to become Path(".") and the test tried to spawn "." (EACCES)
    # instead of skipping. is_file() skips unless it is a real binary.
    @unittest.skipUnless(CHROME.is_file(),
                         "Chrome for Testing not installed — browser smoke skipped")
    def test_browser_smoke(self):
        proc = subprocess.run(
            ["node", "tests/browser_smoke.mjs", "--root", str(ROOT),
             "--port", "8125"],
            capture_output=True, text=True, cwd=str(ROOT), timeout=300,
            env={**os.environ, "CHROME_PATH": str(CHROME)})
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("ALL BROWSER CHECKS PASSED", proc.stdout)


class TestRenderStates(unittest.TestCase):
    # BUG 27b: see TestBrowserSmoke — is_file(), not exists().
    @unittest.skipUnless(CHROME.is_file(),
                         "Chrome for Testing not installed — state tests skipped")
    def test_render_states(self):
        proc = subprocess.run(
            ["node", "tests/render_states.mjs", "--root", str(ROOT),
             "--port", "8127"],
            capture_output=True, text=True, cwd=str(ROOT), timeout=300,
            env={**os.environ, "CHROME_PATH": str(CHROME)})
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("ALL STATE CHECKS PASSED", proc.stdout)


class TestKeycards(unittest.TestCase):
    """Features1 port: the 19 Zero Dam keycards (data/keycards.json)."""

    def test_feed_shape(self):
        feed = json.loads((ROOT / "data" / "keycards.json").read_text())
        self.assertEqual(feed["schema_version"], 1)
        self.assertEqual(len(feed["cards"]), 19)
        counts = {"gold": 0, "purple": 0, "red": 0, "blue": 0}
        for card in feed["cards"]:
            counts[card["rarity"]] += 1
            self.assertIn(card["uses"], (20, 1))
            self.assertIsInstance(card["guide_price"], int)
            self.assertGreaterEqual(card["guide_price"], 0)
            self.assertTrue(card["name"]["en"] and card["name"]["fa"])
            self.assertTrue(card["area"]["en"] and card["area"]["fa"])
            self.assertRegex(card["image"],
                             r"^assets/img/keycards/kc-[a-z0-9-]+\.webp$")
            self.assertNotIn("http", card["image"])
            self.assertTrue((WEB / card["image"]).exists(),
                            f"missing image {card['image']}")
            self.assertEqual(card["map"], "zero-dam")
        self.assertEqual(counts, {"gold": 7, "purple": 6, "red": 3, "blue": 3})

    def test_validate_keycards(self):
        proc = subprocess.run(
            [sys.executable, "tests/validate.py", "--all"],
            capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("keycards.json", proc.stdout)


class TestMarketPage(unittest.TestCase):
    """Features1 port: market prices + boss (web/market.html)."""

    def test_market_page(self):
        html = (WEB / "market.html").read_text(encoding="utf-8")
        js = (WEB / "assets" / "js" / "market.js").read_text(encoding="utf-8")
        for url in ("https://dfloadout.gg/en/cho-dau-gia",
                    "https://deltaforcetools.gg/auction-house",
                    "https://deltaforce.arenyze.com/market"):
            self.assertIn(f'href="{url}" target="_blank" rel="noopener"', html)
        self.assertIn('aria-current="page"', html)
        self.assertIn('data-i18n="nav.market"', html)
        for num in ("13.1M", "14.5M", "13.8M", "13,798,384"):
            self.assertIn(num, html + js)
        self.assertIn("Dec 9", html + js)
        # No respawn schedule / countdown wording anywhere.
        self.assertNotRegex(html + js, r"(?i)timer|countdown|respawn.*minute|10 min")
        # The page fetches nothing and states it shows no live prices
        # (the banner is rendered by market.js, so the key lives there).
        self.assertNotIn("fetch(", js)
        self.assertIn('"market.no_live_title"', js)
        self.assertNotIn("<img", html)
        self.assertNotIn("style=", html)
        self.assertNotRegex(html, r"<script(?![^>]*src=)")


class TestNewPagesNav(unittest.TestCase):
    """Features1 port: all pages share one 9-link nav."""

    NAV_HREFS = ["index.html", "builds.html", "weapons.html", "news.html",
                 "history.html", "map.html", "keycards.html", "market.html",
                 "about.html"]

    def test_every_page_links_all_pages(self):
        for page in PAGES:
            html = (WEB / page).read_text(encoding="utf-8")
            for href in self.NAV_HREFS:
                self.assertIn(f'href="{href}"', html, f"{page} misses {href}")
            self.assertEqual(html.count('aria-current="page"'), 1, page)
            self.assertIn(f'href="{page}" aria-current="page"', html, page)


class TestNewPagesI18n(unittest.TestCase):
    """Features1 port: every keycards.*/market.*/map.* key referenced in
    web files exists in both i18n files (with identical key sets)."""

    def test_referenced_keys_exist(self):
        en = json.loads((WEB / "i18n" / "en.json").read_text())
        fa = json.loads((WEB / "i18n" / "fa.json").read_text())

        def flat(d, prefix=""):
            out = {}
            for k, v in d.items():
                if isinstance(v, dict):
                    out.update(flat(v, prefix + k + "."))
                else:
                    out[prefix + k] = v
            return out

        en_keys, fa_keys = set(flat(en)), set(flat(fa))
        refs = set()
        for path in WEB.glob("*.html"):
            text = path.read_text(encoding="utf-8")
            # Only data-i18n* attributes are key references in HTML —
            # href="keycards.html" must not be mistaken for one.
            refs.update(re.findall(
                r'data-i18n(?:-placeholder|-aria)?="((?:keycards|market|map|nav)\.[a-z0-9_.]+)"',
                text))
        for path in (WEB / "assets" / "js").glob("*.js"):
            text = path.read_text(encoding="utf-8")
            refs.update(re.findall(r'"((?:keycards|market|map)\.[a-z0-9_]+(?:\.[a-z0-9_]+)*)"', text))
        # Rarity names are referenced dynamically ("keycards.rarities." + value).
        refs.update("keycards.rarities." + r for r in
                    ("gold", "purple", "red", "blue"))
        # Map names/groups/floors are referenced dynamically too
        # ("map.names." + type etc.); derive them from the map data.
        map_js = (WEB / "assets" / "js" / "map.js").read_text(encoding="utf-8")
        icons = json.loads(re.search(r"var ICONS = (\{.*?\});", map_js, re.S).group(1))
        refs.update("map.names." + t for t in icons)
        refs.update("map.groups." + g for g in
                    re.findall(r'"([a-z_]+)"', re.search(r"var GROUPS = \[(.*?)\];", map_js, re.S).group(1)))
        refs.update("map.floors." + f for f in
                    re.findall(r'"([a-z0-9]+)"', re.search(r"var FLOORS = \[(.*?)\];", map_js, re.S).group(1)))
        self.assertTrue(refs, "no new-page i18n keys referenced")
        for key in sorted(refs):
            self.assertIn(key, en_keys, f"missing in en.json: {key}")
            self.assertIn(key, fa_keys, f"missing in fa.json: {key}")


class TestMap(unittest.TestCase):
    """Features1 port: the Zero Dam map (web/map.html + data/map-tiles.json)."""

    def test_tile_config_feed(self):
        feed = json.loads((ROOT / "data" / "map-tiles.json").read_text())
        self.assertEqual(feed["schema_version"], 1)
        self.assertTrue(feed["tile_template"].startswith("https://cdn.th.gl/"))
        self.assertTrue(feed["sprite"].startswith("https://cdn.th.gl/"))
        self.assertEqual(set(feed["overlays"]), {"f1", "f2", "f3", "f4"})
        for layers in feed["overlays"].values():
            for layer in layers:
                self.assertTrue(layer["url"].startswith("https://cdn.th.gl/"))
                self.assertEqual(len(layer["bounds"]), 2)

    def test_map_js_has_no_external_urls(self):
        # BUG 30: the tile/sprite/overlay URLs used to live in map.js
        # and broke test_no_external_urls. They now live in
        # data/map-tiles.json; this file must stay URL-free.
        js = (WEB / "assets" / "js" / "map.js").read_text(encoding="utf-8")
        self.assertNotIn("https://", js)
        self.assertNotIn("http://", js.replace("http://www.w3.org/2000/svg", ""))
        self.assertIn('DFT.fetchFeed("map-tiles")', js)

    def test_map_page(self):
        html = (WEB / "map.html").read_text(encoding="utf-8")
        # The page discloses the tile hotlink and allows it in its CSP.
        self.assertIn("img-src 'self' data: https://cdn.th.gl", html)
        self.assertIn('data-i18n="map.tiles_note"', html)
        self.assertIn('src="assets/leaflet/leaflet.js"', html)
        self.assertIn('href="assets/leaflet/leaflet.css"', html)
        self.assertIn('id="map"', html)
        self.assertIn('aria-current="page"', html)
        js = (WEB / "assets" / "js" / "map.js").read_text(encoding="utf-8")
        markers = re.findall(r'\["[a-z_0-9]+",-?\d+,-?\d+,"[a-z_]+","[a-z0-9]+"\],?', js)
        self.assertEqual(len(markers), 581)

    def test_leaflet_vendored_locally(self):
        for rel in ("assets/leaflet/leaflet.js", "assets/leaflet/leaflet.css",
                    "assets/leaflet/images/layers.png",
                    "assets/leaflet/images/marker-icon.png"):
            path = WEB / rel
            self.assertTrue(path.exists(), f"missing {rel}")
            self.assertGreater(path.stat().st_size, 0, rel)
        leaflet = (WEB / "assets" / "leaflet" / "leaflet.js").read_text(encoding="utf-8")
        self.assertIn("1.9.4", leaflet[:2000])


if __name__ == "__main__":
    unittest.main()
