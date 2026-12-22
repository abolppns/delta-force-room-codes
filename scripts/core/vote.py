"""Delta Watch — voting and freshness (Phase 3).

Door codes are published only on agreement, never on a single voice
(v48, audit sec#6 — "2-of-3 majority"):

  * A source votes only when it returned a complete set of all six maps
    AND the date the source itself claims for the codes (source_date)
    equals today's UTC date. Anything else is stale, not a vote.
  * Fresh voters are grouped by their full six-map set. If the largest
    group has 2+ members and is strictly larger than every other
    group -> "verified" with that set; any voter outside it is
    recorded as outvoted in detail["outvoted"] (2-of-3 majority: one
    wrong or compromised source can no longer block today's codes).
  * Exactly 1 fresh voter -> "single-source": NOT published (a single
    site that is wrong, compromised or trolling must not reach every
    user); the previous feed is kept and marked stale.
  * 2+ fresh voters with no strict majority of 2+ (e.g. 1-vs-1) ->
    "conflict": keep the previous data, mark the feed conflict, exit
    non-zero.
  * No fresh source (all stale or failed) -> "stale" or "no-data".

  "unverified" is no longer produced by the vote; the status stays in
  the schema for older feeds/history.

The official HQ Tool Station is the ground truth for manual verification,
not a voter: its page is JS-rendered and plain urllib sees no codes there
(verified 2026-12-10: the raw HTML is a ~6 KB shell with no 4-digit
numbers at all — see tests/fixtures/hq/).
"""

MAPS = ["Zero Dam", "Layali Grove", "Brakkesh", "Space City", "Tide Prison", "AZ3"]


def is_complete(codes):
    """True when codes cover all six maps with 4-digit ASCII values.

    isascii() first: isdigit() alone also accepts non-ASCII digits
    (Persian/Arabic-Indic, superscripts) — issue #1.
    """
    if not isinstance(codes, dict):
        return False
    return all(
        isinstance(codes.get(m), str) and codes[m].isascii()
        and len(codes[m]) == 4 and codes[m].isdigit()
        for m in MAPS
    )



def fresh_date(source_date, today):
    """True when a source's own claimed date is today's UTC date."""
    return source_date == today

def classify_result(res, today):
    """The one status vocabulary for a fetched source result.

    Mirrors vote_door_codes()'s bucketing exactly (issue #26): the vote
    detail and the feed's published sources array must never disagree
    about the same run.

      "failed"      fetch/parse crashed (res.ok is False)
      "incomplete"  answered, but not all six maps have 4-digit ASCII
                    codes (checked BEFORE freshness, like the vote)
      "stale"       complete, but the source's own date is not today
      "ok"          complete and fresh — a full vote

    Returns one of those four strings.
    """
    if not res.get("ok"):
        return "failed"
    if not is_complete(res.get("codes") or {}):
        return "incomplete"
    if not fresh_date(res.get("source_date"), today):
        return "stale"
    return "ok"


def vote_door_codes(results, today):
    """Vote across door-code sources.

    results: list of dicts, one per attempted source:
        {source_id, ok, codes, source_date, fetched_at, error}
      ok=False means fetch/parse failed; codes/source_date may be None.
    today: "YYYY-MM-DD" (UTC).

    Returns (outcome, codes, detail) where outcome is one of
    "verified" | "single-source" | "conflict" | "stale" | "no-data",
    codes is the winning {map: code} dict or None, and detail is a dict
    with per-source notes (for the log and the feed's sources array).
    """
    detail = {"fresh": [], "stale": [], "failed": [], "incomplete": []}
    fresh = []
    for res in results:
        sid = res["source_id"]
        status = classify_result(res, today)
        if status == "failed":
            detail["failed"].append({"source": sid, "error": res.get("error")})
            continue
        if status == "incomplete":
            detail["incomplete"].append(
                {"source": sid, "got": sorted(res.get("codes") or {})})
            continue
        if status == "stale":
            detail["stale"].append(
                {"source": sid, "source_date": res.get("source_date")})
            continue
        fresh.append(res)
        detail["fresh"].append({"source": sid, "source_date": res.get("source_date")})

    if not fresh:
        if detail["stale"] or detail["incomplete"]:
            return "stale", None, detail
        return "no-data", None, detail

    if len(fresh) == 1:
        # One voice is never enough to publish (2-of-3 rule).
        return "single-source", None, detail

    groups = []  # [(codes, [results])] in first-seen order
    for res in fresh:
        for codes, members in groups:
            if codes == res["codes"]:
                members.append(res)
                break
        else:
            groups.append((res["codes"], [res]))
    groups.sort(key=lambda g: len(g[1]), reverse=True)
    top_codes, top = groups[0]
    runner_up = len(groups[1][1]) if len(groups) > 1 else 0
    if len(top) >= 2 and len(top) > runner_up:
        outvoted = [r["source_id"] for r in fresh if r not in top]
        if outvoted:
            detail["outvoted"] = outvoted
            detail["split"] = _split(fresh)
        return "verified", dict(top_codes), detail

    detail["split"] = _split(fresh)
    return "conflict", None, detail


def _split(fresh):
    """Per-map disagreement table for the log: {map: {source: code}}."""
    return {
        m: {r["source_id"]: r["codes"].get(m) for r in fresh}
        for m in MAPS
        if len({r["codes"].get(m) for r in fresh}) > 1
    }
