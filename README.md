# Delta Watch

**A Persian/English companion for Delta Force players — daily door codes, interactive maps, live map rotation, keycards and operators, an organized tools hub with live timers, categorized news, and an AI assistant. Free, unofficial, and usable without an account.**

[![Live site](https://img.shields.io/badge/site-live-2ea44f)](https://abolppns.github.io/delta-force-room-codes/)
[![Languages: FA | EN](https://img.shields.io/badge/languages-FA%20%7C%20EN-blue)](#فارسی)
[![PWA: offline-ready](https://img.shields.io/badge/PWA-offline--ready-orange)](#privacy-and-offline)
[![License: all rights reserved](https://img.shields.io/badge/license-all%20rights%20reserved-red)](LICENSE.md)

### 👉 Use it now: **[abolppns.github.io/delta-force-room-codes](https://abolppns.github.io/delta-force-room-codes/)**

| Home dashboard | Tools hub | AI assistant | News |
|---|---|---|---|
| ![Delta Watch home dashboard in English](docs/screenshots/home-mobile-en.webp) | ![Delta Watch tools hub in English](docs/screenshots/tools-mobile-en.webp) | ![Delta Assistant in English](docs/screenshots/assistant-mobile-en.webp) | ![Delta Watch news in English](docs/screenshots/news-mobile-en.webp) |

> **Unofficial fan project.** Delta Watch is built by a player, for players. It is not affiliated with or endorsed by Team Jade, TiMi Studio, or Tencent. The game name, artwork, and trademarks belong to their respective owners. See [License](#license) and [Takedown and contact](#takedown-and-contact).

<div dir="rtl">

## فارسی

**دیده‌بان دلتا** همراه فارسی/انگلیسی بازیکن دلتا فورس است: کدهای روزانه‌ی درها، نقشه‌های تعاملی، چرخش نقشه‌ها، کی‌کارت و اپراتور، ابزار برنامه‌ریزی عملیات، خبرها و دستیار هوش مصنوعی — رایگان و بدون حساب کاربری. سایت به‌صورت پیش‌فرض فارسی و راست‌چین است و با یک دکمه انگلیسی می‌شود: **[ورود به سایت](https://abolppns.github.io/delta-force-room-codes/)**

**تغییرات نسخهٔ ۰٫۹٫۱ (۱ دی ۱۴۰۵):**

- **کد درها فقط با توافق دست‌کم دو منبع از سه منبع** منتشر می‌شود. اگر فقط یک منبع جواب بدهد، کد منتشر نمی‌شود و کد قبلی با برچسب «قدیمی» می‌ماند. اگر یک منبع از سه منبع با دو منبع دیگر فرق داشته باشد، رأی اکثریت منتشر می‌شود.
- **آمار بازدید:** سایت فقط تعداد کلی بازدیدها را با GoatCounter می‌شمارد، بدون کوکی و بدون پروفایل شخصی، و تنظیم Do Not Track مرورگر را رعایت می‌کند.
- **محدودیت دستیار:** پروکسی دستیار برای هر IP و برای کل روز سقف مشترک دارد (پیش‌فرض: ۱۰ پرسش در دقیقه برای هر IP، ۱۲۰ پرسش در روز برای هر IP، ۳۰۰ پرسش در روز برای همه). بعد از رسیدن به سقف، موتور محلی همچنان جواب می‌دهد.
- **خبرهای تلگرام:** فقط خبرهای تأییدشده و پوسترهایشان روی سایت می‌روند. پیش‌نویس‌ها در پوشهٔ `drafts/` می‌مانند و منتشر نمی‌شوند.

</div>

## Contents

- [Quick start for players](#quick-start-for-players)
- [Features at a glance](#features-at-a-glance)
- [Player experience](#player-experience)
- [Data trust](#data-trust)
- [Delta Assistant — four layers](#delta-assistant--four-layers)
- [Privacy and offline](#privacy-and-offline)
- [How data is updated](#how-data-is-updated)
- [Sources and credits](#sources-and-credits)
- [Architecture](#architecture)
- [Local run and tests](#local-run-and-tests)
- [Repository structure](#repository-structure)
- [Roadmap and honest limits](#roadmap-and-honest-limits)
- [FAQ](#faq)
- [Contributing](#contributing) · [Security](#security) · [License](#license) · [Takedown and contact](#takedown-and-contact)

## Quick start for players

No install, no account — under a minute to what you need:

1. **Get today's code** — the compact home hero shows today's door code larger than the map name, with one-tap copy, which code rooms it opens, and its source and check time. Under it, the live operations center separates permanent, rotating and weekend maps and shows the next rotation and code-reset countdown. The discovery chain links the Zero Dam code to its marked code room and an exact keycard on that map; operator, keycard and weapon cards link to the exact item. Game background information lives under About the game, so the home page stays a daily tool without duplicated dashboard blocks.
2. **See what's active now** — the tools hub (the **Raid** tab) opens with live rotation timers, what's next, and today's codes; the rotation page adds a 24-hour table, and timezone defaults to Tehran and is selectable.
3. **Plan before you raid** — from the tools hub, draw a suggested route on the map and download it as an image, calculate loot profit, compare builds, and build your squad.
4. **Ask the assistant** — for example "What is today's Space City code?" or "What gear should I take to Zero Dam?" Answers come from site data with map links.
5. **Install it on your phone** — it is a web app; use "Add to Home Screen" in your browser and it keeps working offline with the latest data.

The mobile bottom bar holds the five most-used sections: **Home, Door codes, Operations maps, Loadout, Assistant**, so today's codes are one tap from every page. Everything else lives in the drawer menu and global search — nothing was removed. The drawer pins **Today's codes** above its groups and is grouped by the job you came to do (**Daily** open first, then **Maps**, **Database**, **Tools** and **Settings**, each collapsible with a destination count), so the whole menu fits the first phone screen instead of one long scroll; the group holding the current page opens automatically. Inside Maps, **Operations** (6) and **Warfare** (14) have the same shape: tap a mode to expand only its maps, tap a map to open it, and opening one mode closes the other. On the home page, the discovery chain works for all six Operations maps (code → map/code room → exact keycard on that map, with honest unconfirmed-location steps where the site data has no code-room marker), and "My operation" opens with a ready draft from today's rotating map instead of an empty form. Persian (RTL) is the default; one tap switches to English (LTR) without losing your place.

## Features at a glance

| Area | What you get |
|---|---|
| **Home dashboard** | Compact cinematic hero with today's code and one-tap copy, live operations center (active/next rotation, reset countdown), a five-step discovery chain from code to map, keycard, gear and operator, "what changed today", daily/random discovery, a no-account "my operation" checklist saved on the phone, archive counts, quick access and popular maps; floating glass theme on every page, light and dark |
| **Door codes** | Six daily codes published only on 2-of-3 source agreement; per-code freshness badges, stale/conflict warnings, last-fetch time, auto-refresh, 7-day history, and code-room guides for all six maps |
| **Operations maps** | Six maps (Zero Dam, Layali Grove, Space City, Tide Prison, Brakkesh, AZ3) with 1,327 interactive markers, clustering, category filters, search, clear zoom/floor/fullscreen controls that stay fully visible on phones, and deep links to markers |
| **Warfare** | 14 map pages, each with its map image (Liquipedia, credited on the page; Coliseum keeps its own poster) and honest labels where data is incomplete |
| **Map rotation** | Maps active right now, a 24-hour table with a "now" marker, next-change countdown, and timezone selection |
| **Keycards & operators** | All 100 keycards with their rooms and locked-room guide cards; all 18 operators with portraits, four abilities each, and verbatim in-game descriptions in English and Persian |
| **Databases** | 70 weapons with stats, ammo, gear, consumables, crafting, collectibles, fishing, Black Site, and a reference-price market |
| **Tools hub** | One organized page (Overview / Rotation / Maps / Loadout / Progress tabs): live "active now" rotation timers with next-up countdowns, today's codes for all six maps, tidy tool cards, and a "your next step" card — plus the loot profit calculator, route planner that draws the route on the map, shows each stop's item name, image, and value, and downloads the route as an image, build and weapon comparison, and Gunsmith builds with search and filters |
| **Squad & personal** | Squad planner with class coverage and share links, favorites hub, missions with done-checks, code/news notifications, personal data export/import without keys |
| **Season snapshot** | Aurora season missions, Fate Contracts, Hot Zone/1v1 modes, AZ3 Supercritical, Desmoulins Reborn, store offers, departments/supply, Black Site collection/EDC and achievements — transcribed from in-game screenshots dated 2026-12-21, with prices and remaining times labelled as that day's snapshot |
| **News** | Categorized FA/EN summaries from six public Telegram channels plus official Steam announcements; duplicates merged, disagreements shown, unofficial reports labeled |
| **Assistant** | Four layers (local engine, free model chain, on-device model, your own API key); answers only from site data and never generates door codes; ask "What can I ask?" for a clear list of topics it can help with |
| **Experience** | Mobile-first RTL/LTR in plain, player-friendly Persian and English, Persian numerals and times, continuous background music across pages, an advanced Telegram Mini App (codes, live rotation, search, tools, news, favorites, offline cache), automatic updates, offline support |

## Player experience

Delta Watch is written for players, not developers. Every page uses short, practical language in Persian and English: what you can do, what is known, and — just as plainly — what is not known yet, with no guessing and no internal jargon. The assistant explains its own scope when you ask "What can I ask?", and the route planner labels every stop with the item's name, image, and value so a planned raid is easy to read at a glance. On phones, filter rows scroll with a visible fade and scrollbar so nothing looks cut off, section titles land clear of the sticky header, and the interactive maps keep their zoom, floor, category, and fullscreen controls fully visible — including in fullscreen, where the search box sits below the browser's exit hint.

## Data trust

The project's core rule is simple: **uncertain data is never presented as certain, and nothing is guessed.**

| Status | Meaning |
|---|---|
| **Today's code** | Confirmed by agreement of at least two independent sources |
| **Single source only** | Only one source answered today: nothing is published, and the previous code stays with a stale badge (since 0.9.1) |
| **Fresh fetch failed / Stale** | The last confirmed code, shown dimmed with a clear warning — never as today's code |
| **In conflict** | Sources disagree; the previous code stays until fresh agreement arrives |
| **Unknown / Not announced** | No reliable public data; left empty instead of invented |

Prices are reference-only — there are no live market prices, because no reliable public source exists. Boss respawn timers are not published. Builds are a dated snapshot with a staleness warning.

## Delta Assistant — four layers

The assistant answers only about the game and only from this site's data. Off-topic questions are rejected locally without any network call. If the data does not contain the answer, it says so. You choose the mode (automatic by default), and every answer states which layer produced it.

| Layer | What it is | Cost and quota | Privacy |
|---|---|---|---|
| 1. Local engine | Deterministic answers from all site data, with typo tolerance, comparisons, route/gear/squad suggestions, and map-linked answers | Free; works offline | Nothing leaves the device |
| 2. Free model chain | Several free Cloudflare AI models behind our own proxy, with automatic failover and an estimated-quota menu | Shared free daily quota; figures are estimates | Your question and small slices of public site data go to the proxy; no account or identity |
| 3. On-device model | A small model you explicitly download and install in the browser | One download, then no quota | Questions stay on the device |
| 4. Your own API key | Your key for a supported provider | Your own quota | The key stays in your browser and goes directly to that provider; it never reaches this site |

**Proxy limits (since 0.9.1):** the free-model proxy enforces shared limits that hold across all Cloudflare isolates: per-IP rate limits (10 questions and 30 data reads per minute) and real daily caps kept in one Durable Object (120 questions per IP per day, 300 per day for everyone; values in `wrangler.toml`). An optional Cloudflare Turnstile check can be switched on; it is off by default. When a limit is hit, the local engine still answers.

## Privacy and offline

- **No account, no login, no personal tracking.** The site does use analytics, limited to aggregate, cookie-free page-view counts via GoatCounter: no cookies, no fingerprinting, no personal profile, and the browser's Do Not Track setting is respected. Nothing is sent when no site code is configured.
- Settings, favorites, and your personal API key are stored only in your own browser.
- **Offline-ready PWA:** the app shell and latest fetched data remain available offline; new versions install automatically and are announced.
- **No secrets in the page:** the free-model proxy holds no client-side key. See [`SECURITY.md`](SECURITY.md).

## How data is updated

There is no server or database. Scheduled jobs read public pages and APIs, validate results against versioned schemas, and publish fresh data only when content actually changed.

| Feed | Schedule | Rule |
|---|---|---|
| Door codes | Every 30 minutes, on every push, and live on demand | Only on **2-of-3 majority**: at least two sources must agree and outnumber any other answer; one wrong source is outvoted, one source alone never publishes; with no majority the previous codes stay and the feed is marked "in conflict" |
| Telegram news | Hourly and on every push | Categorized, deduplicated, machine-translated to Persian with a short Persian summary (original always linked; translation is labelled). Shop/coin-selling ads are filtered out. Fresh stories publish immediately: approved stories plus drafts up to 30 days old, the latter labelled «گزارش کانال» (unverified channel report) with source links; rejected stories never publish and old stories retire automatically |
| Official news | Hourly, on every push, and live on demand | Steam announcements only, labelled «رسمی» (official) with Persian machine translation; weekly security/penalty notices are separated from events and updates. The news page also has an events calendar in Tehran time and fresh/older labels |
| Weapons & builds | Paused (checked daily and on every push) | The weapons feed is off; the last healthy content stays and says so |
| Health check | Hourly, on every push, and after data updates | Flags stale feeds and a missed code rotation the same morning |
| Map rotation | Computed in your browser | Static seasonal schedule + live timers; no server or schedule needed |

**Fail-safe:** on any fetch or validation error, previous data is kept and the run stops with a clear error — broken data is never published. A health check detects stale feeds and a missed code rotation the same morning.

**Auto-deploy:** when a data workflow publishes fresh codes or news, the site redeploys automatically right after it — no manual step, so new codes reach players on their own. Schedules are offset from busy on-the-hour minutes and denser around the daily code rotation to reduce platform throttling delays.

**Nothing waits on a schedule:** platform schedule triggers can be delayed or dropped, so every scheduled feed has independent paths. Door codes and official news have three — the scheduled job, a freshness check on every push to the repository, and a live on-demand check: if the published codes are not today's, or the official news feed is over 12 hours old, the site asks a small edge function that re-reads the same public sources with the same rules (2-of-3 vote for codes, official announcements only for news) before showing anything. Telegram news, weapons, and the health check run on every push with a freshness guard (fresh Telegram stories publish at once as labelled channel reports until approved, and the weapons feed stays honestly paused while its sources are off). Disagreement or failure still shows the previous data with an honest stale/conflict badge.

**Honest limit:** the exact daily code-rotation time is not officially announced (observed around midnight UTC), and the site says so.

**Repository split:** this public repository holds the published site and its data. The collection pipeline, news drafts, proxy details, and internal documents live in a private repository. What you see here is the product, not the workshop.

## Sources and credits

| Data | Source |
|---|---|
| Door codes | [deltaforcetools.gg](https://deltaforcetools.gg/), [aimsector.com](https://www.aimsector.com/games/deltaforce/daily-door-codes), and [dfloadout.gg](https://dfloadout.gg/en/mat-khau-hang-ngay), checked against the [official HQ tool station](https://www.playdeltaforce.com/events/hq/) |
| News | Six public Telegram channels (official, Russian, mobile, and Persian channels) plus the [Steam News API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2507950) |
| Builds and images | [SenseOS](https://senseos.gg/) and [DF Builds](https://deltaforcebuilds.com/) |
| Map tiles | `cdn.th.gl` (the single documented external-load exception) |

Full credits are in [`docs/SOURCES.md`](docs/SOURCES.md). Images are kept locally with credit; apart from the documented map-tile exception, the site does not hotlink images. Published feeds are plain data files under `data/` with versioned schemas in `schemas/`; reading the data is fine, reusing the project is not — see [License](#license).

## Architecture

- **Frontend:** static pages with no build step, plain modular JavaScript, mobile-first design, WCAG AA accessibility; data text is always rendered as safe text, never as executable code.
- **Data:** versioned files with validation schemas; publishing only on real change, with safe atomic writes.
- **Automation:** scheduled workflows for codes, news, and health checks; the site redeploys automatically after data workflows publish, and the assistant proxy deploys on push; automated tests on every push.
- **Protection:** a Content Security Policy on every page, no secrets in the public repository, and sensitive parts kept private.

## Local run and tests

Requirements: Python 3.12 and a browser. There is no build step.

```bash
git clone https://github.com/abolppns/delta-force-room-codes.git
cd delta-force-room-codes
python3 -m http.server 8000
# open http://localhost:8000/web/index.html
```

The automated test suite (data pipeline, design and accessibility, UI and real-browser checks, schema validation, and translation-key parity) runs on every push. Browser tests need Chrome and skip with a clear message when it is absent.

## Repository structure

```text
web/            Pages, scripts, styles, and the offline web-app files
data/           Published data feeds
schemas/        Versioned data-validation schemas
feeds/          News feeds
docs/           Source credits and screenshots
tests/          Automated tests
.github/        Automation and deployment workflows
```

## Roadmap and honest limits

Done: glass dashboard on every page, tools hub with live rotation timers and today's codes, fresh codes with badges and history, automatic site deployment after data updates, map rotation, locked-room guides, squad planner, favorites, notifications, and map-linked assistant answers.

Awaiting in-game data or a reliable source — honestly empty or labeled until then:

- The season mission list, visible only inside the game.
- Locked-room entrance photos and exact in-building routes for all six maps.
- Precise keycard coordinates for the other five maps; 14 Zero Dam keycards have coordinates today.
- Missing markers on low-marker maps, plus extraction names and conditions.
- Warfare map data beyond the map images (modes, objectives, spawns, vehicles).
- A live, reliable source for builds and market prices.

Changes per release are recorded in [`CHANGELOG.md`](CHANGELOG.md).

## FAQ

**Is this official?** No — it is an unofficial fan project.

**Why is a code marked "stale" or "in conflict"?** Sources disagreed or fresh confirmation failed. The site shows the last confirmed code with a warning, never a guess.

**Does the assistant make answers up?** It is built not to: answers come from site data with sources, codes never come from a model, and not knowing is stated honestly.

**Where does my personal API key go?** Nowhere except your browser and the provider you chose.

**Can I copy this project or its data?** No — all rights are reserved, and viewing the site or repository grants no reuse rights.

## Contributing

Bug reports, wrong codes, and data corrections via GitHub issues are welcome; see [`CONTRIBUTING.md`](CONTRIBUTING.md). This project is not open source, and code contributions are by maintainer invitation only.

## Security

Vulnerability reporting and security rules are in [`SECURITY.md`](SECURITY.md). Never send a key or secret in a public issue.

## License

Copyright (c) 2026 abolppns (Spider). **All rights reserved** — see [`LICENSE.md`](LICENSE.md). Copying, republishing, or reusing the code, design, data compilations, categorizations, summaries, translations, or documentation without prior written permission is not allowed. Game assets and third-party content belong to their owners and are credited in [`docs/SOURCES.md`](docs/SOURCES.md).

## Takedown and contact

If you own content shown here and want it removed, or have another request, open an issue at <https://github.com/abolppns/delta-force-room-codes/issues>; we reply within seven days.
## Liquid-glass theme (2026-12-22)

Deep black + turquoise-green liquid-glass visual layer (`web/assets/css/liquid.css`) over the existing structure: homepage hero slider, quick access and section order are unchanged. Amber is kept for code numerals. Reduced-motion and no-backdrop-filter fallbacks included. Since 0.9.1 (service-worker cache `dft-v48`) the light theme has its own readable mint-paper glass palette, the glass dropdowns follow the page language and are keyboard/screen-reader accessible, and the WebGL layer runs once per page instead of once per in-app navigation.

- 2026-12-23: fixed the liquid-glass canvas covering the home hero/dashboard (canvas now sits behind content, SW cache dft-v49).


## Auto-update (2026-12-23)

Room codes are checked every 5 minutes around the midnight UTC rotation (23:00-02:59 UTC) and every 15 minutes otherwise; the news feed runs hourly. Open pages poll codes/news data every minute and refresh automatically when fresh data arrives, and the service worker checks for updates hourly. Unconfirmed codes are never published as verified (2-of-3 vote unchanged).


## Robotic text cleanup (2026-12-23)

Removed or shortened robotic explanatory texts across pages (counts, checked dates, repeated guide-price notes); trust and safety labels kept pending owner review.

## CI fix (2026-12-23)

Removed the empty i18n entries left by the robotic-text cleanup (and the marker-count lines that referenced them), restored the source notes that cleanup had overwritten, stopped the auto-update service-worker handler from reloading the page on first install, and pointed the XSS render test at the first non-security news item. Service-worker cache `dft-v56`.

## Languages & owner stats (2026-12-23)

Persian and English are complete (1,324 keys each, parity-tested). Arabic (`web/i18n/ar.json`) and Turkish (`web/i18n/tr.json`) scaffolds exist with core navigation translated and English fallback values — honest partial, not yet selectable in the UI. Owner visit stats: GoatCounter panel https://delta-force-tracker.goatcounter.com (aggregate only, no cookies); Persian guide in `docs/analytics-fa.md`.
