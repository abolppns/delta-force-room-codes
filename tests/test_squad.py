#!/usr/bin/env python3
"""Squad page (Phase 4, 2026-12-13): squad planner, favorites hub,
honest no-push-server notifications, personal-data backup.

Covers: the pure helpers in web/assets/js/squad.js (run in node, no
browser) — class coverage over the REAL data/operators.json (18
operators, 4 classes), shared-link parsing, the backup allowlist
(API keys / music state / feed caches can never be exported or
imported), merge semantics and notification signatures. Plus the
page markup, drawer nav on every page, i18n parity for the squad
keys, the search-index page entry and the service-worker shell
(cache dft-v37).
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def load(rel):
    return json.loads(read(rel))


def node_eval(script):
    proc = subprocess.run(
        ["node", "-e", script], cwd=ROOT,
        capture_output=True, text=True)
    if proc.returncode != 0:
        raise AssertionError(f"node failed: {proc.stderr}")
    return json.loads(proc.stdout)


@unittest.skipUnless(shutil.which("node"), "node not available")
class TestSquadPure(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = node_eval("""
const fs = require("fs");
const S = require("./web/assets/js/squad.js");
const operators = JSON.parse(
  fs.readFileSync("data/operators.json", "utf8")).operators;
const codes = JSON.parse(
  fs.readFileSync("data/room-codes.json", "utf8")).codes;
const news = JSON.parse(
  fs.readFileSync("data/telegram-news.json", "utf8")).items;
