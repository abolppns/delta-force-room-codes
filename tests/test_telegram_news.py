#!/usr/bin/env python3
"""Telegram news pipeline tests (stdlib unittest, no network).

Run from the repo root:
  python3 -m unittest tests.test_telegram_news -v

Covers: preview parsing, skip rules (ads/clips), categorisation,
cross-channel dedup (incl. cross-language anchors + representative
matching), disagreement flagging, extractive summaries (numbers
unchanged), merge preserving approval/polish, and fail-safe behaviour
(all channels down -> exit 1, old data untouched).
"""

import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts.adapters.telegram import parse_preview  # noqa: E402
from scripts.core.http import FetchError  # noqa: E402
from scripts import telegram_news as tn  # noqa: E402

FIXTURE = ROOT / "tests" / "fixtures" / "telegram_preview.html"


def post(channel, pid, text, dt="2026-12-10T10:00:00+00:00", img=None):
    return {"channel": channel, "post_id": pid, "text": text,
            "datetime": dt, "image_url": img, "has_video": False,
            "url": f"https://t.me/{channel}/{pid}"}


class TestParser(unittest.TestCase):
    def test_parse_fixture(self):
        posts = parse_preview(FIXTURE.read_bytes())
        self.assertEqual([p["post_id"] for p in posts], [3003, 3002, 3001])
        first = posts[-1]
        self.assertIn("RM277", first["text"])
        self.assertIn("\n", first["text"])
        self.assertEqual(first["image_url"],
                         "https://cdn4.telesco.pe/file/abc123.jpg")
        self.assertEqual(first["datetime"], "2026-12-10T10:00:00+00:00")
        self.assertTrue(posts[0]["has_video"])

    def test_block_page_raises(self):
        with self.assertRaises(ValueError):
            parse_preview(b"<html><body>blocked</body></html>")


class TestSkipAndCategorize(unittest.TestCase):
    def test_ads_and_clips_skipped(self):
        posts = parse_preview(FIXTURE.read_bytes())
        reasons = {p["post_id"]: tn.skip_reason(p) for p in posts}
        self.assertIsNone(reasons[3001])
        self.assertEqual(reasons[3002], "ad")
        self.assertEqual(reasons[3003], "entertainment")

    def test_categories(self):
        self.assertEqual(tn.categorize("Промокод на скин, gift code"),
                         "code")
        self.assertEqual(tn.categorize("Гайд: как получить оружие"),
                         "guide")
        self.assertEqual(tn.categorize("Обновление и баланс оружия"),
                         "update")
        self.assertEqual(tn.categorize("Событие и розыгрыш бандла"),
                         "event")
        self.assertEqual(tn.categorize("رویداد زمستانی بازی"), "event")
        self.assertEqual(tn.categorize("Просто новость дня"), "general")


class TestDedup(unittest.TestCase):
    def test_same_story_cross_language(self):
        ru = post("deltaforce_ru", 1,
                  "Баланс: точность RM277 с 44 до 50, магазин SVCH "
                  "с 20 до 25 в обновлении оружия игры.")
        fa = post("DeltaForceVam", 2,
                  "بالانس سلاح‌ها: دقت RM277 از 44 به 50 و خشاب SVCH "
                  "از 20 به 25 در به‌روزرسانی رسید.")
        self.assertTrue(tn.same_story(ru, fa))

    def test_unrelated_not_merged(self):
        a = post("deltaforcegameofficial", 1,
                 "Событие «Зима» с 11 декабря по 3 января, розыгрыш "
                 "легендарных скинов и праздничные режимы игры.")
        b = post("deltaforce_ru", 2,
                 "Баланс: точность RM277 с 44 до 50, магазин SVCH "
                 "с 20 до 25 в обновлении оружия игры.")
        self.assertFalse(tn.same_story(a, b))

    def test_primary_is_most_official(self):
        text = ("Обновление серверов Garena 14 декабря и 18 декабря "
                "для Европы и Америки, карты Operations.")
        groups = tn.group_posts([
            post("deltaforce_ru", 5, text),
            post("deltaforcegameofficial", 9, text),
        ])
        self.assertEqual(len(groups), 1)
        item = tn.story_to_item(groups[0])
        self.assertEqual(item["sources"][0]["channel"],
                         "deltaforcegameofficial")
        self.assertTrue(item["verified"])
        self.assertEqual(len(item["sources"]), 2)

    def test_disagreement_flagged_not_resolved(self):
        a = post("deltaforce_ru", 1,
                 "Событие: вход стоит 2 миллиона, награды 100 и 200 "
                 "токенов за участие в режиме игры сегодня.")
        b = post("DeltaForceVam", 2,
                 "رویداد: هزینه ورود 550 هزار است و جایزه 100 و 200 "
                 "توکن برای شرکت در حالت بازی امروز داده می‌شود.")
        dis = tn.find_disagreements([a, b])
        self.assertEqual(len(dis), 1)
        self.assertEqual(dis[0]["field"], "numbers")


