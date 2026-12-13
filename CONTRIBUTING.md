# Contributing to Delta Force Tracker

Thanks for helping. Delta Force Tracker is a small, principled,
**all-rights-reserved** project (see [LICENSE.md](LICENSE.md)) — it
is not open source. The most valuable help is accurate reports:
wrong codes, wrong data, and bugs. Please read this page before
opening an issue or pull request.

## How to help

- **Report a wrong code** — use the "Wrong door code" issue template
  (map, code shown, correct code, source, date). We check against
  the official HQ Tool Station.
- **Report wrong or missing data** — operators, keycards, weapons,
  maps, Warfare: tell us what is wrong, what it should be, and your
  source (an in-game screenshot is ideal). We never publish a number
  we cannot verify.
- **Report a bug** — use the "Bug report" template (page,
  device/browser, what happened, what should have happened, steps).
  For security issues, see [SECURITY.md](SECURITY.md).
- **Suggest a feature or a source** — use the "Feature request"
  template. For a new data source, include its terms/robots status;
  if a source bans scraping or republication, we ask permission
  first and do not fetch until it is granted.

## Code contributions

Because the project is all-rights-reserved, code contributions are
**by maintainer invitation or prior agreement only**. Please do not
open unsolicited pull requests, and do not copy this project's code,
design, data compilations, or summaries into other projects. If you
would like to collaborate, open an issue first and describe what you
have in mind; any agreed contribution is made under the project's
license terms as arranged with the maintainer.

Sensitive internals (data-collection pipeline, news drafts, assistant
proxy internals) live in a private repository, so this public
repository intentionally contains the published site and data, not
the full workshop.

## Project rules (non-negotiable)

These rules keep the tool honest, legal, and offline-friendly:

- **No cheats, no game-file access, no memory reading.** Only public
  web pages and public APIs.
- **Fail-safe data:** on any fetch, parse, or validation failure,
  keep the previous data and fail loudly. Never publish garbage, and
  never present unverified data as verified.
- **Never invent numbers** — prices, cooldowns, durations, drop
  rates, respawn times. Unknown stays unknown and is labeled as such.
- **Respect sources:** clear User-Agent, low request rate, terms and
  robots honored, sources credited in the UI and docs. If a source
  asks us to stop, we stop.
- **Assistant guardrails:** game-only answers grounded in site data;
  door codes never come from a model; a user's API key never leaves
  their browser except to their chosen provider.
- **Persian + English:** every user-facing string exists in both
  languages with identical keys; Persian text is right-aligned.
- **No secrets anywhere:** never include an API key, token, or
  password in an issue, pull request, or commit. If you shared one
  publicly by mistake, revoke it at the provider immediately.

## Reporting quality

A good report is short and checkable: what you saw, where (page or
map), when, and the evidence (source link or screenshot). Reports
without a source may wait until we can verify them ourselves — that
is deliberate, not a dismissal.
