#!/usr/bin/env python3
"""Delta Force Tracker — WCAG contrast check for the design tokens.

Reads the hex values straight out of web/assets/css/tokens.css (dark
and light blocks) and checks every text/background pair the design
uses. Exits 0 only when every pair meets its threshold:

  * normal text:   >= 4.5:1  (WCAG AA)
  * large text (>= 18.66px bold / 24px): >= 3:1  (WCAG AA large)
  * UI components / focus rings / borders: >= 3:1 (WCAG 1.4.11)

Run after any token change:
  python3 scripts/check_contrast.py
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOKENS = ROOT / "web" / "assets" / "css" / "tokens.css"

# (foreground token, background token, minimum ratio, note)
DARK_PAIRS = [
    ("--text", "--bg", 4.5, "body text on page"),
    ("--text", "--surface", 4.5, "body text on cards"),
    ("--text", "--surface-2", 4.5, "body text on chips/inputs"),
    ("--text-muted", "--bg", 4.5, "secondary text on page"),
    ("--text-muted", "--surface", 4.5, "secondary text on cards"),
    ("--text-faint", "--bg", 3.0, "stamps/captions, large or bold only"),
    ("--on-accent", "--accent", 4.5, "text on amber button"),
    ("--on-accent", "--accent-hover", 4.5, "text on amber button (hover)"),
    ("--accent-text", "--bg", 4.5, "amber text/links on page"),
    ("--accent-text", "--surface", 4.5, "amber text/links on cards"),
    ("--success", "--bg", 4.5, "status text: verified"),
    ("--warning", "--bg", 4.5, "status text: stale/unverified"),
    ("--danger", "--bg", 4.5, "status text: conflict/error"),
    ("--info", "--bg", 4.5, "status text: info"),
    ("--success", "--success-bg", 4.5, "status chip: verified"),
    ("--warning", "--warning-bg", 4.5, "status chip: stale"),
    ("--danger", "--danger-bg", 4.5, "status chip: conflict"),
    ("--info", "--info-bg", 4.5, "status chip: info"),
    ("--on-success", "--success", 4.5, "filled success chip"),
    ("--on-warning", "--warning", 4.5, "filled warning chip"),
    ("--on-danger", "--danger", 4.5, "filled danger chip"),
    ("--on-info", "--info", 4.5, "filled info chip"),
    ("--focus-ring", "--bg", 3.0, "focus ring on page"),
    ("--border-strong", "--bg", 3.0, "input/card borders"),
]

LIGHT_PAIRS = [
    ("--text", "--bg", 4.5, "body text on page"),
    ("--text", "--surface", 4.5, "body text on cards"),
    ("--text", "--surface-2", 4.5, "body text on chips/inputs"),
    ("--text-muted", "--bg", 4.5, "secondary text on page"),
    ("--text-muted", "--surface", 4.5, "secondary text on cards"),
    ("--text-faint", "--bg", 3.0, "stamps/captions, large or bold only"),
    ("--on-accent", "--accent", 4.5, "text on amber button"),
    ("--on-accent", "--accent-hover", 4.5, "text on amber button (hover)"),
    ("--accent-text", "--bg", 4.5, "amber text/links on page"),
    ("--accent-text", "--surface", 4.5, "amber text/links on cards"),
    ("--success", "--bg", 4.5, "status text: verified"),
    ("--warning", "--bg", 4.5, "status text: stale/unverified"),
    ("--danger", "--bg", 4.5, "status text: conflict/error"),
    ("--info", "--bg", 4.5, "status text: info"),
    ("--success", "--success-bg", 4.5, "status chip: verified"),
    ("--warning", "--warning-bg", 4.5, "status chip: stale"),
    ("--danger", "--danger-bg", 4.5, "status chip: conflict"),
    ("--info", "--info-bg", 4.5, "status chip: info"),
    ("--on-success", "--success", 4.5, "filled success chip"),
    ("--on-warning", "--warning", 4.5, "filled warning chip"),
    ("--on-danger", "--danger", 4.5, "filled danger chip"),
    ("--on-info", "--info", 4.5, "filled info chip"),
    ("--focus-ring", "--bg", 3.0, "focus ring on page"),
    ("--border-strong", "--bg", 3.0, "input/card borders"),
]


def parse_tokens(css_text):
    """Return {theme: {token: hex}} for the dark and light blocks."""
    blocks = {}
    # Dark block: ":root,\n:root[data-theme="dark"] { ... }"
    m = re.search(r":root,\s*:root\[data-theme=\"dark\"\]\s*\{(.*?)\n\}",
                  css_text, re.S)
    if m:
        blocks["dark"] = dict(re.findall(r"(--[\w-]+):\s*(#[0-9a-fA-F]{6})",
                                         m.group(1)))
    m = re.search(r":root\[data-theme=\"light\"\]\s*\{(.*?)\n\}",
                  css_text, re.S)
    if m:
        blocks["light"] = dict(re.findall(r"(--[\w-]+):\s*(#[0-9a-fA-F]{6})",
                                          m.group(1)))
    return blocks


def luminance(hex_color):
    r, g, b = (int(hex_color[i:i + 2], 16) / 255
               for i in (1, 3, 5))
    channels = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
                for c in (r, g, b)]
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]


def contrast(fg, bg):
    l1, l2 = sorted((luminance(fg), luminance(bg)), reverse=True)
    return (l1 + 0.05) / (l2 + 0.05)


def main():
    css = TOKENS.read_text(encoding="utf-8")
    blocks = parse_tokens(css)
    failures = 0
    for theme, pairs in (("dark", DARK_PAIRS), ("light", LIGHT_PAIRS)):
        tokens = blocks.get(theme)
        if not tokens:
            print(f"FAIL {theme}: token block not found in tokens.css")
            return 1
        print(f"--- {theme} theme ---")
        for fg, bg, minimum, note in pairs:
            ratio = contrast(tokens[fg], tokens[bg])
            ok = ratio >= minimum
            failures += 0 if ok else 1
            print(f"{'OK  ' if ok else 'FAIL'} {ratio:5.2f}:1 "
                  f"(need {minimum:.1f})  {fg} on {bg}  — {note}")
    print(f"\n{len(DARK_PAIRS) + len(LIGHT_PAIRS)} pairs checked, "
          f"{failures} failing")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
