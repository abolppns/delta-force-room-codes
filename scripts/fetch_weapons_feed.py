#!/usr/bin/env python3
"""Fetch Delta Force weapons + top Gunsmith builds from senseos.gg and write weapons-feed.json.

Stdlib only — no third-party packages, no secrets, no API keys.
Sources (public pages, no login):
  1. https://senseos.gg/wiki/delta-force/weapon-builds/   (top builds)
  2. https://senseos.gg/wiki/delta-force/weapons/       (weapon catalogue)

Both pages are server-rendered HTML: the build codes, attachment names,
weapon names, classes, seasons and images are all in the raw HTML.

What the feed carries (and what it deliberately does NOT):
  * The full weapon catalogue (name, class, season added, image, link to
    its builds page) — used to spot NEW weapons: any slug that was not in
    the previous weapons-feed.json is listed under "new_weapons".
  * The TOP builds from the builds index (weapon, modes, label, rank note,
    full in-game build code, attachment names, link to the weapon page).
  * It does NOT mirror all ~1,966 builds: that would be ~70 extra page
    fetches and a megabyte of JSON. The page links out to the per-weapon
    senseos page for the full list of a weapon's builds.

Rules:
  * A top build is only accepted when it has a weapon name, a label and a
    build code whose last 21 characters are [A-Z0-9] (the Gunsmith code).
  * A weapon is only accepted when it has a slug and a name.
  * On any failure (HTTP error, fewer than 60 weapons, fewer than 10 top
    builds, unparseable pages) the script writes nothing and exits
    non-zero, so the previous weapons-feed.json stays in place.
  * On the first run (no previous file) "new_weapons" is empty: the first
    run establishes the baseline instead of flagging all 70 as new.
"""

import argparse
import datetime
import html as html_lib
import json
import re
import sys
import time
import urllib.request

BUILDS_URL = "https://senseos.gg/wiki/delta-force/weapon-builds/"
WEAPONS_URL = "https://senseos.gg/wiki/delta-force/weapons/"
BASE = "https://senseos.gg"
USER_AGENT = "delta-force-room-codes-feed/1.0 (weapons; +https://github.com/abolppns/delta-force-room-codes)"

MIN_WEAPONS = 60
MIN_TOP_BUILDS = 10
CODE_TAIL = re.compile(r"[A-Z0-9]{21}$")


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp:
        if resp.status != 200:
            raise RuntimeError("%s HTTP %s" % (url, resp.status))
        return resp.read().decode("utf-8", "replace")


def clean(text):
    text = html_lib.unescape(text or "")
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def parse_top_builds(html_text):
    """One card per match, from its 'All <weapon> builds' link to its code."""
    card_re = re.compile(
        r'<a class="dbt-fw" href="([^"]+)"[^>]*>.*?'  # builds-page link
        r"<b[^>]*>([^<]+)</b>.*?"                     # weapon name
        r'<h3 class="dbt-flabel"[^>]*>([^<]+)</h3>.*?'  # build label
        r'<p class="dbt-why".*?</p>.*?'                # rank note (strip later)
        r"<code data-df-code[^>]*>([^<]+)</code>",     # full build code
        re.S)
    builds = []
    matches = list(card_re.finditer(html_text))
    for idx, match in enumerate(matches):
        url, name, label, code = match.groups()
        start = matches[idx - 1].end() if idx > 0 else 0
        before = html_text[start:match.start()]
        parts = re.findall(r'class="dbt-part"[^>]*title="([^"]+)"', before)
        modes = sorted(set(re.findall(r"dbt-mode-([a-z]+)", match.group(0))))
        chip = re.search(r'dbt-chip"[^>]*>([^<]+)<', match.group(0))
        why_m = re.search(r'<p class="dbt-why"[^>]*>(.*?)</p>', match.group(0), re.S)
        why = clean(why_m.group(1)) if why_m else ""
        slug_m = re.search(r"/weapon-builds/([a-z0-9-]+)/", url)
        if not name.strip() or not label.strip():
            continue
        code = code.strip().replace("\xa0", " ")
        if code.startswith("Global- "):
            # site label for a globally shared build, not part of the
            # in-game Gunsmith code ("<Weapon>-<Mode>-<21 chars>")
            code = code[len("Global- "):]
        if not CODE_TAIL.search(code):
            continue
        builds.append({
            "weapon": clean(name),
            "slug": slug_m.group(1) if slug_m else "",
            "url": BASE + url.split("#")[0],
            "modes": modes,
            "tag": clean(chip.group(1)) if chip else "",
            "label": clean(label),
            "why": why,
            "code": code,
            "parts": [clean(p) for p in parts],
        })
    return builds


