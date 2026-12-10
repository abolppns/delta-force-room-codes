"""Delta Force Tracker — senseos.gg adapter (Phase 3).

Source pages (server-rendered HTML, no login):
  * https://senseos.gg/wiki/delta-force/weapon-builds/  (top builds)
  * https://senseos.gg/wiki/delta-force/weapons/        (weapon catalogue)

STATUS: PAUSED. SenseOS Terms §5 explicitly bans scraping and automated
access (verified 2026-12-10, docs/SOURCES.md §3). This adapter exists so
the pipeline is complete and fixture-tested, but the registry keeps
`enabled: false` and the runner never fetches senseos.gg on a schedule
until permission is granted (draft: docs/SOURCES.md appendix B). Do NOT
enable it without that permission.

What the feed carries (same as v0):
  * The full weapon catalogue (slug, name, class, season, note, image,
    builds_url) — used to spot NEW weapons: any slug absent from the
    previous feed is listed under "new_weapons".
  * The TOP builds from the builds index (weapon, modes, tag, label,
    rank note, full in-game build code, attachment names, link).
  * It does NOT mirror all ~1,966 builds: that would be ~70 extra page
    fetches. The page links out to the per-weapon page for the full list.

Parsing is structure-based (TreeParser), not the v0 regexes:
  * Builds page: fields are collected in document order and a card is
    finalized when its <code data-df-code> element closes — the parts
    list, weapon link, mode chips, label, and rank note all precede the
    code inside the same card.
  * Weapons page: one <li data-dfw-card> per weapon; slug from
    data-dfx-open, class from data-class, name from .dfw-name, season
    and note from .dfw-meta, image from the <img> src.

Image note: the v1 feed keeps the SenseOS CDN image URL, exactly as the
v0 feed already carried it — the adapter introduces no NEW hotlink.
Phase 4 localizes all images as local webp; until then the URL stays.
"""

import re

from ..core.html import TreeParser, has_class
from .base import BaseAdapter
from .common import mode_from_code, now_iso

BASE = "https://senseos.gg"
WEAPONS_URL = "https://senseos.gg/wiki/delta-force/weapons/"
CODE_TAIL = re.compile(r"[A-Z0-9]{21}$")
MODE_RE = re.compile(r"^dbt-mode-(warfare|operations|detonation)$")
CLASS_ENUM = {"assault", "smg", "lmg", "marksman", "sniper", "shotgun",
              "pistol", "special", "other"}


class _BuildsParser(TreeParser):
    """One card per top build; a card ends at its <code data-df-code>."""

    def __init__(self):
        super().__init__()
        self.card = None
        self.builds = []
        self._in_fw = False
        self._in_chip = False
        self._in_flabel = False
        self._in_why = False
        self._in_code = False

    def _ensure_card(self):
        if self.card is None:
            self.card = {
                "parts": [], "weapon": "", "slug": "", "url": "",
                "modes": [], "tag": "", "label": "", "why": "", "code": "",
            }
        return self.card

    def on_open(self, tag, attrs):
        if tag == "a" and has_class(attrs, "dbt-part"):
            title = (attrs.get("title") or "").strip()
            if title and "parts of this build" not in title:
                self._ensure_card()["parts"].append(title)
        elif tag == "a" and has_class(attrs, "dbt-fw"):
            card = self._ensure_card()
            href = attrs.get("href") or ""
            card["url"] = BASE + href.split("#")[0]
            m = re.search(r"/weapon-builds/([a-z0-9-]+)/", href)
            if m:
                card["slug"] = m.group(1)
            self._in_fw = True
        elif tag == "span" and has_class(attrs, "dbt-mode"):
            card = self._ensure_card()
            for cls in (attrs.get("class") or "").split():
                m = MODE_RE.match(cls)
                if m and m.group(1) not in card["modes"]:
                    card["modes"].append(m.group(1))
        elif tag == "span" and has_class(attrs, "dbt-chip"):
            self._ensure_card()
            self._in_chip = True
        elif tag == "h3" and has_class(attrs, "dbt-flabel"):
            self._ensure_card()
            self._in_flabel = True
        elif tag == "p" and has_class(attrs, "dbt-why"):
            self._ensure_card()
            self._in_why = True
        elif tag == "code" and "data-df-code" in attrs:
            self._ensure_card()
            self._in_code = True

    def on_close(self, tag):
        if tag == "a":
            self._in_fw = False
        elif tag == "span":
            self._in_chip = False
        elif tag == "h3":
            self._in_flabel = False
        elif tag == "p":
            self._in_why = False
        elif tag == "code" and self._in_code:
            self._in_code = False
            self._finish_card()

    def on_text(self, data):
        if self.card is None:
            return
        text = data.strip()
        if not text:
            return
        if self._in_fw and not self.card["weapon"] \
                and not text.startswith("All "):
            # <b>CI-19 Assault Rifle</b> inside the fw link; the <small>
            # ("All CI-19 builds") follows and must not overwrite it.
            self.card["weapon"] = text
        elif self._in_chip and not self.card["tag"]:
            self.card["tag"] = text
        elif self._in_flabel and not self.card["label"]:
            self.card["label"] = text
        elif self._in_why:
            self.card["why"] = (self.card["why"] + " " + text).strip()
        elif self._in_code and not self.card["code"]:
            self.card["code"] = text.replace("\xa0", " ")

    def _finish_card(self):
        card, self.card = self.card, None
        if card is None:
            return
        code = card["code"]
        if code.startswith("Global- "):
            # Site label for a globally shared build, not part of the
            # in-game Gunsmith code ("<Weapon>-<Mode>-<21 chars>").
            code = code[len("Global- "):]
            card["code"] = code
        if not card["weapon"].strip() or not card["label"].strip():
            return
        if not CODE_TAIL.search(code):
            return
        self.builds.append(card)


