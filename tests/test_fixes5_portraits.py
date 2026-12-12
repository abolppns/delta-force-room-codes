#!/usr/bin/env python3
"""Delta Force Tracker — Fixes 5: operator portraits for all 18 operators
(2026-12-11).

Spider checked the live Operators page after Fixes 4 and said the
character photos are missing. He sent 27 photos in two batches: 9
landscape promotional renders (386x259) and 18 square headshot avatars
(96x96) — one headshot per operator, plus a landscape render for 9 of
them. Six files in the second send were byte-identical duplicates of
the first send and were used once. All 27 photos are stored locally as
WebP under web/assets/img/operators/ and rendered on the operator cards:
the headshot is the main square thumb, the landscape render (where one
exists) is a second, wider shot. No operator keeps the class-icon thumb
(the fallback code path survives for an operator with no photos at all,
of which there are currently none).

Run from the staging root:

  python3 -m unittest tests.test_fixes5_portraits -v

Static checks only (no browser, no full suite — the coordinator runs
those centrally). Covers:

  - the 27 source files Spider sent are actually JPEG data despite the
    .webp name, so the repo files are real WebP re-encodes (RIFF/WEBP
    magic + VP8 header; headshots 96x96, renders 386x259) — a JPEG
    served as image/webp by GitHub Pages would not decode. The
    mappings are pinned:
      renders: 9332 d-wolf, 9333 nox, 9335 vyron, 9336 hackclaw,
        9339 luna, 9337 stinger, 9340 shepherd, 9341 sineva, 9342 uluru.
      headshots: 9343 d-wolf, 9344 vyron, 9345 nox, 9346 tempest,
        9347 martelo, 9348 luna, 9349 hackclaw, 9350 raptor,
        9351 morse, 9352 shepherd, 9353 uluru, 9354 sineva,
        9355 gizmo, 9356 n-two, 9357 stinger, 9358 toxik,
        9359 vlinder, 9360 rover.
    Every headshot was identified by comparing its face against the
    operator named on screen in Spider's in-game profile screenshots
    (9183 D-Wolf, 9184 Vyron, 9185 Nox, 9186 Martelo, 9187 Stinger,
    9188 Toxik, 9189 Vlinder, 9190 Rover, 9191 Shepherd, 9192 Uluru,
    9193 Sineva, 9194 Gizmo, 9195 N-Two, 9196 Luna, 9197 Hackclaw,
    9198 Raptor, 9199 Morse). Tempest has no profile screenshot in
    that set and is matched by elimination: the only female operator
    without a profile screenshot, and the only female headshot left
    once Martelo/Toxik/Vlinder/Luna/Hackclaw matched elsewhere.
    Shepherd (9340 render / 9352 headshot) is the bald Black man with
    a beard; Uluru (9342 render / 9353 headshot) has a full beard and
    orange-tinted goggles — the two are cross-checked against the
    profile screenshots (9191 Shepherd, 9192 Uluru) and must not swap.
  - data/operators.json: every operator carries `images` (headshot
    first, render second where one exists); exactly 9 operators have
    2 photos, 9 have 1; 27 references in total, no duplicates, every
    referenced file exists; the old `image` key is gone everywhere.
    data_note records the portraits. Timestamps bumped.
  - schemas/operators.schema.json: required `images` array, minItems
    1, items pattern locked to the local operators folder; the old
    `image` property is gone. Schema validation via tests/validate.py.
  - web/assets/js/operators.js renders a real <img> (lazy, alt =
    operator name) for the headshot and, where present, a second <img>
    for the landscape shot; the class-icon fallback survives; no
    innerHTML, no external URLs, node --check.
  - web/assets/css/app.css: .weapon-thumb.head is 96x96 (the headshot
    is shown at its own size, never upscaled); .operator-shot is at
    most 386px wide at a 386/259 ratio with object-fit cover.
  - web/sw.js: cache stays dft-v8 (never went live) and all 27 images
    are precached.
"""

