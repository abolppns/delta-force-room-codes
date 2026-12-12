#!/usr/bin/env python3
"""Thin CLI wrapper: canonical validator is scripts/core/jsonschema_check.py (#16)."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from scripts.core.jsonschema_check import *  # noqa: F401,F403,E402
from scripts.core.jsonschema_check import main  # noqa: E402
if __name__ == "__main__":
    sys.exit(main(sys.argv))
