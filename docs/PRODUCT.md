# Delta Force Tracker — Product Definition

## What it is

Delta Force Tracker is a free, public, unofficial community tool for players of Delta Force (Team Jade). A static site on GitHub Pages. No account, no server, no install — open it on your phone and get the answer in seconds. Data lives in JSON feeds refreshed by GitHub Actions.

## Target user

A mobile player, mid-match or about to drop in. Phone in one hand, seconds to spare. They want one fact — today's door code, a build code to copy, or what's new — and then they're back in the game. Everything is designed for that moment: big touch targets, readable at a glance, works on a slow connection, works offline after the first visit.

## Top 3 jobs

1. **Today's door codes** — the six daily room codes (Zero Dam, Layali Grove, Brakkesh, Space City, Tide Prison, AZ3), verified against at least two independent public sources, with a visible freshness stamp and a stale warning if the feed is down.
2. **Build codes** — the top Gunsmith builds per weapon, with a code you can copy into the game, plus the parts list where the source publishes one.
3. **What's new** — official news, events, and new weapons, refreshed automatically; new weapons flagged so you don't miss them.

## Non-goals (explicit)

- No cheats, no exploits, no memory reading, no game-file access. Nothing that touches the game client.
- No accounts, no login, no personal data collection.
- No backend server, no paid services, no secrets.
- No live market prices (no reliable public source exists today).
- No boss respawn timer (no reliable public source exists today).
- No chat, forum, or community features.
- No gameplay coaching or "best loadout" advice beyond publishing the top community builds with their source.

## Success metrics

1. **Code accuracy:** door codes match the official HQ Tool Station on every daily spot-check (target 100%; any mismatch triggers a same-day investigation note in `PROGRESS.md`).
2. **Freshness:** room codes refresh within 30 minutes of rotation; news within 6 hours of publication; weapons within 24 hours of a source change.
3. **Fail-safe:** zero garbage publishes — every failed fetch/validation keeps the previous data and exits non-zero (measured from workflow run logs).
4. **Offline:** after one visit, the page loads and shows the last data with no network (PWA).
5. **Performance:** page interactive in under 3 seconds on a mid-range Android phone on 4G.
6. **Trust:** zero takedown requests left unanswered for more than 7 days; every source credited in the UI and README.
