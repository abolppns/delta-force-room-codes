"""Delta Force Tracker — structure-based HTML parsing (Phase 3).

The v0 room-code parser tracked nesting with a plain counter: every
start tag added 1, every end tag subtracted 1. That breaks on void
elements (img, br, meta, link, hr, input, ...) — they open but never
close, so the counter drifts upward and a card that should have closed
stays "open" forever. It only worked on deltaforcetools.gg because that
page happens to self-close its void tags (`<img ... />`); a page that
writes plain `<img>` breaks it. (Regression test: tests/test_pipeline.py,
TestVoidTagDepthBug.)

TreeParser fixes this by keeping a real stack of open, non-void tags:

  * void elements never enter the stack (and never need a close),
  * a start tag pushes, an end tag pops up to and including its match,
  * an end tag with no open match is ignored (malformed HTML),
  * `depth` is always the true nesting depth: len(stack).

Subclasses override the on_* hooks; they never touch the stack directly.
Helpers: has_class(attrs, name), attr(attrs, name).

GOTCHA (found 2026-12-10, SenseOS weapons parser): void elements NEVER
reach on_open — they are routed to on_void. An `if tag == "img": ...`
branch inside on_open silently never fires. Read img/meta/link/br
inside on_void. (Regression test: tests/test_pipeline.py,
TestVoidTagDepthBug.)
"""

from html.parser import HTMLParser

VOID_ELEMENTS = frozenset({
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
    "meta", "param", "source", "track", "wbr",
})


def has_class(attrs, name):
    """True when the attrs dict's class list contains name."""
    return name in (attrs.get("class") or "").split()


def attr(attrs, name, default=None):
    return attrs.get(name, default)


class TreeParser(HTMLParser):
    """HTMLParser with a correct open-tag stack. Subclass and use hooks."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self._stack = []

    @property
    def depth(self):
        """Current nesting depth (open non-void tags)."""
        return len(self._stack)

    @property
    def path(self):
        """Tuple of open tag names, outermost first (debugging aid)."""
        return tuple(self._stack)

    # -- HTMLParser callbacks (final; subclasses use on_* hooks) --------
    @staticmethod
    def _attrs_first_wins(attrs):
        # Browsers keep the FIRST duplicate attribute (#37.1).
        out = {}
        for k, v in attrs:
            if k not in out:
                out[k] = v
        return out

    def handle_starttag(self, tag, attrs):
        attrs = self._attrs_first_wins(attrs)
        if tag in VOID_ELEMENTS:
            self.on_void(tag, attrs)
            return
        self._stack.append(tag)
        self.on_open(tag, attrs)

    def handle_startendtag(self, tag, attrs):
        # `<br/>` and `<div/>`: HTMLParser routes self-closing tags here.
        # Void elements stay void; a non-void self-closing tag opens and
        # immediately closes (it contributes no depth after the call).
        attrs = self._attrs_first_wins(attrs)
        if tag in VOID_ELEMENTS:
            self.on_void(tag, attrs)
            return
        self._stack.append(tag)
        self.on_open(tag, attrs)
        self._stack.pop()
        self.on_close(tag)

    def handle_endtag(self, tag):
        if tag in VOID_ELEMENTS:
            return  # a stray `</br>` is meaningless; ignore it
        if tag in self._stack:
            # Pop up to and including the match: tolerates a missing
            # close tag in malformed HTML without losing the whole stack.
            while self._stack:
                if self._stack.pop() == tag:
                    break
            self.on_close(tag)
        # else: end tag with no open match — ignore it.

    def handle_data(self, data):
        # script/style text is code, not page content (#37.2).
        if "script" in self._stack or "style" in self._stack:
            return
        if data.strip():
            self.on_text(data)

    # -- Hooks for subclasses -------------------------------------------
    def on_open(self, tag, attrs):
        """A non-void element opened."""

    def on_close(self, tag):
        """A non-void element closed."""

    def on_void(self, tag, attrs):
        """A void element (img, br, meta, ...) was seen."""

    def on_text(self, data):
        """Non-blank text was seen (data is the raw chunk, unstripped)."""
