"""Delta Force Tracker — deltaforcebuilds.com adapter (Phase 3).

Source: https://deltaforcebuilds.com/ (home page = weapon catalogue;
per-weapon pages /gun/<id> = that weapon's builds).
Terms: LOW, read end-to-end 2026-12-10 (updated Nov 6, 2026): no
scraping/automated-access ban — §4 bans *posting* automated content,
manipulating votes, and disrupting infrastructure, not reading public
pages. Robots: Allow: /. Permission recommended (draft in
docs/SOURCES.md appendix D) — the registry keeps `enabled: false`
until the request is sent/answered. Do NOT enable it before that.

What the adapter fetches (one run per day):
  * 1 home page -> the weapon catalogue (69 guns, grouped by class).
  * 1 gun page per weapon -> that weapon's TOP build only (the first
    feed-card; cards are ordered by likes, highest first). At 2 s
    between requests that is ~70 requests in ~2.5 minutes, once a day.
    Parts are NOT listed on the gun page, so top builds carry parts=[] —
    the source's build page (/build/<id>) holds the parts, and fetching
    one more page per build would triple the load for data the v1 model
    treats as optional.

Page shapes (verified live 2026-12-10):
  Home: <h2 class="category-title">Assault Rifles</h2> then
    <a href="/gun/21" class="gun-card" data-gun-id="21">
      <img alt="AK-12">
      <span class="gun-build-count">91 builds</span>
      <h3 class="gun-name">AK-12</h3>
      <div class="gun-meta">Assault Rifle · 5.45×39mm</div>
  Gun page: <div class="feed-card" data-build="1">
      <p class="feed-desc clamped">Pro Players are Secretly Using ...</p>
      <div class="feed-code-block"
           data-code="AK-12 Assault Rifle-Warfare-6IDLBK803CCHHIL0UAR5G">
      <button class="feed-action like" data-count="93">
      <span class="feed-mode-tag warfare">Warfare</span>

Image note: weapon images on DF Builds are ImageKit CDN URLs. The v1
feed sets image=null for DF Builds weapons — a new hotlink is never
introduced. Phase 4 localizes images as local webp.
"""

import re
import sys

from ..core.html import TreeParser, has_class
from .base import BaseAdapter
from .common import mode_from_code, now_iso, slugify, weapon_from_code

BASE = "https://deltaforcebuilds.com"

CLASS_BY_SECTION = {
    "Assault Rifles": "assault",
    "SMGs": "smg",
    "MRs": "marksman",
    "Sniper Rifles": "sniper",
    "LMGs": "lmg",
    "Shotguns": "shotgun",
    "Pistols": "pistol",
}
MODE_CLASSES = {"warfare", "operations", "detonation"}


MAX_GUN_PAGES = 120  # crawl cap per run (#37.6)


class _HomeParser(TreeParser):
    """Weapon catalogue from the home page (one gun-card per weapon)."""

    def __init__(self):
        super().__init__()
        self.weapons = []
        self._section = None
        self._in_title = False
        self._in_card = False
        self._card_depth = None
        self._card = None
        self._in_name = False
        self._meta_depth = None
        self._meta_text = ""
        self._caliber = ""
        self._in_caliber = False

    def on_open(self, tag, attrs):
        if tag == "h2" and has_class(attrs, "category-title"):
            self._in_title = True
        elif tag == "a" and has_class(attrs, "gun-card"):
            href = attrs.get("href") or ""
            m = re.match(r"/gun/(\d+)/?$", href)
            if m:
                self._in_card = True
                self._card_depth = self.depth
                self._card = {
                    "gun_id": m.group(1),
                    "name": "",
                    "class": CLASS_BY_SECTION.get(self._section, "other"),
                    "note": "",
                    "builds_url": BASE + href,
                }
        elif self._in_card:
            if tag == "h3" and has_class(attrs, "gun-name"):
                self._in_name = True
            elif tag == "div" and has_class(attrs, "gun-meta"):
                self._meta_depth = self.depth
                self._meta_text = ""
                self._caliber = ""
            elif tag == "span" and has_class(attrs, "gun-caliber"):
                self._in_caliber = True

    def on_close(self, tag):
        if tag == "h2":
            self._in_title = False
        elif tag == "a" and self._in_card \
                and self.depth < self._card_depth:
            self._finish_card()
        elif tag == "h3":
            self._in_name = False
        elif tag == "span":
            self._in_caliber = False
        elif tag == "div" and self._meta_depth is not None \
                and self.depth < self._meta_depth:
            # gun-meta holds the class badge and the caliber in
            # separate spans; the caliber (e.g. "5.45×39mm") is the
            # note. Fall back to the whole meta text if the span is
            # ever missing.
            if self._card is not None:
                self._card["note"] = self._caliber or self._meta_text.strip()
            self._meta_depth = None

    def on_text(self, data):
        text = data.strip()
        if not text:
            return
        if self._in_title:
            self._section = text
            self._in_title = False
        elif self._in_name and self._card is not None:
            self._card["name"] = text
            self._in_name = False
        elif self._in_caliber:
            self._caliber = text
            self._in_caliber = False
        elif self._meta_depth is not None:
            self._meta_text += " " + text

    def _finish_card(self):
        card, self._card, self._in_card = self._card, None, False
        if card["name"]:
            card["slug"] = slugify(card["name"])
            self.weapons.append(card)


