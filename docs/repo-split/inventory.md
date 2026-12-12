# Repo split inventory — public staging + private sibling (2026-12-12, read-only inspection)

Staging inspected: `github-push/public` (4,708 files, ~72 MB incl. `tests/node_modules` ~58 MB which is gitignored)
and `github-push/private` (13 files, ~324 KB). Nothing in staging was edited; tests ran in a copy under `/tmp`.

## 1. What exists today

### public/ (the live repo `abolppns/delta-force-room-codes` content)
| Area | Contents | Must stay public? |
|---|---|---|
| `web/` (262 files, 12 MB) | 27 HTML pages (incl. `assistant.html`, `miniapp.html`), CSS/JS, i18n fa/en, Leaflet, images (operators/maps/bosses/keycards/news), 2 MP3s (7.1 MB), `sw.js` cache **dft-v12 in staging** | YES — GitHub Pages serves it (`deploy-pages.yml` stages `web/`+`data/`+`feeds/`) |
| `data/` (24 files) + root mirrors `room-codes.json`, `news-feed.json`, `weapons-feed.json`, `feeds/*.xml` | Published JSON/RSS the site + miniapp + old v0 page read | YES — site fetches same-origin; root mirror is read cross-origin by old page/miniapp |
| `.github/workflows/` (7) | `ci.yml`, `deploy-pages.yml`, `update-room-codes.yml` (*/30), `update-news-feed.yml` (6h), `update-weapons-feed.yml` (daily, sources disabled/paused), `update-telegram-news.yml` (6h, Pillow), `health-check.yml` (6h) | YES for now — they commit data back to this repo with built-in `GITHUB_TOKEN`; moving them to a private repo needs a PAT secret (see §4) |
| `scripts/` (~35 py) | `run.py` pipeline, `core/`, `adapters/` (deltaforcetools, aimsector, dfloadout, deltaforcecodes monitor, senseos+dfbuilds disabled, steam, telegram), `telegram_news.py`, `approve_news.py`, `check_health.py`, `report_failure.py`, generators | Needed by the workflows above; splitting = cross-repo writes |
| `config/sources.yml` | Source registry, URLs, permission notes, contact email of dfloadout | Borderline (see §2) |
| `schemas/` (18), `tests/` (23 py modules + 3 .mjs + fixtures; node_modules gitignored) | Validation + tests | Public is fine; fixtures are saved third-party HTML snapshots |
| `docs/` (16) | ARCHITECTURE, SOURCES (permission drafts + contact emails), PROGRESS, BUGS, ROADMAP, RELEASE, ai-assistant, telegram-news-fa, LEGAL_DRAFT, screenshots | Mixed (see §2) |
| Root docs | README, README-setup-fa, CHANGELOG, LICENSE (all-rights-reserved since seamless pkg), CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, `.gitignore`, issue templates (4) | YES |

### private/ sibling (13 files — old v2 snapshot, NOT a ready private repo)
`Delta_Force_Data_Sources_v2.html` (222 KB single-file v2 page), `README.md`, `room-codes.json` (sample),
`scripts/fetch_room_codes.py` (old 2-source scraper), `.github/workflows/update-room-codes.yml` (old workflow copy),
`docs/README-setup-fa.md`, `docs/audit-report-v2.md`, `docs/reports/01..06-*.md`.
Verdict: historical/reference material. It is **not** the sensitive half of the current site — do not upload it as-is
expecting a split; its workflow would fight the live one if enabled anywhere with push access to the feed repo.

## 2. Sensitive vs public classification (current public tree)

**Truly secret — none found in the tree.** Grep for secrets/keys/tokens/passwords: only references, no values.
- Secret *names* only: `HEALTH_WEBHOOK_URL` (optional repo secret, health-check), built-in `GITHUB_TOKEN`
  (report_failure via `gh`), `CHROME_PATH` (CI env, not secret). Future names to reserve in private repo only:
  Telegram bot token (BotFather — never in any repo, only as Actions secret), any AI-model API key for the
  assistant (docs/ai-assistant.md already forbids shipping it in page JS).

**Sensitive / better private (not secret, but Spider's working material):**
1. `data/telegram-news.json` — contains **35 unapproved drafts + 8 approved**; drafts are publicly readable today
   (site only renders approved, but anyone can fetch the JSON). This is the strongest split candidate.
2. `docs/SOURCES.md` appendix + `docs/PROGRESS.md` — permission-request drafts and third-party contact emails
   (biz@deltaforcetools.gg, support@senseos.gg, admin@dfloadout.gg, leon@th.gl). Public contacts, but the
   negotiation strategy/notes are Spider's.
3. `docs/LEGAL_DRAFT.md`, `docs/ROADMAP.md`, `docs/BUGS.md`, `docs/ai-assistant.md` (model-engine plan),
   `scripts/telegram_news.py` + `approve_news.py` logic (channel list is public handles; the summarisation/
   approval workflow is the asset), adapter parsing logic for the 3 voting sources.
4. Music MP3s are Spider's own tracks — already published on the site; private copy = master/backup only.

**Public by necessity:** everything Pages serves, published data/feeds/mirrors, schemas, issue templates,
LICENSE/README/CHANGELOG, deploy workflow. Making the current repo private would break Pages (free plan)
and the miniapp/old-page feed reads — **never flip the existing repo to private.**

## 3. Workflow / Actions dependencies
- All 5 data workflows share concurrency group `data-push` (serialize pushes to main) and commit with
  `github-actions[bot]`; `deploy-pages.yml` triggers on `web/**|data/**|feeds/**` pushes.
- `ci.yml`: Python 3.12 + Node 24, `npm install --prefix tests` (puppeteer-core only), installs Chrome for
  Testing via `@puppeteer/browsers`, exports `CHROME_PATH`, runs **only 3 of 23 test modules**
  (`test_pipeline test_design test_frontend`), then `tests/validate.py --all`, then RSS idempotency diff.
- `update-telegram-news.yml` is the only non-stdlib job (Pillow>=10,<12 for poster WebP).
- No workflow needs a custom secret today except optional `HEALTH_WEBHOOK_URL`.
- Hard-coded public identity: og:image + footer + issue links + UA string point at
  `abolppns.github.io/delta-force-room-codes` / `github.com/abolppns/delta-force-room-codes` — a repo rename
  or move breaks these; a *new separate* private repo breaks nothing.

## 4. Split options (recommendation: A now, B later)
- **A. Private vault repo (recommended first step, zero risk):** new private repo holds drafts pipeline output,
  permission correspondence, roadmap/legal/assistant plans, backups. Public repo and all workflows untouched.
  Later, telegram drafts move there and only approved items are copied/published to public.
- **B. Private pipeline repo (later, needs care):** move `scripts/`+workflows private; they then need a
  fine-grained PAT (secret in private repo, contents:write on public repo only) to commit data to public.
  Adds a real secret to manage + failure modes; only worth it if adapter logic must be hidden.
- **C. Flip current repo private: never** (breaks Pages/miniapp/feed, history already public anyway).

Note: anything already pushed publicly stays in git history/forks — moving a file private stops future
exposure, it does not un-publish the past. No secret values were ever committed (verified above), so no
rotation is needed.
