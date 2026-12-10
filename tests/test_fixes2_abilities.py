#!/usr/bin/env python3
"""Delta Force Tracker — fixes2 item 1: operator abilities (schema v2),
updated by Fixes 4 (2026-12-10): every ability description is now the
verbatim in-game DEMO text from Spider's screenshots (90 screenshots,
all 18 operators), replacing the Fandom paraphrase.

Run from the staging root:

  python3 -m unittest tests.test_fixes2_abilities -v

Static checks only (no browser, no full suite — the coordinator runs
those centrally). Covers:

  - data/operators.json: still 18 operators, schema_version 2, every
    operator carries exactly 4 abilities (72 total), every ability
    has name {en, fa} + kind, cooldown/duration/charges are null or
    numbers — never invented. The exact null counts are pinned:
    71/72 cooldowns null, 71/72 durations null, 72/72 charges null.
    The only 2 published numbers are pinned: Stinger Smokescreen
    cooldown 45s and Nox Silent Assault base duration 25s.
  - per-operator ability counts pinned (4 each — no operator is empty
    any more; the 7 that Fandom had nothing for are covered from the
    in-game screens, Tempest gained her 4th, Raptor gained 3).
  - D-Wolf cross-check against Spider's in-game screenshots: exactly
    the 4 screenshot abilities, kinds tactical/gadget/gadget/trait.
  - verbatim in-game text spot-checks (exact EN strings) + FA
    translations present, Press/Hold lines included where the DEMO
    screens show them, and the odd kind labels pinned (Gizmo Firewall
    and Morse Sonic Sense are passive; Raptor Wing Cam is tactical;
    Tempest Combat Roll is a gadget).
  - schema validation via tests/validate.py
  - fixes2/i18n-abilities.json: en/fa key sets identical, all values
    non-empty strings, every key under operators.
  - web/assets/js/operators.js renders the abilities section
    (no innerHTML, node --check, new key literals present).
"""

import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
FRAGMENT = ROOT.parent.parent / "fixes2" / "i18n-abilities.json"

# Per-operator ability counts, pinned. Fixes 4 (2026-12-10): every operator
# has exactly 4 — the 7 Fandom had nothing for (Martelo, Rover, Toxik,
# Vlinder, Gizmo, N-Two, Morse) are covered from Spider's in-game DEMO
# screenshots, Tempest gained her 4th (Auxiliary Surge Spine), Raptor
# gained 3 (Wing Cam, EMP Grenade, Trace Tracker). No operator is empty.
ABILITY_COUNTS = {
    "d-wolf": 4, "martelo": 4, "nox": 4, "tempest": 4, "vyron": 4,
    "rover": 4, "stinger": 4, "toxik": 4, "vlinder": 4, "gizmo": 4,
    "n-two": 4, "shepherd": 4, "sineva": 4, "uluru": 4, "hackclaw": 4,
    "luna": 4, "morse": 4, "raptor": 4,
}

# Kind split pinned: 18 tactical, 36 gadget, 13 trait, 5 passive, 0 ultimate.
# Slot rule: slot 1 tactical, slots 2-3 gadget, slot 4 trait, except a
# slot-4 always-on persistent effect is passive (Nox Deep Trauma, Uluru
# Battle Hardened, Hackclaw Silent Step, Gizmo Firewall, Morse Sonic Sense).
KIND_COUNTS = {"tactical": 18, "gadget": 36, "trait": 13, "passive": 5,
               "ultimate": 0}

# D-Wolf, from Spider's in-game screenshots (shared 2026-12-10):
# name -> kind. Cross-checked against Fandom — all four names match.
DWOLF_SCREENSHOT = {
    "Motorized Exoskeleton": "tactical",
    "Triple Blaster": "gadget",
    "Tactical Smoke Grenade": "gadget",
    "Tactical Slide": "trait",
}

# The only numbers published anywhere in the checked sources.
PUBLISHED_NUMBERS = {
    ("stinger", "Smokescreen", "cooldown_s"): 45,
    ("nox", "Silent Assault", "duration_s"): 25,
}


def _load_feed():
    return json.loads((ROOT / "data" / "operators.json").read_text())


