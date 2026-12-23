"""Free machine translation to Persian (no key, fail-soft).

Uses Google Translate's public gtx endpoint. It is unofficial and can
break or rate-limit at any time, so every failure returns "" and the
caller keeps the original text (labelled by source on the site).
Translations are cached by the callers in the data files themselves
(title_fa / summary_fa survive merges), so each story is translated
once, not on every run.
"""

import json
import urllib.parse
import urllib.request

_ENDPOINT = ("https://translate.googleapis.com/translate_a/single"
             "?client=gtx&dt=t&tl=fa")
_UA = ("DeltaForceTracker/1.0 "
       "(+https://github.com/abolppns/delta-force-room-codes)")


def translate_fa(text, source_lang="auto", timeout=15, opener=None):
    """Persian translation of text, or "" on any failure.

    Numbers/names are not guaranteed byte-for-byte by machine
    translation; callers keep the original text alongside and the
    site links the original post.
    """
    text = (text or "").strip()
    if not text or source_lang == "fa":
        return text if source_lang == "fa" else ""
    if len(text) > 800:
        chunks, cur = [], ""
        for sent in __import__("re").split(r"(?<=[.!؟\n])\s+", text):
            if len(cur) + len(sent) > 800 and cur:
                chunks.append(cur); cur = sent
            else:
                cur = (cur + " " + sent).strip()
        if cur: chunks.append(cur)
        parts = [translate_fa(c, source_lang, timeout, opener) for c in chunks]
        return " ".join(x for x in parts if x).strip() if any(parts) else ""
    url = (_ENDPOINT + "&sl=" + urllib.parse.quote(source_lang or "auto")
           + "&q=" + urllib.parse.quote(text))
    req = urllib.request.Request(url, headers={"User-Agent": _UA})
    try:
        open_fn = opener or urllib.request.urlopen
        with open_fn(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
        parts = [seg[0] for seg in (data[0] or [])
                 if isinstance(seg, list) and seg and seg[0]]
        out = "".join(parts).strip()
    except Exception:
        return ""
    # A translation with no Persian script is a failure, not a result.
    if not any("\u0600" <= ch <= "\u06ff" for ch in out):
        return ""
    return _glossary(out)


_GLOSSARY = {
    "زیرو دم": "زیرو دم", "لایالی گروو": "لایالی گروو",
    "اسپیس سیتی": "اسپیس سیتی", "براکش": "براکش",
    "تاید پریزون": "تاید پریزون", "دلتا فورس": "دلتا فورس",
}
def _glossary(out):
    for k, v in _GLOSSARY.items():
        out = out.replace(k, v)
    return out
