"""Delta Force Tracker — adapter package (Phase 3).

One adapter per source. Every adapter implements the same interface:

  class <Name>Adapter(BaseAdapter):
      source_id: str            # must match config/sources.yml
      kind: str                 # "door-codes" | "builds" | "news"

      def fetch(self) -> bytes:
          '''One polite HTTP GET (timeout, User-Agent from the registry).
          Multi-page sources override run() instead (see DF Builds).'''

      def parse(self, raw: bytes) -> tuple[list, dict]:
          '''Structure-based parsing only: walk the HTML tree (or JSON),
          never a blind regex on the raw page. Returns (items, metadata)
          where metadata holds at least: fetched_at (UTC, ISO) and
          source_date (the date the source itself claims for this data,
          "YYYY-MM-DD", or None when the source carries no date).'''

      def normalize(self, items) -> list | dict:
          '''Map the source's raw items onto the v1 data model
          (docs/ARCHITECTURE.md). Never invent a field; leave it null.
          Door codes and news return a list; builds returns
          {"weapons": [...], "top_builds": [...]}.'''

      def run(self) -> tuple[list | dict, dict]:
          '''fetch -> parse -> normalize. The runner calls this.'''

An adapter never writes a file, never decides a status, and never talks
to another adapter. The runner calls run() for each enabled source, then
hands the normalized lists to the core for voting, validation, and the
atomic write.

`ADAPTERS` maps source id -> adapter class. Adding a source = adding a
registry entry in config/sources.yml + one adapter class here; no core
change, no runner change.
"""

from .aimsector import AimSectorAdapter
from .base import BaseAdapter
from .deltaforcecodes import DeltaforceCodesAdapter
from .deltaforcetools import DeltaforceToolsAdapter
from .dfbuilds import DfBuildsAdapter
from .dfloadout import DfLoadoutAdapter
from .senseos import SenseosAdapter
from .steam_news import SteamNewsAdapter

ADAPTERS = {
    "deltaforcetools": DeltaforceToolsAdapter,
    "aimsector": AimSectorAdapter,
    "dfloadout": DfLoadoutAdapter,
    "deltaforcecodes": DeltaforceCodesAdapter,
    "steam-news": SteamNewsAdapter,
    "senseos": SenseosAdapter,
    "dfbuilds": DfBuildsAdapter,
}


def create_adapter(entry, fetcher):
    """Build the adapter for a registry entry. Raises KeyError if unknown."""
    cls = ADAPTERS[entry.id]
    return cls(entry, fetcher)
