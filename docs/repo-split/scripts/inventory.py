#!/usr/bin/env python3
"""Dry-run inventory: classify a repo tree public vs private-candidate. Read-only.
Usage: python3 inventory.py [path-to-public-tree]"""
import pathlib, sys
root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
PRIVATE_CANDIDATES = {"data/telegram-news.json", "docs/SOURCES.md", "docs/PROGRESS.md",
    "docs/LEGAL_DRAFT.md", "docs/ROADMAP.md", "docs/BUGS.md", "docs/ai-assistant.md",
    "scripts/telegram_news.py", "scripts/approve_news.py", "config/sources.yml"}
SKIP = {"node_modules", "__pycache__", ".git"}
pub = priv = 0
for p in sorted(root.rglob("*")):
    if p.is_dir() or SKIP & set(p.relative_to(root).parts):
        continue
    rel = p.relative_to(root).as_posix()
    tag = "PRIVATE?" if rel in PRIVATE_CANDIDATES else "public  "
    priv += tag.startswith("PRIVATE"); pub += not tag.startswith("PRIVATE")
    print(f"{tag} {rel} ({p.stat().st_size} B)")
print(f"\npublic: {pub} files, private-candidates: {priv} files (nothing was moved)")
