#!/usr/bin/env python3
"""Delta Watch — Phase 5 frontend tests (stdlib unittest).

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
  - all 15 pages carry a CSP meta, the manifest link, both CSS files,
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

# Phase 9 Part 1: the wiki home (index.html), the codes page
# (codes.html — the old index.html content), the Operations hub,
# one hub per map, and the unchanged general pages. map.html and
# keycards.html are redirects to ops-zero-dam.html now, not pages.
PAGES = (["index.html", "codes.html", "search.html", "operations.html",
         "ops-zero-dam.html", "ops-layali-grove.html", "ops-space-city.html",
         "ops-tide-prison.html", "ops-brakkesh.html", "ops-az3.html",
         "builds.html", "weapons.html", "news.html",
         "history.html", "about.html", "market.html",
         "operators.html", "ammo-chart.html", "fishing.html",
         "blacksite.html", "collectibles.html", "crafting.html",
         "gear.html", "consumables.html", "warfare.html"] +
         [f"warfare-{s}.html" for s in
          ("zenith-port", "ascension", "trench-lines", "threshold",
           "shafted", "the-mog", "coliseum", "monument", "cyclone",
           "fault", "trainwreck", "knife-edge", "aftershock",
           "cracked")])
PAGE_JS = {
    "index.html": "wiki.js",
    "codes.html": "codes.js",
    "search.html": "search.js",
    "operations.html": "ops.js",
    "ops-zero-dam.html": "hub.js",
    "ops-layali-grove.html": "hub.js",
    "ops-space-city.html": "hub.js",
    "ops-tide-prison.html": "hub.js",
    "ops-brakkesh.html": "hub.js",
    "ops-az3.html": "hub.js",
    "builds.html": "builds.js",
    "weapons.html": "weapons.js",
    "news.html": "news.js",
    "history.html": "history.js",
    "about.html": "about.js",
    "market.html": "market.js",
    "operators.html": "operators.js",
    "ammo-chart.html": "ammo-chart.js",
    "fishing.html": "fishing.js",
    "blacksite.html": "blacksite.js",
    "collectibles.html": "collectibles.js",
    "crafting.html": "crafting.js",
    "gear.html": "gear.js",
    "consumables.html": "consumables.js",
    "warfare.html": "warfare.js",
    **{f"warfare-{s}.html": "warfare.js" for s in
       ("zenith-port", "ascension", "trench-lines", "threshold",
        "shafted", "the-mog", "coliseum", "monument", "cyclone",
        "fault", "trainwreck", "knife-edge", "aftershock", "cracked")},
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

    def test_bugfix1_translations_and_class_icons(self):
        # BUG 36/37/38: feed English fragments must be translated at
        # render time (never rendered raw into the Persian UI), and
        # weapon thumbs must use per-class icons.
        app = (WEB / "assets" / "js" / "app.js").read_text(encoding="utf-8")
        self.assertIn("function faNum", app)
        self.assertIn("function classIcon", app)
        for cls in ("assault", "smg", "lmg", "marksman", "sniper",
                    "shotgun", "pistol"):
            self.assertIn(f'{cls}: "icon-', app)
        weapons = (WEB / "assets" / "js" / "weapons.js").read_text(encoding="utf-8")
        self.assertIn("seasonText", weapons)
        self.assertIn("noteText", weapons)
        self.assertIn("DFT.classIcon", weapons)
        self.assertNotIn("+ weapon.season", weapons)
        self.assertNotIn("+ weapon.note", weapons)
        builds = (WEB / "assets" / "js" / "builds.js").read_text(encoding="utf-8")
        self.assertIn("whyText", builds)
        self.assertIn("tagText", builds)
        self.assertIn("DFT.classIcon", builds)
        self.assertIn("builds.why_ranked", builds)
        self.assertIn("builds.why_copied", builds)
        self.assertIn("builds.why_votes", builds)
        self.assertNotIn("createTextNode(build.why)", builds)
        self.assertNotIn("+ build.tag", builds)

    def test_no_external_urls(self):
        # No third-party RESOURCE loads (scripts, styles, images, fetches).
        # A plain <a href="https://..."> navigation (e.g. the GitHub
        # Issues link on the About page) loads nothing and is allowed.
        # The w3.org SVG namespace string is an identifier, not a fetch.
        # Fixes 6 removed the last exception: the background-music
        # video embed is gone (local MP3 playlist instead), so no JS
        # file may contain any external URL at all — with one Fixes 8
        # exception: the "Wrong code?" link in codes-shared.js, a plain
        # navigation to the project's own GitHub issue tracker (the
        # same link the About page has as static HTML). Only that exact
        # URL is allowed, and only in that file; anything else still
        # fails.
        # See docs/SOURCES.md section 9.
        js_files = list((WEB / "assets" / "js").glob("*.js"))
        for path in js_files:
            text = path.read_text(encoding="utf-8")
            text = text.replace("http://www.w3.org/2000/svg", "")
            if path.name == "assistant-config.js":
                # Approved model proxy origin (Spider's own Worker);
                # exact URL only, CSP connect-src pins the same origin.
                text = text.replace(
                    "https://delta-assistant-proxy.abwalfdlmhmwdy40.workers.dev",
                    "")
            if path.name == "assistant.js":
                # 4-layer assistant: exact approved external origins
                # only (BYOK presets + pinned WebLLM CDN). CSP
                # connect-src/script-src pin the same origins; the
                # key itself is never in the repo.
                for url in (
                        "https://openrouter.ai/api/v1/chat/completions",
                        "https://freemodel.in/v1/chat/completions",
                        "https://example.com/v1",
                        "https://openrouter.ai",
                        "https://freemodel.in",
                        "https://generativelanguage.googleapis.com",
                        "https://api.groq.com",
                        "https://generativelanguage.googleapis.com/"
                        "v1beta/models/",
                        "https://api.groq.com/openai/v1/"
                        "chat/completions",
                        "https://esm.run/@mlc-ai/web-llm@0.2.89",
                        "https://cdn.jsdelivr.net/npm/@mlc-ai/"
                        "web-llm@0.2.89/+esm"):
                    text = text.replace(url, "")
                text = text.replace('? "http://" : "https://"', "")
            if path.name == "analytics.js":
                # Approved privacy counter (GoatCounter): exact script
                # URL + count endpoint template only; CSP script-src/
                # connect-src pin the same origins.
                text = text.replace("https://gc.zgo.at/count.js", "")
                text = text.replace(
                    '"https://" + code + ".goatcounter.com/count"', "")
            if path.name == "app.js":
                # Live codes/news fallback (2026-12-15): Spider's own
                # Worker, exact two endpoints only; CSP connect-src
                # already pins the same origin.
                for url in (
                        "https://delta-assistant-proxy."
                        "abwalfdlmhmwdy40.workers.dev/codes",
                        "https://delta-assistant-proxy."
                        "abwalfdlmhmwdy40.workers.dev/news"):
                    text = text.replace(url, "")
            if path.name == "codes-shared.js":
                text = text.replace(
                    "https://github.com/abolppns/delta-force-room-codes/issues/new?",
                    "")
            if path.name == "miniapp.js":
                # Telegram mini app (moved out of miniapp.html in v48):
                # its own production URL for share links + Telegram's
                # share endpoint, both exact.
                text = text.replace(
                    "https://abolppns.github.io/delta-force-room-codes/", "")
                text = text.replace("https://t.me/share/url?url=", "")
            self.assertNotIn("http://", text, f"{path} has an http:// URL")
            self.assertNotIn("https://", text, f"{path} has an https:// URL")
        for path in WEB.glob("*.html"):
            html = path.read_text(encoding="utf-8")
            if path.name == "miniapp.html":
                # Standalone Telegram Mini App: the official Telegram
                # WebApp SDK is its only external load, by design.
                html = html.replace(
                    "https://telegram.org/js/telegram-web-app.js", "")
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
        self.assertEqual(manifest["name"], "Delta Watch")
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
        # (map, keycards, market) bumped it to dft-v3; Phase 9 Part 1
        # (wiki home, codes page, Operations hub, 6 map hubs, 81 new
        # keycard images) bumped it to dft-v4; bugfix 1 (phone-check
        # bugs 32-38: map panels, visited buttons, fa translations,
        # per-class weapon icons) bumped it to dft-v5; th.gl additions
        # (operators, weapon stats, ammo chart, fishing, Black Site,
        # collectibles, crafting, gear, consumables, Emergency Access
        # Card) bumped it to dft-v6; Fixes2 (operator abilities, 34 own
        # Database icons + icon-music, music toggle in app.js and all
        # 25 pages) bumped it to dft-v7; Fixes5 (operator portraits for
        # all 18 operators, 27 photos) bumped it to dft-v8. Fixes 7
        # (codes on home, global search, bottom nav, copy-all) adds
        # new files to the shell WITHOUT a bump: the sw.js byte change
        # triggers a service-worker update, whose install re-runs
        # addAll into the existing dft-v8 cache, so the new entries
        # land there and nothing already cached is lost.
        self.assertRegex(sw, r'CACHE = "dft-v\d+"')
        self.assertIn('CACHE = "dft-v50"', sw)
        for match in re.findall(r'"((?:\./|\.\./)[^"]+)"', sw):
            rel = match[2:] if match.startswith("./") else match[3:]
            if rel == "":
                continue
            # Fixes 7: the search index is data, not web/ — it lives
            # under data/ at the site root, so check it against ROOT.
            # The SW entry uses "../data/..." so it resolves in both
            # the test-server layout (/web/sw.js) and live (/sw.js).
            base = ROOT if rel.startswith("data/") else WEB
            self.assertTrue((base / rel).exists(), f"SW precaches missing {rel}")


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
            for rel in ("index.html", "codes.html", "search.html", "operations.html",
                        "ops-zero-dam.html", "ops-layali-grove.html",
                        "ops-space-city.html", "ops-tide-prison.html",
                        "ops-brakkesh.html", "ops-az3.html",
                        "builds.html", "weapons.html",
                        "news.html", "about.html", "sw.js",
                        "operators.html", "ammo-chart.html", "fishing.html",
                        "blacksite.html", "collectibles.html", "crafting.html",
                        "gear.html", "consumables.html",
                        "manifest.webmanifest",
                        "data/room-codes.json", "data/weapons-feed.json",
                        "data/news-feed.json", "data/search-index.json",
                        "feeds/news.xml",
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
    """Phase 9 Part 1: all 99 keycards across the six Operations maps
    (data/keycards.json). Per-map counts from the th.gl guides
    (checked 2026-12-10, guide date 2026-10-31). Uses differ per map:
    Space City / Tide Prison room cards have 40 uses, Tide Prison
    Access Cards 100/100/80, AZ3 Master Keycard 100. Two nulls are
    real guide facts, not gaps: Tide Prison Ghroth Judgment Card has
    no rarity, AZ3 Master Keycard has no guide price."""

    PER_MAP = {"zero-dam": 19, "layali-grove": 22, "space-city": 15,
               "tide-prison": 15, "brakkesh": 19, "az3": 9}
    USES = {"zero-dam": (20, 1), "layali-grove": (20, 1),
            "space-city": (40, 1), "tide-prison": (40, 80, 100, 1),
            "brakkesh": (20, 40, 1), "az3": (20, 40, 100, 1)}

    def test_feed_shape(self):
        feed = json.loads((ROOT / "data" / "keycards.json").read_text())
        self.assertEqual(feed["schema_version"], 1)
        self.assertEqual(len(feed["cards"]), 100)
        counts = {"gold": 0, "purple": 0, "red": 0, "blue": 0, None: 0}
        per_map = {}
        slugs = set()
        for card in feed["cards"]:
            counts[card["rarity"]] += 1
            per_map[card["map"]] = per_map.get(card["map"], 0) + 1
            if card["map"] is None:
                # Emergency Access Card: no map, no fixed uses.
                self.assertIsNone(card["uses"])
            else:
                self.assertIn(card["uses"], self.USES[card["map"]],
                              f"{card['slug']} uses {card['uses']}")
            self.assertTrue(card["guide_price"] is None or
                            (isinstance(card["guide_price"], int) and
                             card["guide_price"] >= 0))
            self.assertTrue(card["name"]["en"] and card["name"]["fa"])
            self.assertTrue(card["area"]["en"] and card["area"]["fa"])
            self.assertRegex(card["image"],
                             r"^assets/img/keycards/kc-[a-z0-9-]+\.webp$")
            self.assertNotIn("http", card["image"])
            self.assertTrue((WEB / card["image"]).exists(),
                            f"missing image {card['image']}")
            self.assertNotIn(card["slug"], slugs, f"duplicate {card['slug']}")
            slugs.add(card["slug"])
        # One map-less card: the Emergency Access Card (th.gl additions).
        self.assertEqual(per_map, {**self.PER_MAP, None: 1})
        self.assertEqual(counts, {"gold": 37, "purple": 31, "red": 24,
                                  "blue": 7, None: 1})
        # The two nulls are exactly the documented guide facts.
        null_rarity = [c["slug"] for c in feed["cards"] if c["rarity"] is None]
        null_price = [c["slug"] for c in feed["cards"]
                      if c["guide_price"] is None]
        self.assertEqual(null_rarity, ["tide-ghroth"])
        self.assertEqual(null_price, ["az3-master"])

    def test_validate_keycards(self):
        proc = subprocess.run(
            [sys.executable, "tests/validate.py", "--all"],
            capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("keycards.json", proc.stdout)


class TestMarketPage(unittest.TestCase):
    """Features1 port: market prices (web/market.html). Phase 9 Part 1
    moved the boss OUT of this page and into the map hubs: market
    keeps prices + tracker links and links to the Operations hub for
    bosses instead."""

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

    def test_boss_moved_to_hubs(self):
        # market.html no longer renders any boss detail; it links to
        # the Operations hub, and the Saeed detail lives on the Zero
        # Dam hub (its old market.boss_* keys, reused there).
        html = (WEB / "market.html").read_text(encoding="utf-8")
        js = (WEB / "assets" / "js" / "market.js").read_text(encoding="utf-8")
        self.assertNotIn("boss-groups", html)
        self.assertNotIn("boss-banner", html)
        self.assertNotIn("BOSS_GROUPS", js)
        self.assertNotIn("renderBoss", js)
        self.assertIn('data-i18n="market.boss_link_title"', html)
        self.assertIn('href="operations.html"', html)
        hub = (WEB / "ops-zero-dam.html").read_text(encoding="utf-8")
        self.assertIn('data-i18n="market.boss_title"', hub)
        self.assertIn('data-i18n="market.boss_where_title"', hub)
        self.assertIn('data-i18n="market.boss_drops_title"', hub)
        self.assertIn('data-i18n="market.boss_sources"', hub)


class TestNewPagesNav(unittest.TestCase):
    """Phase 9 Part 1: all pages share one hierarchical drawer nav
    (replacing the flat 9-link bar). Home, codes, Operations hub +
    6 map hubs, builds, weapons, news, history, market, about;
    Warfare is one hub link (no 14 drawer sub-links)."""

    NAV_HREFS = ["index.html", "codes.html", "search.html", "operations.html",
                 "ops-zero-dam.html", "ops-layali-grove.html",
                 "ops-space-city.html", "ops-tide-prison.html",
                 "ops-brakkesh.html", "ops-az3.html",
                 "builds.html", "weapons.html", "news.html",
                 "history.html", "market.html", "about.html",
                 "operators.html", "ammo-chart.html", "fishing.html",
                 "blacksite.html", "collectibles.html", "crafting.html",
                 "gear.html", "consumables.html", "warfare.html"]

    def test_every_page_links_all_pages(self):
        for page in PAGES:
            html = (WEB / page).read_text(encoding="utf-8")
            for href in self.NAV_HREFS:
                self.assertIn(f'href="{href}"', html, f"{page} misses {href}")
            self.assertEqual(html.count('aria-current="page"'), 1, page)
            # Warfare map pages mark the hub link current (the drawer
            # carries the hub only, no 14 sub-links — big-move call).
            current = "warfare.html" if page.startswith("warfare-") else page
            self.assertIn(f'href="{current}" aria-current="page"', html, page)

    def test_drawer_markup(self):
        for page in PAGES:
            html = (WEB / page).read_text(encoding="utf-8")
            self.assertIn('id="nav-toggle"', html, page)
            self.assertIn('aria-controls="drawer"', html, page)
            self.assertIn('id="drawer"', html, page)
            self.assertIn('id="drawer-backdrop"', html, page)
            self.assertIn('data-i18n="nav.operations"', html, page)
            self.assertIn('data-i18n="nav.warfare"', html, page)
            # Warfare hub is a real link now (big-move); the drawer
            # carries the hub only — no 14 map sub-links, no disabled
            # "coming soon" entry.
            self.assertIn('href="warfare.html"', html, page)
            drawer = html.split('id="drawer"', 1)[1].split("</nav>", 1)[0]
            self.assertNotIn('href="warfare-', drawer, page)
            self.assertNotIn("nav-disabled", drawer, page)
            # The flat bar is gone.
            self.assertNotIn("main-nav", html, page)
            self.assertNotIn('href="map.html"', html, page)
            self.assertNotIn('href="keycards.html"', html, page)

    def test_drawer_rtl_css(self):
        css = (WEB / "assets" / "css" / "app.css").read_text(encoding="utf-8")
        # The drawer must slide from the correct side in RTL: LTR
        # hides it off the left, RTL off the right, both open at 0.
        self.assertIn(".drawer.open { transform: translateX(0);", css)
        self.assertIn('html[dir="rtl"] .drawer {', css)
        self.assertIn('html[dir="rtl"] .drawer.open { transform: translateX(0);', css)
        self.assertIn(".nav-link[aria-current=", css)


class TestNewPagesI18n(unittest.TestCase):
    """Features1 port + Phase 9 Part 1: every key referenced in web
    files exists in both i18n files (with identical key sets)."""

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
                r'data-i18n(?:-placeholder|-aria)?="((?:keycards|market|map|nav|wiki|ops|hub|common|home|maps|operators|ammo|weapons|blacksite|fishing|collectibles|crafting|gear|consumables|search|title|warfare)\.[a-z0-9_.]+)"',
                text))
        for path in (WEB / "assets" / "js").glob("*.js"):
            text = path.read_text(encoding="utf-8")
            refs.update(re.findall(r'"((?:keycards|market|map|wiki|ops|hub|common|home|status|operators|ammo|weapons|blacksite|fishing|collectibles|crafting|gear|consumables|builds|news|search|title|warfare)\.[a-z0-9_]+(?:\.[a-z0-9_]+)*)"', text))
        # Keys built dynamically in JS (prefix + data value) need
        # explicit refs: the static regexes cannot see them.
        refs.update("operators.classes." + c for c in
                    ("assault", "support", "engineer", "recon"))
        refs.update("fishing.rarity." + r for r in
                    ("white", "green", "blue", "purple", "gold", "red"))
        refs.update("fishing.rod_type." + r for r in ("lure", "float"))
        refs.update("fishing.tag." + t for t in
                    ("expert_medal", "large_certificate",
                     "leaderboard_medal", "small_certificate"))
        refs.update("collectibles.category." + c for c in
                    ("household-item", "medical-item", "craftwork",
                     "tool-material", "energy-fuel", "electronic-product",
                     "food-drink", "intel", "dfg-109", "fish", "rare-fish"))
        refs.update("collectibles.rarity." + r for r in
                    ("white", "green", "blue", "purple", "gold", "red"))
        refs.update("gear.rarity." + r for r in
                    ("white", "green", "blue", "purple", "gold", "red"))
        refs.update("gear.slot." + s for s in
                    ("helmet", "vest", "rig", "backpack"))
        refs.update("consumables.type." + t for t in ("meds", "repair"))
        # Rarity names are referenced dynamically ("keycards.rarities." + value).
        refs.update("keycards.rarities." + r for r in
                    ("gold", "purple", "red", "blue", "none"))
        # Map names are referenced dynamically ("maps." + slug) by the
        # codes page and the hub pages.
        refs.update("maps." + s for s in
                    ("zero_dam", "layali", "brakkesh", "space_city",
                     "tide_prison", "az3"))
        # Map names/groups/floors are referenced dynamically too
        # ("map.names." + type etc.); derive them from the map data
        # files (Phase 9: the engine reads data/maps/<slug>.json).
        for map_file in sorted((ROOT / "data" / "maps").glob("*.json")):
            data = json.loads(map_file.read_text(encoding="utf-8"))
            refs.update("map.names." + t for t in data["icons"])
            refs.update("map.names." + r[0] for r in data["markers"])
            refs.update("map.groups." + g for g in data["groups"])
            refs.update("map.floors." + f for f in data["floors"])
        # "ammo.outcome_" is a dynamic prefix, not a key: the JS builds
        # "ammo.outcome_" + outcome ("full" / "partial" / "none"). Drop
        # the prefix literal and assert the three real keys instead.
        refs.discard("ammo.outcome_")
        # Page filenames are not i18n keys: app.js's bottom nav
        # (Fixes 7) lists hrefs like "map.html" / "operators.html" /
        # "search.html" and a match list containing "map.html" (the
        # old redirect page counts as the map), and the key regex
        # above picks up the "map." / "operators." / "search."
        # prefixes. Same false-positive shape as "ammo.outcome_" —
        # drop every ".html" ref; the real keys are asserted
        # elsewhere.
        refs = {r for r in refs if not r.endswith(".html")}
        refs.update("ammo.outcome_" + o for o in
                    ("full", "partial", "none"))
        self.assertTrue(refs, "no new-page i18n keys referenced")
        for key in sorted(refs):
            self.assertIn(key, en_keys, f"missing in en.json: {key}")
            self.assertIn(key, fa_keys, f"missing in fa.json: {key}")


class TestMap(unittest.TestCase):
    """Phase 9: the Zero Dam map runs on the generic engine
    (web/assets/js/map-engine.js + data/maps/zero-dam.json)."""

    def test_map_tiles_removed(self):
        # Phase 9 Part 1 cleanup: data/map-tiles.json was the old
        # Zero Dam-only tile config, unread by anything since the
        # generic engine (data/maps/<slug>.json carries tiles now).
        # Removing it and its schema + test is a genuine change, not
        # a weakened assertion: the per-map data files are still
        # validated by TestMapData.
        self.assertFalse((ROOT / "data" / "map-tiles.json").exists())
        self.assertFalse((ROOT / "schemas" / "map-tiles.schema.json").exists())
        validate = (ROOT / "tests" / "validate.py").read_text(encoding="utf-8")
        self.assertNotIn("map-tiles", validate)

    def test_map_engine_has_no_external_urls(self):
        # BUG 30 (features1): the tile/sprite/overlay URLs used to live
        # in map.js and broke test_no_external_urls. They now live in
        # the per-map data files; this file must stay URL-free and load
        # its data through DFT.fetchFeed.
        js = (WEB / "assets" / "js" / "map-engine.js").read_text(encoding="utf-8")
        self.assertNotIn("https://", js)
        self.assertNotIn("http://", js.replace("http://www.w3.org/2000/svg", ""))
        self.assertIn('DFT.fetchFeed("maps/" + slug)', js)
        self.assertNotIn("map.js", js)

    def test_redirect_pages(self):
        # Phase 9 Part 1: map.html and keycards.html are redirects to
        # the Zero Dam hub — meta refresh plus a plain fallback link,
        # same strict CSP, no inline scripts.
        for old in ("map.html", "keycards.html"):
            html = (WEB / old).read_text(encoding="utf-8")
            self.assertIn('http-equiv="refresh" content="0; url=ops-zero-dam.html"', html, old)
            self.assertIn('href="ops-zero-dam.html"', html, old)
            self.assertIn('http-equiv="Content-Security-Policy"', html, old)
            self.assertIn("default-src 'self'", html, old)
            self.assertNotIn('src="assets/js/map-engine.js"', html, old)
            self.assertNotIn('src="assets/js/keycards.js"', html, old)
            self.assertNotRegex(html, r"<script(?![^>]*src=)", old)
            self.assertIn('id="drawer"', html, old)

    def test_hub_map_pages(self):
        # The engine markup moved from map.html to the six hubs.
        for slug in ("zero-dam", "layali-grove", "space-city",
                     "tide-prison", "brakkesh", "az3"):
            html = (WEB / f"ops-{slug}.html").read_text(encoding="utf-8")
            self.assertIn("img-src 'self' data: https://cdn.th.gl", html, slug)
            self.assertIn('data-i18n="map.tiles_note"', html, slug)
            self.assertIn('src="assets/leaflet/leaflet.js"', html, slug)
            self.assertIn('href="assets/leaflet/leaflet.css"', html, slug)
            self.assertIn('id="map"', html, slug)
            self.assertIn(f'data-map="{slug}"', html, slug)
            self.assertIn('src="assets/js/map-engine.js"', html, slug)
            self.assertIn('src="assets/js/hub.js"', html, slug)
            self.assertNotIn('src="assets/js/map.js"', html, slug)
            # Each hub shows its own code slot + keycard grid + boss.
            self.assertIn('id="hub-code"', html, slug)
            self.assertIn('id="hub-keycards"', html, slug)
            self.assertIn('id="hub-boss-banner"', html, slug)
            self.assertIn('href="operations.html#door-codes"', html, slug)
        # The 581 Zero Dam markers now live in the data file, not in JS.
        data = json.loads((ROOT / "data" / "maps" / "zero-dam.json").read_text())
        self.assertEqual(len(data["markers"]), 581)
        self.assertFalse((WEB / "assets" / "js" / "map.js").exists(),
                         "map.js must be gone once the engine replaces it")
        self.assertFalse((WEB / "assets" / "js" / "home.js").exists(),
                         "home.js was renamed to codes.js")
        self.assertFalse((WEB / "assets" / "js" / "keycards.js").exists(),
                         "keycards.js was folded into hub.js")

    def test_leaflet_vendored_locally(self):
        for rel in ("assets/leaflet/leaflet.js", "assets/leaflet/leaflet.css",
                    "assets/leaflet/images/layers.png",
                    "assets/leaflet/images/marker-icon.png"):
            path = WEB / rel
            self.assertTrue(path.exists(), f"missing {rel}")
            self.assertGreater(path.stat().st_size, 0, rel)
        leaflet = (WEB / "assets" / "leaflet" / "leaflet.js").read_text(encoding="utf-8")
        self.assertIn("1.9.4", leaflet[:2000])


class TestMapData(unittest.TestCase):
    """Phase 9: data/maps/<slug>.json for all 6 Operations maps."""

    # Verified against cdn.th.gl version.json counts.byMap at build time
    # (Dec 2026); scripts/build_map_data.py refuses to write a file
    # whose counts differ from version.json.
    EXPECTED = {
        "zero-dam": {"ground": 457, "f1": 23, "f2": 49, "f3": 52, "f4": 0},
        "layali-grove": {"ground": 96},
        "space-city": {"ground": 410, "f1": 0, "f2": 6},
        "tide-prison": {"ground": 93},
        "brakkesh": {"ground": 71},
        "az3": {"ground": 70},
    }

    def test_all_six_files_exist(self):
        files = sorted(p.name for p in (ROOT / "data" / "maps").glob("*.json"))
        self.assertEqual(files, sorted(f"{s}.json" for s in self.EXPECTED))

    def test_validate_all_map_files(self):
        proc = subprocess.run(
            [sys.executable, "tests/validate.py", "--all"],
            capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        for slug in self.EXPECTED:
            self.assertIn(f"data/maps/{slug}.json", proc.stdout)

    def test_counts_and_shape(self):
        en = json.loads((WEB / "i18n" / "en.json").read_text())
        fa = json.loads((WEB / "i18n" / "fa.json").read_text())
        total = 0
        for slug, expected in self.EXPECTED.items():
            data = json.loads(
                (ROOT / "data" / "maps" / f"{slug}.json").read_text())
            self.assertEqual(data["slug"], slug)
            self.assertEqual(data["schema_version"], 1)
            # Counts per floor match version.json (zero-marker floors
            # such as Zero Dam f4 still count as a floor).
            counts = {f: 0 for f in data["floors"]}
            for r in data["markers"]:
                counts[r[4]] = counts.get(r[4], 0) + 1
            for floor in expected:
                self.assertEqual(counts.get(floor, 0), expected[floor],
                                 f"{slug} {floor}")
            self.assertEqual(set(counts), set(expected), slug)
            total += len(data["markers"])
            # Tile/sprite/overlay URLs stay on the documented CDN.
            for url in [data["tile_template"], data["sprite"]] + [
                    o["url"] for layers in data["overlays"].values()
                    for o in layers]:
                self.assertTrue(url.startswith("https://cdn.th.gl/"), url)
            self.assertEqual(data["floors"][0], "ground", slug)
            self.assertEqual(set(data["overlays"]), set(data["overlays"]) &
                             set(data["floors"]) - {"ground"}, slug)
            self.assertEqual(len(data["transformation"]), 4, slug)
            self.assertEqual(len(data["bounds"]), 2, slug)
            sw, sh = data["sprite_size"]
            for r in data["markers"]:
                self.assertEqual(len(r), 5, f"{slug} {r}")
                self.assertIsInstance(r[0], str)
                self.assertIsInstance(r[1], int)
                self.assertIsInstance(r[2], int)
                self.assertIsInstance(r[3], str)
                self.assertIsInstance(r[4], str)
                self.assertIn(r[0], data["icons"], f"{slug} {r}")
                self.assertIn(r[3], data["groups"], f"{slug} {r}")
                self.assertIn(r[4], data["floors"], f"{slug} {r}")
            for t, rect in data["icons"].items():
                self.assertEqual(len(rect), 4, f"{slug} {t}")
                self.assertTrue(all(isinstance(v, int) for v in rect))
                self.assertLessEqual(rect[0] + rect[2], sw, f"{slug} {t}")
                self.assertLessEqual(rect[1] + rect[3], sh, f"{slug} {t}")
                # Every marker type has a display name in both languages.
                self.assertIn(t, en["map"]["names"], f"en missing {t}")
                self.assertIn(t, fa["map"]["names"], f"fa missing {t}")
            for g in data["groups"]:
                self.assertIn(g, en["map"]["groups"], f"en missing group {g}")
                self.assertIn(g, fa["map"]["groups"], f"fa missing group {g}")
            for f in data["floors"]:
                self.assertIn(f, en["map"]["floors"], f"en missing floor {f}")
                self.assertIn(f, fa["map"]["floors"], f"fa missing floor {f}")
        self.assertEqual(total, 1327)


if __name__ == "__main__":
    unittest.main()
