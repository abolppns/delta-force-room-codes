#!/usr/bin/env python3
"""Delta Force Tracker — Telegram news pipeline.

Reads the six public channels (scripts/adapters/telegram.py) through
Telegram's public preview https://t.me/s/<channel> — no login, no
joining, no server, no secrets — and maintains data/telegram-news.json.

Flow (every 6h in .github/workflows/update-telegram-news.yml):

  fetch (polite, rate-limited) -> parse -> skip ads/clips (logged)
  -> categorise -> de-duplicate across channels (one story, primary =
  most official channel, the rest listed as sources, number/date
  disagreements flagged, never silently resolved) -> extractive
  draft summary -> download poster locally (WebP, size-capped,
  credited; never hotlinked) -> merge into data/telegram-news.json
  as status="draft".

Only status="approved" items render on the site. Spider approves
drafts with scripts/approve_news.py or by editing the JSON in the
GitHub web UI (docs/telegram-news-fa.md).

SUMMARY LIMITATION (honest, by design): GitHub Actions has no LLM
API key, so the pipeline cannot write a real Persian/English summary.
It produces an *extractive* draft: the post's own first sentences,
cleaned, with names/numbers/dates/codes byte-for-byte unchanged, in
summary_source (+ summary_fa / summary_en filled only when the post
itself is already in that language). Spider or an AI polishes
title_fa/title_en/summary_fa/summary_en during the draft stage;
polished fields are preserved across runs and never overwritten.
Unverified (non-official) items are labelled «گزارش کانال» /
"channel report" on the site; the original post is always linked.

FAIL-SAFE: if every channel fails, parsing yields nothing, or the
merged document fails schema validation, the old data file is kept
untouched and the exit code is non-zero. A partial failure (some
channels down) still merges what arrived, logs loudly, and exits 0 —
old items are never deleted by a fetch, so nothing already approved
can disappear because a channel was unreachable.

Usage:
  python3 scripts/telegram_news.py                 # normal update
  python3 scripts/telegram_news.py --backfill-days 30 --max-items 40
  python3 scripts/telegram_news.py --no-images     # text only
"""

import argparse
import hashlib
import io
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts.adapters.telegram import (  # noqa: E402
    CHANNELS, CHANNEL_BY_USERNAME, oldest_post_id, parse_preview,
    preview_url)
from scripts.adapters.common import now_iso  # noqa: E402
from scripts.core import validate as _validate  # noqa: E402
from scripts.core.http import FetchError, PoliteFetcher  # noqa: E402
from scripts.core.write import atomic_write, canonical_json, read_json  # noqa: E402

DATA_FILE = ROOT / "data" / "telegram-news.json"
SCHEMA_FILE = ROOT / "schemas" / "telegram-news.schema.json"
IMG_DIR = ROOT / "web" / "assets" / "img" / "news"
IMG_URL_PREFIX = "assets/img/news/"

USER_AGENT = ("DeltaForceTracker/1.0 "
              "(+https://github.com/abolppns/delta-force-room-codes)")

MAX_ITEMS = 200          # archive cap (approved/sample kept first)
MAX_IMAGE_BYTES = 120_000
MAX_IMAGE_WIDTH = 800
BACKFILL_IMAGE_WIDTH = 640
DEDUP_WINDOW_HOURS = 96

CATEGORIES = ("event", "update", "code", "guide", "general")

# --- categorisation keywords (RU / EN / FA; substring, lowercased) ---
_CATEGORY_WORDS = {
    "code": ["промокод", "код на", "gift code", "redeem", "promo code",
             "کد هدیه", "کد رایگان"],
    "guide": ["гайд", "руководство", "как получить", "советы", "tips",
              "guide", "how to", "آموزش", "راهنما"],
    "update": ["обновление", "патч", "баланс", "хотфикс", "сервер",
               "технические работы", "update", "patch", "balance",
               "hotfix", "maintenance", "به‌روزرسانی", "بالانس",
               "سرور", "تغییر"],
    "event": ["событие", "ивент", "розыгрыш", "бандл", "набор", "event",
              "draw", "bundle", "giveaway", "رویداد", "قرعه", "باندل",
              "جشن"],
}

# --- skip rules: ads and entertainment clips (logged, never silent) --
_AD_WORDS = ["продам", "продажа аккаунт", "продаю аккаунт", "куплю аккаунт",
             "реклама", "buy account", "sell account", "فروش اکانت",
             "فروش حساب", "خرید اکانت", "تبلیغ"]
