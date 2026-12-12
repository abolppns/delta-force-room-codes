"""Delta Force Tracker — aimsector.com adapter (Phase 3).

Source: https://www.aimsector.com/games/deltaforce/daily-door-codes
Terms: LOW (no scraping ban); permission recommended via the contact
form — see docs/SOURCES.md. Robots: Allow: / except /api/ and /auth/
(we fetch the HTML page, not the API).

Page shape (verified live 2026-12-10):
  <section id="door-0">
    <h2>Zero Dam — door code</h2>
    <p class="... font-mono ...">0713</p>
    ...
  </section>
  <time datetime="2026-12-10T02:29:01.439Z">...</time>  (page update stamp)

Parsing is structure-based (TreeParser): sections open on
<section id="door-N">, the map comes from the <h2>, the code from the
font-mono <p>. The source date is the date part of the <time datetime>.
"""

from ..core.html import TreeParser, has_class
from .base import BaseAdapter
from .common import CODE_RE, MAPS, canonical_map, now_iso


class _AimParser(TreeParser):
    def __init__(self):
        super().__init__()
        self.in_section = False
        self.section_depth = None
        self.in_h2 = False
        self.in_code_p = False
        self.current_map = None
        self.codes = {}
        self.page_updated = None

    def on_open(self, tag, attrs):
        if tag == "section" and (attrs.get("id") or "").startswith("door-") and not self.in_section:
            self.in_section = True
            self.section_depth = self.depth
            self.current_map = None
        elif tag == "h2" and self.in_section:
            self.in_h2 = True
        elif tag == "p" and self.in_section and has_class(attrs, "font-mono"):
            self.in_code_p = True
        elif tag == "time" and attrs.get("datetime") and not self.page_updated:
            self.page_updated = attrs["datetime"]

    def on_close(self, tag):
        if tag == "section" and self.in_section and self.depth < (self.section_depth or 0):
            # Only the matching close ends the card; nested sections (#37.3)
            # close at a greater depth and must not reset state early.
            self.in_section = False
            self.section_depth = None
            self.current_map = None
        elif tag == "h2":
            self.in_h2 = False
        elif tag == "p":
            self.in_code_p = False

    def on_text(self, data):
        text = data.strip()
        if not text:
            return
        if self.in_h2 and self.in_section:
            # The h2 arrives in several text chunks ("Zero Dam", " — ",
            # "door code"): only keep a chunk that actually names a map.
            name = text.split("—")[0].strip()
            canon = canonical_map(name)
            if canon:
                self.current_map = canon
        elif self.in_code_p and self.current_map and CODE_RE.match(text):
            self.codes.setdefault(self.current_map, text)


class AimSectorAdapter(BaseAdapter):
    source_id = "aimsector"
    kind = "door-codes"

    def parse(self, raw):
        html_text = raw.decode("utf-8", errors="replace")
        parser = _AimParser()
        parser.feed(html_text)
        parser.close()
        updated = parser.page_updated or ""
        metadata = {
            "fetched_at": now_iso(),
            "source_date": updated[:10] if len(updated) >= 10 else None,
        }
        return parser.codes, metadata

    def normalize(self, items):
        return [{"map": m, "code": items[m]} for m in MAPS if m in items]
