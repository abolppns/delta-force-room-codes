"""Section 2 (codes): countdown seconds/progress, share, notify, history search."""
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

def read(p):
    return (ROOT / p).read_text(encoding="utf-8")

class CodesSection2(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.shared = read("web/assets/js/codes-shared.js")
        cls.app = read("web/assets/js/app.js")
        cls.history = read("web/assets/js/history.js")

    def test_countdown_seconds_and_progress(self):
        self.assertIn("totalSeconds", self.shared)
        self.assertIn("countdown-progress", self.shared)
        self.assertIn("secondTimer", self.shared)
        for lang in ("fa", "en"):
            d = json.loads(read(f"web/i18n/{lang}.json"))
            self.assertIn("{s}", d["home"]["countdown_time"])

    def test_share_buttons(self):
        self.assertIn("navigator.share", self.shared)
        self.assertIn("code-share", self.shared)
        self.assertIn('id="share-all"', read("web/codes.html"))
        self.assertIn('id="home-share-all"', read("web/index.html"))
        self.assertIn('id="icon-share"', read("web/assets/icons/icons.svg"))

    def test_notify_opt_in_shared_settings(self):
        self.assertIn('id="notify-codes"', read("web/codes.html"))
        self.assertIn("showCodesNotification", self.shared)
        self.assertIn('"dft-notify"', self.shared)
        self.assertIn("requestPermission", self.shared)

    def test_history_search_and_copy_day(self):
        self.assertIn('id="history-search"', read("web/history.html"))
        self.assertIn("history.copy_day", self.history)
        self.assertIn("search_count", self.history)

    def test_no_innerhtml_in_shared(self):
        self.assertNotIn("innerHTML", self.shared)
        self.assertNotIn("innerHTML", self.history)

if __name__ == "__main__":
    unittest.main()