def parse_weapons(html_text):
    chunks = html_text.split("data-dfw-card")[1:]
    weapons = []
    for chunk in chunks:
        slug_m = re.search(r'data-dfx-open="([^"]+)"', chunk)
        name_m = re.search(r'dfw-name"[^>]*>([^<]+)<', chunk)
        class_m = re.search(r'data-class="([^"]*)"', chunk)
        img_m = re.search(r"/art/games/delta-force/weapons/([a-z0-9-]+)\.webp", chunk)
        season_m = re.search(r'<span[^>]*>([A-Za-z][A-Za-z ]*?)</span>\s*<span class="dfw-dot"', chunk)
        note_m = re.search(
            r'<span class="dfw-dot"[^>]*></span>\s*<span[^>]*>([^<]+)</span>', chunk)
        season = season_m.group(1).strip() if season_m else ""
        note = clean(note_m.group(1)) if note_m else ""
        if not slug_m or not name_m:
            continue
        slug = slug_m.group(1)
        meta = note  # changes note only ("6 changes" / "No changes yet")
        weapons.append({
            "slug": slug,
            "name": clean(name_m.group(1)),
            "class": (class_m.group(1) if class_m else ""),
            "season": season,
            "note": meta,
            "image": ("https://senseos.gg/art/games/delta-force/weapons/%s.webp"
                      % img_m.group(1)) if img_m else "",
            "builds_url": BASE + "/wiki/delta-force/weapon-builds/%s/" % slug,
        })
    seen = set()
    unique = []
    for weapon in weapons:
        if weapon["slug"] not in seen:
            seen.add(weapon["slug"])
            unique.append(weapon)
    return unique


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default="weapons-feed.json")
    parser.add_argument("--prev", default=None,
                        help="previous feed file for new-weapon detection "
                             "(default: --out if it exists)")
    args = parser.parse_args()

    try:
        builds_html = fetch(BUILDS_URL)
        time.sleep(1)
        weapons_html = fetch(WEAPONS_URL)
    except Exception as exc:  # noqa: BLE001 - report and keep old file
        print("error: cannot fetch senseos.gg: %s" % exc, file=sys.stderr)
        return 1

    builds = parse_top_builds(builds_html)
    weapons = parse_weapons(weapons_html)
    if len(weapons) < MIN_WEAPONS:
        print("error: only %d weapons parsed, refusing to write"
              % len(weapons), file=sys.stderr)
        return 1
    if len(builds) < MIN_TOP_BUILDS:
        print("error: only %d top builds parsed, refusing to write"
              % len(builds), file=sys.stderr)
        return 1

    prev_path = args.prev or args.out
    old_slugs = set()
    try:
        with open(prev_path, encoding="utf-8") as fh:
            old_slugs = {w.get("slug") for w in
                         json.load(fh).get("weapons", [])}
    except (OSError, ValueError, AttributeError):
        old_slugs = set()
    new_weapons = [w["slug"] for w in weapons if w["slug"] not in old_slugs]
    if not old_slugs:
        new_weapons = []

    now = datetime.datetime.now(datetime.timezone.utc)
    out = {
        "updated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "senseos.gg Delta Force weapon builds + weapons list",
        "status": "verified",
        "counts": {
            "weapons": len(weapons),
            "top_builds": len(builds),
            "new_weapons": len(new_weapons),
        },
        "weapons": weapons,
        "top_builds": builds,
        "new_weapons": new_weapons,
    }
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=2, sort_keys=True)
        fh.write("\n")
    print("wrote %s: %d weapons, %d top builds, %d new"
          % (args.out, len(weapons), len(builds), len(new_weapons)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
