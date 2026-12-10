"""Delta Force Tracker — v0 compatibility mirror (Phase 3).

The live v0 page (Delta_Force_Data_Sources_v2.html) reads the feed files
from the repo root in the v0 shape. The rebuild writes v1 files under
data/, but until Phase 7 replaces the page, the runner also writes a
v0-shaped mirror at the repo root from the same voted data — so the live
page keeps refreshing during the transition instead of going stale.

The mirrors are generated files, not a second source of truth: they are
rewritten from the v1 data on every v1 write, and deleted in Phase 7
together with the old scripts and the old page.
"""

ROTATION_NOTE = (
    "Codes rotate daily; the exact reset time is not officially published "
    "(observed around midnight UTC). Never treat a reset hour as fact."
)


def room_codes_v0(v1):
    """v1 room-codes dict -> v0 room-codes.json shape."""
    sources = [s["id"] for s in v1.get("sources", [])]
    source = " + ".join(sources) if sources else ""
    return {
        "updated_at": v1["generated_at"],
        "source": source,
        "status": v1["status"],
        "rotation_note": ROTATION_NOTE,
        "codes": [
            {
                "map": c["map"],
                "code": c["code"],
                "fetched_at": c["fetched_at"],
                "source": source,
                "status": c["status"],
            }
            for c in v1["codes"]
        ],
    }


def news_feed_v0(v1):
    """v1 news-feed dict -> v0 news-feed.json shape."""
    return {
        "updated_at": v1["generated_at"],
        "source": "Steam News API, official Delta Force announcements (app 2507950)",
        "status": v1["status"],
        "counts": dict(v1["counts"]),
        "items": [
            {
                "title": i["title"],
                "date": i["date"],
                "url": i["url"],
                "summary": i["summary"],
                "kind": i["kind"],
                "feed": i["feed"],
            }
            for i in v1["items"]
        ],
    }


def weapons_feed_v0(v1):
    """v1 weapons-feed dict -> v0 weapons-feed.json shape."""
    sources = [s["id"] for s in v1.get("sources", [])]
    source = " + ".join(sources) if sources else ""
    return {
        "updated_at": v1["generated_at"],
        "source": source,
        "status": v1["status"],
        "counts": dict(v1["counts"]),
        "weapons": [
            {
                "slug": w["slug"],
                "name": w["name"],
                "class": w["class"],
                "season": w.get("season") or "",
                "note": w.get("note") or "",
                "image": w.get("image") or "",
                "builds_url": w.get("builds_url") or "",
            }
            for w in v1["weapons"]
        ],
        "top_builds": [
            {
                "weapon": b["weapon"],
                "slug": b["slug"],
                "url": b.get("url") or "",
                "modes": list(b.get("modes") or []),
                "tag": b.get("tag") or "",
                "label": b.get("label") or "",
                "why": b.get("why") or "",
                "code": b["code"],
                "parts": list(b.get("parts") or []),
            }
            for b in v1["top_builds"]
        ],
        "new_weapons": list(v1.get("new_weapons") or []),
    }


CONVERTERS = {
    "room-codes": room_codes_v0,
    "news-feed": news_feed_v0,
    "weapons-feed": weapons_feed_v0,
}