class TestAbilitiesFeed(unittest.TestCase):
    def test_feed_shape(self):
        feed = _load_feed()
        self.assertEqual(feed["schema_version"], 2)
        self.assertEqual(feed["status"], "verified")
        self.assertEqual(len(feed["operators"]), 18)
        counts = {}
        for op in feed["operators"]:
            self.assertIn("abilities", op, op["slug"])
            self.assertIsInstance(op["abilities"], list, op["slug"])
            counts[op["slug"]] = len(op["abilities"])
        self.assertEqual(counts, ABILITY_COUNTS)
        total = sum(counts.values())
        self.assertEqual(total, 72)

    def test_every_ability_shape(self):
        feed = _load_feed()
        kinds = {}
        null_cd = null_du = null_ch = 0
        seen_numbers = {}
        for op in feed["operators"]:
            for ab in op["abilities"]:
                # Name is an English proper noun, identical in both languages.
                self.assertTrue(ab["name"]["en"], op["slug"])
                self.assertEqual(ab["name"]["en"], ab["name"]["fa"],
                                 f"{op['slug']}: name differs by language")
                self.assertIn(ab["kind"],
                              ("tactical", "gadget", "ultimate", "trait",
                               "passive"))
                kinds[ab["kind"]] = kinds.get(ab["kind"], 0) + 1
                # Description is published for every ability in v2.
                self.assertTrue(ab["description"]["en"], op["slug"])
                self.assertTrue(ab["description"]["fa"], op["slug"])
                for field in ("cooldown_s", "duration_s"):
                    value = ab[field]
                    self.assertTrue(
                        value is None or
                        (isinstance(value, (int, float)) and
                         not isinstance(value, bool) and value >= 0),
                        f"{op['slug']}/{ab['name']['en']}: bad {field} {value!r}")
                    if value is None:
                        if field == "cooldown_s":
                            null_cd += 1
                        else:
                            null_du += 1
                    else:
                        seen_numbers[(op["slug"], ab["name"]["en"],
                                      field)] = value
                charges = ab["charges"]
                self.assertTrue(
                    charges is None or
                    (isinstance(charges, int) and
                     not isinstance(charges, bool) and charges >= 1),
                    f"{op['slug']}/{ab['name']['en']}: bad charges {charges!r}")
                if charges is None:
                    null_ch += 1
        self.assertEqual(
            kinds, {k: v for k, v in KIND_COUNTS.items() if v})
        self.assertNotIn("ultimate", kinds)  # in the enum, unused in v2 data
        # Never invented: exactly the two published numbers, everything else null.
        self.assertEqual(seen_numbers, PUBLISHED_NUMBERS)
        self.assertEqual(null_cd, 71)
        self.assertEqual(null_du, 71)
        self.assertEqual(null_ch, 72)

    def test_dwolf_screenshot_cross_check(self):
        feed = _load_feed()
        dwolf = next(o for o in feed["operators"] if o["slug"] == "d-wolf")
        got = {ab["name"]["en"]: ab["kind"] for ab in dwolf["abilities"]}
        self.assertEqual(got, DWOLF_SCREENSHOT)

    def test_no_operator_is_empty(self):
        # Fixes 4: the 7 operators Fandom had nothing for are covered from
        # Spider's in-game screenshots now — no abilities array is empty.
        feed = _load_feed()
        empty = {o["slug"] for o in feed["operators"] if not o["abilities"]}
        self.assertEqual(empty, set())

    def test_verbatim_ingame_text(self):
        # Fixes 4: spot-check that descriptions are the exact in-game DEMO
        # text (not the old Fandom paraphrase) and that FA translations
        # exist and differ from EN. Full text lives in data/operators.json;
        # these pins catch a regression back to the Fandom wording.
        feed = _load_feed()
        by_slug = {o["slug"]: {a["name"]["en"]: a for a in o["abilities"]}
                   for o in feed["operators"]}
        verbatim = {
            ("vyron", "Magnetic Bomb"):
                "Throws a high-explosive bomb that sticks to hard surfaces "
                "and detonates after a countdown.",
            ("martelo", "Ariete"):
                "Deploys her Ariete, providing frontal ballistic protection, "
                "and charges forward, reducing damage taken from the front.",
            ("tempest", "Auxiliary Surge Spine"):
                "When a bullet or explosive threat is nearby, Tempest's "
                "auxiliary spine releases electric currents, greatly "
                "enhancing her core muscles and increasing her sprint speed. "
                "Also increases swimming speed under normal conditions.",
            ("raptor", "Trace Tracker"):
                "Can detect the recent footprints left behind by enemies. "
                "Aim at enemy footprints or opened containers to scan and "
                "reveal intel of the enemy operator, including their "
                "identity, gear, and location.",
            ("morse", "Sonic Sense"):
                "Enhance your hearing perception range, and when enemies fire "
                "nearby, they will be roughly marked on the map.",
            ("gizmo", "Firewall"):
                "Improves firearm handling when near his own deployables.",
            ("nox", "Silent Assault"):
                "Activates his jammers to disrupt nearby enemies. This "
                "significantly reduces his sound range and enhances mobility.",
            ("luna", "Detection Arrow"):
                "Fires a Detection Arrow that exposes enemies below and "
                "leaves micro-sensors along its trajectory to detect moving "
                "targets.",
        }
        for (slug, name), text in verbatim.items():
            ab = by_slug[slug][name]
            self.assertTrue(ab["description"]["en"].startswith(text),
                            f"{slug}/{name}: not the verbatim in-game text")
            self.assertTrue(ab["description"]["fa"].strip(),
                            f"{slug}/{name}: missing FA translation")
            self.assertNotEqual(ab["description"]["fa"],
                                ab["description"]["en"],
                                f"{slug}/{name}: FA equals EN (untranslated)")
        # Press/Hold lines from the DEMO screens are included where shown.
        press_hold = {
            ("martelo", "Smoke Halo"),
            ("stinger", "Hive-Tech Pistol"),
            ("shepherd", "Sonic Paralysis"),
            ("shepherd", "GE2 Frag Grenade"),
            ("sineva", "Grapple Gun"),
            ("vlinder", "Med Drones"),
            ("rover", "Man's Best Friend"),
            ("luna", "GE2 Frag Grenade"),
        }
        for slug, name in press_hold:
            ab = by_slug[slug][name]
            self.assertIn("Press:", ab["description"]["en"],
                          f"{slug}/{name}: missing Press line")
            self.assertIn("Hold:", ab["description"]["en"],
                          f"{slug}/{name}: missing Hold line")
            self.assertIn("فشار:", ab["description"]["fa"],
                          f"{slug}/{name}: missing FA Press line")
            self.assertIn("نگه داشتن:", ab["description"]["fa"],
                          f"{slug}/{name}: missing FA Hold line")

    def test_odd_kind_labels(self):
        # Fixes 4 kind-mapping judgment calls, pinned so a later edit
        # cannot silently re-map them: in-game descriptive labels that
        # are not slots are mapped by slot, and slot-4 always-on
        # persistent effects are passive.
        feed = _load_feed()
        by_slug = {o["slug"]: {a["name"]["en"]: a["kind"] for a in o["abilities"]}
                   for o in feed["operators"]}
        self.assertEqual(by_slug["gizmo"]["Firewall"], "passive")
        self.assertEqual(by_slug["morse"]["Sonic Sense"], "passive")
        self.assertEqual(by_slug["raptor"]["Wing Cam"], "tactical")
        self.assertEqual(by_slug["tempest"]["Combat Roll"], "gadget")
        self.assertEqual(by_slug["n-two"]["Cryo-Flask"], "gadget")
        self.assertEqual(by_slug["n-two"]["Homing Stun Grenade"], "gadget")

    def test_sources_cover_abilities(self):
        feed = _load_feed()
        ids = {s["id"] for s in feed["sources"]}
        for wanted in ("th-gl-abilities-check", "fandom-operator-pages",
                       "fandom-tactical-gear", "fandom-gadgets",
                       "fandom-traits", "spider-screenshots-dwolf",
                       "spider-screenshots-abilities"):
            self.assertIn(wanted, ids, f"missing source {wanted}")
        self.assertIn("72 abilities", feed["data_note"])
        self.assertIn("اعلام نشده", feed["data_note"])

    def test_validate_operators(self):
        proc = subprocess.run(
            [sys.executable, "tests/validate.py",
             "schemas/operators.schema.json", "data/operators.json"],
            capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("OK", proc.stdout)


class TestAbilitiesI18nFragment(unittest.TestCase):
    def test_fragment_shape(self):
        keys = json.loads(FRAGMENT.read_text(encoding="utf-8"))
        self.assertEqual(set(keys), {"en", "fa"})
        self.assertEqual(set(keys["en"]), set(keys["fa"]),
                         "en/fa key sets must be identical")
        for lang in ("en", "fa"):
            for key, value in keys[lang].items():
                self.assertTrue(key.startswith("operators."),
                                f"key outside operators.*: {key}")
                self.assertIsInstance(value, str, key)
                self.assertTrue(value.strip(), f"empty value: {key}")
        for key in ("operators.abilities_title", "operators.abilities_empty",
                    "operators.cooldown_label", "operators.duration_label",
                    "operators.not_announced", "operators.unit_s",
                    "operators.kind_tactical", "operators.kind_gadget",
                    "operators.kind_trait", "operators.kind_passive",
                    "operators.kind_ultimate"):
            self.assertIn(key, keys["en"], f"missing key: {key}")


class TestAbilitiesJs(unittest.TestCase):
    def test_js_rules(self):
        js = (WEB / "assets" / "js" / "operators.js").read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", js)
        self.assertNotIn("https://", js)
        self.assertNotIn("document.write", js)
        self.assertNotIn("eval(", js)
        for key in ("operators.abilities_title", "operators.abilities_empty",
                    "operators.cooldown_label", "operators.duration_label",
                    "operators.not_announced", "operators.unit_s",
                    "operators.kind_tactical", "operators.kind_gadget",
                    "operators.kind_trait", "operators.kind_passive",
                    "operators.kind_ultimate"):
            self.assertIn('"%s"' % key, js, f"JS never references {key}")
        self.assertIn("abilitiesSection", js)
        self.assertIn("op.abilities", js)
        proc = subprocess.run(["node", "--check",
                               str(WEB / "assets" / "js" / "operators.js")],
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)


if __name__ == "__main__":
    unittest.main()
