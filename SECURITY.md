# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| 1.x (current) | Yes |
| 0.9.x (soft launch) | Yes |
| < 0.9 | No (the pre-rebuild v0 tool) |

## What this project handles

Very little, by design:

- **No user accounts, no login, no personal data.** The site stores only two local preferences in your own browser (language, theme) and a copy of the last fetched data for offline use.
- **No backend, no paid services, no secrets.** The pipeline runs on GitHub Actions with the built-in `GITHUB_TOKEN` only.
- **No third-party scripts.** The site loads nothing from outside its own origin.

## How to report a vulnerability

Open a GitHub Issue at <https://github.com/abolppns/delta-force-room-codes/issues> with the "Bug report" template and mark it as a security issue in the title (prefix `[security]`). Describe what you found, what it affects, and how to reproduce it.

- We acknowledge security reports **within 7 days**.
- If the issue is real, we fix it, add a regression test, record it in `docs/BUGS.md`, and credit you in the changelog (unless you prefer to stay anonymous).
- Please do not open a pull request that discloses an exploitable issue before we have had a chance to fix it — describe it in the issue first.

## Scope

In scope: the site (`web/`), the pipeline (`scripts/`), the workflows (`.github/workflows/`), the feeds (`data/`, `feeds/`).

Out of scope: the game itself, the sources we fetch from (report issues with them to their owners), and other people's browsers or devices.

## Past review

A full security review was done in Phase 6 (2026-12-10) and is recorded in `docs/BUGS.md`: no `innerHTML`/`document.write`/`eval` in the frontend, strict CSP on all pages, links hardened against `javascript:` URLs, minimal workflow permissions, stdlib-only Python, zero JavaScript runtime dependencies.
