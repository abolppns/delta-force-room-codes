"""Delta Force Tracker — Fixes 2, item 3: music/sound toggle.

Opt-in YouTube embed of the official track "We are going home"
(Delta Force - Topic). Asserts the header toggle is on every page,
every page's CSP allows the privacy-enhanced YouTube frame (and
nothing else was weakened), no audio file is hosted anywhere, no
autoplay is requested anywhere, the music icon exists in the sprite,
and app.js creates the YouTube iframe only after the user enables
music (and only while online).
"""

import json
import re
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
PAGES = sorted(WEB.glob("*.html"))
APP_JS = ROOT / "web" / "assets" / "js" / "app.js"
SPRITE = ROOT / "web" / "assets" / "icons" / "icons.svg"
FRAGMENT = ROOT.parent.parent / "fixes2" / "i18n-music.json"

MUSIC_SRC = "https://www.youtube-nocookie.com/embed/RgfLn1SZaa0"
FRAME_SRC = "frame-src https://www.youtube-nocookie.com https://www.youtube.com"


def _read(path):
    return path.read_text(encoding="utf-8")


class TestMusicTogglePresent(unittest.TestCase):
    def test_page_count(self):
        self.assertEqual(len(PAGES), 25, "expected 25 web/*.html pages")

    def test_toggle_on_every_page(self):
        for page in PAGES:
            html = _read(page)
            self.assertIn('id="music-toggle"', html, page.name)
            self.assertIn('data-i18n-aria="music.toggle_label"', html, page.name)
            self.assertIn('aria-pressed="false"', html, page.name)
            # One toggle per page, next to the theme/language buttons.
            self.assertEqual(html.count('id="music-toggle"'), 1, page.name)
            header = html.split('class="header-actions"')[1].split("</div>")[0]
            self.assertIn('id="music-toggle"', header, page.name)

    def test_no_static_iframe_in_any_page(self):
        # No third-party request while music is off: the player iframe
        # is created by JS only after the user enables music.
        for page in PAGES:
            self.assertNotIn("<iframe", _read(page).lower(), page.name)


class TestMusicCSP(unittest.TestCase):
    def test_frame_src_on_every_page(self):
        for page in PAGES:
            html = _read(page)
            m = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', html)
            self.assertIsNotNone(m, page.name)
            csp = m.group(1)
            self.assertIn(FRAME_SRC, csp, page.name)
            self.assertIn("frame-src https://www.youtube-nocookie.com", csp, page.name)

    def test_csp_not_weakened(self):
        for page in PAGES:
            html = _read(page)
            m = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', html)
            csp = m.group(1)
            self.assertIn("default-src 'self'", csp, page.name)
            self.assertIn("script-src 'self'", csp, page.name)
            self.assertIn("object-src 'none'", csp, page.name)
            self.assertIn("base-uri 'self'", csp, page.name)
            self.assertNotIn("*", csp, page.name)
            self.assertNotIn("unsafe-inline", csp, page.name)
            self.assertNotIn("unsafe-eval", csp, page.name)


class TestMusicNoHostedAudioNoAutoplay(unittest.TestCase):
    def test_no_mp3_under_web_or_data(self):
        for base in (ROOT / "web", ROOT / "data"):
            for path in base.rglob("*"):
                if path.is_file():
                    self.assertNotIn(".mp3", path.name.lower(), str(path))
                    if path.suffix.lower() in {".html", ".js", ".json", ".css", ".svg"}:
                        self.assertNotIn(".mp3", _read(path).lower(), str(path))

    def test_no_autoplay_anywhere_in_tree(self):
        # Needles are built by concatenation so this test file itself
        # does not contain the forbidden literal.
        bad = ["autoplay" + "=1", "autoplay" + "=true"]
        skip_dirs = {"node_modules", "__pycache__", ".git"}
        for path in ROOT.rglob("*"):
            if not path.is_file():
                continue
            if any(part in skip_dirs for part in path.parts):
                continue
            if path.suffix.lower() in {".png", ".webp", ".woff2", ".ico"}:
                continue
            try:
                text = _read(path)
            except (UnicodeDecodeError, OSError):
                continue
            for needle in bad:
                self.assertNotIn(needle, text, str(path))
                self.assertNotIn(needle, text.lower(), str(path))


