"""Delta Force Tracker — Telegram public-preview adapter.

Source: https://t.me/s/<channel> — Telegram's own public web preview.
No login, no joining, no API key, no secrets. One polite GET per page
through core.http.PoliteFetcher (real project User-Agent, rate delay,
retries with backoff). The preview HTML is parsed structurally with
html.parser (never a blind regex over the whole page):

  div.tgme_widget_message[data-post="<channel>/<id>"]
    a.tgme_widget_message_photo_wrap[style="background-image:url('…')"]
    div.tgme_widget_message_text          post text (<br> = newline)
    a.tgme_widget_message_date > time[datetime]

This adapter only fetches + parses one channel page. Categorising,
de-duplication across channels, summaries, images and the draft /
approved workflow live in scripts/telegram_news.py (the pipeline),
the same split as adapters vs. runner elsewhere in this repo.
"""

import re
from html.parser import HTMLParser

# The six channels Spider chose (2026-12-12). priority: lower = more
# official; the primary source of a merged story is the lowest number.
# name_fa / name_en are display names for the site; username is the
# public handle used in links and credits.
CHANNELS = [
    {"username": "deltaforcegameofficial", "priority": 1, "official": True,
     "name_fa": "کانال رسمی بازی", "name_en": "Official channel"},
    {"username": "deltaforce_ru", "priority": 2, "official": False,
     "name_fa": "کانال روسی اخبار", "name_en": "Russian news channel"},
    {"username": "delta_force_newsru", "priority": 3, "official": False,
     "name_fa": "کانال روسی دلتا", "name_en": "Delta RU channel"},
    {"username": "deltaforcemobile", "priority": 4, "official": False,
     "name_fa": "کانال موبایل بازی", "name_en": "Mobile channel"},
    {"username": "Delta_force6", "priority": 5, "official": False,
     "name_fa": "کانال Delta_force6", "name_en": "Delta_force6 channel"},
    {"username": "DeltaForceVam", "priority": 6, "official": False,
     "name_fa": "کانال فارسی دلتا", "name_en": "Persian channel"},
]

CHANNEL_BY_USERNAME = {c["username"].lower(): c for c in CHANNELS}

PREVIEW_URL = "https://t.me/s/{username}"


def preview_url(username, before=None):
    url = PREVIEW_URL.format(username=username)
    if before:
        url += f"?before={int(before)}"
    return url


def post_url(username, post_id):
    return f"https://t.me/{username}/{int(post_id)}"


class _PreviewParser(HTMLParser):
    """Collect posts from one t.me/s/<channel> page.

    Tracks element nesting with a real stack (void elements never
    push), so a post's text/photo/date are read from inside its own
    widget div only.
    """

    VOID = frozenset({"area", "base", "br", "col", "embed", "hr", "img",
                      "input", "link", "meta", "param", "source",
                      "track", "wbr"})

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.posts = []
        self._stack = []        # [(tag, classes)] of open elements
        self._post = None       # current post dict being built
        self._post_depth = None
        self._in_text = 0       # depth inside tgme_widget_message_text

    @staticmethod
    def _classes(attrs):
        return set((attrs.get("class") or "").split())

    def handle_starttag(self, tag, attrs_list):
        attrs = {}
        for k, v in attrs_list:      # first duplicate wins (browser rule)
            attrs.setdefault(k, v)
        classes = self._classes(attrs)
        if tag == "br":
            if self._in_text and self._post is not None:
                self._post["_text"].append("\n")
            return
        if tag in self.VOID:
            return
        self._stack.append((tag, classes))
        depth = len(self._stack)
        if "tgme_widget_message" in classes and attrs.get("data-post"):
            m = re.fullmatch(r"([A-Za-z0-9_]+)/([0-9]+)",
                             attrs["data-post"].strip())
            if m:
                self._post = {"channel": m.group(1),
                              "post_id": int(m.group(2)),
                              "_text": [], "image_url": None,
                              "has_video": False, "datetime": None}
                self._post_depth = depth
            return
        if self._post is None:
            return
        if "tgme_widget_message_text" in classes:
            self._in_text = depth
        if "tgme_widget_message_photo_wrap" in classes and \
                not self._post["image_url"]:
            style = attrs.get("style") or ""
            m = re.search(r"background-image:url\('([^']+)'\)", style)
            if m and m.group(1).startswith("https://"):
                self._post["image_url"] = m.group(1)
        if any(c.startswith("tgme_widget_message_video")
               for c in classes):
            self._post["has_video"] = True
        if tag == "time" and attrs.get("datetime") and \
                not self._post["datetime"]:
            self._post["datetime"] = attrs["datetime"]

    def handle_endtag(self, tag):
        if tag in self.VOID:
            return
        # Pop up to and including the matching open tag.
        for i in range(len(self._stack) - 1, -1, -1):
            if self._stack[i][0] == tag:
                del self._stack[i:]
                break
        else:
            return
        depth = len(self._stack)
        if self._in_text and depth < self._in_text:
            self._in_text = 0
        if self._post is not None and depth < self._post_depth:
            post, self._post = self._post, None
            self._post_depth = None
            self._in_text = 0
            text = "".join(post.pop("_text"))
            # Collapse 3+ newlines, trim trailing spaces per line.
            text = re.sub(r"[ \t]+\n", "\n", text)
            post["text"] = re.sub(r"\n{3,}", "\n\n", text).strip()
            post["url"] = post_url(post["channel"], post["post_id"])
            self.posts.append(post)

    def handle_data(self, data):
        if self._in_text and self._post is not None:
            self._post["_text"].append(data)


def parse_preview(raw):
    """Parse one preview page (bytes or str) -> list of post dicts.

    Each post: channel, post_id, text, datetime (ISO or None),
    image_url (https or None), has_video, url. Posts without a
    datetime are dropped by the caller (never guessed).
    Raises ValueError when the page has no message widgets at all —
    that means the structure changed or we got a block page, and the
    pipeline must fail safe instead of publishing emptiness.
    """
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8", errors="replace")
    parser = _PreviewParser()
    parser.feed(raw)
    parser.close()
    if not parser.posts:
        raise ValueError("no tgme_widget_message posts found "
                         "(page structure changed or blocked)")
    # Preview lists oldest-first; newest first is what callers want.
    parser.posts.sort(key=lambda p: p["post_id"], reverse=True)
    return parser.posts


def oldest_post_id(posts):
    """Smallest post id on a page — the ?before= cursor for backfill."""
    return min(p["post_id"] for p in posts) if posts else None