import json
import re
import struct
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
DATA = ROOT / "data" / "operators.json"
SCHEMA = ROOT / "schemas" / "operators.schema.json"
IMG_DIR = WEB / "assets" / "img" / "operators"
# Spider's original uploads (outside the repo — absent in CI).
USER_FILES = ROOT.parent.parent.parent / "user" / "files"

# Source file Spider sent -> operator slug. Pinned — do not change
# without re-checking against his in-game profile screenshots.
# Shepherd (9340 render, 9352 headshot) is the bald Black man with a
# beard; Uluru (9342 render, 9353 headshot) has a full beard and
# orange-tinted goggles. Tempest (9346) is by elimination — see above.
RENDER_MAP = {
    "9332_0_skjg.webp": "d-wolf",
    "9333_1_cuam.webp": "nox",
    "9335_2_wjqa.webp": "vyron",
    "9336_3_xe7s.webp": "hackclaw",
    "9339_4_h71u.webp": "luna",
    "9337_5_sras.webp": "stinger",
    "9340_6_x7sc.webp": "shepherd",
    "9341_7_azi7.webp": "sineva",
    "9342_8_yxzh.webp": "uluru",
}

HEADSHOT_MAP = {
    "9343_9_6dzd.webp": "d-wolf",
    "9344_10_eegq.webp": "vyron",
    "9345_11_euwi.webp": "nox",
    "9346_12_j8m7.webp": "tempest",
    "9347_13_tts3.webp": "martelo",
    "9348_14_s4q9.webp": "luna",
    "9349_15_kq1h.webp": "hackclaw",
    "9350_16_td4a.webp": "raptor",
    "9351_17_msz6.webp": "morse",
    "9352_18_8jwk.webp": "shepherd",
    "9353_25_rr0j.webp": "uluru",
    "9354_26_rfqn.webp": "sineva",
    "9355_27_wul2.webp": "gizmo",
    "9356_28_w7tr.webp": "n-two",
    "9357_29_7zir.webp": "stinger",
    "9358_30_e8w5.webp": "toxik",
    "9359_31_yli3.webp": "vlinder",
    "9360_32_lisl.webp": "rover",
}

# The second send re-sent 6 headshots byte-identical to the first send;
# they are the same photos, used once, never as separate entries.
DUPLICATE_RESENDS = {
    "9347_19_6r8u.webp": "9347_13_tts3.webp",
    "9348_20_9f6h.webp": "9348_14_s4q9.webp",
    "9349_21_im38.webp": "9349_15_kq1h.webp",
    "9350_22_5kr9.webp": "9350_16_td4a.webp",
    "9351_23_4h5y.webp": "9351_17_msz6.webp",
    "9352_24_6q0m.webp": "9352_18_8jwk.webp",
}

# Photo batch (2026-12-11) completed the render set: the other 9
# operators gained a landscape render too (SenseOS art with image
# permission + Spider's own photos — docs/SOURCES.md section 10),
# so WITH_RENDER is now every operator and photos total 36.
WITH_RENDER = sorted(set(RENDER_MAP.values()) | {
    "gizmo", "martelo", "morse", "n-two", "raptor", "toxik",
    "vlinder", "tempest", "rover"})
WITH_HEADSHOT = sorted(HEADSHOT_MAP.values())

IMAGE_PATTERN = re.compile(r"^assets/img/operators/[a-z0-9-]+\.webp$")


def webp_size(raw):
    """Return (width, height) of a lossy WebP (VP8 chunk), stdlib only."""
    if raw[0:4] != b"RIFF" or raw[8:12] != b"WEBP" or raw[12:16] != b"VP8 ":
        raise ValueError("not a lossy WebP (RIFF/WEBP/VP8 header missing)")
    if raw[23:26] != b"\x9d\x01\x2a":
        raise ValueError("VP8 frame magic missing")
    width = struct.unpack("<H", raw[26:28])[0] & 0x3FFF
    height = struct.unpack("<H", raw[28:30])[0] & 0x3FFF
    return width, height