class TestMusicIcon(unittest.TestCase):
    def test_icon_music_in_sprite(self):
        root = ET.fromstring(_read(SPRITE))
        ns = {"svg": "http://www.w3.org/2000/svg"}
        symbols = {s.get("id"): s for s in root.findall("svg:symbol", ns)}
        self.assertIn("icon-music", symbols)
        sym = symbols["icon-music"]
        self.assertEqual(sym.get("viewBox"), "0 0 24 24")
        self.assertEqual(sym.get("fill"), "none")
        self.assertEqual(sym.get("stroke"), "currentColor")
        self.assertEqual(sym.get("stroke-width"), "1.8")
        self.assertEqual(sym.get("stroke-linecap"), "round")
        self.assertEqual(sym.get("stroke-linejoin"), "round")
        self.assertTrue(len(sym) >= 1, "icon-music needs at least one path/circle")


class TestMusicAppJs(unittest.TestCase):
    def test_storage_key_and_embed_url(self):
        js = _read(APP_JS)
        self.assertIn('"dft-music"', js)
        self.assertIn(MUSIC_SRC, js)
        self.assertIn("www.youtube-nocookie.com", js)

    def test_iframe_created_only_when_enabled_and_online(self):
        js = _read(APP_JS)
        # Exactly one iframe creation site in the whole core.
        self.assertEqual(js.count('createElement("iframe")'), 1)
        # It lives inside buildMusicBar, behind the online check:
        # the `if (online)` branch opens before the iframe is created.
        start = js.index("function buildMusicBar")
        end = js.index("\n  function ", start + 10)
        body = js[start:end]
        self.assertIn("navigator.onLine", body)
        self.assertLess(body.index("if (online)"),
                        body.index('createElement("iframe")'))
        # The bar itself is only shown from setMusic(true) / restore.
        self.assertIn("function setMusic", js)
        self.assertIn("function showMusicBar", js)
        self.assertIn("if (musicOn) showMusicBar();", js)
        # Default is off: enabling is an explicit user action.
        self.assertIn("var musicOn = false;", js)
        self.assertIn('localStorage.getItem(MUSIC_KEY) === "on"', js)

    def test_offline_note_and_no_innerhtml_in_music_code(self):
        js = _read(APP_JS)
        start = js.index("/* ---------- music")
        end = js.index("/* ---------- data loading", start)
        music_code = js[start:end]
        self.assertIn("music.offline_note", music_code)
        self.assertIn("music.note", music_code)
        self.assertNotIn("innerHTML", music_code)

    def test_service_worker_never_touches_youtube(self):
        sw = _read(ROOT / "web" / "sw.js")
        self.assertNotIn("youtube", sw.lower())
        self.assertNotIn("youtu.be", sw.lower())


class TestMusicI18nFragment(unittest.TestCase):
    def test_fragment_has_en_and_fa_with_identical_keys(self):
        self.assertTrue(FRAGMENT.is_file(), "fixes2/i18n-music.json missing")
        data = json.loads(_read(FRAGMENT))
        self.assertIn("en", data)
        self.assertIn("fa", data)
        en_keys = sorted(data["en"]["music"].keys())
        fa_keys = sorted(data["fa"]["music"].keys())
        self.assertEqual(en_keys, fa_keys)
        for key in ("toggle_label", "player_title", "note", "close",
                    "offline_note", "on", "off"):
            self.assertIn(key, en_keys, key)
            self.assertTrue(data["en"]["music"][key].strip(), key)
            self.assertTrue(data["fa"]["music"][key].strip(), key)


if __name__ == "__main__":
    unittest.main()