const byClass = {};
for (const op of operators) {
  (byClass[op.class] = byClass[op.class] || []).push(op.slug);
}
const full = S.CLASSES.map(c => byClass[c][0]);
console.log(JSON.stringify({
  operatorCount: operators.length,
  classes: S.CLASSES,
  full: S.analyzeSquad(full, operators),
  partial: S.analyzeSquad([byClass.assault[0], byClass.assault[1], ""],
                          operators),
  dup: S.analyzeSquad([byClass.recon[0], byClass.recon[0]], operators),
  unknown: S.analyzeSquad(["not-an-operator", ""], operators),
  parsed: S.parseSquadParam(
    full.join(",") + ",bogus," + byClass.assault[1], operators),
  parsedEmpty: S.parseSquadParam("", operators),
  exportKeys: S.EXPORT_KEYS,
  neverExport: S.NEVER_EXPORT,
  exported: S.buildExport({
    "dft-squads": [{name: "A", members: full}],
    "dft-assistant-byok": {key: "SECRET"},
    "dft-music-state": {track: 1},
    "dft-cache-operators": {big: true},
    "unrelated": 1
  }, "2026-12-13T00:00:00Z"),
  importOk: S.validateImport({
    kind: "personal-backup", version: 1,
    data: {"dft-favorites": {operators: ["luna"], keycards: []},
           "dft-assistant-byok": {key: "SECRET"},
           "dft-cache-news": {}, "whatever": 2}
  }),
  importBad: [
    S.validateImport(null),
    S.validateImport({kind: "other", version: 1, data: {}}),
    S.validateImport({kind: "personal-backup", version: 2, data: {}}),
    S.validateImport({kind: "personal-backup", version: 1, data: []})
  ].map(r => r.ok),
  mergedList: S.mergeValue(["a", "b"], ["b", "c"]),
  mergedFavs: S.mergeValue(
    {operators: ["luna"], keycards: ["east-mgr"]},
    {operators: ["luna", "nox"], keycards: []}),
  mergedScalar: S.mergeValue("fa", "en"),
  codesSig: S.codesSignature(codes),
  codesSigReordered: S.codesSignature(codes.slice().reverse()),
  latestNews: (() => { const n = S.latestNews(news);
                       return n && [n.id, n.status]; })(),
  latestNewsNone: S.latestNews(
    [{id: "x", status: "rejected", date: "2026-12-13"}])
}));
""")

    def test_real_operator_data(self):
        self.assertEqual(self.out["operatorCount"], 18)
        self.assertEqual(self.out["classes"],
                         ["assault", "support", "engineer", "recon"])

    def test_full_coverage(self):
        full = self.out["full"]
        self.assertEqual(full["present"], self.out["classes"])
        self.assertEqual(full["missing"], [])
        self.assertEqual(full["duplicateOperators"], [])
        self.assertEqual(full["duplicateClasses"], [])

    def test_partial_and_duplicate_class(self):
        partial = self.out["partial"]
        self.assertEqual(partial["present"], ["assault"])
        self.assertEqual(partial["missing"],
                         ["support", "engineer", "recon"])
        self.assertEqual(partial["duplicateClasses"], ["assault"])

    def test_duplicate_operator_and_unknown(self):
        self.assertEqual(len(self.out["dup"]["duplicateOperators"]), 1)
        self.assertEqual(self.out["unknown"]["members"], [])
        self.assertEqual(self.out["unknown"]["present"], [])

    def test_parse_squad_param_validates_and_caps(self):
        # 4 valid + bogus + a 5th valid: bogus dropped, capped at 4.
        self.assertEqual(len(self.out["parsed"]), 4)
        self.assertNotIn("bogus", self.out["parsed"])
        self.assertEqual(self.out["parsedEmpty"], [])

    def test_export_never_carries_secrets(self):
        exported = self.out["exported"]
        self.assertEqual(exported["kind"], "personal-backup")
        self.assertEqual(list(exported["data"]), ["dft-squads"])
        blob = json.dumps(exported)
        self.assertNotIn("SECRET", blob)
        for forbidden in ("dft-assistant-byok", "dft-music",
                          "dft-music-state"):
            self.assertNotIn(forbidden, self.out["exportKeys"])
            self.assertIn(forbidden, self.out["neverExport"])
        self.assertFalse(any(k.startswith("dft-cache-")
                             for k in self.out["exportKeys"]))
        # The personal keys the hub reads are all exportable.
        for key in ("dft-squads", "dft-favorites", "dft-build-favorites",
                    "dft-personal-builds", "dft-tools-routes",
                    "dft-tools-scenarios", "dft-notify"):
            self.assertIn(key, self.out["exportKeys"])

    def test_import_validation_refuses_forbidden(self):
        result = self.out["importOk"]
        self.assertTrue(result["ok"])
        self.assertEqual(list(result["data"]), ["dft-favorites"])
        self.assertEqual(sorted(result["ignored"]),
                         ["dft-assistant-byok", "dft-cache-news",
                          "whatever"])
        self.assertEqual(self.out["importBad"],
                         [False, False, False, False])

    def test_merge_semantics(self):
        self.assertEqual(self.out["mergedList"], ["a", "b", "c"])
        self.assertEqual(self.out["mergedFavs"],
                         {"operators": ["luna", "nox"],
                          "keycards": ["east-mgr"]})
        self.assertEqual(self.out["mergedScalar"], "en")

    def test_notification_signatures(self):
        self.assertTrue(self.out["codesSig"])
        self.assertEqual(self.out["codesSig"],
                         self.out["codesSigReordered"])
        latest = self.out["latestNews"]
        self.assertIsNotNone(latest)
        self.assertEqual(latest[1], "approved")
        self.assertIsNone(self.out["latestNewsNone"])


class TestSquadPage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = read("web/squad.html")
        cls.js = read("web/assets/js/squad.js")
        cls.app = read("web/assets/js/app.js")
        cls.sw = read("web/sw.js")

    def test_page_shell_and_modules(self):
        self.assertIn('data-i18n="squad.title"', self.html)
        self.assertIn('src="assets/js/squad.js"', self.html)
        self.assertIn('src="assets/js/app.js"', self.html)
        self.assertIn('href="squad.html" aria-current="page"', self.html)
        self.assertEqual(self.html.count('aria-current="page"'), 1)
        # Same CSP as the tools shell it was cloned from, except
        # tools now also allows map tiles (route map preview).
        tools = read("web/tools.html")
        csp = 'http-equiv="Content-Security-Policy"'
        self.assertEqual(
            self.html.split(csp, 1)[1].split(">", 1)[0],
            tools.split(csp, 1)[1].split(">", 1)[0]
            .replace(" https://cdn.th.gl", ""))
        for el_id in ("squad-slots", "squad-add", "squad-remove",
                      "squad-coverage", "squad-name", "squad-save",
                      "squad-copy", "squad-saved", "fav-operator",
                      "fav-keycard", "fav-add-operator",
                      "fav-add-keycard", "fav-groups", "notify-status",
                      "notify-codes", "notify-news", "notify-enable",
                      "notify-check", "data-export", "data-import",
                      "import-panel"):
            self.assertIn(f'id="{el_id}"', self.html, el_id)
        self.assertNotIn("innerHTML", self.js)
        self.assertNotIn("https://", self.js)

    def test_persistence_and_share_keys(self):
        for key in ("dft-squads", "dft-favorites", "dft-build-favorites",
                    "dft-personal-builds", "dft-tools-routes",
                    "dft-tools-scenarios", "dft-notify",
                    "dft-notify-seen"):
            self.assertIn(key, self.js, key)
        # Share link is ?squad=slug,slug,slug, validated on load.
        self.assertIn('"squad=" + picked.join(",")', self.js)
        self.assertIn("parseSquadParam", self.js)
        # Operator/keycard facts come from the real data files.
        self.assertIn('DFT.fetchFeed("operators")', self.js)
        self.assertIn('DFT.fetchFeed("keycards")', self.js)

    def test_notifications_are_honest_and_local(self):
        self.assertIn("Notification.requestPermission", self.js)
        self.assertIn("showNotification", self.js)
        self.assertIn("new Notification", self.js)
        self.assertIn("30 * 60 * 1000", self.js)
        self.assertIn('DFT.fetchFeed("room-codes")', self.js)
        self.assertIn('DFT.fetchFeed("telegram-news")', self.js)
        fa = load("web/i18n/fa.json")["squad"]["notify_hint"]
        en = load("web/i18n/en.json")["squad"]["notify_hint"]
        self.assertIn("وقتی صفحه بسته‌ست، اعلانی نمیاد", fa)
        self.assertIn("no push server", en)
        self.assertIn("not real background push", en)

    def test_nav_on_every_drawer_page(self):
        for page in sorted(WEB.glob("*.html")):
            html = page.read_text(encoding="utf-8")
            if 'id="drawer"' not in html:
                continue  # miniapp: codes-only, no drawer by design
            # Exactly one squad link IN THE DRAWER (v48 drift fix: a
            # hub tile elsewhere on the page, e.g. tools.html, may
            # link to squad.html too).
            start = html.index('id="drawer"')
            drawer = html[start:html.index("</nav>", start)]
            self.assertEqual(drawer.count('href="squad.html"'), 1,
                             page.name)
            self.assertIn('data-i18n="nav.squad"', html, page.name)
        self.assertIn('a[href="squad.html"]', self.app)
        self.assertIn('"nav.squad"', self.app)
        self.assertIn('"squad.html": "title.squad"', self.app)

    def test_i18n_parity(self):
        en, fa = load("web/i18n/en.json"), load("web/i18n/fa.json")
        self.assertEqual(set(en["squad"]), set(fa["squad"]))
        self.assertGreaterEqual(len(en["squad"]), 80)
        self.assertIn("squad", en["nav"])
        self.assertIn("squad", fa["nav"])
        self.assertEqual(en["title"]["squad"], "My squad")
        self.assertEqual(fa["title"]["squad"], "تیم من")

    def test_sw_shell_and_cache(self):
        self.assertIn('var CACHE = "dft-v48";', self.sw)
        self.assertIn('"./squad.html"', self.sw)
        self.assertIn('"./assets/js/squad.js"', self.sw)

    def test_search_index_entry(self):
        index = load("data/search-index.json")
        squad = [e for e in index["entries"] if e["u"] == "squad.html"]
        self.assertEqual(len(squad), 1)
        self.assertEqual(squad[0]["n"]["en"], "My squad & favorites")
        gen = read("scripts/generate_search_index.py")
        self.assertIn('"squad.html"', gen)


if __name__ == "__main__":
    unittest.main()
