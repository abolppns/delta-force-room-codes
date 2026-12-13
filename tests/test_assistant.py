#!/usr/bin/env python3
"""Delta Force Tracker — assistant environment («دستیار دلتا»).

Static checks on the page/CSS/JS plus Node-driven engine tests against
the real data files: the local engine must answer code/operator/boss/
keycard/navigation intents from data only, and must refuse (honest
fallback) anything outside the data. No external API, no secrets.

Run from the staging root:
    python3 -m unittest tests.test_assistant -v
"""

import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "web" / "assistant.html"
JS = ROOT / "web" / "assets" / "js" / "assistant.js"
CSS = ROOT / "web" / "assets" / "css" / "assistant.css"


class TestAssistantStatic(unittest.TestCase):
    def test_files_exist(self):
        for path in (PAGE, JS, CSS, ROOT / "docs" / "ai-assistant.md"):
            self.assertTrue(path.exists(), str(path))

    def test_no_inner_html_no_secrets_no_external_urls(self):
        js = JS.read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", js)
        self.assertNotIn("api_key", js.lower())
        self.assertNotIn("http://", js)
        self.assertNotIn("https://", js)

    def test_model_mode_enabled_with_proxy(self):
        # Enabled 2026-12-13: Spider deployed the Cloudflare Worker;
        # config points at it and CSP allows exactly that origin.
        cfg = (ROOT / "web" / "assets" / "js" /
               "assistant-config.js").read_text(encoding="utf-8")
        self.assertIn("enabled: true", cfg)
        self.assertIn("delta-assistant-proxy.abwalfdlmhmwdy40.workers.dev", cfg)
        self.assertNotIn("api_key", cfg.lower())
        html = PAGE.read_text(encoding="utf-8")
        self.assertIn("assets/js/assistant-config.js", html)
        self.assertLess(html.index("assistant-config.js"),
                        html.index("assets/js/assistant.js"))
        self.assertIn("connect-src 'self'", html)
        self.assertIn(
            "https://delta-assistant-proxy.abwalfdlmhmwdy40.workers.dev",
            html.split("connect-src")[1].split('"')[0])

    def test_page_shell_and_disclaimer(self):
        html = PAGE.read_text(encoding="utf-8")
        self.assertIn("دستیار دلتا", html)
        self.assertIn("فقط دربارهٔ بازی دلتا فورس جواب می‌دهد", html)
        self.assertIn("هیچ حساب یا هویتی فرستاده نمی‌شود", html)
        self.assertIn('id="chat-log"', html)
        self.assertIn('id="chat-form"', html)
        self.assertIn("assets/css/assistant.css", html)
        self.assertIn("assets/js/assistant.js", html)
        self.assertIn("connect-src 'self' https://delta-assistant-proxy", html)

    def test_chat_form_not_soft_navigated(self):
        # Regression (Spider, 2026-12-13): app.js soft-nav hijacked
        # the chat form submit, reloading the page and wiping the
        # conversation. The form opts out and app.js honors both
        # preventDefault and the opt-out attribute.
        html = PAGE.read_text(encoding="utf-8")
        self.assertIn('id="chat-form"', html)
        self.assertIn("data-no-soft-nav", html)
        app = (ROOT / "web" / "assets" / "js" / "app.js").read_text(
            encoding="utf-8")
        self.assertIn("data-no-soft-nav", app)
        self.assertIn("e.defaultPrevented", app)
        js = JS.read_text(encoding="utf-8")
        self.assertIn("stripMarkdown", js)
        self.assertIn("sessionStorage", js)

    def test_css_uses_tokens_and_reduced_motion(self):
        css = CSS.read_text(encoding="utf-8")
        self.assertIn("var(--accent)", css)
        self.assertIn("prefers-reduced-motion", css)


NODE_SCRIPT = r"""
const A = require(process.argv[1] + "/web/assets/js/assistant.js");
const fs = require("fs");
const root = process.argv[1];
const read = (p) => JSON.parse(fs.readFileSync(root + "/" + p, "utf8"));
const data = {
  codes: read("data/room-codes.json"),
  operators: read("data/operators.json"),
  keycards: read("data/keycards.json"),
  fishing: read("data/fishing.json"),
};
const fa = read("web/i18n/fa.json"), en = read("web/i18n/en.json");
const look = (o, k) => {
  const v = k.split(".").reduce((c, p) => c && c[p], o);
  return v === undefined ? k : v;
};
const queries = JSON.parse(process.argv[2]);
(async () => {
  const out = [];
  for (const [q, lang] of queries) {
    const engine = A.createLocalEngine(data, (k) => look(lang === "fa" ? fa : en, k));
    out.push(await engine.answer(q, lang));
  }
  console.log(JSON.stringify(out));
})();
"""


class TestAssistantEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.codes = json.loads(
            (ROOT / "data" / "room-codes.json").read_text(encoding="utf-8"))

    def ask(self, queries):
        proc = subprocess.run(
            ["node", "-e", NODE_SCRIPT, str(ROOT), json.dumps(queries)],
            capture_output=True, text=True, timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return json.loads(proc.stdout)

    def test_code_for_map_matches_data(self):
        (result,) = self.ask([["کد امروز اسپیس سیتی چیه؟", "fa"]])
        expected = next(c["code"] for c in self.codes["codes"]
                        if c["map"] == "Space City")
        self.assertEqual(result["intent"], "code-map")
        self.assertEqual(result["codes"][0]["code"], expected)

    def test_all_codes_match_data(self):
        (result,) = self.ask([["کدهای امروز همه‌ی نقشه‌ها", "fa"]])
        self.assertEqual(result["intent"], "code-all")
        self.assertEqual(
            sorted(c["code"] for c in result["codes"]),
            sorted(c["code"] for c in self.codes["codes"]))

    def test_operator_boss_keycard_navigation(self):
        results = self.ask([
            ["لونا چه توانایی‌هایی دارد؟", "fa"],
            ["باس براکش کیه؟", "fa"],
            ["زیرو دم چند کی‌کارت دارد؟", "fa"],
            ["بخش سلاح‌ها کجاست؟", "fa"],
            ["What is today's Zero Dam code?", "en"],
        ])
        self.assertEqual([r["intent"] for r in results],
                         ["operator", "boss", "keycard-count",
                          "navigation", "code-map"])
        for r in results:
            self.assertTrue(r["sources"], r)

    def test_off_topic_refused_game_only(self):
        results = self.ask([
            ["قیمت بیت کوین چنده؟", "fa"],
            ["What is the weather today?", "en"],
        ])
        self.assertEqual([r["intent"] for r in results],
                         ["off-topic", "off-topic"])
        self.assertIn("فقط دربارهٔ بازی دلتا فورس", results[0]["text"])
        self.assertIn("only answer about the Delta Force game",
                      results[1]["text"])

    def test_unknown_is_honest_fallback(self):
        # Game question the data cannot answer (bitcoin is off-topic
        # now and covered by the game-only test above).
        (result,) = self.ask(
            [["بهترین راه برای زنده ماندن در بازی چیست؟", "fa"]])
        self.assertEqual(result["intent"], "unknown")
        self.assertIn("حدس نمی‌زنم", result["text"])
        self.assertEqual(result["codes"], [])
        self.assertTrue(result["suggestions"])

    def test_colloquial_persian_intents(self):
        results = self.ask([
            ["سلام", "fa"], ["مپ زیرو رو بگو", "fa"],
            ["انواع اپراتور ها رو بگو", "fa"], ["مپ ها رو بگو", "fa"],
            ["نقشه‌ها کدومان؟", "fa"], ["کد زیرو", "fa"],
            ["باس ها رو بگو", "fa"], ["list operators", "en"],
        ])
        self.assertEqual(
            [r["intent"] for r in results],
            ["greeting", "map-info", "operator-list", "map-list",
             "map-list", "code-map", "boss-list", "operator-list"])

    def test_fishing_and_guardian_local(self):
        # Spider screenshot 2026-12-13: these must answer locally,
        # never model not-found with a stray map chip.
        best, how, guardian = self.ask([
            ["بهترین ماهی اسمش چیه؟", "fa"],
            ["چطوری ماهی گیری میشه کرد؟", "fa"],
            ["قوی‌ترین نگهبان کیه؟", "fa"],
        ])
        self.assertEqual(best["intent"], "fishing")
        self.assertIn("قرمز", best["text"])
        self.assertEqual([x["href"] for x in best["sources"]],
                         ["fishing.html"])
        self.assertEqual(how["intent"], "fishing")
        self.assertIn("27", how["text"])
        self.assertEqual(guardian["intent"], "boss-list")
        self.assertIn("رتبه‌بندی قدرت", guardian["text"])
        self.assertNotIn("پیدا نکردم", guardian["text"])

    def test_pending_row_ordering_static(self):
        # Rapid-fire order: placeholder row per question, filled in
        # place; history bot entry spliced after its own question.
        js = JS.read_text(encoding="utf-8")
        self.assertIn("addPendingRow", js)
        self.assertIn("history.splice(idx + 1, 0, entry)", js)
        self.assertNotIn("keepTypingAtEnd", js)
        css = CSS.read_text(encoding="utf-8")
        self.assertIn(".back-to-top { display: none !important; }", css)

    def test_open_questions_go_to_model_not_lists(self):
        # Deep battery 2026-12-13: recommendation/strategy questions
        # must be unknown (model), not an operator/map list dump;
        # history asks navigate; new sections resolve.
        results = self.ask([
            ["برای شروع کدوم اپراتور رو پیشنهاد میدی؟", "fa"],
            ["بهترین استراتژی برای اسپیس سیتی چیه؟", "fa"],
            ["which operator is best for beginners", "en"],
            ["تاریخچه کدها", "fa"],
            ["مهمات کجاست", "fa"],
            ["ماهیگیری", "fa"],
            ["لونا تو کدوم مپ خوبه", "fa"],
            # Spaced/ZWNJ spelling must stay local (2026-12-13 live
            # test: it went to the model and came back not-found).
            ["چطوری ماهی گیری میشه کرد؟", "fa"],
            ["ماهی‌گیری کجاست؟", "fa"],
        ])
        self.assertEqual(
            [r["intent"] for r in results],
            ["unknown", "unknown", "unknown", "navigation",
             "navigation", "fishing", "operator",
             "fishing", "fishing"])
        self.assertEqual(results[-2]["sources"][0]["href"],
                         "fishing.html")


HYBRID_SCRIPT = r"""
const A = require(process.argv[1] + "/web/assets/js/assistant.js");
const fs = require("fs");
const root = process.argv[1];
const read = (p) => JSON.parse(fs.readFileSync(root + "/" + p, "utf8"));
const data = { codes: read("data/room-codes.json"),
  operators: read("data/operators.json"),
  keycards: read("data/keycards.json"), fishing: read("data/fishing.json") };
const fa = read("web/i18n/fa.json");
const look = (k) => { const v = k.split(".").reduce((c, p) => c && c[p], fa);
  return v === undefined ? k : v; };
(async () => {
  const calls = [];
  const okFetch = async (url, opts) => { calls.push([url, opts]);
    return { ok: true, json: async () => ({ intent: "model",
      text: "پاسخ مدل از روی دادهٔ سایت.",
      sources: [{ label: "براکش", href: "ops-brakkesh.html" },
                { label: "bad", href: "https://evil.example/x" }],
      codes: [{ map: "X", code: "0000" }] }) }; };
  const cfg = { enabled: true, proxyUrl: "https://proxy.example",
    timeoutMs: 5000, maxContextItems: 8, maxContextChars: 6000 };
  const engine = A.createAssistantEngine(data, look, cfg, okFetch);
  const known = await engine.answer("کد امروز اسپیس سیتی چیه؟", "fa");
  const callsAfterKnown = calls.length;
  const unknown = await engine.answer("بهترین راه برای زنده ماندن در بازی چیست؟", "fa");
  const off = await engine.answer("قیمت بیت کوین چنده؟", "fa");
  const failEngine = A.createAssistantEngine(data, look, cfg,
    async () => { throw new Error("down"); });
  const fallback = await failEngine.answer("بهترین راه برای زنده ماندن در بازی چیست؟", "fa");
  const localOnly = A.createAssistantEngine(data, look,
    { enabled: false, proxyUrl: "" }, okFetch);
  const localUnknown = await localOnly.answer("بهترین راه برای زنده ماندن در بازی چیست؟", "fa");
  console.log(JSON.stringify({ known, callsAfterKnown, unknown, off,
    fallback, localUnknown, totalCalls: calls.length,
    lastBody: JSON.parse(calls[calls.length - 1][1].body) }));
})();
"""


class TestAssistantHybrid(unittest.TestCase):
    def test_hybrid_routing_fallback_and_game_only(self):
        proc = subprocess.run(
            ["node", "-e", HYBRID_SCRIPT, str(ROOT)],
            capture_output=True, text=True, timeout=60)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out = json.loads(proc.stdout)
        # Known intent stays local: no model call, real code from data.
        self.assertEqual(out["known"]["intent"], "code-map")
        self.assertEqual(out["callsAfterKnown"], 0)
        # Unknown intent goes to the model with grounded context;
        # model codes are dropped and bad source hrefs filtered.
        self.assertEqual(out["unknown"]["intent"], "model")
        self.assertEqual(out["unknown"]["codes"], [])
        self.assertEqual([s["href"] for s in out["unknown"]["sources"]],
                         ["ops-brakkesh.html"])
        self.assertTrue(out["lastBody"]["context"])
        self.assertLessEqual(len(out["lastBody"]["context"]), 8)
        self.assertLessEqual(
            sum(len(c["text"]) for c in out["lastBody"]["context"]), 6000)
        # Off-topic refused without a model call.
        self.assertEqual(out["off"]["intent"], "off-topic")
        # Proxy failure and disabled config fall back to LocalEngine.
        self.assertEqual(out["fallback"]["intent"], "unknown")
        self.assertEqual(out["localUnknown"]["intent"], "unknown")


if __name__ == "__main__":
    unittest.main()
