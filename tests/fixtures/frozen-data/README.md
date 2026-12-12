# Frozen pipeline fixtures (CI root-cause fix, 2026-12-12)

`room-codes.json` / `news-feed.json` / `weapons-feed.json` are frozen
copies of the Dec-10 feeds (room codes 0713/0402/0841/0239/0535/0020,
news 20 items, weapons 70/39). Pipeline tests seed their temp data dir
from these instead of the live `data/` files, which rotate daily via
`[skip ci]` data workflows — coupling tests to live data made CI go red
on the next human push. Assertions are unchanged; only the input is
frozen. See `docs/repo-split/ci-diagnosis.md`.
