#!/usr/bin/env python3
"""Delta Force Tracker — RSS feed generator (Phase 5).

Reads the v1 JSON feeds and writes RSS 2.0 files:

  data/news-feed.json    -> feeds/news.xml      (latest official news)
  data/weapons-feed.json -> feeds/weapons.xml   (new weapons only)

Stdlib only. Writes are atomic and only happen when the content
actually changed (no meaningless commits). Exits non-zero if a feed
file is missing or fails schema validation — the caller (GitHub
Actions) must not publish a broken feed.

Usage:
  python3 scripts/generate_feeds.py [--data-dir data] [--out-dir feeds]
                                     [--site-url URL]
"""

import argparse
import json
import os
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from scripts.core.validate import check_or_raise  # noqa: E402
from scripts.core.write import atomic_write  # noqa: E402

SITE_URL = "https://abolppns.github.io/delta-force-room-codes"


def rfc822(iso):
    try:
        dt = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt.astimezone(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S +0000")


def rss_document(title, link, description, items):
    rss = ET.Element("rss", {"version": "2.0"})
    channel = ET.SubElement(rss, "channel")
    for tag, text in (("title", title), ("link", link),
                      ("description", description), ("language", "en")):
        node = ET.SubElement(channel, tag)
        node.text = text
    for item in items:
        entry = ET.SubElement(channel, "item")
        for tag, text in (("title", item["title"]), ("link", item["link"]),
                          ("description", item["description"])):
            node = ET.SubElement(entry, tag)
            node.text = text
        if item.get("pubDate"):
            node = ET.SubElement(entry, "pubDate")
            node.text = item["pubDate"]
        node = ET.SubElement(entry, "guid", {"isPermaLink": "false"})
        node.text = item["guid"]
    ET.indent(rss, space="  ")
    return b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(
        rss, encoding="utf-8")


def load_feed(data_dir, name):
    path = os.path.join(data_dir, name + ".json")
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    schema = os.path.join(os.path.dirname(os.path.dirname(
        os.path.abspath(__file__))), "schemas", name + ".schema.json")
    check_or_raise(data, schema)
    return data


def news_items(data):
    out = []
    for item in data.get("items", []):
        out.append({
            "title": item["title"],
            "link": item["url"],
            "description": item.get("summary") or item["title"],
            "pubDate": rfc822(item["date"]),
            "guid": "news-" + str(item["id"]),
        })
    return out


def weapons_items(data):
    out = []
    by_slug = {w["slug"]: w for w in data.get("weapons", [])}
    for slug in data.get("new_weapons", []):
        weapon = by_slug.get(slug)
        if not weapon:
            continue
        out.append({
            "title": "New weapon: " + weapon["name"],
            "link": SITE_URL + "/weapons.html",
            "description": (weapon["name"] + " (" +
                            weapon.get("class", "other") + ")" +
                            (" — Season: " + weapon["season"]
                             if weapon.get("season") else "") +
                            ". See its top build on the Weapons page."),
            "pubDate": rfc822(data.get("generated_at") or ""),
            "guid": "weapon-" + slug,
        })
    return out


def write_if_changed(path, payload):
    try:
        with open(path, "rb") as fh:
            if fh.read() == payload:
                print(f"unchanged {path}")
                return False
    except FileNotFoundError:
        pass
    atomic_write(path, payload)
    print(f"wrote {path} ({len(payload)} bytes)")
    return True


def main():
    global SITE_URL
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", default="data")
    parser.add_argument("--out-dir", default="feeds")
    parser.add_argument("--site-url", default=SITE_URL)
    args = parser.parse_args()
    SITE_URL = args.site_url.rstrip("/")

    os.makedirs(args.out_dir, exist_ok=True)
    changed = False

    news = load_feed(args.data_dir, "news-feed")
    changed |= write_if_changed(
        os.path.join(args.out_dir, "news.xml"),
        rss_document("Delta Force Tracker — News",
                     SITE_URL + "/news.html",
                     "Official Delta Force announcements, refreshed automatically.",
                     news_items(news)))

    weapons = load_feed(args.data_dir, "weapons-feed")
    changed |= write_if_changed(
        os.path.join(args.out_dir, "weapons.xml"),
        rss_document("Delta Force Tracker — New weapons",
                     SITE_URL + "/weapons.html",
                     "New Delta Force weapons as they appear in the catalogue.",
                     weapons_items(weapons)))

    print("changed" if changed else "no changes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
