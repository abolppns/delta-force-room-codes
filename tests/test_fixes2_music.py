"""Delta Force Tracker — Fixes 6: background music is a local playlist.

Two tracks supplied by Spider (his own music), hosted locally as
web/assets/audio/theme.mp3 (2:51) and theme-2.mp3 (4:52), played in
order and looped (advance on the audio "ended" event). Asserts the
header toggle is on every page, every page's CSP has no frame-src
left (the old embed allowance is gone), both MP3s exist with the
expected sizes and valid MP3 headers, no autoplay attribute is
requested anywhere, the music icon exists in the sprite, and app.js
builds a native <audio> playlist (no iframe, no third party) with a
best-effort autoplay attempt on load and the toggle as the reliable
start. The service worker runtime-caches both tracks (never
precaches them).

The old-track needles below are built by concatenation so this test
file itself does not contain the forbidden literals.
"""

import json
import re
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
# miniapp.html is a standalone Telegram Mini App page (own shell,
# Telegram SDK), not a site page: excluded from shell tests.
PAGES = sorted(p for p in WEB.glob("*.html") if p.name != "miniapp.html")
APP_JS = ROOT / "web" / "assets" / "js" / "app.js"
SW_JS = ROOT / "web" / "sw.js"
SPRITE = ROOT / "web" / "assets" / "icons" / "icons.svg"
FRAGMENT = ROOT.parent.parent / "fixes2" / "i18n-music.json"
SOURCES = ROOT / "docs" / "SOURCES.md"

TRACK_1 = "assets/audio/theme.mp3"
TRACK_2 = "assets/audio/theme-2.mp3"
TRACK_1_BYTES = 2738605
TRACK_2_BYTES = 4665397

# Old-track needles, concatenated so this file stays literal-free.
OLD_NEEDLES = ["you" + "tube", "youtu" + ".be", "RgfLn1S" + "Zaa0",
               "We are go" + "ing home"]


def _read(path):
    return path.read_text(encoding="utf-8")


def _music_code():
    js = _read(APP_JS)
    start = js.index("/* ---------- music")
    end = js.index("/* ---------- data loading", start)
    return js[start:end]


class TestMusicTogglePresent(unittest.TestCase):
    def test_page_count(self):
        # Big-move adds the Warfare hub + 14 map pages; Phase 4 +squad.
        self.assertEqual(len(PAGES), 46, "expected 46 site pages (+ standalone miniapp.html)")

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

    def test_no_static_iframe_or_audio_in_any_page(self):
        # No third-party request while music is off: the player is
        # created by JS only after the user enables music (or the
        # load-time autoplay attempt succeeds).
        for page in PAGES:
            html = _read(page).lower()
            self.assertNotIn("<iframe", html, page.name)
            self.assertNotIn("<audio", html, page.name)


class TestMusicCSP(unittest.TestCase):
    def test_csp_on_every_page_and_no_frame_src(self):
        for page in PAGES:
            html = _read(page)
            m = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', html)
            self.assertIsNotNone(m, page.name)
            csp = m.group(1)
            self.assertIn("default-src 'self'", csp, page.name)
            self.assertIn("script-src 'self'", csp, page.name)
            self.assertIn("object-src 'none'", csp, page.name)
            self.assertIn("base-uri 'self'", csp, page.name)
            # 4-layer assistant (2026-12-13): exact approved tokens
            # only — pinned WebLLM CDN + wasm compile + blob worker,
            # BYOK/HF connect origins, loopback custom server.
            # Strip them, then the old no-wildcard/no-eval rules
            # must still hold for everything else.
            stripped = csp
            for token in ("https://esm.run",
                          "https://cdn.jsdelivr.net",
                          "'wasm-unsafe-eval'", "blob:",
                          "worker-src 'self' blob:;",
                          "https://openrouter.ai",
                          "https://freemodel.in",
                          "https://api.groq.com",
                          "https://generativelanguage.googleapis.com",
                          "https://huggingface.co",
                          "https://cdn-lfs.huggingface.co",
                          "https://*.hf.co",
                          "https://raw.githubusercontent.com",
                          "http://localhost:*",
                          "http://127.0.0.1:*",
                          "https://delta-assistant-proxy."
                          "abwalfdlmhmwdy40.workers.dev",
                          # Pre-existing approved map-tile origin.
                          "https://cdn.th.gl",
                          # Approved GoatCounter analytics origins
                          # (script + count endpoint, 2026-12-13).
                          "https://gc.zgo.at",
                          "https://*.goatcounter.com"):
                stripped = stripped.replace(token, "")
            self.assertNotIn("*", stripped, page.name)
            self.assertNotIn("unsafe-inline", stripped, page.name)
            self.assertNotIn("unsafe-eval", stripped, page.name)
            self.assertNotIn("https://", stripped, page.name)
            # Fixes 6: the old frame-src allowance is gone —
            # nothing on the site embeds a frame any more.
            self.assertNotIn("frame-src", csp, page.name)
            for needle in OLD_NEEDLES:
                self.assertNotIn(needle, csp, page.name)


