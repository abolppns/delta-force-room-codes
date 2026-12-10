"""Delta Force Tracker — Steam News API adapter (Phase 3).

Source: https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/
  ?appid=2507950 (Delta Force on Steam, app 2507950).
Public JSON API, no key, no login. Terms: LOW (100k calls/day; we make
~4). The API Terms license this use; the robots.txt Disallow on
api.steampowered.com is a crawler rule, not an API ban — see
docs/SOURCES.md.

Only official announcements are kept (feed_type == 1, the Steam
Community Announcements feed). External feeds (fansites, press) are
dropped, so the page never shows third-party rumours as official news.
An item is accepted only with a title, a URL, and a date. The summary
is the API text with HTML stripped, collapsed to one line, cut to ~600
characters at a word boundary. `kind` is a best-effort label guessed
from the title (event / update / news) — never presented as official
metadata. The stable id is the Steam announcement id (the trailing
number of the URL).
"""

import datetime
import html as html_lib
import json
import re

from .base import BaseAdapter
from .common import now_iso

EVENT_WORDS = [
    "event", "draw", "collab", "tournament", "lottery", "celebrat",
    "challenge", "rally", "happy hour", "giveaway", "award", "season",
]
UPDATE_WORDS = [
    "update", "patch", "version", "balance", "bug fix", "hotfix",
    "maintenance", "dev blog",
]

MIN_OFFICIAL_ITEMS = 10  # registry expected_counts.items
KEEP_ITEMS = 20


def clean_text(text):
    text = html_lib.unescape(text or "")
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r",([A-Za-z])", r", \1", text)
    return re.sub(r"\s+", " ", text).strip()


def summarize(text, limit=600):
    text = clean_text(text)
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0]
    return cut.rstrip() + "…"


def classify(title):
    low = title.lower()
    if any(w in low for w in EVENT_WORDS):
        return "event"
    if any(w in low for w in UPDATE_WORDS):
        return "update"
    return "news"


def stable_id(url, title, date):
    """Steam announcement id (trailing number of the URL), else a slug."""
    m = re.search(r"(\d+)(?:[/?#]|$)", url or "")
    if m:
        return m.group(1)
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40]
    return f"{slug}-{date[:10]}"


class SteamNewsAdapter(BaseAdapter):
    source_id = "steam-news"
    kind = "news"

    def parse(self, raw):
        try:
            data = json.loads(raw.decode("utf-8", errors="replace"))
        except ValueError as exc:
            raise ValueError(f"Steam API returned invalid JSON: {exc}") from exc
        raw_items = (data.get("appnews") or {}).get("newsitems") or []
        items = []
        for raw_item in raw_items:
            if raw_item.get("feed_type") != 1:
                continue
            title = clean_text(raw_item.get("title"))
            url = (raw_item.get("url") or "").strip()
            stamp = raw_item.get("date")
            if not title or not url or not stamp:
                continue
            try:
                date = datetime.datetime.fromtimestamp(
                    int(stamp), tz=datetime.timezone.utc)
            except (TypeError, ValueError):
                continue
            summary = summarize(raw_item.get("contents") or "")
            if not summary:
                continue
            items.append({
                "id": stable_id(url, title, date.strftime("%Y-%m-%dT%H:%M:%SZ")),
                "title": title,
                "date": date.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "url": url,
                "summary": summary,
                "kind": classify(title),
                "feed": raw_item.get("feedlabel") or "Community Announcements",
            })
        items.sort(key=lambda i: i["date"], reverse=True)
        metadata = {"fetched_at": now_iso(), "source_date": None}
        return items, metadata

    def normalize(self, items):
        return items[:KEEP_ITEMS]
