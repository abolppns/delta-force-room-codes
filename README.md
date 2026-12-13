# Delta Force Tracker

**A mobile-first Persian/English wiki and assistant for Delta Force — today's door codes, Operations and Warfare maps, keycards, operators, databases, categorized news, and a site-data AI assistant. Free, unofficial, no account.**

[![Live site](https://img.shields.io/badge/site-live-2ea44f)](https://abolppns.github.io/delta-force-room-codes/)
[![License: All rights reserved](https://img.shields.io/badge/license-all%20rights%20reserved-red)](LICENSE.md)
[![Languages: FA / EN](https://img.shields.io/badge/languages-FA%20%7C%20EN-blue)](#persian--english)
[![PWA: offline-ready](https://img.shields.io/badge/PWA-offline--ready-orange)](#privacy-and-offline)

**Live site: https://abolppns.github.io/delta-force-room-codes/**

| Home (English) | Assistant (Persian) | News (Persian) |
|---|---|---|
| ![Home on a phone](docs/screenshots/home-mobile-en.png) | ![Assistant chat](docs/screenshots/assistant-mobile-fa.png) | ![News](docs/screenshots/news-mobile-fa.png) |

> **Unofficial fan project.** Delta Force Tracker is made by a player, for players. It is not affiliated with, endorsed by, or connected to Team Jade, TiMi Studio, or Tencent. Delta Force and all game names, images, and trademarks belong to their owners. See [License](#license) and [Takedown](#takedown-and-contact).

## Highlights

- **Door codes you can trust** — the six daily codes, one per Operations map, published only when at least two of three independent public sources agree. One-tap copy, copy-all, per-map code, and a clear stale/conflict warning instead of a guess. Past days are kept in a history archive.
- **Operations hubs** — Zero Dam, Layali Grove, Space City, Tide Prison, Brakkesh, and AZ3, each with overview, loot, codes, boss, and an interactive marker map (1,327 markers in total) with clustering, category filters, and search.
- **Warfare** — a hub plus 14 map pages (Zenith Port, Ascension, Trench Lines, Threshold, Shafted, The Mog, Coliseum, Monument, Cyclone, Fault, Trainwreck, Knife Edge, Aftershock, Cracked), filled only with verified data and honestly labeled where still incomplete.
- **Keycards** — all 100 keycards with rarity, value, and the room each one opens.
- **Operators** — all 18 operators in four classes, portraits, and their four abilities each with verbatim in-game descriptions in English and Persian. Unpublished numbers stay unpublished.
- **Databases** — 70 weapons with stats and top Gunsmith builds, ammo, gear, consumables, crafting, collectibles, fishing, and Black Site, with filters, pagination, and global search across everything.
- **News** — categorized Persian/English summaries from six public Telegram channels plus official Steam announcements. The same story from several channels is merged into one item, the most official source is primary, disagreements are shown rather than silently resolved, and unofficial reports are labeled. Nothing is auto-published without draft approval.
- **Delta Assistant** — a chat assistant that answers only about the game and only from this site's data, in four layers (below). Door codes always come from the data, never from a model.
- **Seamless background music** — two tracks that keep playing across sections without restarting, with a visible player bar.
- **Telegram Mini App** — a light codes page for use inside Telegram (`miniapp.html`).

## Delta Assistant — four layers

The assistant is game-only: off-topic questions and prompt-injection attempts are refused locally, without any network call. Answers are grounded in site data with source links; if the data does not contain the answer, it says so instead of guessing. The user chooses the mode (automatic by default) and every answer shows which layer produced it.

| Layer | What it is | Cost / quota | Privacy |
|---|---|---|---|
| 1. Local engine | Deterministic answers over all site data — codes, maps, bosses, operators, keycards, weapons, fishing, news, Warfare — with typo-tolerant Persian/English matching and comparisons | Free, works offline after data loads | Nothing leaves the device |
| 2. Free model chain | Several free Cloudflare Workers AI models behind our own proxy, with automatic switch-over on limit, slowness, or empty answers, plus an in-chat quota menu (estimate) and the answering model's name | Shared daily free quota; quota figures are estimates | The question plus small slices of public site data go to the proxy; no account or identity |
| 3. On-device model | A small model the user explicitly downloads and installs in the browser, sized to the device | One-time download, then no quota | Questions stay on the device |
| 4. Your own API key | The user's own key for a supported provider | The user's own quota | The key stays only in the user's browser and goes directly to that provider — never to this site or its proxy |

Full details, routing rules, and honest limits: [`docs/ai-assistant.md`](docs/ai-assistant.md).

## Persian + English

Full RTL/LTR support with Persian as the default: Persian numbers and times, right-aligned Persian text, and an English toggle that keeps your place — including mid-chat. Every user-facing string exists in both languages.

## Privacy and offline

- **No account, no login, no personal tracking.** Aggregate, cookie-free pageview counting via GoatCounter (no cookies, no fingerprinting, respects Do Not Track) may be enabled by the maintainer; it records only page path, referrer, browser/OS family and country-level aggregates. Preferences (language, theme, music, assistant mode) and, if the user enters one, their API key are stored only in their own browser (`localStorage`).
- **Offline-ready PWA.** The app shell and last fetched data stay available offline with a clear notice; updates install automatically and announce themselves.
- **No secrets in the page.** The free-model proxy holds no key in the client; the user's own key never reaches our infrastructure. See [`SECURITY.md`](SECURITY.md).

## How it updates

There is no server and no database for the site itself. Scheduled jobs fetch public pages and APIs, validate results against versioned JSON Schemas, and publish JSON only when content actually changed. The site reads those files.

| Feed | Schedule | Rule |
|---|---|---|
| Door codes | every 30 min | published only on **2-of-3 agreement**; on disagreement the previous verified codes stay and the feed is marked `conflict` |
| Telegram news | every 6 h | categorized, deduplicated, summarized in FA/EN; **draft approval before publishing** |
| Official news | every 6 h | Steam announcements |
| Weapons / builds | paused | the weapons feed is off (permission, see below); last good content stays and says so |

**Fail-safe by design:** on any fetch, parse, or validation failure the previous data is kept and the run fails loudly. Garbage is never published. A health check watches for stale feeds.

**Honest limits:** the exact daily code-reset time is not officially published (observed around midnight UTC) — the site says so. There are no live market prices and no boss respawn timers: no reliable public source exists for either, so none is invented.

**Repository split:** this public repository contains the published site and its published data. Sensitive internals — data-collection pipeline, news drafts, assistant proxy internals, and internal documents — live in a private repository. What you see here is the product, not the workshop.

## Data sources and credits

| Data | Sources |
|---|---|
| Door codes | [deltaforcetools.gg](https://deltaforcetools.gg/), [aimsector.com](https://www.aimsector.com/games/deltaforce/daily-door-codes), [dfloadout.gg](https://dfloadout.gg/en/mat-khau-hang-ngay), checked against the official [Delta Force HQ Tool Station](https://www.playdeltaforce.com/events/hq/) |
| News | Six public Telegram channels (official, Russian, mobile, and Persian community channels) plus the [Steam News API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2507950) |
| Builds / images | [SenseOS](https://senseos.gg/) — image use permitted with credit, weapon data refused, so that feed stays off; [DF Builds](https://deltaforcebuilds.com/) disabled pending permission |
| Map tiles | `cdn.th.gl` (the one documented hotlink exception) |

The full source audit — terms, risk ratings, and permission status for every source — is in [`docs/SOURCES.md`](docs/SOURCES.md). Images are stored locally with credit; the site does not hotlink other sites' images beyond the documented map-tile exception.

## Public JSON

Published feeds are plain JSON under `data/`, free to read, each with a versioned schema in `schemas/` — for example `data/room-codes.json`, `data/telegram-news.json`, `data/operators.json`, `data/keycards.json`. RSS feeds for news live in `feeds/`. Reading the data is fine; reusing the project is not — see [License](#license).

## Run it locally

Requirements: Python 3.12 and a browser. No build step.

```bash
git clone https://github.com/abolppns/delta-force-room-codes.git
cd delta-force-room-codes
python3 -m http.server 8000
# open http://localhost:8000/web/index.html
```

## FAQ

**Is this official?** No. It is an unofficial fan project (see the notice at the top).

**Why is a code marked stale or conflict?** Because sources disagreed or could not be re-verified. The site shows the last verified codes with a warning rather than guessing.

**Does the assistant invent answers?** It is built not to: answers come from site data with sources, codes never come from a model, and unknown answers are admitted.

**Where does my API key go?** Nowhere except your own browser and the provider you chose. It is never sent to this site or its proxy.

**Can I copy this project or its data compilations?** No — all rights are reserved. Viewing the site and repository for personal reference grants no reuse rights. Permission requests: open an issue.

## Contributing

Bug reports, wrong-code reports, and data corrections are welcome as GitHub Issues — see [`CONTRIBUTING.md`](CONTRIBUTING.md). This is not an open-source project, so code contributions are by maintainer invitation only.

## License

Copyright (c) 2026 abolppns (Spider). **All rights reserved** — see [`LICENSE.md`](LICENSE.md). No copying, redistribution, or reuse of the code, design, data compilations, categorizations, summaries, translations, or documentation without prior written permission. Game assets, names, trademarks, and third-party material belong to their respective owners and are credited in [`docs/SOURCES.md`](docs/SOURCES.md).

## Takedown and contact

If you own content shown here and want it removed, or you want to request permission, open an issue at <https://github.com/abolppns/delta-force-room-codes/issues> — we answer within 7 days.

---

## خلاصه‌ی فارسی

دلتا فورس ترکر یک ویکی و دستیار فارسی/انگلیسی برای بازی دلتا فورس است: کدهای روزانه‌ی درها با تأیید دست‌کم دو منبع، هاب شش نقشه‌ی عملیات و چهارده نقشه‌ی وارفر، صد کی‌کارت، هجده اپراتور، پایگاه‌های داده‌ی سلاح و تجهیزات، خبرهای دسته‌بندی‌شده از شش کانال عمومی تلگرام با تأیید پیش‌نویس قبل از انتشار، و دستیار هوش مصنوعی چهارلایه که فقط از داده‌های همین سایت جواب می‌دهد و کد در را هرگز از خودش نمی‌سازد. سایت بدون حساب کار می‌کند، آفلاین هم در دسترس است و کلید شخصی کاربر فقط در مرورگر خودش می‌ماند. این پروژه‌ی طرفداری غیررسمی است و همه‌ی حقوقش محفوظ است؛ کپی و استفاده بدون اجازه‌ی کتبی مجاز نیست.