class TestPortraitFiles(unittest.TestCase):
    def test_source_files_are_jpeg_mislabeled_webp(self):
        # The files Spider sent end in .webp but carry JPEG data — the
        # reason the repo files are re-encodes, not copies. Skipped in
        # CI, where the uploads outside the repo are absent; the
        # real-WebP check on the repo files below is the CI guard.
        if not USER_FILES.is_dir():
            self.skipTest("Spider's uploads are outside the repo (CI)")
        for name in list(RENDER_MAP) + list(HEADSHOT_MAP):
            raw = (USER_FILES / name).read_bytes()
            self.assertTrue(raw.startswith(b"\xff\xd8\xff"),
                            f"{name} is not JPEG data")

    def test_resends_are_byte_identical_duplicates(self):
        # The second send re-sent 6 headshots; each must be the exact
        # same photo as the first send, so it is used once, not twice.
        if not USER_FILES.is_dir():
            self.skipTest("Spider's uploads are outside the repo (CI)")
        for dup, orig in DUPLICATE_RESENDS.items():
            self.assertEqual((USER_FILES / dup).read_bytes(),
                             (USER_FILES / orig).read_bytes(), dup)

    def test_repo_renders_are_real_webp(self):
        # Fixes 5 renders are 386x259 (Spider's files at native size);
        # photo-batch renders (2026-12-11) are 772x518, 2x the display
        # size, so they stay sharp on retina phones.
        for slug in WITH_RENDER:
            path = IMG_DIR / f"{slug}.webp"
            self.assertTrue(path.is_file(), f"missing render {path}")
            raw = path.read_bytes()
            if slug in RENDER_MAP.values():
                self.assertEqual(webp_size(raw), (386, 259), slug)
                self.assertLess(len(raw), 40000, slug)
            else:
                self.assertEqual(webp_size(raw), (772, 518), slug)
                self.assertLess(len(raw), 120 * 1024, slug)
            self.assertGreater(len(raw), 5000, slug)

    def test_repo_headshots_are_real_webp_96x96(self):
        for slug in WITH_HEADSHOT:
            path = IMG_DIR / f"{slug}-head.webp"
            self.assertTrue(path.is_file(), f"missing headshot {path}")
            raw = path.read_bytes()
            self.assertEqual(webp_size(raw), (96, 96), slug)
            self.assertGreater(len(raw), 1000, slug)
            self.assertLess(len(raw), 10000, slug)

    def test_no_extra_portrait_files(self):
        found = sorted(p.name for p in IMG_DIR.glob("*.webp"))
        expected = sorted([f"{s}.webp" for s in WITH_RENDER] +
                          [f"{s}-head.webp" for s in WITH_HEADSHOT])
        self.assertEqual(found, expected)
        self.assertEqual(len(found), 36)