_CLIP_WORDS = ["мем", "клип", "смешно", "funny", "meme", "کلیپ", "طنز"]


def log(msg):
    print(f"[telegram-news] {msg}", flush=True)


# ---------------------------------------------------------------- text

def clean_text(text):
    """Whitespace-only cleanup. Names/numbers/dates/codes untouched."""
    text = re.sub(r"[ \t]+", " ", text or "")
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def detect_lang(text):
    """'fa' (Persian/Arabic script), 'ru' (Cyrillic), 'en', or 'other'."""
    counts = {"fa": 0, "ru": 0, "en": 0}
    for ch in text or "":
        o = ord(ch)
        if 0x0600 <= o <= 0x06FF:
            counts["fa"] += 1
        elif 0x0400 <= o <= 0x04FF:
            counts["ru"] += 1
        elif ch.isascii() and ch.isalpha():
            counts["en"] += 1
    best = max(counts, key=counts.get)
    return best if counts[best] >= 10 else "other"


def extractive_summary(text, limit=300):
    """First sentences of the post itself, cut at a sentence/word edge."""
    flat = re.sub(r"\s+", " ", clean_text(text)).strip()
    if len(flat) <= limit:
        return flat
    cut = flat[:limit]
    for sep in (". ", "! ", "? ", "۔ ", "… "):
        idx = cut.rfind(sep)
        if idx >= limit // 2:
            return cut[:idx + 1].strip()
    return cut.rsplit(" ", 1)[0].rstrip() + "…"


def extractive_title(text, limit=90):
    first = clean_text(text).split("\n")[0].strip()
    first = re.split(r"(?<=[.!?؟])\s", first)[0].strip()
    if len(first) <= limit:
        return first
    return first[:limit].rsplit(" ", 1)[0].rstrip() + "…"


def categorize(text):
    low = (text or "").lower()
    for cat in ("code", "guide", "update", "event"):
        if any(w in low for w in _CATEGORY_WORDS[cat]):
            return cat
    return "general"


def skip_reason(post):
    """None to keep; otherwise why this post is not news."""
    text = clean_text(post.get("text"))
    low = text.lower()
    if any(w in low for w in _AD_WORDS):
        return "ad"
    if any(w in low for w in _CLIP_WORDS):
        return "entertainment"
    if len(text) < 40:
        return "too-short/clip" if post.get("has_video") else "too-short"
    if not post.get("datetime"):
        return "no-datetime"
    return None


# ---------------------------------------------------------------- dedup

def _tokens(text):
    return set(re.findall(r"[^\W_]{3,}", (text or "").lower(),
                          flags=re.UNICODE))


def _key_tokens(text):
    """Cross-language anchors: numbers + Latin names (weapons, maps).

    The same story in Russian and Persian shares almost no words, but
    it shares its numbers and Latin proper names (RM277, Garena, M7).
    """
    nums = set(re.findall(r"[0-9]+(?:[.,][0-9]+)?", text or ""))
    latin = {t for t in re.findall(r"[A-Za-z][A-Za-z0-9\-]{2,}", text or "")
             if any(c.isupper() or c.isdigit() for c in t)}
    return nums, {t.lower() for t in latin}


