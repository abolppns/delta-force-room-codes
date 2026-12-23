#!/usr/bin/env python3
"""Delta Watch — photo batch (2026-12-11).

Spider approved all three uses of his photos once the set was
complete; it now is. This batch is photos only (not Claude's
Fixes 10/11 scope):

  1. Operator big photos: the 9 operators who had only a headshot
     (Gizmo, Martelo, Morse, N-Two, Raptor, Toxik, Vlinder,
     Tempest, Rover) gain a landscape render, so all 18 operators
     carry headshot + render. Sources: SenseOS art (image use
     permitted by email, as reported by Spider 2026-12-11; weapon
     data refused — the weapons feed stays off), two of Spider's
     own wallpapers (Tempest, Rover) and two cleaner batch photos
     (Raptor, Toxik — the SenseOS Raptor art carries promo text).
  2. Map banners: a banner image with the page title overlaid at
     the top of each of the 6 Operations map hubs (SenseOS map art
     for Zero Dam / Layali Grove / Space City / Brakkesh, Spider's
     Warden and AZ3 wallpapers for Tide Prison / AZ3), modest
     height on phones so the map is not pushed further down.
  3. Boss photos in each hub's boss section (Saeed, Reis,
     Desmoulins + Hudson, Warden, Blue Eagle — all cropped clean
     of text overlays from photos Spider supplied; AZ3/H1000 has
     no confirmed photo and stays without one).
  4. og-image: a 1200x630 link-preview image (Warden wallpaper
     background, darkened, site title + Persian tagline) wired as
     og:image / twitter:image on every page, twitter:card upgraded
     to summary_large_image.

Every image is local (no hotlinking), WebP (og-image PNG), at most
800px wide and 120 KB. Alt text is i18n (data-i18n-alt, new handler
in app.js) in both languages. SW cache stays dft-v8: the 9 new
operator renders join the precache (parity with the existing 27);
banners, boss photos and the og-image are runtime-cached only.

Run from the staging root:

  python3 -m unittest tests.test_photos -v

Static checks only (no browser — the coordinator runs the smoke
test centrally).
"""

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
DATA = ROOT / "data"

OG_URL = ("https://abolppns.github.io/delta-force-room-codes/"
          "assets/img/og-image.png")

HUBS = {
    "ops-zero-dam.html": "zero-dam",
    "ops-layali-grove.html": "layali-grove",
    "ops-space-city.html": "space-city",
    "ops-tide-prison.html": "tide-prison",
    "ops-brakkesh.html": "brakkesh",
    "ops-az3.html": "az3",
}

# hub page -> boss photo slugs expected in its boss section
BOSS_PHOTOS = {
    "ops-zero-dam.html": ["saeed"],
    "ops-layali-grove.html": ["reis"],
    "ops-space-city.html": ["desmoulins", "hudson"],
    "ops-tide-prison.html": ["warden"],
    "ops-brakkesh.html": ["blue-eagle"],
    "ops-az3.html": [],  # H1000: no confirmed photo, never mislabel
}

NEW_RENDER_SLUGS = ["gizmo", "martelo", "morse", "n-two", "raptor",
                    "toxik", "vlinder", "tempest", "rover"]

ALT_KEYS = (
    [f"hub.banner_alt_{s.replace('-', '_')}" for s in HUBS.values()]
    + [f"hub.boss_photo_alt_{s.replace('-', '_')}"
       for slugs in BOSS_PHOTOS.values() for s in slugs]
)


def webp_size(raw):
    """(width, height) of a WebP file from its header, stdlib only."""
    assert raw[:4] == b"RIFF" and raw[8:12] == b"WEBP", "not WebP"
    kind = raw[12:16]
    if kind == b"VP8 ":
        w = int.from_bytes(raw[26:28], "little") & 0x3FFF
        h = int.from_bytes(raw[28:30], "little") & 0x3FFF
        return w, h
    if kind == b"VP8L":
        bits = int.from_bytes(raw[21:25], "little")
        return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if kind == b"VP8X":
        w = int.from_bytes(raw[24:27], "little") + 1
        h = int.from_bytes(raw[27:30], "little") + 1
        return w, h
    raise AssertionError(f"unknown WebP chunk {kind!r}")


def flat(d, prefix=""):
    for k, v in d.items():
        if isinstance(v, dict):
            yield from flat(v, prefix + k + ".")
        else:
            yield prefix + k, v


