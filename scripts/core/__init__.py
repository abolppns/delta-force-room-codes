"""Delta Force Tracker — core package (Phase 3, implemented).

The core owns everything that is NOT source-specific:

  config  -- load config/sources.yml (stdlib YAML-subset parser)
  http    -- polite HTTP (timeout, retries with backoff, delay, User-Agent)
  html    -- structure-based HTML parsing (void-tag-safe TreeParser)
  vote    -- 2-of-3 majority + freshness check against the UTC date
  validate -- schema check before every write (tests/validate.py)
  write   -- atomic write, only when content actually changed; history
  failure -- consecutive-failure counter (feeds scripts/report_failure.py)
  compat  -- v1 -> v0 mirror for the live page until Phase 7

The core never knows a source's URL or page layout. All of that lives in
config/sources.yml (registry) and one adapter per source in
scripts/adapters/. Adding a source = adding a registry entry + an adapter,
never a core change.
"""