class TestSummary(unittest.TestCase):
    def test_numbers_unchanged(self):
        text = ("Баланс оружия. Точность RM277 выросла с 44 до 50. "
                + "Подробности обновления ниже. " * 30)
        s = tn.extractive_summary(text)
        self.assertIn("44", s)
        self.assertIn("50", s)
        self.assertLessEqual(len(s), 301)

    def test_lang_detection(self):
        self.assertEqual(tn.detect_lang("رویداد زمستانی بازی دلتا فورس"),
                         "fa")
        self.assertEqual(tn.detect_lang("Обновление игры и баланс"), "ru")
        self.assertEqual(tn.detect_lang("Winter event update is live"),
                         "en")


class TestMerge(unittest.TestCase):
    def test_approval_and_polish_preserved(self):
        old = [dict(tn.story_to_item([post(
            "deltaforce_ru", 7,
            "Обновление серверов Garena 14 декабря и 18 декабря "
            "для Европы и Америки, карты Operations.")]),
            status="approved", title_fa="تیتر فارسی", summary_fa="خلاصه",
            image="assets/img/news/x.webp", image_credit="deltaforce_ru")]
        new = [tn.story_to_item([post(
            "deltaforce_ru", 7,
            "Обновление серверов Garena 14 декабря и 18 декабря "
            "для Европы и Америки, карты Operations.")])]
        for n in new:
            n.pop("_image_url", None)
        items, added, updated = tn.merge_items(old, new)
        self.assertEqual((added, updated), (0, 1))
        self.assertEqual(items[0]["status"], "approved")
        self.assertEqual(items[0]["title_fa"], "تیتر فارسی")
        self.assertEqual(items[0]["image"], "assets/img/news/x.webp")


class _FailFetcher:
    def fetch(self, url):
        raise FetchError("down")


class TestFailSafe(unittest.TestCase):
    def test_all_channels_down_keeps_old_data(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp) / "telegram-news.json"
            data.write_text('{"keep": true}\n', encoding="utf-8")
            code = tn.run(fetcher=_FailFetcher(), data_file=data)
            self.assertEqual(code, 1)
            self.assertEqual(data.read_text(encoding="utf-8"),
                             '{"keep": true}\n')

    def test_seed_data_validates(self):
        # The public feed no longer requires a minimum number of
        # approved stories: since 2026-12-23 fresh drafts publish
        # immediately as unverified «گزارش کانال» items, rejected
        # stories never publish, and the feed is capped at
        # PUBLIC_MAX_ITEMS. Assert that publishing behaviour on the
        # live seed data instead of the old approved-count floor,
        # which the correct pipeline no longer guarantees.
        from scripts.core import validate
        doc = json.loads((ROOT / "data" / "telegram-news.json")
                         .read_text(encoding="utf-8"))
        validate.check_or_raise(doc, tn.SCHEMA_FILE)
        items = doc["items"]
        self.assertLessEqual(len(items), tn.PUBLIC_MAX_ITEMS)
        for i in items:
            self.assertIn(i["status"], ("approved", "draft"))
            if i["status"] == "draft":
                self.assertFalse(i["verified"])
            self.assertTrue(i["sources"])
            for s in i["sources"]:
                self.assertTrue(s["url"].startswith("https://t.me/"))
            if i["image"]:
                self.assertFalse(i["image"].startswith("http"))