class TestOperatorRenders(unittest.TestCase):
    def setUp(self):
        self.data = json.loads(
            (DATA / "operators.json").read_text(encoding="utf-8"))

    def test_all_18_operators_have_headshot_and_render(self):
        ops = self.data["operators"]
        self.assertEqual(len(ops), 18)
        for op in ops:
            slug = op["slug"]
            self.assertEqual(len(op["images"]), 2, slug)
            self.assertEqual(op["images"][0],
                             f"assets/img/operators/{slug}-head.webp",
                             slug)
            self.assertEqual(op["images"][1],
                             f"assets/img/operators/{slug}.webp", slug)

    def test_new_renders_exist_landscape_within_budget(self):
        for slug in NEW_RENDER_SLUGS:
            path = WEB / "assets" / "img" / "operators" / f"{slug}.webp"
            self.assertTrue(path.is_file(), f"missing render {path}")
            raw = path.read_bytes()
            w, h = webp_size(raw)
            self.assertGreater(w, h, f"{slug} not landscape {w}x{h}")
            self.assertLessEqual(w, 800, slug)
            self.assertLessEqual(len(raw), 120 * 1024, slug)
            self.assertGreater(len(raw), 3000, slug)

    def test_data_note_records_photo_batch(self):
        note = self.data["data_note"]
        self.assertIn("36 photos", note)
        self.assertIn("SenseOS", note)


class TestMapBanners(unittest.TestCase):
    def test_each_hub_has_local_eager_banner_with_alt_key(self):
        for page, slug in HUBS.items():
            html = (WEB / page).read_text(encoding="utf-8")
            m = re.search(
                r'<figure class="map-banner">\s*<img src="([^"]+)"'
                r'[^>]*>', html)
            self.assertIsNotNone(m, f"{page}: no map-banner figure")
            tag = m.group(0)
            self.assertEqual(
                m.group(1), f"assets/img/maps/{slug}-banner.webp", page)
            self.assertIn('loading="eager"', tag, page)
            self.assertIn('fetchpriority="high"', tag, page)
            self.assertIn('alt="', tag, page)
            key = f"hub.banner_alt_{slug.replace('-', '_')}"
            self.assertIn(f'data-i18n-alt="{key}"', tag, page)
            path = WEB / m.group(1)
            self.assertTrue(path.is_file(), f"{page}: {path} missing")
            raw = path.read_bytes()
            w, h = webp_size(raw)
            self.assertGreater(w, h, page)
            self.assertLessEqual(len(raw), 120 * 1024, page)

    def test_banner_keeps_h1_title_overlay(self):
        for page in HUBS:
            html = (WEB / page).read_text(encoding="utf-8")
            banner = html.index('class="map-banner"')
            h1 = html.index("<h1", banner)
            # h1 lives inside/over the banner figure, before </figure>
            self.assertLess(h1, html.index("</figure>", banner), page)


class TestBossPhotos(unittest.TestCase):
    def test_boss_photos_present_local_lazy_alt(self):
        for page, slugs in BOSS_PHOTOS.items():
            html = (WEB / page).read_text(encoding="utf-8")
            found = re.findall(
                r'<figure class="boss-photo">\s*<img src="([^"]+)"[^>]*>',
                html)
            expected = [f"assets/img/bosses/{s}.webp" for s in slugs]
            self.assertEqual(found, expected, page)
            for slug in slugs:
                key = f"hub.boss_photo_alt_{slug.replace('-', '_')}"
                self.assertIn(f'data-i18n-alt="{key}"', html, page)
                path = WEB / "assets" / "img" / "bosses" / f"{slug}.webp"
                self.assertTrue(path.is_file(), f"{path} missing")
                raw = path.read_bytes()
                w, h = webp_size(raw)
                self.assertGreater(w, h, slug)
                self.assertLessEqual(w, 800, slug)
                self.assertLessEqual(len(raw), 120 * 1024, slug)
            for tag in re.findall(r'<figure class="boss-photo">.*?</figure>',
                                  html, re.S):
                self.assertIn('loading="lazy"', tag, page)
                self.assertIn('alt="', tag, page)


class TestOgImage(unittest.TestCase):
    def test_og_image_file_is_1200x630_png(self):
        path = WEB / "assets" / "img" / "og-image.png"
        self.assertTrue(path.is_file(), "og-image.png missing")
        raw = path.read_bytes()
        self.assertEqual(raw[:8], b"\x89PNG\r\n\x1a\n")
        w = int.from_bytes(raw[16:20], "big")
        h = int.from_bytes(raw[20:24], "big")
        self.assertEqual((w, h), (1200, 630))

    def test_every_page_wires_og_image(self):
        pages = sorted(p for p in WEB.glob("*.html") if p.name != "miniapp.html")
        self.assertEqual(len(pages), 46)  # +assistant +warfare hub/14 maps +rotation +missions +tools +squad, miniapp standalone
        for page in pages:
            html = page.read_text(encoding="utf-8")
            self.assertIn(
                f'<meta property="og:image" content="{OG_URL}">',
                html, page.name)
            self.assertIn(
                f'<meta name="twitter:image" content="{OG_URL}">',
                html, page.name)
            self.assertIn(
                '<meta name="twitter:card" '
                'content="summary_large_image">', html, page.name)