class _GunPageParser(TreeParser):
    """Top build = the FIRST feed-card on a gun page (highest likes)."""

    def __init__(self):
        super().__init__()
        self.top = None
        self._in_card = False
        self._card_depth = None
        self._card = None
        self._in_desc = False
        self._done = False

    def on_open(self, tag, attrs):
        if self._done:
            return
        if tag == "div" and has_class(attrs, "feed-card") and not self._in_card \
                and self.top is None:
            self._in_card = True
            self._card_depth = self.depth
            self._card = {
                "build_id": attrs.get("data-build") or "",
                "code": "", "label": "", "likes": 0, "modes": [],
            }
            return
        if not self._in_card:
            return
        if tag == "p" and has_class(attrs, "feed-desc"):
            self._in_desc = True
        elif tag == "div" and has_class(attrs, "feed-code-block"):
            code = attrs.get("data-code") or ""
            if code:
                self._card["code"] = code.strip()
        elif tag == "button" and has_class(attrs, "feed-action") \
                and has_class(attrs, "like"):
            try:
                self._card["likes"] = int(attrs.get("data-count") or 0)
            except ValueError:
                pass
        elif tag == "span" and has_class(attrs, "feed-mode-tag"):
            for cls in (attrs.get("class") or "").split():
                if cls in MODE_CLASSES and cls not in self._card["modes"]:
                    self._card["modes"].append(cls)

    def on_close(self, tag):
        if tag == "p":
            self._in_desc = False
        elif tag == "div" and self._in_card \
                and self.depth < self._card_depth:
            self.top = self._card
            self._card = None
            self._in_card = False
            self._done = True

    def on_text(self, data):
        if self._in_desc and self._card is not None:
            text = data.strip()
            if text:
                self._card["label"] = (
                    self._card["label"] + " " + text).strip()
                self._in_desc = False


class DfBuildsAdapter(BaseAdapter):
    source_id = "dfbuilds"
    kind = "builds"

    def run(self):
        """Home page (weapons) + one gun page per weapon (top builds)."""
        home_raw = self.fetch()
        weapons, _ = self.parse_home(home_raw)
        builds = []
        if len(weapons) > MAX_GUN_PAGES:
            print(f"[warn] dfbuilds: {len(weapons)} gun pages exceeds cap "
                  f"{MAX_GUN_PAGES}; crawling first {MAX_GUN_PAGES} only (#37.6)",
                  file=sys.stderr)
            weapons = weapons[:MAX_GUN_PAGES]
        for weapon in weapons:
            try:
                page_raw = self.fetcher.fetch(weapon["builds_url"])
            except Exception as exc:  # noqa: BLE001 - one gun page failing
                # must not kill the other 68 weapons.
                print(f"[warn] dfbuilds: {weapon['slug']} page failed: {exc}",
                      file=sys.stderr)
                continue
            top, _ = self.parse_gun_page(page_raw)
            if top is None:
                continue
            builds.append(self._top_build(weapon, top))
        normalized = self.normalize({"weapons": weapons, "builds": builds})
        metadata = {"fetched_at": now_iso(), "source_date": None}
        return normalized, metadata

    def fetch(self):
        return self.fetcher.fetch(self.entry.url)

    def parse(self, raw):
        raise NotImplementedError(
            "DF Builds needs the home page + gun pages; use run() / "
            "parse_home / parse_gun_page")

    def parse_home(self, raw):
        parser = _HomeParser()
        parser.feed(raw.decode("utf-8", errors="replace"))
        parser.close()
        metadata = {"fetched_at": now_iso(), "source_date": None}
        return parser.weapons, metadata

    def parse_gun_page(self, raw):
        parser = _GunPageParser()
        parser.feed(raw.decode("utf-8", errors="replace"))
        parser.close()
        metadata = {"fetched_at": now_iso(), "source_date": None}
        return parser.top, metadata

    def _top_build(self, weapon, top):
        code = top["code"]
        mode = mode_from_code(code)
        return {
            "weapon": weapon_from_code(code) or weapon["name"],
            "slug": weapon["slug"],
            "mode": mode,
            "tag": "",
            "label": top["label"],
            "code": code,
            "modes": sorted(set(top["modes"] or ([mode] if mode else []))),
            "parts": [],
            "url": f"{BASE}/build/{top['build_id']}" if top["build_id"] else None,
            "why": (f"Top build on DF Builds ({top['likes']} likes)"
                    if top["likes"] else "Top build on DF Builds"),
            "source": "dfbuilds",
        }

    def normalize(self, items):
        weapons = []
        seen = set()
        for w in items["weapons"]:
            if w["slug"] in seen:
                continue
            seen.add(w["slug"])
            weapons.append({
                "slug": w["slug"],
                "name": w["name"],
                "class": w["class"],
                "season": None,
                "note": w.get("note") or None,
                "image": None,
                "builds_url": w.get("builds_url") or None,
            })
        builds = []
        for b in items["builds"]:
            if b.get("mode") is None:
                continue
            builds.append({
                "weapon": b["weapon"],
                "slug": b["slug"],
                "mode": b["mode"],
                "tag": b.get("tag") or "",
                "label": b.get("label") or "",
                "code": b["code"],
                "modes": sorted(set(b.get("modes") or [b["mode"]])),
                "parts": [],
                "url": b.get("url") or None,
                "why": b.get("why") or None,
                "source": "dfbuilds",
            })
        return {"weapons": weapons, "top_builds": builds}
