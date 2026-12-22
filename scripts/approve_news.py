#!/usr/bin/env python3
"""Delta Watch — approve/reject Telegram news drafts locally.

The no-backend approval flow: the pipeline writes every story into
the review archive drafts/telegram-news.json (not deployed); only
status="approved" stories are copied into the public
data/telegram-news.json (v48, audit sec#4), with their posters.
Spider reviews drafts (polishing title_fa/summary_fa/title_en/
summary_en if needed) and flips the status with this helper, or by
editing the JSON directly in the GitHub web UI. See
docs/telegram-news-fa.md (Persian, step by step).

Usage:
  python3 scripts/approve_news.py --list
  python3 scripts/approve_news.py --approve tg-deltaforce_ru-2070
  python3 scripts/approve_news.py --reject  tg-deltaforce_ru-2070
  python3 scripts/approve_news.py --approve-all
"""

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts.core import validate as _validate  # noqa: E402
from scripts.core.write import atomic_write, canonical_json  # noqa: E402
from scripts.telegram_news import (  # noqa: E402
    ARCHIVE_FILE, DATA_FILE, SCHEMA_FILE, build_document, load_archive,
    publish)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--list", action="store_true", help="list drafts")
    ap.add_argument("--approve", metavar="ID")
    ap.add_argument("--reject", metavar="ID")
    ap.add_argument("--approve-all", action="store_true")
    args = ap.parse_args(argv)

    doc = load_archive(ARCHIVE_FILE, DATA_FILE)
    if not doc:
        print(f"no readable {ARCHIVE_FILE} or {DATA_FILE}")
        return 1
    items = doc.get("items", [])

    if args.list or not (args.approve or args.reject or args.approve_all):
        drafts = [i for i in items if i.get("status") == "draft"]
        print(f"{len(drafts)} draft(s), "
              f"{sum(1 for i in items if i.get('status') == 'approved')} "
              "approved")
        for i in drafts:
            title = i.get("title_fa") or i.get("title_source") or ""
            flag = " [اختلاف عددی!]" if i.get("disagreements") else ""
            print(f"  {i['id']}  [{i['category']}] {title[:70]}{flag}")
            print(f"      {i['sources'][0]['url']}")
        return 0

    changed = 0
    for item in items:
        if args.approve_all and item.get("status") == "draft":
            item["status"] = "approved"
            changed += 1
        elif args.approve and item["id"] == args.approve:
            item["status"] = "approved"
            changed += 1
        elif args.reject and item["id"] == args.reject:
            item["status"] = "rejected"
            changed += 1
    if not changed:
        print("nothing matched; run --list to see draft ids")
        return 1
    new_doc = build_document(items, doc.get("channels", []))
    _validate.check_or_raise(new_doc, SCHEMA_FILE)
    ARCHIVE_FILE.parent.mkdir(parents=True, exist_ok=True)
    atomic_write(ARCHIVE_FILE, canonical_json(new_doc))
    publish(items, doc.get("channels", []), DATA_FILE)
    print(f"updated {changed} item(s); commit + push to publish "
          "(git add -A data/telegram-news.json drafts/ web/assets/img/news)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