class TestNoHotlinkAndI18n(unittest.TestCase):
    def test_no_external_img_src_anywhere(self):
        for page in sorted(WEB.glob("*.html")):
            html = page.read_text(encoding="utf-8")
            for src in re.findall(r'<img[^>]+src="([^"]+)"', html):
                self.assertFalse(
                    src.startswith(("http://", "https://", "//")),
                    f"{page.name}: hotlinked img {src}")

    def test_alt_keys_in_both_languages_persian_first(self):
        en = dict(flat(json.loads(
            (WEB / "i18n" / "en.json").read_text(encoding="utf-8"))))
        fa = dict(flat(json.loads(
            (WEB / "i18n" / "fa.json").read_text(encoding="utf-8"))))
        self.assertEqual(set(en), set(fa), "i18n key parity")
        # v48: parity instead of a hard-coded count (the count drifted
        # 1269 -> 1327 -> 1330 as features landed).
        self.assertEqual(len(en), len(fa), "fa/en key counts differ")
        self.assertGreater(len(en), 1269, f"en key count {len(en)}")
        for key in ALT_KEYS:
            self.assertIn(key, en)
            self.assertIn(key, fa)
            self.assertTrue(en[key].strip(), key)
            # Persian strings start with a Persian word (RTL rule).
            self.assertRegex(fa[key], r"^[؀-ۿ]", key)

    def test_app_js_translates_alt_attributes(self):
        js = (WEB / "assets" / "js" / "app.js").read_text(
            encoding="utf-8")
        self.assertIn("[data-i18n-alt]", js)
        self.assertIn('setAttribute("alt"', js)

    def test_css_banner_and_boss_photo_rules(self):
        css = (WEB / "assets" / "css" / "app.css").read_text(
            encoding="utf-8")
        self.assertIn(".map-banner", css)
        self.assertIn(".boss-photo", css)
        # Modest banner height so the map is not pushed down.
        m = re.search(r"\.map-banner img \{([^}]*)\}", css)
        self.assertIsNotNone(m)
        self.assertIn("object-fit: cover", m.group(1))
        self.assertRegex(m.group(1), r"height: clamp\(")


class TestServiceWorkerAndDocs(unittest.TestCase):
    def test_sw_precaches_new_renders_only_cache_stays_v8(self):
        sw = (WEB / "sw.js").read_text(encoding="utf-8")
        self.assertIn('CACHE = "dft-v49"', sw)
        for slug in NEW_RENDER_SLUGS:
            self.assertIn(f'"./assets/img/operators/{slug}.webp"', sw,
                          slug)
        # Boss photos / og-image: runtime cache only, never
        # precache entries. Map banners joined the precache with
        # the mockup-13 home hero slider (cache dft-v10), which
        # needs all six offline.
        for slug in ("zero-dam", "layali-grove", "space-city",
                     "tide-prison", "brakkesh", "az3"):
            self.assertIn(f'"./assets/img/maps/{slug}-banner.webp"', sw)
        self.assertNotIn('"./assets/img/bosses/', sw)
        self.assertNotIn('"./assets/img/og-image.png"', sw)

    def test_sources_records_senseos_image_permission_and_credits(self):
        src = (ROOT / "docs" / "SOURCES.md").read_text(encoding="utf-8")
        self.assertIn("SenseOS", src)
        self.assertRegex(src, r"(?i)image use permitted|permitted.*image")
        self.assertIn("2026-12-11", src)
        # Weapon data refusal stays explicit.
        self.assertRegex(src, r"(?i)weapon data.*(refus|no\b|stays off)")
        mirror = (ROOT.parent.parent / "github-repo" / "docs"
                  / "SOURCES.md")
        self.assertTrue(mirror.is_file(), "SOURCES mirror missing")
        self.assertEqual(mirror.read_bytes(),
                         (ROOT / "docs" / "SOURCES.md").read_bytes(),
                         "SOURCES.md mirror not byte-identical")


if __name__ == "__main__":
    unittest.main()
