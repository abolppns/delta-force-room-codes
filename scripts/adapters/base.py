"""Delta Force Tracker — adapter base class (Phase 3).

One adapter per source. An adapter knows exactly one source's URL and
page layout, and nothing else. It never writes a file, never decides a
status, never talks to another adapter — that is the core's job.

Interface (ARCHITECTURE.md §4):
  fetch()  -> bytes           one polite HTTP GET of the registry URL
  parse(raw) -> (items, metadata)   structure-based parsing only
  normalize(items) -> list | dict   map raw items onto the v1 model;
                              never invent a field, leave it null
  run(today=None) -> (normalized, metadata)   the runner's only entry
                              point; today is passed through only to
                              adapters that opt in (accepts_today), for
                              freshness resolution (issue #2)
"""

from .common import now_iso


class BaseAdapter:
    """Shared fetch + run plumbing; subclasses implement parse/normalize."""

    source_id = ""
    kind = ""
    # Opt-in: when True, run(today=...) forwards `today` to parse()
    # (an adapter that must disambiguate a date against the freshness
    # reference; see the dfloadout adapter, issue #2).
    accepts_today = False

    def __init__(self, entry, fetcher):
        self.entry = entry          # config.SourceEntry
        self.fetcher = fetcher      # core.http.PoliteFetcher (or a stub)

    def fetch(self):
        """One polite GET of the registry URL. Returns raw bytes."""
        return self.fetcher.fetch(self.entry.url)

    def run(self, today=None):
        """fetch -> parse -> normalize. Returns (items, metadata)."""
        raw = self.fetch()
        if self.accepts_today:
            items, metadata = self.parse(raw, today=today)
        else:
            items, metadata = self.parse(raw)
        metadata.setdefault("fetched_at", now_iso())
        return self.normalize(items), metadata

    def parse(self, raw):
        raise NotImplementedError

    def normalize(self, items):
        raise NotImplementedError