if __name__ == "__main__":
    unittest.main()


class TestFreshPublish(unittest.TestCase):
    def test_fresh_draft_publishes_unverified_old_and_rejected_do_not(self):
        from datetime import datetime, timedelta, timezone
        now = datetime.now(timezone.utc)
        def item(i, status, days):
            return {"id": i, "status": status, "category": "general",
                    "important": False, "verified": True,
                    "date": (now - timedelta(days=days)).strftime(
                        "%Y-%m-%dT%H:%M:%SZ"),
                    "title_fa": "", "title_en": "", "title_source": i,
                    "summary_fa": "", "summary_en": "",
                    "summary_source": i, "extra_detail": "",
                    "source_lang": "en", "needs_translation": False,
                    "image": None, "image_credit": None,
                    "sources": [{"channel": "c", "name_fa": "c",
                                 "name_en": "c", "official": True,
                                 "url": "https://t.me/c/1"}],
                    "disagreements": [], "sample": False}
        items = [item("fresh", "draft", 1), item("old", "draft", 60),
                 item("rej", "rejected", 1), item("ok", "approved", 10),
                 item("stale-ok", "approved", 90)]
        chans = [{"username": "c", "name_fa": "c", "name_en": "c",
                  "official": True, "url": "https://t.me/c",
                  "status": "ok", "fetched_at": "2026-12-23T00:00:00Z",
                  "posts": 1}]
        with tempfile.TemporaryDirectory() as td:
            doc = tn.publish(items, chans, Path(td) / "n.json",
                             Path(td) / "img", Path(td) / "dimg")
        got = {i["id"]: i for i in doc["items"]}
        self.assertEqual(set(got), {"fresh", "ok"})
        self.assertFalse(got["fresh"]["verified"])  # «گزارش کانال»


class TestSection1(unittest.TestCase):
    def test_coin_shop_ad_skipped(self):
        ad = post("deltaforcemobile", 99,
                  "МОНЕТЫ СТАЛИ ДОСТУПНЫ ВСЕМ Ведь на Donatov.net "
                  "самые низкие цены на Delta Coins #deltaforcemobile")
        self.assertEqual(tn.skip_reason(ad), "ad")
        self.assertTrue(tn.is_ad_text(ad["text"]))

    def test_translate_items_fills_fa_and_keeps_polish(self):
        item = tn.story_to_item([post(
            "deltaforce_ru", 5,
            "Событие с подарками в самом разгаре, делитесь "
            "подарками в комментариях игры сегодня.")])
        item.pop("_image_url", None)
        done = tn.translate_items(
            [item], translator=lambda text, lang: "ترجمهٔ فارسی")
        self.assertEqual(done, 1)
        self.assertEqual(item["title_fa"], "ترجمهٔ فارسی")
        self.assertTrue(item["summary_fa"])
        self.assertFalse(item["needs_translation"])
        # Second pass: polished/translated fields are not overwritten.
        done = tn.translate_items(
            [item], translator=lambda text, lang: "دیگر")
        self.assertEqual(done, 0)
        self.assertEqual(item["title_fa"], "ترجمهٔ فارسی")

    def test_translate_failure_keeps_original(self):
        item = tn.story_to_item([post(
            "deltaforce_ru", 6,
            "Обновление серверов и баланс оружия в игре "
            "на этой неделе для всех игроков.")])
        item.pop("_image_url", None)
        done = tn.translate_items([item], translator=lambda t, l: "")
        self.assertEqual(done, 0)
        self.assertEqual(item["title_fa"], "")
        self.assertTrue(item["needs_translation"])

    def test_short_summary_limit(self):
        self.assertLessEqual(len(tn.short_summary("слово " * 200)), 221)
