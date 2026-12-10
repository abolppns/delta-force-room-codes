#!/usr/bin/env python3
"""Delta Force Tracker — th.gl additions, worker 1: operators page (18)
and boss corrections (Space City split, Brakkesh conflict kept).

Run from the repo root:

  python3 -m unittest tests.test_thgl_operators -v

Static checks only (no browser, no full suite — the coordinator runs
those centrally). Covers:

  - data/operators.json: exactly 18 operators, class split 5/4/5/4,
    every field present, the two genuine nulls (Nox division, Hackclaw
    weight) and the six descriptions are exactly the documented ones
  - schema validation via tests/validate.py
  - cross-check against Spider's 17 in-game screenshot profiles
    (names, real names, divisions — from MEMORY.md)
  - web/operators.html + web/assets/js/operators.js shell rules
    (CSP, no inline scripts/styles, no innerHTML, no external URLs)
  - every operators.* / hub.boss_space2_* key referenced exists in
    thgl-additions/i18n-operators.json, en/fa sets identical
  - Space City hub shows two boss cards; Brakkesh hub is unchanged
    (Blue Eagle kept — see the D5 verdict in the report, not here)
"""

import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
ADDITIONS = ROOT.parent.parent / "thgl-additions"
I18N_FILE = ADDITIONS / "i18n-operators.json"

# Spider's 17 in-game screenshot profiles (MEMORY.md, 2026-12-10):
# codename -> (real name, division). Tempest is the 18th operator,
# not in the screenshots — th.gl only.
SCREENSHOT_17 = {
    "D-Wolf": ("Kai Silva", "G.T.I. North America Division"),
    "Vyron": ("Wang Yuhao", "G.T.I. Asia Division"),
    "Nox": ("Hélie de Montbel", None),
    "Martelo": ("Veronica Cardozo", "G.T.I. South America Division"),
    "Stinger": ("Roy Smee", "G.T.I. Europe Division"),
    "Toxik": ("Zoya Pomchenkova", "G.T.I. Europe Division"),
    "Vlinder": ("Lina van der Meer", "G.T.I. Europe Division"),
    "Rover": ("Rowan Walsh", "G.T.I. Europe Division"),
    "Shepherd": ("Terry Musa", "G.T.I. North America Division"),
    "Uluru": ("David Fletcher", "G.T.I. Oceania Division"),
    "Sineva": ("Alexei Petrov", "G.T.I. Europe Division"),
    "Gizmo": ("Rashid Rahal", "G.T.I. Africa Division"),
    "N-Two": ("Gabriel Mercier", "G.T.I. North America Division"),
    "Luna": ("Luna Kim", "G.T.I. North America Division"),
    "Hackclaw": ("Mai Xiaowen", "G.T.I. Asia Division"),
    "Raptor": ("Landon Harrison", "(Former) G.T.I. North America Division"),
    "Morse": ("Luke Everley", "G.T.I. Europe Division"),
}

# The six operators th.gl actually publishes an in-game description for.
# The other twelve have none there — a missing description is a source
# fact, not a gap to fill.
WITH_DESCRIPTION = {"d-wolf", "vyron", "hackclaw", "stinger", "luna", "shepherd"}

CLASSES = {"assault": 5, "support": 4, "engineer": 5, "recon": 4}


def _load_feed():
    return json.loads((ROOT / "data" / "operators.json").read_text())


