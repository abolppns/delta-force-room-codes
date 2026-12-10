"""Delta Force Tracker — adapter base class (Phase 3).

One adapter per source. An adapter knows exactly one source's URL and
page layout, and nothing else. It never writes a file, never decides a
status, never talks to another adapter — that is the core's job.

Interface (ARCHITECTURE.md §4):
  fetch()  -> bytes           one polite HTTP GET of the registry URL
  parse(raw) -> (items, metadata)   structure-based parsing only
  normalize(items) -> list | dict   map raw items onto the v1 model;
                              never invent a field, leave it null
  run()    -> (normalized, metadata)   the runner's only entry point
"""

from .common import now_iso


class BaseAdapter:
    """Shared fetch + run plumbing; subclasses implement parse/normalize."""

    source_id = ""
    kind = ""

    def __init__(self, entry, fetcher):
        self.entry = entry          # config.SourceEntry
        self.fetcher = fetcher      # core.http.PoliteFetcher (or a stub)

    def fetch(self):
        """One polite GET of the registry URL. Returns raw bytes."""
        return self.fetcher.fetch(self.entry.url)

    def run(self):
        """fetch -> parse -> normalize. Returns (items, metadata)."""
        raw = self.fetch()
        items, metadata = self.parse(raw)
        metadata.setdefault("fetched_at", now_iso())
        return self.normalize(items), metadata

    def parse(self, raw):
        raise NotImplementedError

    def normalize(self, items):
        raise NotImplementedError
