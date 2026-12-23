"""v48 — regression tests for the 2026-12-22 audit fixes.

Static checks for the code / security / UI findings, a unit test of
the Telegram publish step (approved-only public file), and the
real-browser checks in tests/audit_fixes_check.mjs (one WebGL context
across soft navigations, accessible glass selects, light theme, i18n
failure fallback, CSP pinned to the WebLLM path).
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
sys.path.insert(0, str(ROOT))

CHROME = Path(os.environ.get("CHROME_PATH") or
              "/home/hatch/.agent-browser/browsers/chrome-158.0.8127.107/chrome")


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class TestLiquid(unittest.TestCase):
    js = read("web/assets/js/liquid.js")

    def test_canvas_after_skip_link_and_no_html_sink(self):
        self.assertNotIn("prepend(", self.js)
        self.assertIn("document.body.appendChild(canvas)", self.js)
        self.assertNotIn("innerHTML", self.js)
        self.assertIn("replaceChildren()", self.js)

    def test_runs_once_per_document(self):
        self.assertIn("existing && existing.canvas", self.js)
        self.assertIn("!canvas.isConnected", self.js)
        self.assertIn("WEBGL_lose_context", self.js)
        self.assertIn('node.id === "gl"', read("web/assets/js/app.js"))

    def test_glass_select_accessibility(self):
        for token in ('"combobox"', '"listbox"', '"option"', "aria-expanded",
                      "aria-activedescendant", "aria-labelledby",
                      '"tabindex", "-1"', '"aria-hidden", "true"',
                      '"Escape"', '"ArrowDown"', '"Home"', '"End"',
                      "characterData: true", '"dft:strings"',
                      'Object.defineProperty(sel, "value"'):
            self.assertIn(token, self.js, token)
        css = read("web/assets/css/liquid.css")
        self.assertNotIn("text-align:right", css)
        self.assertIn("text-align:start", css)
        self.assertIn(".glass-select-list{position:fixed;z-index:90", css)

    def test_dead_status_strings_removed(self):
        self.assertNotIn("glStatus", self.js)
        self.assertNotIn("حالت سبک CSS", self.js)

    def test_light_theme_has_its_own_liquid_palette(self):
        css = read("web/assets/css/liquid.css")
        self.assertNotIn("#000}", css.replace(" ", ""))  # no hard black page
        tokens = read("web/assets/css/tokens.css")
        self.assertEqual(tokens.count("--lq-gl-display: none"), 2)
        self.assertEqual(tokens.count("--lq-gl-display: block"), 1)
        self.assertNotIn("#ff7a1a", tokens)  # light accent is teal now


class TestAppCore(unittest.TestCase):
    app = read("web/assets/js/app.js")

    def test_t_replaces_every_placeholder(self):
        self.assertIn('value.split("{" + k + "}").join(String(vars[k]))', self.app)

    def test_i18n_parallel_and_keeps_fallback(self):
        self.assertIn("Promise.all([main, fb])", self.app)
        self.assertIn("if (!strings && !fallbackStrings) return;", self.app)
        self.assertIn("if (v !== undefined) apply(node, v);", self.app)

    def test_frame_buster(self):
        self.assertIn("window.top !== window.self", self.app)
        self.assertIn("window.top.location.replace", self.app)

    def test_lang_button_name_starts_with_visible_text(self):
        self.assertIn('visible + " — " + other', self.app)


class TestServiceWorker(unittest.TestCase):
    sw = read("web/sw.js")

    def test_precache_bypasses_http_cache(self):
        self.assertIn('new Request(entry, { cache: "reload" })', self.sw)

    def test_offline_answers_are_responses(self):
        self.assertNotIn("}).catch(function () { return cached; });", self.sw)
        self.assertGreaterEqual(self.sw.count('statusText: "Offline"'), 4)

    def test_version_and_new_files(self):
        self.assertIn('var CACHE = "dft-v56";', self.sw)
        for rel in ("./assets/js/miniapp.js", "./assets/css/miniapp.css",
                    "./assets/img/maps/warfare-poster-01.webp"):
            self.assertIn(f'"{rel}"', self.sw)
            self.assertTrue((WEB / rel[2:]).exists(), rel)


class TestCodesShared(unittest.TestCase):
    def test_refresh_single_flight(self):
        js = read("web/assets/js/codes-shared.js")
        self.assertIn("if (inflight) return inflight;", js)
        self.assertIn("mySeq !== fetchSeq", js)


class TestWikiSlider(unittest.TestCase):
    def test_slider_stops_on_detached_hero(self):
        js = read("web/assets/js/wiki.js")
        self.assertIn("function alive() { return document.contains(hero); }", js)
        self.assertIn('document.removeEventListener("visibilitychange", onVisibility)', js)


class TestCsp(unittest.TestCase):
    def test_script_src_pinned_to_webllm_path(self):
        for page in sorted(WEB.glob("*.html")):
            html = page.read_text(encoding="utf-8")
            m = re.search(r"script-src ([^;]+);", html)
            self.assertIsNotNone(m, page.name)
            src = m.group(1)
            self.assertNotIn("blob:", src, page.name)
            self.assertNotIn("'unsafe-inline'", src, page.name)
            for tok in src.split():
                if "jsdelivr" in tok:
                    self.assertEqual(
                        tok, "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/",
                        page.name)
                if "esm.run" in tok:
                    self.assertEqual(tok, "https://esm.run/@mlc-ai/web-llm@0.2.89",
                                     page.name)

    def test_miniapp_has_no_inline_code(self):
        html = read("web/miniapp.html")
        self.assertNotIn("'unsafe-inline'", html)
        self.assertNotIn("<style", html)
        self.assertIsNone(re.search(r"<script>(?!</script>)", html))
        self.assertIn('src="assets/js/miniapp.js"', html)
        js = read("web/assets/js/miniapp.js")
        self.assertIn("/^https:\\/\\//i.test(srcUrl)", js)


class TestWorkflows(unittest.TestCase):
    WF = ROOT / ".github" / "workflows"

    def test_every_action_pinned_by_sha(self):
        for path in self.WF.glob("*.yml"):
            for line in path.read_text(encoding="utf-8").splitlines():
                m = re.search(r"uses:\s*(\S+)", line)
                if m:
                    self.assertRegex(m.group(1), r"@[0-9a-f]{40}$",
                                     f"{path.name}: {line.strip()}")

    def test_wrangler_pinned(self):
        wf = (self.WF / "deploy-assistant-proxy.yml").read_text(encoding="utf-8")
        self.assertIn('wranglerVersion: "4.177.0"', wf)
        pkg = json.loads(read("docs/ai-proxy/cloudflare-worker/package.json"))
        self.assertEqual(pkg["devDependencies"]["wrangler"], "4.177.0")
        self.assertTrue((ROOT / "docs/ai-proxy/cloudflare-worker/package-lock.json").exists())

    def test_deploy_waits_for_ci(self):
        wf = (self.WF / "deploy-pages.yml").read_text(encoding="utf-8")
        on = wf.split("\npermissions:", 1)[0]
        self.assertNotIn("\n  push:", on)
        self.assertIn('workflows: ["CI",', wf)
        self.assertIn("github.event.workflow_run.conclusion == 'success'", wf)
        self.assertIn("python3 tests/validate.py --all", wf)

    def test_no_expression_or_secret_inside_run(self):
        for path in self.WF.glob("*.yml"):
            text = path.read_text(encoding="utf-8")
            for block in re.findall(r"run: \|\n((?:\s{10,}.*\n)+)", text):
                self.assertNotIn("${{", block, path.name)
            for line in text.splitlines():
                if line.strip().startswith("run:"):
                    self.assertNotIn("${{", line, f"{path.name}: {line.strip()}")

    def test_data_commits_gated_on_validation(self):
        for name in ("update-room-codes.yml", "update-news-feed.yml",
                     "update-weapons-feed.yml", "update-telegram-news.yml"):
            text = (self.WF / name).read_text(encoding="utf-8")
            self.assertIn("id: validate", text, name)
            self.assertIn("steps.validate.outcome == 'success'", text, name)


class TestWorkerConfig(unittest.TestCase):
    def test_shared_limits_declared(self):
        toml = read("docs/ai-proxy/cloudflare-worker/wrangler.toml")
        self.assertIn("[[ratelimits]]", toml)
        self.assertIn('name = "ASK_RATE_LIMITER"', toml)
        self.assertIn('class_name = "UsageCounter"', toml)
        self.assertIn('new_sqlite_classes = ["UsageCounter"]', toml)
        self.assertIn('TURNSTILE_ENABLED = "false"', toml)
        self.assertIn("export { UsageCounter }",
                      read("docs/ai-proxy/cloudflare-worker/src/index.js"))


class TestTelegramPublish(unittest.TestCase):
    """Approved-only public file; drafts/rejected and their posters
    stay out of the deployed tree (audit sec#4)."""

    def _item(self, iid, status, image=True):
        return {
            "id": iid, "status": status, "category": "general",
            "important": False, "verified": False,
            "date": "2026-12-20T10:00:00Z", "title_fa": "عنوان",
            "title_en": "", "title_source": "Title @spam_bot",
            "summary_fa": "خلاصه", "summary_en": "",
            "summary_source": "Buy now https://scam.example/x and t.me/spam",
            "extra_detail": "", "source_lang": "ru",
            "needs_translation": True,
            "image": f"assets/img/news/{iid}.webp" if image else None,
            "image_credit": "deltaforce_ru" if image else None,
            "sources": [{"channel": "deltaforce_ru", "name_fa": "x",
                         "name_en": "x", "url": "https://t.me/deltaforce_ru/1",
                         "official": False}],
            "disagreements": [], "sample": False,
        }

    def test_publish_moves_drafts_out_and_keeps_approved(self):
        from scripts import telegram_news as tn
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            pub, drafts = tmp / "web-img", tmp / "draft-img"
            pub.mkdir()
            for name in ("ok", "wait", "no"):
                (pub / f"{name}.webp").write_bytes(b"x")
            (pub / "orphan.webp").write_bytes(b"x")
            items = [self._item("ok", "approved"), self._item("wait", "draft"),
                     self._item("no", "rejected")]
            channels = [{"username": "deltaforce_ru", "name_fa": "x",
                         "name_en": "x", "official": False,
                         "url": "https://t.me/deltaforce_ru", "status": "ok",
                         "fetched_at": "2026-12-20T10:00:00Z", "posts": 1}]
            data = tmp / "telegram-news.json"
            doc = tn.publish(items, channels, data, pub, drafts)
            # Fresh drafts publish as unverified channel reports
            # (2026-12-23 news-fresh); rejected/orphan posters go.
            self.assertEqual(sorted(i["id"] for i in doc["items"]),
                             ["ok", "wait"])
            self.assertEqual(doc["counts"]["draft"], 1)
            self.assertFalse([i for i in doc["items"]
                              if i["id"] == "wait"][0].get("verified", True))
            self.assertEqual(sorted(p.name for p in pub.iterdir()),
                             ["ok.webp", "wait.webp"])
            self.assertTrue(not drafts.exists()
                            or not list(drafts.iterdir()))
            on_disk = json.loads(data.read_text(encoding="utf-8"))
            self.assertNotIn("https://", on_disk["items"][0]["summary_source"])
            self.assertNotIn("t.me/", on_disk["items"][0]["summary_source"])
            self.assertNotIn("@spam_bot", on_disk["items"][0]["title_source"])
            # Approving later copies the waiting poster into the site.
            items[1]["status"] = "approved"
            doc = tn.publish(items, channels, data, pub, drafts)
            self.assertEqual(sorted(p.name for p in pub.iterdir()),
                             ["ok.webp", "wait.webp"])
            self.assertFalse((drafts / "wait.webp").exists())

    def test_poster_host_allowlist(self):
        from scripts import telegram_news as tn
        self.assertTrue(tn.image_url_allowed(
            "https://cdn4.telesco.pe/file/abc.jpg"))
        for bad in ("http://cdn4.telesco.pe/file/abc.jpg",
                    "https://evil.example/a.jpg",
                    "https://telesco.pe.evil.example/a.jpg",
                    "javascript:alert(1)"):
            self.assertFalse(tn.image_url_allowed(bad), bad)
        self.assertEqual(tn.MAX_IMAGE_PIXELS, 40_000_000)

    def test_schema_pins_source_urls(self):
        schema = json.loads(read("schemas/telegram-news.schema.json"))
        url = (schema["properties"]["items"]["items"]["properties"]
               ["sources"]["items"]["properties"]["url"])
        self.assertEqual(url["pattern"], r"^https://t\.me/[A-Za-z0-9_]+/[0-9]+$")


class TestSecurityDoc(unittest.TestCase):
    def test_analytics_statement_is_true(self):
        doc = read("SECURITY.md")
        self.assertNotIn("no tracking, no analytics", doc)
        self.assertIn("cookieless pageviews", doc)


class TestSearchIndexOpsPages(unittest.TestCase):
    def test_operations_map_pages_indexed(self):
        idx = json.loads(read("data/search-index.json"))
        pages = {e["u"] for e in idx["entries"] if e["t"] == "page"}
        for slug in ("zero-dam", "layali-grove", "space-city",
                     "tide-prison", "brakkesh", "az3"):
            self.assertIn(f"ops-{slug}.html", pages)


class TestAuditBrowser(unittest.TestCase):
    @unittest.skipUnless(CHROME.is_file(),
                         "Chrome for Testing not installed — audit browser checks skipped")
    def test_audit_fixes_in_browser(self):
        proc = subprocess.run(
            ["node", "tests/audit_fixes_check.mjs"],
            capture_output=True, text=True, cwd=str(ROOT), timeout=300,
            env={**os.environ, "CHROME_PATH": str(CHROME)})
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("ALL AUDIT-FIX CHECKS PASSED", proc.stdout)


if __name__ == "__main__":
    unittest.main()
