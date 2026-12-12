# Tag v0.9.0 — commands + checklist (Spider runs; publish action, needs his go)

Preconditions (all must be true; do not tag on red CI):
- [ ] Seamless-music package pushed (live cache moves dft-v11 → dft-v13 (big-move package: seamless music + license + news + warfare skeleton + assistant wiring, model still disabled)) and phone-checked, OR tag is
      deliberately cut on the current live tree and CHANGELOG says so.
- [ ] CI green on main: mirror tests fixed via frozen fixtures + browser smoke updated
      (runtime-derived codes/history, 6-link nav, theme cycle, seamless-music contract;
      see docs/repo-split/ci-diagnosis.md) — no weakened assertions.
- [ ] `CHANGELOG.md`: move Unreleased items into `## [0.9.0] — <date>` (entry exists dated 2026-12-10;
      update date/content to the actual tagged tree: redesign, news, assistant shell, miniapp).
- [ ] Live site phone check: codes render/copy, music resumes, map pages OK, news approved-only.
- [ ] Data workflows green in Actions (room codes, news, telegram, health); deploy-pages green.
- [ ] Working tree clean; tag points at the exact commit that is live.

Commands (Termux in the clone, or desktop):
```bash
git checkout main
git pull
git status            # must be clean
git log -1 --oneline  # confirm this is the live commit
git tag -a v0.9.0 -m "Delta Force Tracker 0.9.0 — soft launch"
git push origin v0.9.0
git tag --list        # verify v0.9.0 exists
```
If the tag was pushed on the wrong commit: stop, tell Muse — do not force-move a published tag without a plan.
After tagging: share link with small private group only (docs/RELEASE.md step 6); v1.0.0 after feedback fixes.
