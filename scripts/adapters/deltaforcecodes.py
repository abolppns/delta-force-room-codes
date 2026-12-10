"""Delta Force Tracker — deltaforce.codes adapter (Phase 8 demo).

Source: https://deltaforce.codes/ (daily door codes, Next.js page).

Role: NON-VOTING MONITOR. This adapter is the Phase 8 demonstration of
"add a source end-to-end" (see docs/MAINTENANCE.md). It is fetched on
every room-codes run and its agreement with the winning codes is
logged, but it never votes: Phase 1 put deltaforce.codes on probation
(it showed completely different codes on 2026-12-09 with no named
source) and it stays non-voting until a clean ~2-week run AND a terms
check. Promoting it to voter is a one-line registry change
(`voter: true`) — plus a SOURCES.md update — once that is done.

Terms (2026-12-10): robots.txt `Allow: /`. No terms page was found on
the site; no source is named on the page. Risk: LOW as a monitor
(read-only, never published, never decides anything).

Page shape (verified live 2026-12-10, fixture
tests/fixtures/deltaforcecodes/home-2026-12-10.html):
  <time dateTime="2026-12-10T03:44:46.949Z">Dec 10, 2026 · 03:44</time>
  <div class="code-digits" data-nosnippet="true" dir="ltr"
       aria-label="Zero Dam door code: 0713">0713</div>
  ... one such div per map ...

Parsing is structure-based (TreeParser): the map comes from the
aria-label, the code from the div text. The two must agree — if the
aria-label code and the visible code differ, the item is skipped and a
warning is recorded (a page change must fail loudly, not publish a
guessed code). The source date is the date part of the <time datetime>.
"""

import re

from ..core.html import TreeParser, has_class
from .base import BaseAdapter
from .common import CODE_RE, MAPS, canonical_map, now_iso

LABEL_RE = re.compile(r"^(.+?) door code: (\d{4})$")


class _DfCodesParser(TreeParser):
    def __init__(self):
        super().__init__()
        self.in_code_div = False
        self.label_map = None
        self.label_code = None
        self.codes = {}
        self.warnings = []
        self.page_updated = None

    def on_open(self, tag, attrs):
        if tag == "div" and has_class(attrs, "code-digits"):
            self.in_code_div = True
            self.label_map = None
            self.label_code = None
            match = LABEL_RE.match((attrs.get("aria-label") or "").strip())
            if match:
                self.label_map = canonical_map(match.group(1))
                self.label_code = match.group(2)
            else:
                self.warnings.append(
                    "code-digits div without a parseable aria-label")
        elif tag == "time" and attrs.get("datetime") and not self.page_updated:
            self.page_updated = attrs["datetime"]

    def on_close(self, tag):
        if tag == "div" and self.in_code_div:
            self.in_code_div = False

    def on_text(self, data):
        text = data.strip()
        if not text or not self.in_code_div:
            return
        if not CODE_RE.match(text):
            return
        if self.label_map is None or self.label_code is None:
            self.warnings.append("code-digits div with no map in aria-label")
            return
        if text != self.label_code:
            self.warnings.append(
                f"aria-label code {self.label_code} != visible code {text} "
                f"for {self.label_map}; skipped")
            return
        self.codes.setdefault(self.label_map, text)


class DeltaforceCodesAdapter(BaseAdapter):
    source_id = "deltaforcecodes"
    kind = "door-codes"

    def parse(self, raw):
        html_text = raw.decode("utf-8", errors="replace")
        parser = _DfCodesParser()
        parser.feed(html_text)
        parser.close()
        updated = parser.page_updated or ""
        metadata = {
            "fetched_at": now_iso(),
            "source_date": updated[:10] if len(updated) >= 10 else None,
        }
        if parser.warnings:
            metadata["warnings"] = parser.warnings
        return parser.codes, metadata

    def normalize(self, items):
        return [{"map": m, "code": items[m]} for m in MAPS if m in items]
