#!/usr/bin/env python3
"""Fetch Delta Force official news/events from the Steam News API and write news-feed.json.

Stdlib only — no third-party packages, no secrets, no API keys.
Source (public, no login, no key):
  https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2507950
  (Delta Force on Steam, app 2507950)

Rules:
  * Only official announcements are kept (feed_type == 1, the Steam
    Community Announcements feed). External feeds (fansites, press) are
    dropped, so the page never shows third-party rumours as official news.
  * An item is only accepted when it has a title, a URL and a date.
  * The summary is the API text, stripped of any HTML, collapsed to one
    line and cut to ~600 characters at a word boundary.
  * kind is a best-effort label for the page (event / update / news),
    guessed from the title; it is never presented as official metadata.
  * On any failure (HTTP error, bad JSON, fewer than 5 official items)
    the script writes nothing and exits non-zero, so the previous
    news-feed.json stays in place.
"""

import argparse
import datetime
import html as html_lib
import json
import re
import sys
import urllib.request

APPID = 2507950
API_URL = (
    "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/"
    "?appid={appid}&count={count}&maxlength={maxlength}&format=json"
)
USER_AGENT = "delta-force-room-codes-feed/1.0 (news; +https://github.com/abolppns/delta-force-room-codes)"

EVENT_WORDS = [
    "event", "draw", "collab", "tournament", "lottery", "celebrat",
    "challenge", "rally", "happy hour", "giveaway", "award", "season",
]
UPDATE_WORDS = [
    "update", "patch", "version", "balance", "bug fix", "hotfix",
    "maintenance", "dev blog",
]

MIN_OFFICIAL_ITEMS = 5


def fetch_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        if resp.status != 200:
            raise RuntimeError("Steam API HTTP %s" % resp.status)
        return json.load(resp)


def clean_text(text):
    text = html_lib.unescape(text or "")
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r",([A-Za-z])", r", \1", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default="news-feed.json")
    parser.add_argument("--count", type=int, default=50)
    parser.add_argument("--maxlength", type=int, default=2000)
    parser.add_argument("--keep", type=int, default=20)
    args = parser.parse_args()

    try:
        data = fetch_json(API_URL.format(
            appid=APPID, count=args.count, maxlength=args.maxlength))
    except Exception as exc:  # noqa: BLE001 - report and keep old file
        print("error: cannot fetch Steam news API: %s" % exc, file=sys.stderr)
        return 1

    raw_items = (data.get("appnews") or {}).get("newsitems") or []
    items = []
    for raw in raw_items:
        if raw.get("feed_type") != 1:
            continue
        title = clean_text(raw.get("title"))
        url = (raw.get("url") or "").strip()
        stamp = raw.get("date")
        if not title or not url or not stamp:
            continue
        try:
            date = datetime.datetime.fromtimestamp(
                int(stamp), tz=datetime.timezone.utc)
        except (TypeError, ValueError):
            continue
        summary = summarize(raw.get("contents") or "")
        if not summary:
            continue
        items.append({
            "title": title,
            "date": date.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "url": url,
            "summary": summary,
            "kind": classify(title),
            "feed": raw.get("feedlabel") or "Community Announcements",
        })

    if len(items) < MIN_OFFICIAL_ITEMS:
        print("error: only %d official items, refusing to write"
              % len(items), file=sys.stderr)
        return 1

    items.sort(key=lambda i: i["date"], reverse=True)
    items = items[:args.keep]
    now = datetime.datetime.now(datetime.timezone.utc)
    out = {
        "updated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "Steam News API, official Delta Force announcements (app 2507950)",
        "status": "verified",
        "counts": {
            "items": len(items),
            "events": sum(1 for i in items if i["kind"] == "event"),
            "updates": sum(1 for i in items if i["kind"] == "update"),
        },
        "items": items,
    }
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=2, sort_keys=True)
        fh.write("\n")
    print("wrote %s: %d official items, newest %s"
          % (args.out, len(items), items[0]["date"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