class _WeaponsParser(TreeParser):
    """One <li data-dfw-card> per weapon."""

    def __init__(self):
        super().__init__()
        self.card = None
        self.card_depth = None
        self.meta_depth = None
        self.weapons = []
        self._in_name = False
        self._in_meta_span = False
        self._meta_spans = []

    def on_open(self, tag, attrs):
        if tag == "li" and "data-dfw-card" in attrs:
            self.card = {
                "slug": attrs.get("data-dfx-open") or "",
                "class": attrs.get("data-class") or "",
                "name": "", "season": "", "note": "", "image": "",
                "builds_url": "",
            }
            self.card_depth = self.depth
            self.meta_depth = None
            self._meta_spans = []
            return
        if self.card is None:
            return
        if tag == "button" and "data-dfx-open" in attrs:
            # The slug lives on the card's <button>, not on the <li>.
            self.card["slug"] = attrs.get("data-dfx-open") or ""
        elif tag == "span" and has_class(attrs, "dfw-name"):
            self._in_name = True
        elif tag == "span" and has_class(attrs, "dfw-meta"):
            self.meta_depth = self.depth
        elif tag == "span" and self.meta_depth is not None:
            self._in_meta_span = True
        elif tag == "a" and has_class(attrs, "dfw-builds"):
            href = attrs.get("href") or ""
            if href:
                self.card["builds_url"] = BASE + href

    def on_void(self, tag, attrs):
        # Void tags (img, br, meta, ...) never reach on_open — TreeParser
        # routes them here. The weapon image lives on the card's <img>.
        if tag == "img" and self.card is not None:
            src = attrs.get("src") or ""
            if src.startswith("/art/games/delta-force/weapons/") \
                    and ".webp" in src:
                self.card["image"] = BASE + src.split("?")[0]

    def on_close(self, tag):
        if tag == "span" and self.meta_depth is not None \
                and self.depth < self.meta_depth:
            self.meta_depth = None
        if tag == "li" and self.card is not None \
                and self.depth < self.card_depth:
            self._finish_card()

    def on_text(self, data):
        if self.card is None:
            return
        text = data.strip()
        if not text:
            return
        if self._in_name and not self.card["name"]:
            self.card["name"] = text
            self._in_name = False
        elif self._in_meta_span:
            self._meta_spans.append(text)
            self._in_meta_span = False

    def _finish_card(self):
        card, self.card = self.card, None
        self.meta_depth = None
        if len(self._meta_spans) >= 1:
            card["season"] = self._meta_spans[0]
        if len(self._meta_spans) >= 2:
            card["note"] = self._meta_spans[1]
        if card["slug"] and card["name"]:
            if card["class"] not in CLASS_ENUM:
                card["class"] = "other"
            if not card["builds_url"]:
                card["builds_url"] = (
                    BASE + f"/wiki/delta-force/weapon-builds/{card['slug']}/")
            self.weapons.append(card)


class SenseosAdapter(BaseAdapter):
    source_id = "senseos"
    kind = "builds"

    def run(self):
        """Fetch both SenseOS pages, then parse + normalize each."""
        builds_raw = self.fetch()
        weapons_raw = self.fetcher.fetch(WEAPONS_URL)
        builds, builds_meta = self.parse_builds(builds_raw)
        weapons, _ = self.parse_weapons(weapons_raw)
        normalized = self.normalize({"weapons": weapons, "builds": builds})
        return normalized, builds_meta

    def fetch(self):
        return self.fetcher.fetch(self.entry.url)

    def parse(self, raw):
        raise NotImplementedError(
            "SenseOS needs two pages; use run() / parse_builds / parse_weapons")

    def parse_builds(self, raw):
        parser = _BuildsParser()
        parser.feed(raw.decode("utf-8", errors="replace"))
        parser.close()
        metadata = {"fetched_at": now_iso(), "source_date": None}
        return parser.builds, metadata

    def parse_weapons(self, raw):
        parser = _WeaponsParser()
        parser.feed(raw.decode("utf-8", errors="replace"))
        parser.close()
        metadata = {"fetched_at": now_iso(), "source_date": None}
        return parser.weapons, metadata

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
                "season": w.get("season") or None,
                "note": w.get("note") or None,
                "image": w.get("image") or None,
                "builds_url": w.get("builds_url") or None,
            })
        builds = []
        for b in items["builds"]:
            mode = mode_from_code(b["code"])
            if mode is None:
                continue
            builds.append({
                "weapon": b["weapon"],
                "slug": b["slug"],
                "mode": mode,
                "tag": b.get("tag") or "",
                "label": b.get("label") or "",
                "code": b["code"],
                "modes": sorted(set(b.get("modes") or [mode])),
                "parts": [p.strip() for p in b.get("parts") or [] if p.strip()],
                "url": b.get("url") or None,
                "why": b.get("why") or None,
                "source": "senseos",
            })
        return {"weapons": weapons, "top_builds": builds}