class TestMusicHostedTracks(unittest.TestCase):
    def test_both_mp3s_exist_with_expected_sizes(self):
        for rel, size in ((TRACK_1, TRACK_1_BYTES),
                          (TRACK_2, TRACK_2_BYTES)):
            path = WEB / rel
            self.assertTrue(path.is_file(), f"missing {rel}")
            self.assertEqual(path.stat().st_size, size,
                             f"{rel} size changed — re-verify the track")

    def test_both_mp3s_are_valid_mp3(self):
        for rel in (TRACK_1, TRACK_2):
            head = (WEB / rel).read_bytes()[:4]
            is_id3 = head[:3] == b"ID3"
            is_frame = head[0] == 0xFF and (head[1] & 0xE0) == 0xE0
            self.assertTrue(is_id3 or is_frame,
                            f"{rel} is not a valid MP3 (bad header)")

    def test_no_other_audio_files(self):
        audio = sorted(p for p in WEB.rglob("*")
                       if p.is_file()
                       and p.suffix.lower() in {".mp3", ".ogg", ".wav", ".m4a"})
        self.assertEqual([str(p.relative_to(WEB)) for p in audio],
                         sorted([TRACK_1, TRACK_2]))
        for path in (ROOT / "data").rglob("*"):
            if path.is_file():
                self.assertNotIn(".mp3", path.name.lower(), str(path))

    def test_no_autoplay_attribute_anywhere(self):
        # Needles are built by concatenation so this test file itself
        # does not contain the forbidden literal. The load-time
        # play() attempt in app.js is a programmatic call, not an
        # autoplay attribute — it must stay out of the markup.
        bad = ["autoplay" + "=1", "autoplay" + "=true"]
        skip_dirs = {"node_modules", "__pycache__", ".git"}
        for path in ROOT.rglob("*"):
            if not path.is_file():
                continue
            if any(part in skip_dirs for part in path.parts):
                continue
            if path.suffix.lower() in {".png", ".webp", ".woff2", ".ico", ".mp3"}:
                continue
            try:
                text = _read(path)
            except (UnicodeDecodeError, OSError):
                continue
            for needle in bad:
                self.assertNotIn(needle, text, str(path))
                self.assertNotIn(needle, text.lower(), str(path))
        for path in WEB.glob("*.html"):
            self.assertNotRegex(_read(path), r"<audio[^>]*\bautoplay\b", path.name)
        self.assertNotIn('setAttribute("autoplay"', _read(APP_JS))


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
    def test_playlist_tracks_in_order(self):
        js = _read(APP_JS)
        m = re.search(r"MUSIC_TRACKS = \[([^\]]+)\]", js)
        self.assertIsNotNone(m, "MUSIC_TRACKS missing")
        tracks = re.findall(r'"([^"]+)"', m.group(1))
        self.assertEqual(tracks, [TRACK_1, TRACK_2],
                         "playlist must be theme.mp3 then theme-2.mp3")

    def test_audio_element_not_iframe(self):
        js = _read(APP_JS)
        self.assertEqual(js.count('createElement("audio")'), 1,
                         "exactly one <audio> creation site")
        self.assertEqual(js.count('createElement("iframe")'), 0,
                         "no iframe may be created any more")
        code = _music_code()
        self.assertIn('setAttribute("preload", "none")', code)
        # The playlist loops by advancing on "ended", not by the
        # loop attribute (a looped element never fires "ended").
        self.assertNotIn('setAttribute("loop"', code)
        self.assertNotIn(".loop =", code)
        self.assertIn('"ended"', code)
        self.assertIn("function advanceTrack", code)
        self.assertIn("% MUSIC_TRACKS.length", code)
        self.assertIn("MUSIC_VOLUME = 0.7", js)
        self.assertIn("audio.volume = MUSIC_VOLUME", code)

    def test_autoplay_attempt_and_toggle(self):
        js = _read(APP_JS)
        self.assertIn('"dft-music"', js)
        # Default is off: enabling is an explicit user action, and
        # the load-time play() attempt is best-effort with its
        # rejection caught — it cannot force playback.
        self.assertIn("var musicOn = false;", js)
        self.assertIn('localStorage.getItem(MUSIC_KEY) === "on"', js)
        self.assertIn("function setMusic", js)
        self.assertIn("function showMusicBar", js)
        self.assertIn("function hideMusicBar", js)
        self.assertIn("function initMusic", js)
        code = _music_code()
        self.assertIn("audio.play()", code)
        self.assertIn(".catch(function", code)
        self.assertIn("navigator.onLine !== false", code)
        # A pending play() promise is aborted when the playlist
        # advances and changes the source — that rejection is normal,
        # so a generation token must guard the failure handler.
        self.assertIn("musicPlayToken", code)
        self.assertIn("if (token !== musicPlayToken) return;", code)

    def test_offline_note_and_no_innerhtml_in_music_code(self):
        code = _music_code()
        self.assertIn("music.offline_note", code)
        self.assertIn("music.note", code)
        self.assertNotIn("innerHTML", code)

    def test_no_old_track_anywhere_in_web_or_sources(self):
        for path in list(WEB.rglob("*")) + [SOURCES]:
            if not path.is_file():
                continue
            if path.suffix.lower() in {".png", ".webp", ".woff2", ".ico", ".mp3"}:
                continue
            try:
                text = _read(path)
            except (UnicodeDecodeError, OSError):
                continue
            for needle in OLD_NEEDLES:
                self.assertNotIn(needle, text, str(path))


class TestMusicServiceWorker(unittest.TestCase):
    def test_cache_version_stays_dft_v8(self):
        sw = _read(SW_JS)
        self.assertIn('CACHE = "dft-v31"', sw)

    def test_tracks_runtime_cached_never_precached(self):
        sw = _read(SW_JS)
        self.assertIn('"assets/audio/theme.mp3"', sw)
        self.assertIn('"assets/audio/theme-2.mp3"', sw)
        self.assertIn("function isAudioRequest", sw)
        shell = sw[sw.index("var SHELL"):sw.index("];", sw.index("var SHELL"))]
        self.assertNotIn("theme.mp3", shell, "MP3s must not be precached")
        self.assertNotIn("theme-2.mp3", shell, "MP3s must not be precached")
        for needle in OLD_NEEDLES:
            self.assertNotIn(needle, sw, "sw.js must not name the old track")
            self.assertNotIn(needle, sw.lower(), "sw.js must not name the old track")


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
        # No track title is invented: the player title is generic.
        self.assertEqual(data["en"]["music"]["player_title"], "Background music")
        self.assertEqual(data["fa"]["music"]["player_title"], "موزیک پس‌زمینه")


if __name__ == "__main__":
    unittest.main()
