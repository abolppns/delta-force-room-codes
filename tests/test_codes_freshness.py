#!/usr/bin/env python3
"""Codes freshness + auto-refresh (2026-12-13, reviewer suggestions).

Covers: freshness badges + stale marking in the shared renderer, hero
and hubs; Tehran last-success time; 5-minute polling with backoff /
hidden-pause / change-only re-render; miniapp parity; history
fetched_at + agreement + 90-day cap; health check missed-rotation
detection; i18n parity for the new strings; SW cache bump.
"""

import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

import sys
sys.path.insert(0, str(ROOT))
from scripts.check_health import check_feeds  # noqa: E402
from scripts.core import write as core_write  # noqa: E402

CODES = {m: "1234" for m in
         ["Zero Dam", "Layali Grove", "Brakkesh", "Space City",
          "Tide Prison", "AZ3"]}


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class TestFreshnessUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.shared = read("web/assets/js/codes-shared.js")
        cls.wiki = read("web/assets/js/wiki.js")
        cls.hub = read("web/assets/js/hub.js")
        # v48: the mini app's logic moved to assets/js/miniapp.js
        # (CSP without 'unsafe-inline'); check page + script together.
        cls.miniapp = (read("web/miniapp.html") +
                       read("web/assets/js/miniapp.js"))
        cls.css = read("web/assets/css/app.css")

    def test_stale_rule_valid_from_before_today(self):
        self.assertIn("validFrom < todayUtc()", self.shared)
        self.assertIn('return "stale"', self.shared)
        self.assertIn("c.valid_from < todayUtc", self.miniapp)

    def test_badge_on_every_card_and_hub_and_hero(self):
        self.assertIn("freshness-badge is-", self.shared)
        self.assertIn("freshness-badge is-", self.hub)
        self.assertIn("hero-code-label", self.wiki)
        self.assertIn("is-stale", self.css)
        self.assertIn(".code-card.is-stale .code-value", self.css)

    def test_tehran_time_and_relative(self):
        self.assertIn('timeZone: "Asia/Tehran"', self.shared)
        self.assertIn("home.last_success", self.shared)
        self.assertIn('timeZone: "Asia/Tehran"', self.miniapp)

    def test_polling_contract(self):
        self.assertIn("POLL_MS = 5 * 60 * 1000", self.shared)
        self.assertIn("POLL_MAX_MS = 30 * 60 * 1000", self.shared)
        self.assertIn("document.hidden", self.shared)
        self.assertIn("navigator.onLine === false", self.shared)
        self.assertIn("pollDelay * 2", self.shared)
        self.assertIn("visibilitychange", self.shared)
        self.assertIn("home.auto_updated", self.shared)
        # Change-only re-render: signature comparison gates render().
        self.assertIn("sig !== lastSignature", self.shared)
        self.assertIn("5 * 60 * 1000", self.miniapp)
        self.assertIn("schedulePoll", self.miniapp)

    def test_no_innerhtml_in_codes_renderers(self):
        for src in (self.shared, self.miniapp, read("web/assets/js/history.js")):
            self.assertNotIn("innerHTML", src)

    def test_hub_pages_load_shared_freshness(self):
        for page in ROOT.glob("web/ops-*.html"):
            self.assertIn("codes-shared.js", page.read_text(encoding="utf-8"),
                          page.name)

    def test_clipboard_failure_has_feedback(self):
        app = read("web/assets/js/app.js")
        self.assertIn("common.copy_failed", app)
        self.assertIn("return ok;", app)
        fa = json.loads(read("web/i18n/fa.json"))
        en = json.loads(read("web/i18n/en.json"))
        self.assertIn("copy_failed", fa["common"])
        self.assertIn("copy_failed", en["common"])

    def test_sw_cache_bumped(self):
        self.assertIn('var CACHE = "dft-v51"', read("web/sw.js"))


class TestI18n(unittest.TestCase):
    def test_new_keys_both_languages(self):
        fa = json.loads(read("web/i18n/fa.json"))
        en = json.loads(read("web/i18n/en.json"))
        for key in ("fresh_badge", "stale_badge", "failed_badge",
                    "unverified_badge", "valid_from", "fetched_at",
                    "last_success", "auto_updated", "stale_banner_strong",
                    "failed_banner"):
            self.assertIn(key, fa["home"], key)
            self.assertIn(key, en["home"], key)
        self.assertEqual(fa["home"]["stale_badge"],
                         "قدیمی — کد امروز نیست")
        for key in ("past_badge", "agreement", "fetched_at"):
            self.assertIn(key, fa["history"], key)
            self.assertIn(key, en["history"], key)