def _parse_dt(value):
    try:
        dt = datetime.fromisoformat((value or "").replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def same_story(a, b):
    """True when two posts (any channels/languages) tell one story."""
    if a.get("image_url") and a["image_url"] == b.get("image_url"):
        return True
    da, db = _parse_dt(a.get("datetime")), _parse_dt(b.get("datetime"))
    if da and db and abs((da - db).total_seconds()) > \
            DEDUP_WINDOW_HOURS * 3600:
        return False
    ta, tb = _tokens(a.get("text")), _tokens(b.get("text"))
    if ta and tb and len(ta & tb) / max(1, len(ta | tb)) >= 0.30:
        return True
    nums_a, lat_a = _key_tokens(a.get("text"))
    nums_b, lat_b = _key_tokens(b.get("text"))
    # Ubiquitous tokens carry no signal: every post says Delta Force
    # and most carry a year or a small count.
    stop = {"delta", "force", "mobile", "operations", "warfare"}
    lat_a, lat_b = lat_a - stop, lat_b - stop
    nums_a = {n for n in nums_a if n not in ("2025", "2026")}
    nums_b = {n for n in nums_b if n not in ("2025", "2026")}
    shared_lat = len(lat_a & lat_b)
    shared_num = len(nums_a & nums_b)
    if categorize(a.get("text")) != categorize(b.get("text")):
        return False
    # Cross-language match needs real anchors: >=2 shared Latin names
    # (RM277 + SVCH) with >=2 shared numbers, or >=3 shared names.
    return (shared_lat >= 2 and shared_num >= 2) or shared_lat >= 3


def find_disagreements(posts):
    """Flag number sets that differ between channels. Never resolve."""
    per_channel = {}
    for p in posts:
        nums, _ = _key_tokens(p.get("text"))
        if nums:
            per_channel[p["channel"]] = sorted(nums)
    if len(per_channel) < 2:
        return []
    sets = [set(v) for v in per_channel.values()]
    if all(s == sets[0] for s in sets):
        return []
    # Only flag when no channel's numbers are a subset of another's
    # (extra detail is merging, contradiction is a disagreement).
    for i, s in enumerate(sets):
        for j, t in enumerate(sets):
            if i != j and s < t:
                break
        else:
            continue
        break
    else:
        return [{"field": "numbers",
                 "values": {k: per_channel[k]
                            for k in sorted(per_channel)}}]
    return []


def group_posts(posts):
    """Cluster posts into stories; primary = most official channel."""
    groups = []
    for post in sorted(posts, key=lambda p: p.get("datetime") or "",
                       reverse=True):
        for group in groups:
            # Representative-only matching (the group's first/newest
            # post): matching any member chains unrelated posts into
            # one giant story through pairwise coincidences.
            if same_story(post, group[0]):
                group.append(post)
                break
        else:
            groups.append([post])
    stories = []
    for group in groups:
        def rank(p):
            ch = CHANNEL_BY_USERNAME.get(p["channel"].lower(), {})
            return (ch.get("priority", 99), p["post_id"])
        group.sort(key=rank)
        stories.append(group)
    return stories


# ---------------------------------------------------------------- items

def story_to_item(group):
    primary = group[0]
    ch = CHANNEL_BY_USERNAME.get(primary["channel"].lower(), {})
    text = clean_text(primary.get("text"))
    lang = detect_lang(text)
    title = extractive_title(text)
    summary = extractive_summary(text)
    # Merge extra detail: longest other-channel text, kept verbatim.
    extra = ""
    for p in group[1:]:
        t = clean_text(p.get("text"))
        if len(t) > len(extra) and t != text:
            extra = t
    category = categorize(text)
    if category == "general" and extra:
        category = categorize(extra)
    sources = []
    for p in group:
        c = CHANNEL_BY_USERNAME.get(p["channel"].lower(), {})
        sources.append({
            "channel": p["channel"],
            "name_fa": c.get("name_fa", p["channel"]),
            "name_en": c.get("name_en", p["channel"]),
            "url": p["url"],
            "official": bool(c.get("official")),
        })
    dt = _parse_dt(primary.get("datetime"))
    return {
        "id": f"tg-{primary['channel'].lower()}-{primary['post_id']}",
        "status": "draft",
        "category": category,
        "important": bool(ch.get("official")) or len(group) >= 3,
        "verified": bool(ch.get("official")),
        "date": dt.strftime("%Y-%m-%dT%H:%M:%SZ") if dt else None,
        "title_fa": title if lang == "fa" else "",
        "title_en": title if lang == "en" else "",
        "title_source": title,
        "summary_fa": summary if lang == "fa" else "",
        "summary_en": summary if lang == "en" else "",
        "summary_source": summary,
        "extra_detail": extractive_summary(extra, 400) if extra else "",
        "source_lang": lang,
        "needs_translation": lang not in ("fa", "en"),
        "image": None,
        "image_credit": None,
        "_image_url": primary.get("image_url") or next(
            (p["image_url"] for p in group if p.get("image_url")), None),
        "sources": sources,
        "disagreements": find_disagreements(group),
        "sample": False,
    }


# ---------------------------------------------------------------- images

def save_image(fetcher, url, item_id, max_width=MAX_IMAGE_WIDTH):
    """Download + shrink a poster locally. Returns site-relative path.

    WebP via Pillow when available (the workflow installs it); without
    Pillow the original is kept only if already small. Never hotlink:
    on any failure the item simply has no image and the page shows
    the section's default local banner.
    """
    try:
        raw = fetcher.fetch(url)
    except FetchError as exc:
        log(f"image fetch failed for {item_id}: {exc}")
        return None
    if len(raw) > 4_000_000:
        log(f"image too large ({len(raw)} B) for {item_id}; skipped")
        return None
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    try:
        from PIL import Image
    except ImportError:
        if len(raw) <= MAX_IMAGE_BYTES and \
                raw[:3] == b"\xff\xd8\xff":
            name = f"{item_id}.jpg"
            (IMG_DIR / name).write_bytes(raw)
            return IMG_URL_PREFIX + name
        log(f"Pillow unavailable and image not small JPEG; "
            f"skipped for {item_id}")
        return None
    try:
        img = Image.open(io.BytesIO(raw)).convert("RGB")
    except Exception as exc:  # corrupt/unsupported image: skip, not fatal
        log(f"image decode failed for {item_id}: {exc}")
        return None
    if img.width > max_width:
        img = img.resize((max_width,
                          max(1, round(img.height * max_width / img.width))),
                         Image.LANCZOS)
    name = f"{item_id}.webp"
    for quality in (72, 60, 48, 36):
        buf = io.BytesIO()
        img.save(buf, "WEBP", quality=quality, method=6)
        if buf.tell() <= MAX_IMAGE_BYTES or quality == 36:
            (IMG_DIR / name).write_bytes(buf.getvalue())
            return IMG_URL_PREFIX + name
    return None


# ---------------------------------------------------------------- merge

_PRESERVE = ("status", "title_fa", "title_en", "summary_fa",
             "summary_en", "important", "sample")


def merge_items(old_items, new_items):
    """Merge fresh stories into the archive.

    A story is "the same" when ids match or any source post URL
    overlaps. Human decisions survive: status (approved/rejected),
    polished FA/EN title+summary, important flag, sample marker.
    Old items are never deleted here.
    """
    by_url = {}
    for item in old_items:
        for s in item.get("sources", []):
            by_url[s["url"]] = item
    merged = {item["id"]: item for item in old_items}
    added = updated = 0
    for new in new_items:
        old = merged.get(new["id"]) or next(
            (by_url[s["url"]] for s in new["sources"] if s["url"] in by_url),
            None)
        if old is None:
            merged[new["id"]] = new
            added += 1
            continue
        keep = {k: old.get(k) for k in _PRESERVE}
        if old.get("status") == "approved":
            # A human-approved category is not re-guessed by keywords.
            keep["category"] = old.get("category")
        # Polished text wins; empty old fields take the fresh draft.
        for k in ("title_fa", "title_en", "summary_fa", "summary_en"):
            if not keep.get(k):
                keep[k] = new.get(k, "")
        if old.get("image"):
            new["image"] = old["image"]
            new["image_credit"] = old.get("image_credit")
        new["id"] = old["id"]
        new.update(keep)
        merged[old["id"]] = new
        updated += 1
    items = list(merged.values())
    # Cap: approved/sample first, then newest drafts.
    items.sort(key=lambda i: (i.get("status") == "approved"
                              or i.get("sample"),
                              i.get("date") or ""), reverse=True)
    items = items[:MAX_ITEMS]
    items.sort(key=lambda i: i.get("date") or "", reverse=True)
    return items, added, updated


def build_document(items, channel_status):
    counts = {c: 0 for c in CATEGORIES}
    approved = draft = 0
    for i in items:
        if i.get("status") == "approved":
            approved += 1
            counts[i["category"]] = counts.get(i["category"], 0) + 1
        elif i.get("status") == "draft":
            draft += 1
    return {
        "schema_version": 1,
        "generated_at": now_iso(),
        "channels": channel_status,
        "counts": {"approved": approved, "draft": draft, **counts},
        "items": items,
    }


# ---------------------------------------------------------------- fetch

def fetch_channel(fetcher, channel, backfill_days=None, max_pages=6):
    """Posts from one channel; paginates ?before= only for backfill."""
    posts, before, pages = [], None, 0
    cutoff = None
    if backfill_days:
        cutoff = datetime.now(timezone.utc) - timedelta(days=backfill_days)
    while True:
        raw = fetcher.fetch(preview_url(channel["username"], before))
        page = parse_preview(raw)
        posts.extend(page)
        pages += 1
        if not backfill_days or pages >= max_pages:
            break
        oldest = min((_parse_dt(p["datetime"]) for p in page
                      if p.get("datetime")), default=None)
        if oldest is None or oldest <= cutoff:
            break
        before = oldest_post_id(page)
    if cutoff:
        posts = [p for p in posts
                 if (_parse_dt(p.get("datetime")) or cutoff) >= cutoff]
    # De-dup by post id (pages can overlap), keep channel spelling ours.
    seen, unique = set(), []
    for p in posts:
        if p["post_id"] in seen:
            continue
        seen.add(p["post_id"])
        p["channel"] = channel["username"]
        p["url"] = f"https://t.me/{channel['username']}/{p['post_id']}"
        unique.append(p)
    return unique


def run(fetcher=None, backfill_days=None, max_items=None,
        with_images=True, data_file=DATA_FILE):
    fetcher = fetcher or PoliteFetcher(USER_AGENT, timeout=20,
                                       retries=2, delay=2.0)
    all_posts, channel_status, failures = [], [], 0
    for channel in CHANNELS:
        entry = {"username": channel["username"],
                 "name_fa": channel["name_fa"],
                 "name_en": channel["name_en"],
                 "official": channel["official"],
                 "url": f"https://t.me/{channel['username']}",
                 "status": "ok", "fetched_at": now_iso(), "posts": 0}
        try:
            posts = fetch_channel(fetcher, channel, backfill_days)
            entry["posts"] = len(posts)
            all_posts.extend(posts)
            log(f"{channel['username']}: {len(posts)} posts")
        except (FetchError, ValueError) as exc:
            failures += 1
            entry["status"] = "failed"
            log(f"WARNING {channel['username']} failed: {exc}")
        channel_status.append(entry)

    if failures == len(CHANNELS) or not all_posts:
        log("ERROR: no channel produced posts; keeping old data")
        return 1

    kept, skipped = [], {}
    for post in all_posts:
        reason = skip_reason(post)
        if reason:
            skipped[reason] = skipped.get(reason, 0) + 1
            log(f"skip [{reason}] {post['url']}")
        else:
            kept.append(post)
    log(f"kept {len(kept)} posts, skipped {sum(skipped.values())} "
        f"{skipped or ''}")
    if not kept:
        log("ERROR: every post was skipped; keeping old data")
        return 1

    stories = group_posts(kept)
    new_items = [story_to_item(g) for g in stories]
    if backfill_days:
        # Archive backfill: important stories only, hard cap.
        new_items = [i for i in new_items
                     if i["important"] or i["category"] in
                     ("event", "update", "code")]
        new_items.sort(key=lambda i: i["date"] or "", reverse=True)
        new_items = new_items[:max_items or 40]
    log(f"{len(kept)} posts -> {len(new_items)} stories")

    old_doc = read_json(data_file) or {}
    old_items = old_doc.get("items", []) if isinstance(old_doc, dict) else []
    old_approved = sum(1 for i in old_items
                       if i.get("status") == "approved")

    # Images only for stories we don't already have a poster for.
    known_urls = {s["url"] for i in old_items if i.get("image")
                  for s in i.get("sources", [])}
    total_image_bytes = 0
    for item in new_items:
        url = item.pop("_image_url", None)
        if not url or not with_images:
            continue
        if any(s["url"] in known_urls for s in item["sources"]):
            continue
        path = save_image(fetcher, url, item["id"],
                          BACKFILL_IMAGE_WIDTH if backfill_days
                          else MAX_IMAGE_WIDTH)
        if path:
            item["image"] = path
            item["image_credit"] = item["sources"][0]["channel"]
            total_image_bytes += (ROOT / "web" / path).stat().st_size
    for item in new_items:
        item.pop("_image_url", None)
    log(f"new poster bytes: {total_image_bytes}")

    items, added, updated = merge_items(old_items, new_items)
    new_approved = sum(1 for i in items if i.get("status") == "approved")
    if new_approved < old_approved:
        log("ERROR: merge would drop approved items; keeping old data")
        return 1
    doc = build_document(items, channel_status)
    try:
        _validate.check_or_raise(doc, SCHEMA_FILE)
    except Exception as exc:
        log(f"ERROR: schema validation failed, keeping old data: {exc}")
        return 1
    if canonical_json(doc) == canonical_json(old_doc):
        log("no change; nothing written")
        return 0
    atomic_write(data_file, canonical_json(doc))
    log(f"wrote {data_file.name}: +{added} new, {updated} updated, "
        f"{doc['counts']}")
    if failures:
        log(f"note: {failures} channel(s) failed this run; "
            "their old items were kept")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--backfill-days", type=int, default=None,
                    help="also paginate back this many days "
                         "(important stories only)")
    ap.add_argument("--max-items", type=int, default=40,
                    help="backfill cap (default 40)")
    ap.add_argument("--no-images", action="store_true")
    args = ap.parse_args(argv)
    if args.backfill_days is not None and not 1 <= args.backfill_days <= 90:
        ap.error("--backfill-days must be 1..90")
    return run(backfill_days=args.backfill_days,
               max_items=args.max_items,
               with_images=not args.no_images)


if __name__ == "__main__":
    sys.exit(main())
