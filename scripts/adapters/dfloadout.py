"""Delta Force Tracker — dfloadout.gg adapter (Phase 3).

Source: https://dfloadout.gg/en/mat-khau-hang-ngay ("Daily Passwords").
Terms: MEDIUM, confirmed 2026-12-10 (Terms of Use, updated Oct 31, 2026,
/en/dieu-khoan-su-dung). The bot ban in §2 is scoped to spam, fake
interaction, and ranking manipulation — it does not ban reading public
pages; §6 is a generic IP clause (the six 4-digit codes are facts from
the official HQ, not dfloadout's original content). Permission
recommended: admin@dfloadout.gg (draft in docs/SOURCES.md). Robots:
Allow: /. Governing law: Vietnam.

Page shape (verified live 2026-12-10):
  <div data-daily-passwords class="dp">
    <p class="dp-strip__date">Updated 12/10/26, 7:00 AM</p>
    <ul class="dp-list">
      <li><a href="#dp-panel-zero_dam"
             aria-label="Đập Nước Zero password: 0713. Show room location">
        <span class="dp-item__map">Đập Nước Zero</span>
        <b class="dp-item__code">0713</b></a></li>
      ...
    </ul>
  </div>

Map names on the page are Vietnamese; the panel ids in the hrefs are
stable slugs. The adapter keys on the panel id and cross-checks the
visible name — if the two disagree, the item is skipped (a page change
must fail loudly, not publish a guessed mapping).

The "Updated" stamp is the source's own date (M/D/YY, site timezone
unknown — interpreted as a calendar date; the vote is the real freshness
check, because a stale page would disagree with the other two sources).
"""

import re

from ..core.html import TreeParser, has_class
from .base import BaseAdapter
from .common import CODE_RE, DFLOADOUT_PANELS, MAPS, canonical_map, now_iso

DATE_RE = re.compile(r"Updated\s+(\d{1,2})/(\d{1,2})/(\d{2})\b")


class _DfLoadoutParser(TreeParser):
    def __init__(self):
        super().__init__()
        self.in_panel = False
        self.panel_depth = None
        self.in_map_span = False
        self.in_code_b = False
        self.in_date_p = False
        self.current_panel = None
        self.current_name = None
        self.current_code = None
        self.codes = {}
        self.warnings = []
        self.source_date = None

    def on_open(self, tag, attrs):
        if tag == "div" and "data-daily-passwords" in attrs:
            self.in_panel = True
            self.panel_depth = self.depth
        elif tag == "p" and has_class(attrs, "dp-strip__date"):
            self.in_date_p = True
        elif tag == "a" and self.in_panel:
            href = attrs.get("href") or ""
            m = re.match(r"#dp-panel-([a-z0-9_]+)$", href)
            if m:
                self.current_panel = m.group(1)
                self.current_name = None
                self.current_code = None
        elif tag == "span" and has_class(attrs, "dp-item__map"):
            self.in_map_span = True
        elif tag == "b" and has_class(attrs, "dp-item__code"):
            self.in_code_b = True

    def on_close(self, tag):
        if tag == "div" and self.in_panel and self.depth < self.panel_depth:
            self.in_panel = False
            self.panel_depth = None
        elif tag == "p":
            self.in_date_p = False
        elif tag == "span":
            self.in_map_span = False
        elif tag == "b":
            self.in_code_b = False
        elif tag == "a" and self.current_panel is not None:
            self._finish_item()
            self.current_panel = None

    def _finish_item(self):
        panel_map = DFLOADOUT_PANELS.get(self.current_panel)
        name_map = canonical_map(self.current_name) if self.current_name else None
        if panel_map is None:
            self.warnings.append(
                f"unknown panel id: {self.current_panel!r}")
            return
        if name_map is not None and name_map != panel_map:
            self.warnings.append(
                f"panel/name mismatch: {self.current_panel}={panel_map} "
                f"vs name {self.current_name!r}={name_map}; skipped")
            return
        if self.current_code and CODE_RE.match(self.current_code):
            self.codes[panel_map] = self.current_code
        else:
            self.warnings.append(
                f"no code for {panel_map} (panel {self.current_panel})")

    def on_text(self, data):
        text = data.strip()
        if not text:
            return
        if self.in_date_p and self.source_date is None:
            m = DATE_RE.search(text)
            if m:
                month, day, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
                self.source_date = f"20{year:02d}-{month:02d}-{day:02d}"
        elif self.in_map_span:
            self.current_name = text
        elif self.in_code_b:
            self.current_code = text


class DfLoadoutAdapter(BaseAdapter):
    source_id = "dfloadout"
    kind = "door-codes"

    def parse(self, raw):
        html_text = raw.decode("utf-8", errors="replace")
        parser = _DfLoadoutParser()
        parser.feed(html_text)
        parser.close()
        metadata = {
            "fetched_at": now_iso(),
            "source_date": parser.source_date,
            "warnings": parser.warnings,
        }
        return parser.codes, metadata

    def normalize(self, items):
        return [{"map": m, "code": items[m]} for m in MAPS if m in items]