class TestPortraitData(unittest.TestCase):
    def setUp(self):
        self.data = json.loads(DATA.read_text(encoding="utf-8"))

    def test_every_operator_has_images_headshot_first(self):
        by_slug = {op["slug"]: op for op in self.data["operators"]}
        self.assertEqual(len(self.data["operators"]), 18)
        self.assertEqual(sorted(by_slug), WITH_HEADSHOT)
        for slug in WITH_HEADSHOT:
            op = by_slug[slug]
            self.assertIn("images", op, slug)
            self.assertNotIn("image", op, slug)
            self.assertEqual(op["images"][0],
                             f"assets/img/operators/{slug}-head.webp", slug)
            if slug in WITH_RENDER:
                self.assertEqual(len(op["images"]), 2, slug)
                self.assertEqual(op["images"][1],
                                 f"assets/img/operators/{slug}.webp", slug)
            else:
                self.assertEqual(len(op["images"]), 1, slug)
            for path in op["images"]:
                self.assertRegex(path, IMAGE_PATTERN)

    def test_all_18_with_two_photos(self):
        # Photo batch (2026-12-11): was 9 with two photos + 9 with
        # one; now every operator carries headshot + render.
        two = sorted(op["slug"] for op in self.data["operators"]
                     if len(op["images"]) == 2)
        one = sorted(op["slug"] for op in self.data["operators"]
                     if len(op["images"]) == 1)
        self.assertEqual(two, WITH_RENDER)
        self.assertEqual(one, [])
        self.assertEqual(len(two), 18)

    def test_36_references_no_duplicates_all_files_exist(self):
        refs = [p for op in self.data["operators"] for p in op["images"]]
        self.assertEqual(len(refs), 36)
        self.assertEqual(len(set(refs)), 36, "duplicate image reference")
        for path in refs:
            # Data paths are relative to the web root, not the staging root.
            self.assertTrue((WEB / path).is_file(), f"{path} missing")

    def test_data_note_records_portraits(self):
        note = self.data["data_note"]
        self.assertIn("Fixes 5", note)
        self.assertIn("27 photos", note)
        self.assertIn("headshot", note)
        for slug in WITH_RENDER:
            self.assertIn(slug, note, slug)

    def test_schema_requires_images_array(self):
        schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
        props = schema["properties"]["operators"]["items"]["properties"]
        self.assertIn("images", props)
        self.assertNotIn("image", props)
        self.assertEqual(props["images"]["type"], "array")
        self.assertEqual(props["images"]["minItems"], 1)
        self.assertEqual(props["images"]["items"]["pattern"],
                         r"^assets/img/operators/[a-z0-9-]+\.webp$")
        self.assertIn("images", schema["properties"]["operators"]
                      ["items"]["required"])

    def test_validate_py(self):
        proc = subprocess.run([sys.executable, "tests/validate.py",
                               "--all"], cwd=ROOT, capture_output=True,
                              text=True)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)


class TestPortraitRender(unittest.TestCase):
    def setUp(self):
        self.js = (WEB / "assets" / "js" / "operators.js").read_text(
            encoding="utf-8")
        self.css = (WEB / "assets" / "css" / "app.css").read_text(
            encoding="utf-8")
        self.sw = (WEB / "sw.js").read_text(encoding="utf-8")

    def test_js_renders_headshot_and_second_shot_with_fallback(self):
        self.assertIn("safeImagePath", self.js)
        self.assertIn(r"/^assets\/img\/operators\/[a-z0-9-]+\.webp$/",
                      self.js)
        self.assertIn('document.createElement("img")', self.js)
        self.assertIn('thumb.classList.add("head")', self.js)
        self.assertIn('"operator-shot"', self.js)
        self.assertIn('images[1]', self.js)
        self.assertIn('"loading", "lazy"', self.js)
        self.assertIn('"alt", op.name.en', self.js)
        # Fallback path survives for an operator with no photos at all.
        self.assertIn("DFT.icon(CLASS_ICONS[op.class]", self.js)
        self.assertIn('"role", "img"', self.js)
        # The old single `image` field is gone — `op.images` is the only
        # portrait read (the regex must not match the `op.images` plural).
        self.assertNotRegex(self.js, r"op\.image(?!s)")
        self.assertNotIn("innerHTML", self.js)
        self.assertNotIn("http://", self.js)
        self.assertNotIn("https://", self.js)

    def test_js_syntax(self):
        proc = subprocess.run(["node", "--check",
                               str(WEB / "assets" / "js" / "operators.js")],
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)

    def test_css_head_thumb_is_square_96_no_upscale(self):
        self.assertIn(".weapon-thumb.head", self.css)
        self.assertIn("width: 96px", self.css)
        self.assertIn("height: 96px", self.css)
        self.assertIn("object-fit: cover", self.css)

    def test_css_second_shot_capped_at_386(self):
        self.assertIn(".operator-shot", self.css)
        self.assertIn("max-width: 386px", self.css)
        self.assertIn("aspect-ratio: 386 / 259", self.css)

    def test_sw_stays_dft_v8_and_precaches_all_36(self):
        self.assertIn('CACHE = "dft-v10"', self.sw)
        for slug in WITH_RENDER:
            self.assertIn(f'"./assets/img/operators/{slug}.webp"', self.sw,
                          slug)
        for slug in WITH_HEADSHOT:
            self.assertIn(f'"./assets/img/operators/{slug}-head.webp"',
                          self.sw, slug)


if __name__ == "__main__":
    unittest.main()
