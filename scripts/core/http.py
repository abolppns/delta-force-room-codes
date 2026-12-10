"""Delta Force Tracker — polite HTTP (Phase 3).

One rule: be a polite guest. Every fetch uses the project's clear
User-Agent, a timeout, retries with backoff, and a minimum delay between
requests to the same host. A fetch that fails after its retries raises
FetchError — the runner treats that as a failed source, never as empty data.
"""

import time
import urllib.error
import urllib.request


class FetchError(Exception):
    """A fetch failed after all retries (or was rejected outright)."""


class PoliteFetcher:
    """Sequential, rate-limited fetching. One instance per runner run."""

    def __init__(self, user_agent, timeout=20, retries=2, delay=2.0):
        self.user_agent = user_agent
        self.timeout = timeout
        self.retries = retries
        self.delay = delay
        self._last_fetch_at = 0.0  # monotonic seconds of the last request

    def _wait_turn(self):
        wait = self.delay - (time.monotonic() - self._last_fetch_at)
        if wait > 0:
            time.sleep(wait)

    def fetch(self, url):
        """GET url once (with retries). Returns raw bytes.

        Retries apply to transient failures (timeouts, 5xx, 429). A 4xx
        other than 429 is not retried — the page is gone or forbidden, and
        retrying would not help.
        """
        last_error = None
        for attempt in range(self.retries + 1):
            self._wait_turn()
            self._last_fetch_at = time.monotonic()
            try:
                req = urllib.request.Request(
                    url, headers={"User-Agent": self.user_agent})
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    if resp.status != 200:
                        raise FetchError(f"{url}: HTTP {resp.status}")
                    return resp.read()
            except urllib.error.HTTPError as exc:
                last_error = FetchError(f"{url}: HTTP {exc.code}")
                if exc.code in (429, 500, 502, 503, 504):
                    time.sleep(2 ** attempt)  # backoff: 1s, 2s, 4s
                    continue
                raise last_error from exc
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                last_error = FetchError(f"{url}: {exc}")
                time.sleep(2 ** attempt)
        raise last_error

    def fetch_text(self, url, encoding="utf-8"):
        """GET url and decode it (replacement characters on bad bytes)."""
        return self.fetch(url).decode(encoding, errors="replace")
