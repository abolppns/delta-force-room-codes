#!/usr/bin/env python3
"""Dry-run copy plan for private-candidate files. Default: prints only, copies nothing.
--apply copies (never moves, never deletes, refuses to overwrite).
Usage: python3 plan_copy.py SRC DST [--apply]"""
import pathlib, shutil, sys
args = [a for a in sys.argv[1:] if a != "--apply"]; apply = "--apply" in sys.argv
if len(args) != 2:
    sys.exit(__doc__)
src, dst = pathlib.Path(args[0]).resolve(), pathlib.Path(args[1]).resolve()
FILES = ["data/telegram-news.json", "docs/SOURCES.md", "docs/PROGRESS.md", "docs/LEGAL_DRAFT.md",
         "docs/ROADMAP.md", "docs/BUGS.md", "docs/ai-assistant.md",
         "scripts/telegram_news.py", "scripts/approve_news.py", "config/sources.yml"]
for rel in FILES:
    s, d = src / rel, dst / rel
    if not s.is_file():
        print(f"MISSING  {rel}"); continue
    if d.exists():
        print(f"SKIP     {rel} (destination exists, not overwritten)"); continue
    print(f"{'COPY    ' if apply else 'WOULD COPY'} {rel} -> {d}")
    if apply:
        d.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(s, d)
print("dry-run only; re-run with --apply to copy" if not apply else "copied; originals untouched")
