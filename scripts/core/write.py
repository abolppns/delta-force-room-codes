"""Delta Force Tracker — atomic writes and history (Phase 3).

Two promises, from docs/ARCHITECTURE.md §7:

  * Atomic write: data is written to a temp file in the same directory,
    then renamed over the target. A crash mid-write never leaves a
    half-written feed.
  * No-op on no-change: a file is written only when its content actually
    changed. A run that finds nothing new writes nothing and commits
    nothing, so `generated_at` / `last_success_at` mean "last successful
    update", not "last run".

History: when a day's codes are published (verified or unverified), the
day is recorded in data/history/YYYY-MM.json (one entry per day, written
only on publish). The history month file is schema-validated BEFORE the
atomic write (issue #3: validate first, write later), so an invalid
payload can never land on disk.
"""

import json
import os
import re
import tempfile
from pathlib import Path

from scripts.core import validate as _validate

ROOT = Path(__file__).resolve().parent.parent.parent
_HISTORY_SCHEMA = ROOT / "schemas" / "history.schema.json"


def canonical_json(data):
    """The exact bytes a feed file is written with (sorted keys, 2-space)."""
    return (json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True)
            + "\n").encode("utf-8")


def atomic_write(path, data_bytes):
    """Write bytes to path atomically (temp file + rename in same dir)."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(
        dir=str(path.parent), prefix=path.name + ".", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data_bytes)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def read_json(path):
    """Read a JSON file, or return None when it does not exist / is bad."""
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def content_changed(path, new_data):
    """True when the file at path differs from new_data (or is missing)."""
    old = read_json(path)
    if old is None:
        return True
    return canonical_json(old) != canonical_json(new_data)


def update_history(history_dir, date, status, codes, sources):
    """Upsert one day in data/history/YYYY-MM.json.

    date: "YYYY-MM-DD". codes: {map: code}. sources: [source ids].
    Returns the history file path, or None when nothing was written
    (the day was already recorded identically).

    The assembled month file is schema-validated before the atomic
    write (issue #3), so a ValidationError is raised before anything
    lands on disk and history can never be polluted by a bad payload.
    """
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", date or ""):
        raise ValueError(f"bad history date: {date!r}")
    if status not in ("verified", "unverified", "stale", "conflict"):
        raise ValueError(f"bad history status: {status!r}")
    for m, code in codes.items():
        # [0-9], not \d: \d is Unicode-aware and accepts Persian/Indic
        # digits (issue #1).
        if not re.fullmatch(r"[0-9]{4}", code or ""):
            raise ValueError(f"bad history code for {m}: {code!r}")
    history_dir = Path(history_dir)
    month = date[:7]
    path = history_dir / f"{month}.json"
    old = read_json(path)
    days = list(old.get("days", [])) if isinstance(old, dict) else []
    entry = {
        "date": date,
        "status": status,
        "sources": sorted(sources),
        "codes": {m: codes[m] for m in sorted(codes)},
    }
    for i, day in enumerate(days):
        if day.get("date") == date:
            if day == entry:
                write_history_index(history_dir)
                return None
            days[i] = entry
            break
    else:
        days.append(entry)
    days.sort(key=lambda d: d["date"])
    new_data = {"schema_version": 1, "month": month, "days": days}
    # Validate the full month document BEFORE writing it (issue #3):
    # an invalid payload raises here instead of landing on disk.
    _validate.check_or_raise(new_data, _HISTORY_SCHEMA)
    atomic_write(path, canonical_json(new_data))
    write_history_index(history_dir)
    return path


def write_history_index(history_dir):
    """Write data/history/index.json: {"schema_version": 1, "months": [...]}. 

    The frontend reads the index first, then fetches only the months
    listed there (a static site cannot list a directory). Months are
    the YYYY-MM.json files present in the directory, sorted ascending.
    No-op when the index already lists exactly those months.
    """
    history_dir = Path(history_dir)
    months = sorted(
        p.name[:-5] for p in history_dir.glob("????-??.json")
        if re.fullmatch(r"\d{4}-\d{2}", p.name[:-5]))
    index_path = history_dir / "index.json"
    new_data = {"schema_version": 1, "months": months}
    old = read_json(index_path)
    if old == new_data:
        return None
    atomic_write(index_path, canonical_json(new_data))
    return index_path
