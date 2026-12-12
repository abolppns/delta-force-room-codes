"""Delta Force Tracker — registry loader (Phase 3).

Reads config/sources.yml with a small, strict YAML-subset parser written on
the standard library only (PyYAML is not stdlib, and the runner must work in
GitHub Actions with zero installs).

Supported subset — exactly what sources.yml uses, nothing more:
  * `#` comments (outside quotes) and blank lines
  * nested maps by indentation (2 spaces per level)
  * lists of maps (`- key: value`, following keys at the item indent)
  * scalars: double-quoted (may span lines, folded with a space),
    single-quoted, plain scalars (int / true / false / string),
    inline flow maps `{ key: value, ... }`
  * multi-line plain scalars: a more-indented continuation line folds
    into the previous line with a single space

Anything outside this subset raises ConfigError loudly — a registry that
cannot be parsed is a failure, never a silent default.
"""

import re

USER_AGENT_RE = re.compile(r"^[\x20-\x7e]+$")


class ConfigError(Exception):
    """The registry file is missing, unreadable, or outside the subset."""


def _strip_comment(line):
    """Remove a trailing `#` comment, respecting quotes."""
    out = []
    quote = None
    i = 0
    while i < len(line):
        ch = line[i]
        if quote:
            out.append(ch)
            if ch == quote:
                if quote == "'" and i + 1 < len(line) and line[i + 1] == "'":
                    out.append("'")
                    i += 1
                else:
                    quote = None
        elif ch in "\"'":
            quote = ch
            out.append(ch)
        elif ch == "#":
            break
        else:
            out.append(ch)
        i += 1
    return "".join(out).rstrip()


def _split_top_level(text, sep=","):
    """Split on sep, ignoring separators inside quotes/braces/brackets."""
    parts, buf, quote, depth = [], [], None, 0
    i = 0
    while i < len(text):
        ch = text[i]
        if quote:
            buf.append(ch)
            if ch == quote:
                quote = None
        elif ch in "\"'":
            quote = ch
            buf.append(ch)
        elif ch in "{[":
            depth += 1
            buf.append(ch)
        elif ch in "}]":
            depth -= 1
            buf.append(ch)
        elif ch == sep and depth == 0:
            parts.append("".join(buf))
            buf = []
        else:
            buf.append(ch)
        i += 1
    parts.append("".join(buf))
    return parts


class _Line:
    __slots__ = ("indent", "text", "number")

    def __init__(self, indent, text, number):
        self.indent = indent
        self.text = text
        self.number = number


def _read_lines(raw):
    lines = []
    for number, raw_line in enumerate(raw.splitlines(), start=1):
        if not raw_line.strip():
            continue
        stripped = _strip_comment(raw_line)
        if not stripped.strip():
            continue
        indent = len(stripped) - len(stripped.lstrip(" "))
        if "\t" in stripped[:indent]:
            raise ConfigError(f"sources.yml line {number}: tabs are not allowed")
        lines.append(_Line(indent, stripped.strip(), number))
    return lines


def _unquote(text, number):
    """Parse one scalar. Returns (value, consumed_full_text?)."""
    if text.startswith('"'):
        # Double-quoted scalar; may span lines (handled by caller joining).
        if len(text) >= 2 and text.endswith('"') and not text.endswith('\\"'):
            inner = text[1:-1]
            return inner.replace('\\"', '"').replace("\\\\", "\\")
        raise ConfigError(f"sources.yml line {number}: unterminated string")
    if text.startswith("'"):
        if len(text) >= 2 and text.endswith("'"):
            return text[1:-1].replace("''", "'")
        raise ConfigError(f"sources.yml line {number}: unterminated string")
    if text.startswith("{") and text.endswith("}"):
        result = {}
        inner = text[1:-1].strip()
        if inner:
            for part in _split_top_level(inner):
                if ":" not in part:
                    raise ConfigError(
                        f"sources.yml line {number}: bad flow map {part!r}")
                key, _, value = part.partition(":")
                result[key.strip()] = _scalar(value.strip(), number)
        return result
    return _scalar(text, number)


def _scalar(text, number):
    if text in ("true", "True"):
        return True
    if text in ("false", "False"):
        return False
    if re.fullmatch(r"-?\d+", text):
        return int(text)
    if text in ("null", "~", ""):
        return None
    return text