class TestHistory(unittest.TestCase):
    def test_fetched_at_agreement_and_no_churn(self):
        with tempfile.TemporaryDirectory() as td:
            hist = Path(td) / "history"
            core_write.update_history(
                hist, "2026-12-13", "verified", CODES, ["a", "b", "c"],
                fetched_at="2026-12-13T02:11:00Z")
            day = json.loads((hist / "2026-12.json")
                             .read_text(encoding="utf-8"))["days"][0]
            self.assertEqual(day["fetched_at"], "2026-12-13T02:11:00Z")
            self.assertEqual(day["agreement"], 3)
            # Same day re-run with a newer clock: no rewrite.
            again = core_write.update_history(
                hist, "2026-12-13", "verified", CODES, ["a", "b", "c"],
                fetched_at="2026-12-13T03:00:00Z")
            self.assertIsNone(again)

    def test_ninety_day_cap(self):
        with tempfile.TemporaryDirectory() as td:
            hist = Path(td) / "history"
            core_write.update_history(hist, "2026-09-01", "verified",
                                      CODES, ["a", "b"])
            core_write.update_history(hist, "2026-12-13", "verified",
                                      CODES, ["a", "b"])
            self.assertFalse((hist / "2026-09.json").exists())
            index = json.loads((hist / "index.json")
                               .read_text(encoding="utf-8"))
            self.assertEqual(index["months"], ["2026-12"])

    def test_schema_allows_new_fields(self):
        schema = json.loads(read("schemas/history.schema.json"))
        props = schema["properties"]["days"]["items"]["properties"]
        self.assertIn("fetched_at", props)
        self.assertIn("agreement", props)


class TestHealthRotation(unittest.TestCase):
    def _feeds(self, td, valid_from, last_success):
        d = Path(td)
        (d / "room-codes.json").write_text(json.dumps({
            "status": "verified", "last_success_at": last_success,
            "codes": [{"map": "Zero Dam", "code": "6311",
                       "valid_from": valid_from}]}), encoding="utf-8")
        for name in ("weapons-feed", "news-feed"):
            (d / f"{name}.json").write_text(json.dumps({
                "status": "verified",
                "last_success_at": "2026-12-13T00:00:00Z"}),
                encoding="utf-8")
        return d

    def test_missed_rotation_flagged_same_morning(self):
        with tempfile.TemporaryDirectory() as td:
            d = self._feeds(td, "2026-12-12", "2026-12-12T10:00:00Z")
            healthy, reason = check_feeds(
                d, now=datetime(2026, 12, 13, 8, 0,
                                tzinfo=timezone.utc))["room-codes"]
            self.assertFalse(healthy)
            self.assertIn("not rotated", reason)

    def test_grace_period_after_midnight(self):
        with tempfile.TemporaryDirectory() as td:
            d = self._feeds(td, "2026-12-12", "2026-12-12T10:00:00Z")
            healthy, _ = check_feeds(
                d, now=datetime(2026, 12, 13, 1, 0,
                                tzinfo=timezone.utc))["room-codes"]
            self.assertTrue(healthy)

    def test_fresh_codes_healthy(self):
        with tempfile.TemporaryDirectory() as td:
            d = self._feeds(td, "2026-12-13", "2026-12-13T02:11:00Z")
            healthy, _ = check_feeds(
                d, now=datetime(2026, 12, 13, 8, 0,
                                tzinfo=timezone.utc))["room-codes"]
            self.assertTrue(healthy)

    def test_health_workflow_hourly(self):
        wf = read(".github/workflows/health-check.yml")
        self.assertIn('cron: "23 * * * *"', wf)

    def test_codes_workflow_has_push_path_and_guard(self):
        # 2026-12-15: GitHub schedule dropped almost every event
        # (6 runs / 5 days), so pushes also trigger the check and a
        # freshness guard prevents re-fetching when already fresh.
        wf = read(".github/workflows/update-room-codes.yml")
        self.assertIn("push:", wf)
        self.assertIn("already_fresh", wf)
        self.assertIn("steps.guard.outputs.fresh", wf)

    def test_site_live_codes_fallback(self):
        app = read("web/assets/js/app.js")
        self.assertIn("/codes", app)
        self.assertIn("codesAreToday", app)
        self.assertIn("fetchLiveCodes", app)
        worker = read("docs/ai-proxy/cloudflare-worker/src/index.js")
        self.assertIn('url.pathname === "/codes"', worker)


if __name__ == "__main__":
    unittest.main()