class TestOperatorsFeed(unittest.TestCase):
    def test_feed_shape(self):
        feed = _load_feed()
        self.assertEqual(feed["schema_version"], 1)
        self.assertEqual(feed["status"], "verified")
        self.assertEqual(len(feed["operators"]), 18)
        counts = {}
        slugs = set()
        for op in feed["operators"]:
            counts[op["class"]] = counts.get(op["class"], 0) + 1
            self.assertNotIn(op["slug"], slugs, f"duplicate {op['slug']}")
            slugs.add(op["slug"])
            self.assertRegex(op["slug"], r"^[a-z0-9-]+$")
            self.assertRegex(op["thgl_id"], r"^op_[0-9]+$")
            # Every field present, in both languages where bilingual.
            self.assertTrue(op["name"]["en"] and op["name"]["fa"])
            self.assertTrue(op["real_name"]["en"] and op["real_name"]["fa"])
            self.assertRegex(op["dob"], r"^\d{4}-\d{2}-\d{2}$")
            self.assertIsInstance(op["height_cm"], int)
            self.assertGreaterEqual(op["height_cm"], 100)
            self.assertLessEqual(op["height_cm"], 250)
            self.assertTrue(op["weight_kg"] is None or
                            (isinstance(op["weight_kg"], (int, float)) and
                             30 <= op["weight_kg"] <= 200))
            if op["division"] is not None:
                self.assertTrue(op["division"]["en"] and op["division"]["fa"])
            if "description" in op:
                self.assertTrue(op["description"]["en"] and
                                op["description"]["fa"])
        self.assertEqual(counts, CLASSES)
        # The two nulls are exactly the documented source facts.
        self.assertEqual([o["slug"] for o in feed["operators"]
                          if o["division"] is None], ["nox"])
        self.assertEqual([o["slug"] for o in feed["operators"]
                          if o["weight_kg"] is None], ["hackclaw"])
        # Descriptions: exactly the six th.gl publishes.
        self.assertEqual({o["slug"] for o in feed["operators"]
                          if "description" in o}, WITH_DESCRIPTION)

    def test_screenshot_cross_check(self):
        feed = _load_feed()
        by_name = {op["name"]["en"]: op for op in feed["operators"]}
        self.assertEqual(len(by_name), 18)
        for name, (real, division) in SCREENSHOT_17.items():
            self.assertIn(name, by_name, f"screenshot operator {name} missing")
            op = by_name[name]
            self.assertEqual(op["real_name"]["en"], real, name)
            if division is None:
                self.assertIsNone(op["division"], name)
            else:
                self.assertEqual(op["division"]["en"], division, name)
        # The 18th operator is Tempest, th.gl only (not in the screenshots).
        tempest = by_name["Tempest"]
        self.assertEqual(tempest["real_name"]["en"], "Claire Ann Byers")
        self.assertEqual(tempest["dob"], "2006-03-27")
        self.assertEqual(tempest["height_cm"], 174)
        self.assertEqual(tempest["weight_kg"], 68)
        self.assertEqual(tempest["class"], "assault")
        self.assertEqual(tempest["division"]["en"], "Haavk Security Department")

    def test_validate_operators(self):
        proc = subprocess.run(
            [sys.executable, "tests/validate.py",
             "schemas/operators.schema.json", "data/operators.json"],
            capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("OK", proc.stdout)


class TestOperatorsPage(unittest.TestCase):
    def test_shell_elements(self):
        html = (WEB / "operators.html").read_text(encoding="utf-8")
        self.assertIn('http-equiv="Content-Security-Policy"', html)
        self.assertIn("default-src 'self'", html)
        self.assertIn('rel="manifest"', html)
        self.assertIn('href="assets/css/tokens.css"', html)
        self.assertIn('href="assets/css/app.css"', html)
        self.assertIn('src="assets/js/app.js"', html)
        self.assertIn('src="assets/js/operators.js"', html)
        self.assertIn('id="toast"', html)
        self.assertIn('id="search"', html)
        self.assertIn('id="class-chips"', html)
        self.assertIn('id="operators"', html)
        self.assertIn('id="statusbar"', html)
        # No portraits: official game art is never copied or hotlinked.
        self.assertNotIn("<img", html)
        self.assertIn('href="https://deltaforce.th.gl/guides/all-operators"'
                      ' target="_blank" rel="noopener"', html)

    def test_csp_blocks_inline_scripts_and_styles(self):
        html = (WEB / "operators.html").read_text(encoding="utf-8")
        self.assertNotIn("onclick=", html)
        self.assertNotRegex(html, r"<script(?![^>]*src=)")
        self.assertNotIn("style=", html)

    def test_drawer_copied_from_weapons(self):
        # The drawer nav block is copied verbatim from web/weapons.html.
        # Every link the weapons drawer has, this page has too. The only
        # allowed difference is aria-current="page": each page marks its
        # own link as current, so it is stripped before comparing.
        weapons = (WEB / "weapons.html").read_text(encoding="utf-8")
        operators = (WEB / "operators.html").read_text(encoding="utf-8")
        drawer = re.search(r'<nav class="drawer".*?</nav>', weapons, re.S).group(0)
        drawer = drawer.replace(' aria-current="page"', "")
        operators = operators.replace(' aria-current="page"', "")
        self.assertIn(drawer, operators)

    def test_js_rules(self):
        js = (WEB / "assets" / "js" / "operators.js").read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", js)
        self.assertNotIn("https://", js)
        self.assertNotIn("http://", js.replace("http://www.w3.org/2000/svg", ""))
        self.assertNotIn("document.write", js)
        self.assertNotIn("eval(", js)
        self.assertIn('DFT.fetchFeed("operators")', js)
        self.assertIn("DFT.faNum", js)
        proc = subprocess.run(["node", "--check",
                               str(WEB / "assets" / "js" / "operators.js")],
                              capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)


class TestOperatorsI18n(unittest.TestCase):
    def test_keys_file_shape(self):
        keys = json.loads(I18N_FILE.read_text(encoding="utf-8"))
        self.assertEqual(set(keys), {"en", "fa"})
        self.assertEqual(set(keys["en"]), set(keys["fa"]),
                         "en/fa key sets must be identical")
        self.assertTrue(all(k.startswith("operators.") or
                            k.startswith("hub.boss_space2_")
                            for k in keys["en"]))
        for lang in ("en", "fa"):
            for key, value in keys[lang].items():
                self.assertIsInstance(value, str, key)
                self.assertTrue(value.strip(), f"empty value: {key}")

    def test_referenced_keys_exist(self):
        keys = json.loads(I18N_FILE.read_text(encoding="utf-8"))
        en_keys = set(keys["en"])
        refs = set()
        html = (WEB / "operators.html").read_text(encoding="utf-8")
        refs.update(re.findall(
            r'data-i18n(?:-placeholder|-aria)?="(operators\.[a-z0-9_.]+)"', html))
        js = (WEB / "assets" / "js" / "operators.js").read_text(encoding="utf-8")
        refs.update(re.findall(r'"(operators\.[a-z0-9_]+(?:\.[a-z0-9_]+)*)"', js))
        # Class names are referenced dynamically ("operators.classes." + class).
        refs.update("operators.classes." + c for c in CLASSES)
        # The second Space City boss card lives on the hub page.
        hub = (WEB / "ops-space-city.html").read_text(encoding="utf-8")
        refs.update(re.findall(
            r'data-i18n="(hub\.boss_space2_[a-z0-9_]+)"', hub))
        self.assertTrue(refs, "no operators i18n keys referenced")
        for key in sorted(refs):
            self.assertIn(key, en_keys, f"missing in i18n-operators.json: {key}")


class TestBossCorrections(unittest.TestCase):
    def test_space_city_has_two_boss_cards(self):
        html = (WEB / "ops-space-city.html").read_text(encoding="utf-8")
        self.assertIn('data-i18n="hub.boss_space_name"', html)
        self.assertIn('data-i18n="hub.boss_space_body"', html)
        self.assertIn('data-i18n="hub.boss_space_note"', html)
        self.assertIn('data-i18n="hub.boss_space2_name"', html)
        self.assertIn('data-i18n="hub.boss_space2_body"', html)
        self.assertIn('data-i18n="hub.boss_space2_note"', html)
        self.assertEqual(html.count('<article class="card">'), 2)

    def test_brakkesh_kept_blue_eagle(self):
        # D5 second-source verdict: CONFLICT — th.gl lists Dr. Rometheus
        # as Brakkesh's boss, but SenseOS (citing Team Jade's posts),
        # deltaforcetools.gg and ntgame.com all name the Blue Eagle
        # HAAVK-64 helicopter as the boss you fight in a raid; Rometheus
        # is a story scientist / escort-mission character. Keep the
        # existing value; the disagreement note is a coordinator-applied
        # i18n change (see the worker report). Nothing about Rometheus
        # may appear in the shipped web files.
        html = (WEB / "ops-brakkesh.html").read_text(encoding="utf-8")
        self.assertIn('data-i18n="hub.boss_brakkesh_name"', html)
        self.assertIn('data-i18n="hub.boss_brakkesh_body"', html)
        self.assertIn('data-i18n="hub.boss_brakkesh_note"', html)
        for path in list(WEB.rglob("*.html")) + list((WEB / "assets" / "js").glob("*.js")):
            self.assertNotIn("Rometheus", path.read_text(encoding="utf-8"),
                             f"{path} mentions Rometheus")


if __name__ == "__main__":
    unittest.main()
