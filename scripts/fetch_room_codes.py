#!/usr/bin/env python3
"""Fetch Delta Force daily door codes from two public mirrors and write room-codes.json.

Stdlib only — no third-party packages, no secrets, no API keys.
Sources (both public, no login):
  1. https://deltaforcetools.gg/            (homepage "daily codes" cards)
  2. https://www.aimsector.com/games/deltaforce/daily-door-codes

Rules:
  * A code is only accepted when it is read as a (map name -> 4-digit code) pair
    from the page structure — never by blindly regexing 4-digit numbers, because
    both pages contain other 4-digit numbers.
  * Both sources must yield all 6 maps. If they agree on all 6 codes, the result
    is "verified". If they disagree on any map, NOTHING is written and the
    previous room-codes.json is kept (exit code 2).
  * If only one source is reachable, its codes are written with status
    "unverified" (exit code 0, warning on stderr).
  * If no source is reachable, nothing is written (exit code 1).

Usage:
  python3 scripts/fetch_room_codes.py [--out room-codes.json]
"""

import argparse
import html as html_mod
import json
import re
import sys
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser

DFT_URL = "https://deltaforcetools.gg/"
AIM_URL = "https://www.aimsector.com/games/deltaforce/daily-door-codes"

# Canonical map name -> accepted spellings on the mirrors.
MAP_ALIASES = {
    "Zero Dam": {"zero dam", "dam"},
    "Layali Grove": {"layali grove"},
    "Brakkesh": {"brakkesh"},
    "Space City": {"space city"},
    "Tide Prison": {"tide prison"},
    "AZ3": {"az3"},
}
CANONICAL = list(MAP_ALIASES)
CODE_RE = re.compile(r"^\d{4}$")
DATE_RE = re.compile(r"^\d{4}/\d{2}/\d{2}$")
TIME_RE = re.compile(r"^\d{2}:\d{2}$")


def canonical(name):
    n = (name or "").strip().lower()
    for canon, aliases in MAP_ALIASES.items():
        if n in aliases:
            return canon
    return None


def fetch(url):
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (compatible; DF-RoomCodes-Fetcher/1.0)"},
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read().decode("utf-8", errors="replace")


class DftParser(HTMLParser):
    """deltaforcetools.gg homepage: cards carry data-track-prop with card_name."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.card = None          # canonical map name of the open card
        self.card_depth = None
        self.codes = {}
        self.card_date = {}

    def handle_starttag(self, tag, attrs):
        self.depth += 1
        d = dict(attrs)
        prop = d.get("data-track-prop")
        if prop and self.card is None:
            m = re.search(r'"card_name"\s*:\s*"([^"]+)"', html_mod.unescape(prop))
            if m:
                canon = canonical(m.group(1))
                if canon:
                    self.card = canon
                    self.card_depth = self.depth

    def handle_endtag(self, tag):
        if self.card is not None and self.depth <= self.card_depth:
            self.card = None
            self.card_depth = None
        self.depth -= 1

    def handle_data(self, data):
        if self.card is None:
            return
        t = data.strip()
        if not t:
            return
        if CODE_RE.match(t) and self.card not in self.codes:
            self.codes[self.card] = t
        elif DATE_RE.match(t):
            self.card_date[self.card] = t
        elif TIME_RE.match(t) and self.card in self.card_date:
            self.card_date[self.card] += " " + t


class AimParser(HTMLParser):
    """aimsector daily codes page: <section id="door-N"><h2>Map — door code</h2>
    <p class="... font-mono ...">9669</p>."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_section = False
        self.in_h2 = False
        self.in_code_p = False
        self.current_map = None
        self.codes = {}
        self.page_updated = None

    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if tag == "section" and (d.get("id") or "").startswith("door-"):
            self.in_section = True
            self.current_map = None
        if tag == "h2" and self.in_section:
            self.in_h2 = True
        if tag == "p" and self.in_section and "font-mono" in d.get("class", ""):
            self.in_code_p = True
        if tag == "time" and d.get("datetime") and not self.page_updated:
            self.page_updated = d["datetime"]

    def handle_endtag(self, tag):
        if tag == "section":
            self.in_section = False
            self.current_map = None
        if tag == "h2":
            self.in_h2 = False
        if tag == "p":
            self.in_code_p = False

    def handle_data(self, data):
        t = data.strip()
        if not t:
            return
        if self.in_h2 and self.in_section:
            # h2 arrives in several text chunks ("Zero Dam", " — ", "door code"):
            # only keep a chunk that actually names a map.
            name = t.split("—")[0].strip()
            canon = canonical(name)
            if canon:
                self.current_map = canon
        elif self.in_code_p and self.current_map and CODE_RE.match(t):
            self.codes.setdefault(self.current_map, t)


def parse_dft(html_text):
    p = DftParser()
    p.feed(html_text)
    return p.codes


def parse_aim(html_text):
    p = AimParser()
    p.feed(html_text)
    return p.codes, p.page_updated


def complete(codes):
    return len(codes) == 6 and all(codes.get(m) for m in CANONICAL)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default="room-codes.json")
    ap.add_argument("--dft-url", default=DFT_URL)
    ap.add_argument("--aim-url", default=AIM_URL)
    args = ap.parse_args()

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    results = {}   # source name -> codes dict

    for name, url, parser in (
        ("deltaforcetools.gg", args.dft_url, parse_dft),
        ("aimsector.com", args.aim_url, lambda h: parse_aim(h)[0]),
    ):
        try:
            html_text = fetch(url)
            codes = parser(html_text)
            if complete(codes):
                results[name] = codes
                print(f"[ok] {name}: {len(codes)} codes", file=sys.stderr)
            else:
                print(f"[warn] {name}: incomplete ({sorted(codes)})", file=sys.stderr)
        except Exception as exc:  # noqa: BLE001 - one source failing must not kill the other
            print(f"[warn] {name}: fetch/parse failed: {exc}", file=sys.stderr)

    if not results:
        print("[error] no source produced a complete code set; keeping previous JSON", file=sys.stderr)
        return 1

    if len(results) == 2:
        a, b = results.values()
        if a != b:
            diff = {m: (a.get(m), b.get(m)) for m in CANONICAL if a.get(m) != b.get(m)}
            print(f"[error] sources disagree: {diff}; keeping previous JSON", file=sys.stderr)
            return 2
        source = "deltaforcetools.gg + aimsector.com"
        status = "verified"
        codes = a
    else:
        source = next(iter(results))
        status = "unverified"
        codes = next(iter(results.values()))
        print(f"[warn] only one source usable ({source}); writing as unverified", file=sys.stderr)

    out = {
        "updated_at": now,
        "source": source,
        "status": status,
        "rotation_note": "Codes rotate daily; the exact reset time is not officially published (observed around midnight UTC).",
        "codes": [
            {
                "map": m,
                "code": codes[m],
                "fetched_at": now,
                "source": source,
                "status": status,
            }
            for m in CANONICAL
        ],
    }
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    print(f"[ok] wrote {args.out} ({status}, {source})", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
