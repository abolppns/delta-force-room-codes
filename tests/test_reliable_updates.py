"""Reliable updates (2026-12-15): GitHub's schedule trigger drops
almost every event for this repo, so no scheduled data may depend on
cron alone. Every data workflow also runs on push (freshness-guarded,
manual always runs); door codes and official Steam news additionally
have live Worker fallbacks. Telegram news must NOT get a live path —
it is draft-approved first. Weapons sources stay disabled/paused.
Rotation is computed client-side from a static schedule (no cron).
"""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


DATA_WORKFLOWS = [
    "update-room-codes.yml", "update-news-feed.yml",
    "update-telegram-news.yml", "update-weapons-feed.yml",
    "health-check.yml",
]


class TestPushTriggers(unittest.TestCase):
    def test_every_data_workflow_runs_on_push_with_guard(self):
        for name in DATA_WORKFLOWS:
            text = read(f".github/workflows/{name}")
            self.assertIn("push:\n    branches: [main]", text, name)
            self.assertIn("id: guard", text, name)
            self.assertIn("steps.guard.outputs.fresh", text, name)
            self.assertIn("workflow_dispatch", text, name)
            # Schedule stays as backup, never the only path.
            self.assertIn("schedule:", text, name)

    def test_health_also_runs_after_data_workflows(self):
        text = read(".github/workflows/health-check.yml")
        self.assertIn("workflow_run:", text)
        for name in ("Update room codes", "Update news feed",
                     "Update Telegram news", "Update weapons feed"):
            self.assertIn(name, text)


class TestLiveFallbacks(unittest.TestCase):
    def test_worker_has_codes_and_news_endpoints(self):
        index = read("docs/ai-proxy/cloudflare-worker/src/index.js")
        self.assertIn('url.pathname === "/codes"', index)
        self.assertIn('url.pathname === "/news"', index)
        news = read("docs/ai-proxy/cloudflare-worker/src/news.js")
        self.assertIn("feed_type !== 1", news)  # official only
        self.assertIn("2507950", news)

    def test_site_asks_worker_only_when_stale(self):
        app = read("web/assets/js/app.js")
        self.assertIn("/codes\"", app)
        self.assertIn("/news\"", app)
        self.assertIn("newsIsStale", app)
        self.assertIn("12 * 3600 * 1000", app)

    def test_telegram_news_has_no_live_bypass(self):
        index = read("docs/ai-proxy/cloudflare-worker/src/index.js")
        self.assertNotIn("telegram", index.lower())
        app = read("web/assets/js/app.js")
        self.assertNotIn("liveTelegram", app)

    def test_weapons_sources_stay_disabled(self):
        text = read(".github/workflows/update-weapons-feed.yml")
        self.assertIn("DISABLED", text)


if __name__ == "__main__":
    unittest.main()