def _parse_block(lines, pos, indent):
    """Parse a mapping or list block starting at lines[pos] with this indent.

    Returns (value, next_pos).
    """
    if pos >= len(lines) or lines[pos].indent != indent:
        return None, pos
    first = lines[pos]
    if first.text.startswith("- ") or first.text == "-":
        # List block.
        items = []
        while pos < len(lines) and lines[pos].indent == indent and (
            lines[pos].text.startswith("- ") or lines[pos].text == "-"
        ):
            line = lines[pos]
            item_text = line.text[1:].strip()
            if not item_text:
                # `-` alone: nested block on the next lines.
                value, pos = _parse_block(lines, pos + 1, indent + 2)
                items.append(value)
                continue
            # Inline first key of a mapping item: treat as a block whose
            # first line is the remainder, at indent+2.
            sub = [_Line(indent + 2, item_text, line.number)]
            j = pos + 1
            while j < len(lines) and lines[j].indent > indent:
                sub.append(lines[j])
                j += 1
            value, _ = _parse_block(sub, 0, indent + 2)
            items.append(value)
            pos = j
        return items, pos
    # Mapping block.
    result = {}
    while pos < len(lines) and lines[pos].indent == indent:
        line = lines[pos]
        if line.text.startswith("- "):
            break
        if ":" not in line.text:
            raise ConfigError(
                f"sources.yml line {line.number}: expected 'key: value', got {line.text!r}")
        key, _, rest = line.text.partition(":")
        key = key.strip()
        rest = rest.strip()
        if rest:
            # Value may continue on following lines (quoted or plain scalar
            # folded with a space) while they are more indented and do not
            # start a new key.
            # Block scalar indicators (>, |, with chomping) carry no text.
            value_text = "" if rest in (">", ">-", ">+", "|", "|-", "|+") else rest
            j = pos + 1
            while j < len(lines) and lines[j].indent > indent:
                nxt = lines[j]
                # A continuation line that looks like a new key ends the
                # scalar -- but a URL (https://...) is not a key (#21).
                if re.match(r"^[A-Za-z0-9_.-]+:", nxt.text) and not re.match(
                        r"^[A-Za-z][A-Za-z0-9+.-]*://", nxt.text):
                    break
                value_text = (value_text + " " + nxt.text).strip()
                j += 1
            result[key] = _unquote(value_text, line.number)
            pos = j
        else:
            # Nested block (or empty value) on the following lines.
            if pos + 1 < len(lines) and lines[pos + 1].indent > indent:
                value, pos = _parse_block(lines, pos + 1, lines[pos + 1].indent)
                result[key] = value
            else:
                result[key] = None
                pos += 1
    return result, pos


def load_registry(path):
    """Load config/sources.yml. Returns a Registry."""
    try:
        with open(path, encoding="utf-8") as fh:
            raw = fh.read()
    except OSError as exc:
        raise ConfigError(f"cannot read registry {path}: {exc}") from exc
    lines = _read_lines(raw)
    if not lines:
        raise ConfigError(f"registry {path} is empty")
    data, _ = _parse_block(lines, 0, lines[0].indent)
    if not isinstance(data, dict):
        raise ConfigError("registry top level must be a mapping")
    return Registry(data, path)


class SourceEntry:
    """One source from the registry."""

    def __init__(self, raw):
        if not isinstance(raw, dict):
            raise ConfigError(f"source entry must be a mapping, got {raw!r}")
        self.raw = raw
        self.id = raw.get("id")
        self.kind = raw.get("kind")
        self.url = raw.get("url")
        self.priority = raw.get("priority", 99)
        self.enabled = bool(raw.get("enabled", False))
        self.voter = bool(raw.get("voter", False))
        self.expected_counts = raw.get("expected_counts") or {}
        self.note = raw.get("note") or ""
        if not self.id or not self.kind or not self.url:
            raise ConfigError(f"source entry missing id/kind/url: {raw!r}")
        if not isinstance(self.url, str) or not self.url.startswith("http"):
            raise ConfigError(f"source {self.id}: bad url {self.url!r}")


class Registry:
    """The parsed source registry."""

    def __init__(self, data, path):
        self.path = path
        self.version = data.get("version")
        if self.version != 1:
            raise ConfigError(f"unsupported registry version: {self.version!r}")
        self.defaults = data.get("defaults") or {}
        self.timeout = int(self.defaults.get("timeout_seconds", 20))
        self.retries = int(self.defaults.get("retries", 2))
        self.delay = float(self.defaults.get("delay_between_requests_seconds", 2))
        self.user_agent = str(self.defaults.get("user_agent", "DeltaForceTracker/1.0"))
        if not USER_AGENT_RE.match(self.user_agent):
            raise ConfigError("user_agent must be plain printable ASCII")
        raw_sources = data.get("sources")
        if not isinstance(raw_sources, list) or not raw_sources:
            raise ConfigError("registry has no sources list")
        self.sources = [SourceEntry(s) for s in raw_sources]
        ids = [s.id for s in self.sources]
        if len(set(ids)) != len(ids):
            raise ConfigError(f"duplicate source ids: {ids}")

    def enabled(self, kind=None):
        """Enabled sources, by priority (lowest first)."""
        out = [s for s in self.sources if s.enabled]
        if kind is not None:
            out = [s for s in out if s.kind == kind]
        return sorted(out, key=lambda s: s.priority)

    def get(self, source_id):
        for source in self.sources:
            if source.id == source_id:
                return source
        raise ConfigError(f"unknown source id: {source_id}")
