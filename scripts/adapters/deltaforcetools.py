"""Delta Force Tracker — deltaforcetools.gg adapter (Phase 3).

Source: https://deltaforcetools.gg/ (homepage, "daily codes" cards).
Terms: MEDIUM (republication ban, §1); permission requested — see
docs/SOURCES.md. Robots: Allow: / on the home page.

Page shape (verified live 2026-12-10):
  <div data-track-module="daily_codes"
       data-track-prop="{&quot;card_name&quot;:&quot;Dam&quot;}">
    <div>Dam</div>
    <div>0713</div>
    <div><div>2026/12/10</div><div>08:00</div></div>
  </div>
One card per map; the code is the first 4-digit text inside the card,
the date is the YYYY/MM/DD text inside the card.

Parsing is structure-based (TreeParser): a card opens on the
data-track-module div and closes when the tree depth drops back below
the card's depth. The v0 parser used a plain depth counter that broke
on void elements; this one keeps a real open-tag stack (see
scripts/core/html.py).
"""

import json
import re

from ..core.html import TreeParser, has_class
from .base import BaseAdapter
from .common import CODE_RE, MAPS, canonical_map, now_iso

DATE_RE = re.compile(r"^(\d{4})/(\d{2})/(\d{2})$")
TIME_RE = re.compile(r"^\d{2}:\d{2}$")


class _DftParser(TreeParser):
    def __init__(self):
        super().__init__()
        self.card = None            # canonical map name of the open card
        self.card_depth = None
        self.codes = {}
        self.card_dates = {}

    def on_open(self, tag, attrs):
        if tag != "div":
            return
        if attrs.get("data-track-module") != "daily_codes":
            return
        prop = attrs.get("data-track-prop") or ""
        if self.card is not None:
            return  # already inside a card; nested props are not cards
        try:
            data = json.loads(prop)
        except (ValueError, TypeError):
            return
        canon = canonical_map(data.get("card_name"))
        if canon:
            self.card = canon
            self.card_depth = self.depth

    def on_close(self, tag):
        if self.card is not None and self.depth < self.card_depth:
            self.card = None
            self.card_depth = None

    def on_text(self, data):
        if self.card is None:
            return
        text = data.strip()
        if not text:
            return
        if CODE_RE.match(text) and self.card not in self.codes:
            self.codes[self.card] = text
        else:
            m = DATE_RE.match(text)
            if m and self.card not in self.card_dates:
                self.card_dates[self.card] = (
                    f"{m.group(1)}-{m.group(2)}-{m.group(3)}")


class DeltaforceToolsAdapter(BaseAdapter):
    source_id = "deltaforcetools"
    kind = "door-codes"

    def parse(self, raw):
        html_text = raw.decode("utf-8", errors="replace")
        parser = _DftParser()
        parser.feed(html_text)
        parser.close()
        dates = sorted(set(parser.card_dates.values()))
        metadata = {
            "fetched_at": now_iso(),
            # All six cards must agree on one date; otherwise the source
            # cannot prove freshness and the core treats it as stale.
            "source_date": dates[0] if len(dates) == 1 else None,
        }
        return parser.codes, metadata

    def normalize(self, items):
        return [{"map": m, "code": items[m]} for m in MAPS if m in items]
