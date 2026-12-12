"""Delta Force Tracker — shared adapter helpers (Phase 3).

Map-name canonicalization: the mirrors spell the six maps differently
(deltaforcetools says "Dam", dfloadout uses Vietnamese names). Every
door-code adapter maps whatever the page says onto the canonical v1 names
before the core ever sees it.
"""

import re

MAPS = ["Zero Dam", "Layali Grove", "Brakkesh", "Space City", "Tide Prison", "AZ3"]

# ASCII-only: Python's \d is Unicode-aware and would also accept
# Persian/Arabic-Indic or superscript digits (issue #1).
CODE_RE = re.compile(r"^[0-9]{4}$")

# Canonical map -> every spelling seen on the mirrors (lowercased).
MAP_ALIASES = {
    "Zero Dam": {"zero dam", "dam", "đập nước zero"},
    "Layali Grove": {"layali grove", "layali", "thung lũng layali", "longbow valley"},
    "Brakkesh": {"brakkesh", "phố cổ brakkesh", "bakshe"},
    "Space City": {"space city", "trạm không gian", "spaceport"},
    "Tide Prison": {"tide prison", "ngục giam thủy triều", "tide_prison"},
    "AZ3": {"az3"},
}

# dfloadout panel ids (href="#dp-panel-<slug>") -> canonical map.
DFLOADOUT_PANELS = {
    "zero_dam": "Zero Dam",
    "longbow_valley": "Layali Grove",
    "bakshe": "Brakkesh",
    "spaceport": "Space City",
    "tide_prison": "Tide Prison",
    "az3": "AZ3",
}


def canonical_map(name):
    """Map a page's spelling of a map name onto the canonical v1 name."""
    n = (name or "").strip().lower()
    for canon, aliases in MAP_ALIASES.items():
        if n in aliases:
            return canon
    return None


def mode_from_code(code):
    """The Gunsmith code's mode segment is the single source of truth.

    Code shape: "<Weapon>-<Mode>-<share id>". Returns "warfare" /
    "operations" / "detonation", or None when the code has no valid
    mode segment (the build is then rejected, never guessed).
    """
    m = re.search(r"-(Warfare|Operations|Detonation)-[A-Z0-9]{10,30}$", code or "")
    if not m:
        return None
    return m.group(1).lower()


def weapon_from_code(code):
    """The weapon part of a Gunsmith code ("AK-12 Assault Rifle")."""
    m = re.search(r"^(.+)-(?:Warfare|Operations|Detonation)-[A-Z0-9]{10,30}$",
                  code or "")
    return m.group(1) if m else None


def slugify(name):
    """URL-safe slug from a weapon name ("AK-12" -> "ak-12")."""
    slug = re.sub(r"[^a-z0-9]+", "-", (name or "").lower()).strip("-")
    return slug or "unknown"


def now_iso():
    """Current UTC time as an ISO-8601 string with a Z suffix."""
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
