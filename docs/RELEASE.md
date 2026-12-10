# Delta Force Tracker — Release checklist (Phase 7)

## What is already done (staged, not published)

- [x] README (purpose, screenshots, live link, sources + credits, JSON examples, how it updates, local run, layout, license, disclaimer)
- [x] LICENSE (MIT) — `LICENSE.md`
- [x] CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, CHANGELOG.md
- [x] Issue templates: wrong code, new weapon, bug, feature (`.github/ISSUE_TEMPLATE/`)
- [x] Footer + About page: disclaimer, source credits, takedown info with the GitHub Issues link, public feed-health Status section
- [x] Deploy workflow (`.github/workflows/deploy-pages.yml`) + CI (`.github/workflows/ci.yml`)
- [x] Screenshots: `docs/screenshots/home-mobile-fa.png`, `home-desktop-en.png`, `builds-desktop-en.png`
- [x] Old scraper scripts deleted from staging (`scripts/fetch_room_codes.py`, `fetch_news_feed.py`, `fetch_weapons_feed.py`) — the v1 pipeline in `scripts/core/` + `scripts/adapters/` + `scripts/run.py` replaces them
- [x] Fresh-clone check: README instructions run the pipeline and the site (see "Verification" below)
- [x] All 91 tests pass (Phase 8); Lighthouse mobile 92/100/100/100
- [x] Health-check workflow (`.github/workflows/health-check.yml`) + `docs/MAINTENANCE.md` (Phase 8)

## What Spider runs (in order — nothing here is done by Muse)

### 1. Upload the new tree to the public repo
Upload the full contents of the staging folder (`github-push/public/`) to `abolppns/delta-force-room-codes`, replacing what is there. Keep the repo's existing `room-codes.json` history — the new pipeline keeps writing it.

### 2. Delete the old files from the repo (same upload session)
- `.github/workflows/main.yml` — the old room-codes workflow. **If it stays, it runs alongside the new `update-room-codes.yml` and both write the feed.**
- The old "Update weapons feed" workflow file, if it is still listed under Actions (it scrapes SenseOS — Terms §5 conflict). If it was already replaced by the new `update-weapons-feed.yml`, nothing to do.
- `scripts/fetch_room_codes.py`, `scripts/fetch_news_feed.py`, `scripts/fetch_weapons_feed.py` — deleted from staging already; delete the repo copies too.

### 3. Enable GitHub Pages
Repo Settings → Pages → Build and deployment → Source: **GitHub Actions**. (One time.)

### 4. Run the workflows once, manually
Actions tab → run each once: "Update room codes", "Update news feed", "Update weapons feed", "Deploy site to GitHub Pages". All four should go green. The deploy URL is `https://abolppns.github.io/delta-force-room-codes/`.

### 5. Check the live site on your phone
Open the Pages URL: codes render (6 cards), copy works, Persian RTL reads right, Builds/Weapons/News load, About shows the feed-health table. If anything looks wrong, open a bug issue — do not edit the live files by hand.

### 6. Tag v0.9.0 (soft launch)
```bash
git tag -a v0.9.0 -m "Delta Force Tracker 0.9.0 — soft launch (rebuild)"
git push origin v0.9.0
```
Share the link with a small private group only. Collect feedback for a few days (wrong codes, layout on their phones, missing weapons).

### 7. Fix, then tag v1.0.0
Fix what the soft launch finds (each fix gets a regression test + a BUGS.md entry), update `CHANGELOG.md` (move the entry from Unreleased to `[1.0.0]`), then:
```bash
git tag -a v1.0.0 -m "Delta Force Tracker 1.0.0"
git push origin v1.0.0
```

### 8. Announce (after v1.0.0)

**English:**
> Delta Force Tracker is live — today's door codes, top Gunsmith builds, and official news, free and unofficial. No account, works offline, in Persian and English: https://abolppns.github.io/delta-force-room-codes/

**Persian:**
> «دلتا فورس ترکر» اومد — رمز درهای امروز، بهترین بیلدها و اخبار رسمی بازی، رایگان و بدون حساب کاربری. آفلاین هم کار می‌کنه، فارسی و انگلیسی: https://abolppns.github.io/delta-force-room-codes/

Post wherever players gather (with the repo link, not a file attachment). Do not pay for promotion; do not post in official channels as if it were official.

## Verification (done 2026-12-10, before this checklist)

Fresh-clone simulation: the repo tree was copied to a temp dir and the README instructions were run from there — `python3 scripts/run.py --feed all --fixtures tests/fixtures --today 2026-12-10 --dry-run` exits 0 with schema-valid output; `python3 -m http.server` serves the site and all 6 pages render with zero console errors; the full test suite (91 tests, Phase 8) passes. The real GitHub Actions runs (step 4) are the remaining verification — they cannot be run from this VM.

## Deviation logged (Phase 7 decision)

The prompt pack said Phase 7 deletes the v0 mirror files (root `room-codes.json` / `news-feed.json` / `weapons-feed.json`) with the old scripts and old page. **Not done:** the live v0 artifact page reads the root `room-codes.json` feed, and the new site is not deployed yet — deleting the mirrors now would break the live tool before its replacement is proven. The runner keeps writing the mirrors (`scripts/core/compat.py`); they are deleted in a follow-up once the new site is live and the old page is retired. The old *scripts* are deleted (step 2 above); the old *workflows* must be deleted by Spider (step 2).
