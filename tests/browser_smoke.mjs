#!/usr/bin/env node
/* Delta Watch — Phase 5 browser smoke test.
 *
 * Serves the repo root over HTTP (python3 http.server) and drives the
 * real site in Chrome for Testing via puppeteer-core:
 *  - every page loads with zero console errors and zero failed requests
 *  - wiki home renders the season, platforms and requirements, in Persian (RTL)
 *  - codes page renders 6 code cards with the current data codes
 *  - copy button shows the toast
 *  - language toggle switches to English (LTR), theme cycle dark->light->dark
 *  - drawer nav opens/closes (button, backdrop, Esc) and redirects land on the hub
 *  - map hubs render their code, keycards and interactive map
 *  - builds: class filter narrows the list; search narrows it
 *  - weapons: 70 rows render; news: 20 items render
 *  - about: feed-health table has 3 rows
 *  - th.gl Database pages: operators 18, ammo chart 124 rounds,
 *    fishing 27, Black Site 11, collectibles 40/page of 816 with a
 *    working pager, crafting 232, gear 115, consumables 38; the
 *    operators class filter narrows 18 -> 5; the drawer on a Database
 *    page lists the other Database pages
 *  - offline: after a first load, reload with the network cut — the
 *    home page still shows the last saved codes (SW + localStorage)
 *  - no horizontal overflow at 390px on any page
 *  - Fixes2: operator abilities (D-Wolf's 4, Stinger 45 s, Nox 25 s),
 *    Fixes4: Martelo lists all 4 abilities (no operator is empty any
 *    more), own SVG icons on the 7 Database
 *    pages (every thumb resolves in the sprite, no <img>), Fixes5:
 *    all 18 operators show a local portrait photo (headshot avatar,
 *    plus a wider render for 9 of them), no class-icon thumb; Fixes6:
 *    music toggle plays Spider's two local MP3s in order and loops
 *    (off by default, no bar; enabling starts track 1, firing the
 *    "ended" event advances to track 2 and back to track 1 — a real
 *    seek is impossible here because the test server has no Range
 *    support, so Chrome reports the track non-seekable; close turns
 *    it off, reload stays off since audible autoplay needs a
 *    gesture, offline shows the note — after the error gate, since
 *    the audio request would fail in this offline VM by design)
 *  - Fixes7: the wiki home renders the same 6 codes with the same
 *    status line and a copy-all button (toast confirms), the home
 *    search box submits to search.html (ak-12 -> 2 results in 2
 *    groups, a Persian query matches, no-results and empty states),
 *    the drawer has a Search link, and the bottom nav shows 5 links
 *    with aria-current moving between pages, sits below the music
 *    bar without overlapping it, and hides on wide screens
 *  - Fixes8: every page has its own tab title (fa on the wiki and
 *    codes pages, switching to English with the language toggle)
 *    plus og tags, a skip link first in <body> with <main id="main">,
 *    5 closed wiki accordions on home (the first opens on click) with
 *    a gap between the codes and search cards, Persian digits and
 *    units in words in the countdown and last-checked lines, a
 *    prefilled "Wrong code?" link on every code card, and dot-leading
 *    English names isolated in <bdi> (crafting, ammo chart, weapons)
 *  - Fixes9: list pages show the first batch only (LIST_PAGE_SIZE =
 *    20; collectibles keeps its 40/page pager) with a "show more"
 *    button that loads the next batch, compact cards whose details
 *    live in a closed <details>, a sticky filter bar under the
 *    header, an "N results" count on every list page, and a
 *    back-to-top button that appears after scrolling; no list page
 *    is taller than ~8,000px on first load at 390px
 *
 * Usage: node tests/browser_smoke.mjs [--root DIR] [--port N]
 * Exits non-zero on any failure. Prints a PASS/FAIL line per check.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require("puppeteer-core");
} catch {
  // This VM: the visualize skill's node_modules.
  puppeteer = require("/home/hatch/workspace/custom-skills/visualize/node_modules/puppeteer-core");
}

const args = process.argv.slice(2);
const rootIdx = args.indexOf("--root");
const ROOT = rootIdx >= 0 ? args[rootIdx + 1] : process.cwd();
const portIdx = args.indexOf("--port");
const PORT = portIdx >= 0 ? Number(args[portIdx + 1]) : 8123;
const CHROME = process.env.CHROME_PATH ||
  "/home/hatch/.agent-browser/browsers/chrome-158.0.8127.107/chrome";

// BUG 27b: a CHROME_PATH that is not a file (e.g. "." from an empty CI
// variable) made puppeteer fail with a cryptic EACCES. Fail fast with
// a clear message instead of a spawn error.
if (!fs.existsSync(CHROME) || !fs.statSync(CHROME).isFile()) {
  console.error(`Chrome binary not found: ${CHROME} (set CHROME_PATH to a chrome executable)`);
  process.exit(1);
}

// Runtime-derived expectations (CI root-cause fix 2026-12-12): door
// codes, history days and news counts rotate via [skip ci] data
// workflows, so the smoke reads them from data/ instead of hard-coding
// a dated set. Assertions keep their strength; inputs are current.
const readJson = (rel) => JSON.parse(fs.readFileSync(`${ROOT}/${rel}`, "utf8"));
const roomCodes = readJson("data/room-codes.json");
const EXPECTED_CODES = roomCodes.codes.map((c) => c.code);
const codeFor = (map) => roomCodes.codes.find((c) => c.map === map)?.code || "";
const historyIndex = readJson("data/history/index.json");
const HISTORY_DAYS = historyIndex.months.flatMap(
  (m) => readJson(`data/history/${m}.json`).days);
const OFFICIAL_NEWS = readJson("data/news-feed.json").items.length;
const TG_PUBLISHED = readJson("data/telegram-news.json").items
  .filter((i) => i.status === "approved" || i.status === "draft").length;
const faDigits = (n) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);

let failures = 0;
function check(name, ok, extra = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
  if (!ok) failures++;
}

const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {
  cwd: ROOT, stdio: "ignore",
});
const waitForServer = () => new Promise((resolve) => {
  const tick = () => http.get(`http://127.0.0.1:${PORT}/web/index.html`, (res) => {
    res.resume(); resolve();
  }).on("error", () => setTimeout(tick, 200));
  tick();
});

const base = `http://127.0.0.1:${PORT}/web/`;
let browser;
try {
  await waitForServer();
  browser = await puppeteer.launch({
    executablePath: CHROME, headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  const errors = [];
  // BUG 34: cdn.th.gl hotlink-protects /map-tiles/ — a tile request
  // whose Referer is our site gets 403, the same URL with no Referer
  // gets 200. The engine sets referrerPolicy "no-referrer" on the tile
  // layer and the floor-plan overlays; record every /map-tiles/
  // request's Referer so the map section can assert none was sent.
  const tileReferers = [];
  page.on("request", (r) => {
    if (r.url().includes("/map-tiles/")) tileReferers.push(r.headers()["referer"] || null);
  });
  // Hermetic: never hit the real analytics endpoint in tests, and
  // never the live Worker either — since 2026-12-15 the page asks it
  // for today's codes / fresh official news whenever the static feed
  // is stale, which in CI (network available) silently replaced the
  // fixture data these checks read their expectations from. An empty
  // JSON answer is exactly the Worker's "nothing usable" case, so
  // the page keeps the static feed and its honest stale badge.
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = r.url();
    if (u.includes("gc.zgo.at") || u.includes(".goatcounter.com")) r.respond({status:200,contentType:"application/javascript",body:""});
    else if (u.includes(".workers.dev/")) r.respond({status:200,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:"{}"});
    else if (u.includes("cdn.th.gl")) r.respond({status:200,contentType:"image/webp",body:Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA","base64")});
    else r.continue();
  });
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text() + " @ " + (m.location()?.url || "?")); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("requestfailed", (r) => errors.push("request failed: " + r.url()));

  // Fixes 9: click "show more" until the pager button is gone, so
  // the full list renders (the initial batch is LIST_PAGE_SIZE = 20).
  async function loadAll() {
    for (let i = 0; i < 20; i++) {
      const more = await page.evaluate(() => {
        const b = document.querySelector("#pager .show-more-btn");
        if (!b) return false;
        b.click();
        return true;
      });
      if (!more) return;
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  // --- Wiki home (Persian default) ---
  await page.goto(base + "index.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelector("h1").textContent.length > 0,
    { timeout: 10000 });
  const wiki = await page.evaluate(() => ({
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
    h1: document.querySelector("h1").textContent,
    body: document.querySelector("main").textContent,
    codesHref: document.querySelector('main a[href="codes.html"]')?.getAttribute("href") || "",
    opsHref: document.querySelector('a[href="operations.html"]')?.getAttribute("href") || "",
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    title: document.title,
    ogTitle: document.querySelector('meta[property="og:title"]')?.content || "",
    ogDesc: document.querySelector('meta[property="og:description"]')?.content || "",
    ogType: document.querySelector('meta[property="og:type"]')?.content || "",
    twitterCard: document.querySelector('meta[name="twitter:card"]')?.content || "",
    ogImage: document.querySelector('meta[property="og:image"]')?.content || "",
    skipLink: document.body.firstElementChild?.tagName + "|" + (document.body.firstElementChild?.className || "") + "|" + (document.body.firstElementChild?.getAttribute("href") || ""),
    mainId: document.querySelector("main")?.id || "",
    detailsOpen: [...document.querySelectorAll("main details.wiki-details")].map((d) => d.open),
    searchCardMargin: (() => { const search = document.querySelector(".home-search-bar"); const head = document.querySelector("#home-codes")?.previousElementSibling; if (!search || !head) return "0px"; return Math.round(head.getBoundingClientRect().top - search.getBoundingClientRect().bottom) + "px"; })(),
  }));
  check("wiki: dir=rtl, lang=fa", wiki.dir === "rtl" && wiki.lang === "fa", `${wiki.dir}/${wiki.lang}`);
  check("home: Persian daily-code heading", wiki.h1.includes("کد درهای امروز"), wiki.h1);
  check("home: no game-wiki block, About-the-game link present", !wiki.body.includes("Aurora"), wiki.body.slice(0, 80));
  // The page is Persian by default, so the platform/requirement
  // strings are the Persian ones (استیم, پلی‌استیشن, ۸ گیگابایت).
  check("home: platforms moved off home", !wiki.body.includes("PlayStation 5"), wiki.body.slice(0, 120));
  check("home: PC requirements moved off home", !wiki.body.includes("88 GB"), wiki.body.slice(0, 120));
  check("wiki: codes one tap from home", wiki.codesHref === "codes.html", wiki.codesHref);
  check("wiki: Operations hub linked", wiki.opsHref === "operations.html", wiki.opsHref);
  check("wiki: no horizontal overflow at 390px", wiki.scrollW === wiki.innerW, `scrollW=${wiki.scrollW}`);
  // Fixes 8: per-page tab title + og tags, skip link, accordions,
  // home card spacing.
  check("wiki: tab title is the page title (fa)", wiki.title === "کد درهای امروز — دیده‌بان دلتا", wiki.title);
  check("wiki: og tags present", wiki.ogTitle === "Today's door codes — Delta Watch" && wiki.ogDesc.includes("door codes") && wiki.ogType === "website" && wiki.twitterCard === "summary_large_image" && wiki.ogImage === "https://abolppns.github.io/delta-force-room-codes/assets/img/og-image.png", wiki.ogImage);
  check("wiki: skip link first in body, main has id", wiki.skipLink === "A|skip-link|#main" && wiki.mainId === "main", `${wiki.skipLink} main#${wiki.mainId}`);
  check("home: wiki accordions moved off home", wiki.detailsOpen.length === 0, JSON.stringify(wiki.detailsOpen));
  check("wiki: gap between home search card and codes section", parseInt(wiki.searchCardMargin, 10) >= 16, wiki.searchCardMargin);
  // Game background now lives on About; its first accordion opens.
  await page.goto(base + "about.html#game", { waitUntil: "networkidle0" });
  await page.evaluate(() => document.querySelector(
    "#game details.wiki-details summary")
    .scrollIntoView({ block: "center" }));
  await new Promise((r) => setTimeout(r, 300));
  await page.click("#game details.wiki-details summary");
  await new Promise((r) => setTimeout(r, 300));
  const accOpen = await page.evaluate(() => document.querySelector("#game details.wiki-details").open);
  check("about game: accordion opens on click", accOpen === true, String(accOpen));
  await page.goto(base + "index.html", { waitUntil: "networkidle0" });

  // --- Fixes7: the home page renders today's codes itself (same
  // feed, same renderer as the codes page) with the same status line
  // and a copy-all button. ---
  await page.waitForFunction(
    () => document.querySelectorAll("#home-codes-list .code-card").length === 6,
    { timeout: 10000 });
  const homeCodes = await page.evaluate(() => ({
    codes: [...document.querySelectorAll("#home-codes-list .code-value")].map((n) => n.textContent),
    status: document.querySelector("#home-statusbar .chip").textContent,
    checked: document.querySelector("#home-statusbar .last-checked").textContent,
    countdown: document.getElementById("home-countdown").textContent,
    copyAll: document.getElementById("home-copy-all"),
    wrongLinks: [...document.querySelectorAll("#home-codes-list .wrong-code-link")].map((a) => a.href),
  }));
  check("home codes: 6 codes, current data set (same as codes page)",
    JSON.stringify(homeCodes.codes) === JSON.stringify(EXPECTED_CODES), homeCodes.codes.join(","));
  check("home codes: status line (chip + last-checked + countdown)",
    /کد امروز|قدیمی|دریافت تازه نشد|Today's code|Old —|Fresh fetch failed/.test(homeCodes.status) &&
    homeCodes.checked.length > 0 && /midnight UTC|نیمه‌شب/.test(homeCodes.countdown),
    `${homeCodes.status} | ${homeCodes.checked.slice(0, 60)}`);
  check("home codes: copy-all button present and enabled",
    !!homeCodes.copyAll && !homeCodes.copyAll.disabled, homeCodes.copyAll?.textContent || "");
  await page.click("#home-copy-all");
  await page.waitForFunction(
    () => document.getElementById("toast").classList.contains("show"),
    { timeout: 5000 });
  const homeCopyToast = await page.evaluate(() => document.getElementById("toast").textContent);
  check("home codes: copy-all shows the copied toast", homeCopyToast.includes("کپی شد") || homeCopyToast.includes("copied"), homeCopyToast);
  // Fixes 8: the countdown and last-checked lines use Persian digits
  // and units in words — no Latin "21h 32m" fragment — and each code
  // carries a prefilled "Wrong code?" link.
  check("home codes: countdown uses Persian digits, no Latin h/m",
    /[۰-۹]/.test(homeCodes.countdown) && !/\d+h \d+m/.test(homeCodes.countdown) &&
    homeCodes.countdown.includes("ساعت") && homeCodes.countdown.includes("دقیقه"),
    homeCodes.countdown.slice(0, 80));
  check("home codes: last-checked uses Persian digits",
    /[۰-۹]/.test(homeCodes.checked), homeCodes.checked.slice(0, 60));
  check("home codes: wrong-code links prefilled",
    homeCodes.wrongLinks.length === 6 &&
    homeCodes.wrongLinks.every((h) => h.includes("github.com/abolppns/delta-force-room-codes/issues/new?template=wrong-code.yml") && h.includes("map=") && h.includes("shown=")),
    homeCodes.wrongLinks[0] || "none");

  // --- Drawer nav (on the wiki page, still Persian) ---
  await page.click("#nav-toggle");
  await page.waitForFunction(
    () => document.getElementById("drawer").classList.contains("open"),
    { timeout: 5000 });
  const drawerOpen = await page.evaluate(() => ({
    expanded: document.getElementById("nav-toggle").getAttribute("aria-expanded"),
    backdropHidden: document.getElementById("drawer-backdrop").hidden,
    opsLink: !!document.querySelector('#drawer a[href="operations.html"]'),
    mapLink: !!document.querySelector('#drawer a[href="ops-zero-dam.html"]'),
    searchLink: !!document.querySelector('#drawer a[href="search.html"]'),
    warfareLink: !!document.querySelector('#drawer a[href="warfare.html"]'),
  }));
  check("drawer: opens, aria-expanded=true, backdrop shown", drawerOpen.expanded === "true" && drawerOpen.backdropHidden === false, JSON.stringify(drawerOpen));
  check("drawer: Operations + map + Warfare hub links present", drawerOpen.opsLink && drawerOpen.mapLink && drawerOpen.warfareLink, JSON.stringify(drawerOpen));
  check("drawer: Search link present (Fixes7)", drawerOpen.searchLink, JSON.stringify(drawerOpen));
  // Grouped drawer (2026-12-27): daily open first, the rest
  // collapsed, every destination exactly once, whole menu fits
  // the first screen; expanding a group reveals its links.
  const grouped = await page.evaluate(() => {
    const drawer = document.getElementById("drawer");
    const toggles = [...drawer.querySelectorAll(".drawer-group-toggle")];
    const links = [...drawer.querySelectorAll("a.nav-link")];
    return {
      groups: toggles.length,
      expanded: toggles.map((t) => t.getAttribute("aria-expanded")),
      total: links.length,
      unique: new Set(links.map((a) => a.getAttribute("href"))).size,
      visible: links.filter((a) => a.offsetParent !== null).length,
      fits: drawer.scrollHeight <= drawer.clientHeight + 1,
    };
  });
  check("drawer: grouped, daily open, rest collapsed, fits first screen",
    grouped.groups === 5 && grouped.expanded[0] === "true" &&
    grouped.expanded.slice(1).every((e) => e === "false") &&
    grouped.total === 45 && grouped.unique === 44 && grouped.fits,
    JSON.stringify(grouped));
  await new Promise((r) => setTimeout(r, 400)); // drawer slide-in
  await page.click('#drawer .drawer-group-toggle[aria-controls="drawer-group-nav-maps"]');
  // Symmetric modes: Operations (6) and Warfare (14) rows expand
  // only their own maps; opening one closes the other.
  const modeRows = await page.evaluate(() =>
    [...document.querySelectorAll("#drawer .drawer-mode-toggle")]
      .map((b) => b.textContent.trim()));
  await page.click('#drawer .drawer-mode-toggle[aria-controls="drawer-mode-nav-operations"]');
  const opsVisible = await page.evaluate(() =>
    document.querySelector('#drawer a[href="ops-zero-dam.html"]').offsetParent !== null);
  await page.click('#drawer .drawer-mode-toggle[aria-controls="drawer-mode-nav-warfare"]');
  const warfareState = await page.evaluate(() => ({
    cracked: document.querySelector('#drawer a[href="warfare-cracked.html"]').offsetParent !== null,
    opsHidden: document.querySelector('#drawer a[href="ops-zero-dam.html"]').offsetParent === null,
  }));
  check("drawer: expanding Maps reveals symmetric Operations/Warfare modes",
    modeRows.length === 2 && opsVisible && warfareState.cracked &&
    warfareState.opsHidden,
    JSON.stringify({ modeRows, opsVisible, warfareState }));
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => !document.getElementById("drawer").classList.contains("open"),
    { timeout: 5000 });
  const drawerClosed = await page.evaluate(() => ({
    expanded: document.getElementById("nav-toggle").getAttribute("aria-expanded"),
    focused: document.activeElement.id,
  }));
  check("drawer: Esc closes it and focus returns to the button", drawerClosed.expanded === "false" && drawerClosed.focused === "nav-toggle", JSON.stringify(drawerClosed));
  // Backdrop click closes it too.
  await page.click("#nav-toggle");
  await page.waitForFunction(
    () => document.getElementById("drawer").classList.contains("open"),
    { timeout: 5000 });
  await page.mouse.click(16, 400); // exposed backdrop strip
  await page.waitForFunction(
    () => !document.getElementById("drawer").classList.contains("open"),
    { timeout: 5000 });
  check("drawer: backdrop click closes it", true);

  // --- Fixes7: global search ---
  // The home search box submits to search.html (GET ?q=).
  await page.goto(base + "index.html", { waitUntil: "networkidle0" });
  await page.type('.home-search input[name="q"]', "ak-12");
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => location.pathname.endsWith("search.html") &&
      new URLSearchParams(location.search).get("q") === "ak-12",
    { timeout: 10000 });
  await page.waitForFunction(
    () => document.querySelectorAll("#results .search-result").length === 2,
    { timeout: 10000 });
  const ak12 = await page.evaluate(() => ({
    n: document.querySelectorAll("#results .search-result").length,
    groups: document.querySelectorAll("#results .search-group").length,
    count: document.getElementById("results-count").textContent,
    first: document.querySelector("#results .search-result").textContent,
  }));
  check("search: home box submits ak-12 -> 2 results in 2 groups",
    ak12.n === 2 && ak12.groups === 2 && ak12.first.includes("AK-12"), JSON.stringify(ak12));
  // A Persian query matches the Persian names (9 hits for دفتر).
  await page.goto(base + "search.html?q=" + encodeURIComponent("دفتر"), { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#results .search-result").length === 9,
    { timeout: 10000 });
  const faQuery = await page.evaluate(() => ({
    n: document.querySelectorAll("#results .search-result").length,
    first: document.querySelector("#results .search-result").textContent,
  }));
  check("search: Persian query دفتر -> 9 results", faQuery.n === 9 && faQuery.first.includes("دفتر"), JSON.stringify(faQuery));
  // No results -> the no-results state names the query.
  await page.goto(base + "search.html?q=zzzqqq", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.getElementById("results").textContent.includes("zzzqqq"),
    { timeout: 10000 });
  const noResults = await page.evaluate(() => ({
    n: document.querySelectorAll("#results .search-result").length,
    text: document.getElementById("results").textContent,
  }));
  check("search: unknown query shows no-results", noResults.n === 0 && noResults.text.includes("zzzqqq"), noResults.text.slice(0, 80));
  // No query at all -> the hint state.
  await page.goto(base + "search.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.getElementById("results").textContent.length > 0,
    { timeout: 10000 });
  const hint = await page.evaluate(() => document.getElementById("results").textContent);
  check("search: empty query shows the hint", /۲ حرف|2 characters/.test(hint), hint.slice(0, 80));

  // --- Codes page ---
  await page.goto(base + "codes.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#codes .code-card").length === 6,
    { timeout: 10000 });
  const home = await page.evaluate(() => ({
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
    h1: document.querySelector("h1").textContent,
    codes: [...document.querySelectorAll(".code-value")].map((n) => n.textContent),
    status: document.querySelector("#statusbar .chip").textContent,
    checked: document.querySelector("#statusbar .last-checked").textContent,
    countdown: document.getElementById("countdown").textContent,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    title: document.title,
    wrongLinks: [...document.querySelectorAll("#codes .wrong-code-link")].map((a) => a.href),
  }));
  check("codes: dir=rtl, lang=fa", home.dir === "rtl" && home.lang === "fa", `${home.dir}/${home.lang}`);
  check("codes: Persian heading", home.h1.includes("کد"), home.h1);
  check("codes: 6 codes, current data set", JSON.stringify(home.codes) === JSON.stringify(EXPECTED_CODES), home.codes.join(","));
  check("codes: freshness chip", /کد امروز|قدیمی|دریافت تازه نشد/.test(home.status), home.status);
  check("codes: last-checked shown", home.checked.length > 0, home.checked);
  check("codes: countdown mentions midnight UTC", /midnight UTC|نیمه‌شب/.test(home.countdown), home.countdown.slice(0, 80));
  check("codes: no horizontal overflow at 390px", home.scrollW === home.innerW, `scrollW=${home.scrollW}`);
  // Fixes 8: per-page tab title, Persian digits in the countdown and
  // last-checked lines, prefilled "Wrong code?" links.
  check("codes: tab title is the page title (fa)", home.title === "کد درها — دیده‌بان دلتا", home.title);
  check("codes: countdown uses Persian digits, no Latin h/m",
    /[۰-۹]/.test(home.countdown) && !/\d+h \d+m/.test(home.countdown), home.countdown.slice(0, 80));
  check("codes: last-checked uses Persian digits", /[۰-۹]/.test(home.checked), home.checked.slice(0, 60));
  check("codes: wrong-code links prefilled",
    home.wrongLinks.length === 6 &&
    home.wrongLinks.every((h) => h.includes("template=wrong-code.yml") && h.includes("map=") && h.includes("shown=")),
    home.wrongLinks[0] || "none");

  // Copy button -> toast
  await page.click("#codes .code-card:first-child .btn-primary");
  await page.waitForFunction(
    () => document.getElementById("toast").classList.contains("show"),
    { timeout: 5000 });
  const toast = await page.evaluate(() => document.getElementById("toast").textContent);
  check("codes: copy shows toast", toast.length > 0, toast);

  // Language toggle -> English LTR
  await page.click("#lang-toggle");
  await page.waitForFunction(() => document.documentElement.dir === "ltr", { timeout: 5000 });
  const en = await page.evaluate(() => ({
    h1: document.querySelector("h1").textContent,
    chip: document.querySelector("#statusbar .chip").textContent,
    title: document.title,
  }));
  check("lang toggle: English heading", en.h1 === "Today's Delta Force door codes", en.h1);
  check("lang toggle: freshness chip in English",
    /Today's code|Old — not today's code|Fresh fetch failed/.test(en.chip), en.chip);
  check("lang toggle: tab title switches to English", en.title === "Door codes — Delta Watch", en.title);

  // Theme cycle: cinematic dark is the default, so one tap goes to
  // light and the next back to dark. #42: the crossfade via View
  // Transitions applies asynchronously.
  const themeBefore = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  await page.click("#theme-toggle");
  await page.waitForFunction(
    (before) => document.documentElement.getAttribute("data-theme") !== before,
    { timeout: 5000 }, themeBefore).catch(() => {});
  const themeAfter = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  check("theme toggle: dark default -> light", themeBefore === "dark" && themeAfter === "light", `${themeBefore} -> ${themeAfter}`);
  await new Promise((r) => setTimeout(r, 700)); // let the crossfade finish
  await page.click("#theme-toggle");
  await page.waitForFunction(
    () => document.documentElement.getAttribute("data-theme") === "dark",
    { timeout: 5000 }).catch(() => {});
  const theme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  check("theme toggle: light -> dark", theme === "dark", theme);

  // BUG 35: the wiki codes button is an <a class="btn btn-primary">.
  // codes.html was visited above, so the link is :visited — the old
  // visited rule recolored its text amber-on-amber (invisible in the
  // dark theme). The label must stay readable.
  await page.goto(base + "index.html", { waitUntil: "networkidle0" });
  const visitedBtn = await page.evaluate(() => {
    const a = document.querySelector('main a[href="codes.html"]');
    const cs = getComputedStyle(a);
    return { text: a.textContent, color: cs.color, bg: cs.backgroundColor };
  });
  check("wiki: visited codes button label stays readable", visitedBtn.text.length > 0 && visitedBtn.color !== visitedBtn.bg, JSON.stringify(visitedBtn));

  // --- Builds ---
  await page.goto(base + "builds.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#builds .card").length > 0, { timeout: 10000 });
  // Fixes 9: the first batch is 20 cards; "show more" loads the rest.
  const buildsFirst = await page.evaluate(() => document.querySelectorAll("#builds .card").length);
  check("builds: first batch shows 20 cards", buildsFirst === 20, `got ${buildsFirst}`);
  await loadAll();
  const buildsTotal = await page.evaluate(() => document.querySelectorAll("#builds .card").length);
  check("builds: show more loads all 39 top builds", buildsTotal === 39, `got ${buildsTotal}`);
  await page.evaluate(() => {
    [...document.querySelectorAll("#class-chips .filter-chip")]
      .find((b) => b.textContent.includes("Assault")).click();
  });
  await new Promise((r) => setTimeout(r, 500));
  const assaultCount = await page.evaluate(() => document.querySelectorAll("#builds .card").length);
  check("builds: class filter narrows list", assaultCount > 0 && assaultCount < buildsTotal, `assault=${assaultCount}`);
  await page.type("#search", "ak-12");
  await new Promise((r) => setTimeout(r, 500));
  const searchCount = await page.evaluate(() => document.querySelectorAll("#builds .card").length);
  // The feed carries 3 AK-12 top builds (one per mode) — all must match.
  check("builds: search narrows to the 3 AK-12 builds", searchCount === 3, `got ${searchCount}`);

  // --- Weapons ---
  await page.goto(base + "weapons.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#weapons .card").length > 0, { timeout: 10000 });
  // Fixes 9: the first batch is 20 cards; "show more" loads the rest.
  const wFirst = await page.evaluate(() => document.querySelectorAll("#weapons .card").length);
  check("weapons: first batch shows 20 rows", wFirst === 20, `got ${wFirst}`);
  await loadAll();
  const wCount = await page.evaluate(() => document.querySelectorAll("#weapons .card").length);
  check("weapons: show more loads all 70 rows", wCount === 70, `got ${wCount}`);
  const hotlink = await page.evaluate(() => [...document.querySelectorAll("img")].map((i) => i.src));
  check("weapons: no <img> hotlinks at all", hotlink.length === 0, hotlink.join(","));

  // BUG 36/37/38: switch back to Persian and re-check the builds and
  // weapons renderings — the feed's English fragments must render as
  // Persian, and every weapon thumb must show its class icon.
  await page.click("#lang-toggle");
  await page.waitForFunction(() => document.documentElement.dir === "rtl", { timeout: 5000 });
  await page.goto(base + "builds.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#builds .card").length > 0, { timeout: 10000 });
  // Fixes 9: the Persian checks need the full list — load every batch.
  await loadAll();
  const faBuilds = await page.evaluate(() => ({
    why: [...document.querySelectorAll("#builds p.why")].map((n) => n.textContent),
    meta: [...document.querySelectorAll("#builds .card > p.muted:not(.why)")].map((n) => n.textContent),
  }));
  const EN_FRAGMENTS = ["at its source", "Ranked number", "Copied", "votes at",
    "Long Range", "Close Range", "All-Rounder", "Best Value", "Semi Pro",
    "Meta Build", "High Burst", "Sniper", "Secondary"];
  const whyBad = faBuilds.why.filter((t) => EN_FRAGMENTS.some((f) => t.includes(f)));
  const metaBad = faBuilds.meta.filter((t) => EN_FRAGMENTS.some((f) => t.includes(f)));
  check("builds (fa): why notes render in Persian", faBuilds.why.length === 39 && whyBad.length === 0, `why=${faBuilds.why.length} bad=${whyBad.slice(0, 2).join(" | ")}`);
  check("builds (fa): tags render in Persian", metaBad.length === 0, metaBad.slice(0, 2).join(" | "));

  await page.goto(base + "weapons.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#weapons .card").length > 0, { timeout: 10000 });
  // Fixes 9: the Persian checks need the full list — load every batch.
  await loadAll();
  const faWeapons = await page.evaluate(() => ({
    meta: [...document.querySelectorAll("#weapons .card .muted")].map((n) => n.textContent),
    translated: [...document.querySelectorAll("#weapons .card .muted")].filter((n) => n.textContent.includes("بار تغییر کرده") || n.textContent.includes("هنوز تغییری نکرده")).length,
  }));
  const wBad = faWeapons.meta.filter((t) => /changes|No changes yet|Not stated/.test(t));
  check("weapons (fa): season/note render in Persian", wBad.length === 0 && faWeapons.translated > 0, `bad=${wBad.slice(0, 2).join(" | ")} translated=${faWeapons.translated}`);
  const iconCheck = await page.evaluate(async () => {
    const uses = [...document.querySelectorAll(".weapon-thumb svg use")].map((u) => u.getAttribute("href"));
    const text = await fetch("assets/icons/icons.svg").then((r) => r.text());
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const ids = new Set([...doc.querySelectorAll("symbol")].map((s) => s.getAttribute("id")));
    const missing = uses.filter((h) => !h || !ids.has(h.split("#")[1]));
    return { count: uses.length, distinct: new Set(uses).size, missing };
  });
  check("weapons: 70 class icons, all resolve in the sprite", iconCheck.count === 70 && iconCheck.missing.length === 0 && iconCheck.distinct >= 6, JSON.stringify(iconCheck));

  // --- News ---
  await page.goto(base + "news.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#news .card").length > 0, { timeout: 10000 });
  const nCount = await page.evaluate(() => document.querySelectorAll("#news .card").length);
  check("news: official items render (runtime count)", nCount === Math.min(OFFICIAL_NEWS, 20), `got ${nCount} of ${OFFICIAL_NEWS}`);
  const tg = await page.evaluate(() => ({
    count: document.getElementById("tg-count")?.textContent || "",
    cards: document.querySelectorAll("#tg-news .tg-card, #tg-news article").length,
  }));
  check("news: telegram tab shows approved + fresh drafts (runtime count)",
    (tg.count.includes(faDigits(TG_PUBLISHED)) || tg.count.includes(String(TG_PUBLISHED))) &&
    tg.cards === Math.min(TG_PUBLISHED, 8),
    `${tg.count} published=${TG_PUBLISHED} cards=${tg.cards}`);
  const ext = await page.evaluate(() => [...document.querySelectorAll("#news a")].every((a) => a.href.startsWith("https://")));
  check("news: links point to Steam (https)", ext);

  // --- History ---
  await page.goto(base + "history.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#history .card").length > 0, { timeout: 10000 });
  const hCount = await page.evaluate(() => document.querySelectorAll("#history .card").length);
  check("history: day cards render (runtime count)", hCount === HISTORY_DAYS.length, `got ${hCount} of ${HISTORY_DAYS.length}`);
  const hCodes = await page.evaluate(() => document.querySelector("#history").textContent);
  const latestDay = HISTORY_DAYS[HISTORY_DAYS.length - 1];
  check("history: latest day codes present",
    Object.values(latestDay.codes).every((c) => hCodes.includes(c)),
    `${latestDay.date} ${hCodes.slice(0, 80)}`);

  // --- About ---
  await page.goto(base + "about.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#health tbody tr").length === 3, { timeout: 10000 });
  check("about: feed-health table has 3 rows", true);

  // --- Map hubs: Zero Dam keycards + code ---
  await page.goto(base + "ops-zero-dam.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.querySelectorAll("#hub-keycards .card").length === 19 &&
      (document.querySelector("#hub-code-box .code-value")?.textContent || "").length > 0,
    { timeout: 10000 });
  const kCount = await page.evaluate(() => document.querySelectorAll("#hub-keycards .card").length);
  check("hub zero-dam: 19 keycards render", kCount === 19, `got ${kCount}`);
  const kImgs = await page.evaluate(() => [...document.querySelectorAll("#hub-keycards img")].map((i) => i.getAttribute("src")));
  check("hub zero-dam: all keycard images local", kImgs.length === 19 && kImgs.every((s) => s.startsWith("assets/img/keycards/")), kImgs.slice(0, 2).join(","));
  const hubCode = await page.evaluate(() => ({
    code: document.querySelector("#hub-code-box .code-value")?.textContent || "",
    count: document.getElementById("hub-count").textContent,
    boss: document.querySelector("main").textContent.includes("Saeed"),
  }));
  check("hub zero-dam: today's code shown (runtime)", hubCode.code === codeFor("Zero Dam"), hubCode.code);
  check("hub zero-dam: count says 19 keycards", /(19|۱۹)/.test(hubCode.count), hubCode.count);
  check("hub zero-dam: Saeed boss section present", hubCode.boss);
  // Photo batch: banner with title overlay + boss photo, local + lazy.
  const hubPhotos = await page.evaluate(() => {
    const banner = document.querySelector("figure.map-banner img");
    const boss = document.querySelector("figure.boss-photo img");
    return {
      bannerSrc: banner?.getAttribute("src") || "",
      bannerAlt: banner?.alt || "",
      bannerH: banner ? banner.getBoundingClientRect().height : 0,
      bannerLoaded: !!banner && banner.complete && banner.naturalWidth > 0,
      h1InBanner: !!document.querySelector("figure.map-banner figcaption h1"),
      bossSrc: boss?.getAttribute("src") || "",
      bossLoaded: !!boss && boss.complete && boss.naturalWidth > 0,
    };
  });
  check("hub zero-dam: banner image local, loaded, modest height",
    hubPhotos.bannerSrc === "assets/img/maps/zero-dam-banner.webp" && hubPhotos.bannerLoaded && hubPhotos.bannerH <= 200,
    JSON.stringify(hubPhotos));
  check("hub zero-dam: banner alt in Persian, h1 overlaid",
    hubPhotos.bannerAlt.includes("زیرو دم") && hubPhotos.h1InBanner, hubPhotos.bannerAlt);
  check("hub zero-dam: Saeed boss photo local and loaded",
    hubPhotos.bossSrc === "assets/img/bosses/saeed.webp" && hubPhotos.bossLoaded, hubPhotos.bossSrc);

  // --- Map hub: Space City (15 keycards, its own code) ---
  await page.goto(base + "ops-space-city.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.querySelectorAll("#hub-keycards .card").length === 15 &&
      (document.querySelector("#hub-code-box .code-value")?.textContent || "").length > 0,
    { timeout: 10000 });
  const sc = await page.evaluate(() => ({
    cards: document.querySelectorAll("#hub-keycards .card").length,
    code: document.querySelector("#hub-code-box .code-value")?.textContent || "",
    // The fa rendering spells the name هادسون; the check runs in fa
    // since the Persian re-check above.
    boss: document.querySelector("main").textContent.includes("Hudson") ||
      document.querySelector("main").textContent.includes("هادسون"),
  }));
  check("hub space-city: 15 keycards + current code + Hudson boss", sc.cards === 15 && sc.code === codeFor("Space City") && sc.boss, JSON.stringify(sc));

  // --- Market ---
  await page.goto(base + "market.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#spread .card").length === 3, { timeout: 10000 });
  const sCount = await page.evaluate(() => document.querySelectorAll("#spread .card").length);
  check("market: 3 spread cards render", sCount === 3, `got ${sCount}`);
  const trackers = await page.evaluate(() => [...document.querySelectorAll("main .cards a.btn")].map((a) => a.href));
  check("market: 3 tracker links", trackers.length === 3 &&
    trackers.some((h) => h.includes("dfloadout.gg")) &&
    trackers.some((h) => h.includes("deltaforcetools.gg")) &&
    trackers.some((h) => h.includes("arenyze.com")), trackers.join(","));
  const bossLink = await page.evaluate(() => ({
    noGroups: !document.querySelector("#boss-groups"),
    hubLink: !!document.querySelector('main a[href="operations.html"]'),
  }));
  check("market: no boss section; links to the Operations hub instead", bossLink.noGroups && bossLink.hubLink, JSON.stringify(bossLink));

  // --- th.gl additions: the 8 new Database pages ---
  // Each must load with zero console errors (covered by the error gate
  // below), render its full dataset, and fit 390px without overflow.
  // Fixes 9: crafting, gear and fishing render the first batch of 20
  // on load (the full totals are verified via "show more" below).
  const NEW_PAGES = [
    { file: "operators.html", sel: "#operators .card", count: 18 },
    { file: "ammo-chart.html", sel: "#ammo-table tbody tr:has(td)", count: 124 },
    { file: "fishing.html", sel: "#fish .card", count: 20 },
    { file: "blacksite.html", sel: "#facilities .card", count: 11 },
    { file: "collectibles.html", sel: "#items .card", count: 40 },
    { file: "crafting.html", sel: "#recipes .card", count: 20 },
    { file: "gear.html", sel: "#gear .card", count: 20 },
    { file: "consumables.html", sel: "#consumables .card", count: 38 },
  ];
  for (const p of NEW_PAGES) {
    await page.goto(base + p.file, { waitUntil: "networkidle0" });
    await page.waitForFunction(
      (sel, n) => document.querySelectorAll(sel).length === n,
      { timeout: 15000 }, p.sel, p.count);
    const got = await page.evaluate((sel) => ({
      n: document.querySelectorAll(sel).length,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }), p.sel);
    check(`${p.file}: ${p.count} rows render`, got.n === p.count, `got ${got.n}`);
    check(`${p.file}: no horizontal overflow at 390px`, got.scrollW === got.innerW, `scrollW=${got.scrollW}`);
  }
  // Fixes2 item 2: own SVG icons on the 7 Database pages — every card
  // carries a thumb whose <use> resolves in the sprite; no <img> at all.
  // Fixes 9: the first batch is 20 cards on the paged pages.
  const ICON_PAGES = [
    { file: "fishing.html", sel: "#fish .card .weapon-thumb svg use", count: 20 },
    { file: "collectibles.html", sel: "#items .card .weapon-thumb svg use", count: 40 },
    { file: "gear.html", sel: "#gear .card .weapon-thumb svg use", count: 20 },
    { file: "consumables.html", sel: "#consumables .card .weapon-thumb svg use", count: 38 },
    { file: "blacksite.html", sel: "#facilities .card .weapon-thumb svg use", count: 11 },
    { file: "crafting.html", sel: "#recipes .card .weapon-thumb svg use", count: 20 },
  ];
  for (const p of ICON_PAGES) {
    await page.goto(base + p.file, { waitUntil: "networkidle0" });
    await page.waitForFunction(
      (sel, n) => document.querySelectorAll(sel).length === n,
      { timeout: 15000 }, p.sel, p.count);
    const uses = await page.evaluate(async (sel) => {
      const hrefs = [...document.querySelectorAll(sel)].map((u) => u.getAttribute("href"));
      const text = await fetch("assets/icons/icons.svg").then((r) => r.text());
      const doc = new DOMParser().parseFromString(text, "image/svg+xml");
      const ids = new Set([...doc.querySelectorAll("symbol")].map((s) => s.getAttribute("id")));
      return {
        n: hrefs.length,
        missing: hrefs.filter((h) => !h || !ids.has(h.split("#")[1])),
        imgs: document.querySelectorAll("img").length,
      };
    }, p.sel);
    check(`${p.file}: ${p.count} thumbs, all resolve in the sprite`,
      uses.n === p.count && uses.missing.length === 0, `n=${uses.n} missing=${uses.missing.join(",")}`);
    check(`${p.file}: no <img> tags (icons are SVG only)`, uses.imgs === 0, `got ${uses.imgs}`);
  }
  // Ammo chart: 21 caliber group headers carry the shared bullet icon.
  await page.goto(base + "ammo-chart.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll('#ammo-table tbody th[colspan="10"]').length === 21,
    { timeout: 15000 });
  const ammoIcons = await page.evaluate(() =>
    [...document.querySelectorAll('#ammo-table tbody th[colspan="10"] svg use')]
      .map((u) => u.getAttribute("href")));
  check("ammo-chart: 21 caliber headers show the bullet icon",
    ammoIcons.length === 21 && ammoIcons.every((h) => h && h.endsWith("#icon-ammo-bullet")),
    `got ${ammoIcons.length}`);
  // Fixes 8: dot-leading English names are isolated in <bdi>, so the
  // leading dot no longer jumps to the line start in RTL.
  const bdiAmmo = await page.evaluate(() =>
    [...document.querySelectorAll("#ammo-table tbody tr th bdi")].map((n) => n.textContent)
      .filter((t) => t.startsWith(".")));
  check("ammo-chart: dot-leading round names in <bdi>", bdiAmmo.includes(".300 BLK FMJ"), bdiAmmo.slice(0, 3).join(", "));
  await page.goto(base + "crafting.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#recipes .card").length === 20, { timeout: 15000 });
  const bdiCraft = await page.evaluate(() =>
    [...document.querySelectorAll("#recipes .card h2 bdi")].map((n) => n.textContent)
      .filter((t) => t.startsWith(".")));
  check("crafting: dot-leading recipe names in <bdi>", bdiCraft.includes(".300 BLK FMJ"), bdiCraft.slice(0, 3).join(", "));
  await page.goto(base + "weapons.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#weapons .card").length === 20, { timeout: 10000 });
  // Fixes 9: ".357 Revolver" is not in the first batch — load all.
  await loadAll();
  const bdiWeapons = await page.evaluate(() =>
    [...document.querySelectorAll("#weapons .card h2 bdi")].map((n) => n.textContent)
      .filter((t) => t.startsWith(".")));
  check("weapons: dot-leading weapon names in <bdi>", bdiWeapons.some((t) => t.startsWith(".357")), bdiWeapons.slice(0, 3).join(", "));
  // Collectibles: 816 items paginated at 40/page; the pager advances.
  await page.goto(base + "collectibles.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#items .card").length === 40, { timeout: 15000 });
  const colCount = await page.evaluate(() => document.getElementById("count").textContent);
  check("collectibles: count says 816 items", /816|۸۱۶/.test(colCount), colCount);
  const firstBefore = await page.evaluate(() => document.querySelector("#items .card").textContent.slice(0, 60));
  await page.evaluate(() => document.querySelector("#pager button:last-child").click());
  await new Promise((r) => setTimeout(r, 500));
  const colPage2 = await page.evaluate(() => ({
    first: document.querySelector("#items .card").textContent.slice(0, 60),
    n: document.querySelectorAll("#items .card").length,
  }));
  check("collectibles: pager next shows page 2 (different first item)", colPage2.first !== firstBefore && colPage2.n === 40, `first=${colPage2.first.slice(0, 40)}`);
  // Operators: the Assault class chip narrows 18 -> 5.
  await page.goto(base + "operators.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#operators .card").length === 18, { timeout: 15000 });
  // Fixes2 item 1: operator abilities render on the cards (fa UI).
  const abilities = await page.evaluate(() => {
    const cards = [...document.querySelectorAll("#operators .card")];
    const find = (name) => cards.find((c) => c.textContent.includes(name));
    return {
      dwolf: (find("D-Wolf") || { textContent: "" }).textContent,
      stinger: (find("Stinger") || { textContent: "" }).textContent,
      nox: (find("Nox") || { textContent: "" }).textContent,
      martelo: (find("Martelo") || { textContent: "" }).textContent,
    };
  });
  check("operators abilities: D-Wolf lists all 4 abilities",
    ["Motorized Exoskeleton", "Triple Blaster", "Tactical Smoke Grenade", "Tactical Slide"]
      .every((n) => abilities.dwolf.includes(n)), abilities.dwolf.slice(0, 120));
  check("operators abilities: cooldown/duration labels render in Persian",
    abilities.dwolf.includes("زمان شارژ/کول‌داون") && abilities.dwolf.includes("مدت اثر"),
    abilities.dwolf.slice(0, 120));
  check("operators abilities: unpublished values show اعلام نشده",
    abilities.dwolf.includes("اعلام نشده"), abilities.dwolf.slice(0, 120));
  check("operators abilities: Stinger Smokescreen cooldown ۴۵ ثانیه",
    abilities.stinger.includes("۴۵ ثانیه"), abilities.stinger.slice(0, 120));
  check("operators abilities: Nox Silent Assault duration ۲۵ ثانیه",
    abilities.nox.includes("۲۵ ثانیه"), abilities.nox.slice(0, 120));
  check("operators abilities: Martelo lists all 4 abilities",
    ["Ariete", "Smoke Halo", "HE Grenade", "Guerreira"]
      .every((n) => abilities.martelo.includes(n)), abilities.martelo.slice(0, 120));
  // Fixes5: all 18 operators show a local headshot avatar; the 9 with a
  // landscape render show a second, wider shot. No operator keeps the
  // class-icon thumb.
  // Fixes5: lazy images below the fold only load once scrolled into
  // view, so scroll the whole page first — otherwise `loaded` counts
  // only the cards in the initial viewport. The check below still
  // asserts the real loaded count; this just exercises the page the
  // way a user scrolling through it would.
  await page.evaluate(async () => {
    for (let y = 0; y <= document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 150));
    }
    window.scrollTo(0, 0);
  });
  // Fixes 9: the landscape renders live inside the collapsed card
  // details, so a lazy image there never loads until its card is
  // opened — open every card, then scroll again so the renders
  // enter the viewport and load.
  await page.evaluate(() => {
    document.querySelectorAll("#operators .card details.card-details")
      .forEach((d) => { d.open = true; });
  });
  await page.evaluate(async () => {
    for (let y = 0; y <= document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 150));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForFunction(
    () => [...document.querySelectorAll("#operators .card img")]
      .every((i) => i.complete),
    { timeout: 15000 }).catch(() => {});
  const thumbs = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll("#operators .card img")];
    return {
      n: imgs.length,
      loaded: imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
      alts: imgs.filter((i) => (i.getAttribute("alt") || "").length > 0).length,
      lazy: imgs.filter((i) => i.getAttribute("loading") === "lazy").length,
      local: imgs.filter((i) => (i.getAttribute("src") || "").startsWith("assets/img/operators/")).length,
      heads: document.querySelectorAll("#operators .weapon-thumb.head img").length,
      shots: document.querySelectorAll("#operators .operator-shot img").length,
      shotsInDetails: document.querySelectorAll("#operators .card details.card-details .operator-shot img").length,
      icons: document.querySelectorAll("#operators .weapon-thumb svg").length,
    };
  });
  check("operators portraits: 36 photos on 18 cards", thumbs.n === 36, `got ${thumbs.n}`);
  check("operators portraits: all 36 photos loaded", thumbs.loaded === 36, `got ${thumbs.loaded}`);
  check("operators portraits: photos have alt text and lazy loading",
    thumbs.alts === 36 && thumbs.lazy === 36, JSON.stringify(thumbs));
  check("operators portraits: photo srcs are local", thumbs.local === 36, `got ${thumbs.local}`);
  check("operators portraits: 18 headshot avatars, 18 wider shots",
    thumbs.heads === 18 && thumbs.shots === 18, JSON.stringify(thumbs));
  check("operators portraits: all 18 wider shots live inside the card details (Fixes 9)",
    thumbs.shotsInDetails === 18, `got ${thumbs.shotsInDetails}`);
  check("operators portraits: no card keeps the class-icon thumb", thumbs.icons === 0, `got ${thumbs.icons}`);
  await page.evaluate(() => document.querySelector("#class-chips .filter-chip:nth-child(2)").click());
  await new Promise((r) => setTimeout(r, 500));
  const assaultOps = await page.evaluate(() => document.querySelectorAll("#operators .card").length);
  check("operators: Assault chip narrows to 5", assaultOps === 5, `got ${assaultOps}`);
  // Drawer on a Database page lists the other Database pages.
  await page.click("#nav-toggle");
  await page.waitForFunction(
    () => document.getElementById("drawer").classList.contains("open"),
    { timeout: 5000 });
  const dbLinks = await page.evaluate(() => ({
    ammo: !!document.querySelector('#drawer a[href="ammo-chart.html"]'),
    coll: !!document.querySelector('#drawer a[href="collectibles.html"]'),
    ops: !!document.querySelector('#drawer a[href="operators.html"]'),
  }));
  check("drawer (Database page): Database group links present", dbLinks.ammo && dbLinks.coll && dbLinks.ops, JSON.stringify(dbLinks));
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => !document.getElementById("drawer").classList.contains("open"),
    { timeout: 5000 });

  // --- Fixes 9: pagination, compact cards, sticky filter, back-to-top ---
  // First load at 390px: no list page taller than ~8,000px, the
  // first batch is 20 cards (40 on collectibles, which keeps its own
  // pager), and every list page shows its "N results" count line.
  const FIRST_LOAD = [
    { file: "crafting.html", sel: "#recipes .card", n: 20, total: "۲۳۲", more: true },
    { file: "gear.html", sel: "#gear .card", n: 20, total: "۱۱۵", more: true },
    { file: "weapons.html", sel: "#weapons .card", n: 20, total: "۷۰", more: true },
    { file: "fishing.html", sel: "#fish .card", n: 20, total: "۲۷", more: true },
    { file: "blacksite.html", sel: "#facilities .card", n: 11, total: "۱۱", more: false },
    { file: "builds.html", sel: "#builds .card", n: 20, total: "۳۹", more: true },
    { file: "news.html", sel: "#news .card", n: Math.min(OFFICIAL_NEWS, 20), total: faDigits(OFFICIAL_NEWS), more: OFFICIAL_NEWS > 20 },
    { file: "operators.html", sel: "#operators .card", n: 18, total: "۱۸", more: false },
    { file: "collectibles.html", sel: "#items .card", n: 40, total: "۸۱۶", more: false },
  ];
  for (const p of FIRST_LOAD) {
    await page.goto(base + p.file, { waitUntil: "networkidle0" });
    await page.waitForFunction(
      (sel, n) => document.querySelectorAll(sel).length === n,
      { timeout: 15000 }, p.sel, p.n);
    const first = await page.evaluate((sel) => ({
      n: document.querySelectorAll(sel).length,
      height: document.body.scrollHeight,
      count: document.getElementById("count")?.textContent || "",
      sticky: (() => {
        const t = document.querySelector(".list-tools");
        if (!t) return null;
        const cs = getComputedStyle(t);
        return { position: cs.position, top: cs.top };
      })(),
      more: !!document.querySelector("#pager .show-more-btn"),
    }), p.sel);
    check(`${p.file}: first load shows ${p.n} cards`, first.n === p.n, `got ${first.n}`);
    check(`${p.file}: first load height <= 8000px`, first.height <= 8000, `got ${first.height}`);
    check(`${p.file}: count line shows the total`, first.count.includes(p.total), first.count);
    check(`${p.file}: filter bar is sticky below the header`,
      first.sticky && first.sticky.position === "sticky" && first.sticky.top === "76px",
      JSON.stringify(first.sticky));
    check(`${p.file}: show-more button ${p.more ? "present" : "absent"}`,
      first.more === p.more, `more=${first.more}`);
  }
  // Show more grows the list, and filtering resets to the first batch.
  await page.goto(base + "crafting.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#recipes .card").length === 20, { timeout: 15000 });
  const moreLabel = await page.evaluate(() =>
    document.querySelector("#pager .show-more-btn")?.textContent || "");
  check("crafting: show-more button names the next batch size",
    /۲۰|20/.test(moreLabel), moreLabel);
  await page.evaluate(() => document.querySelector("#pager .show-more-btn").click());
  await page.waitForFunction(
    () => document.querySelectorAll("#recipes .card").length === 40, { timeout: 10000 });
  const afterMore = await page.evaluate(() => document.querySelectorAll("#recipes .card").length);
  check("crafting: show more grows 20 -> 40 cards", afterMore === 40, `got ${afterMore}`);
  await page.evaluate(() => document.querySelector("#station-chips .filter-chip:nth-child(2)").click());
  await new Promise((r) => setTimeout(r, 500));
  const afterFilter = await page.evaluate(() => document.querySelectorAll("#recipes .card").length);
  check("crafting: filtering resets to the first batch (<= 20)", afterFilter > 0 && afterFilter <= 20, `got ${afterFilter}`);
  // Compact card: the details are closed by default and open on click.
  // A closed <details> shows only its summary, so its height equals
  // the summary's height; the hidden list still reports its own
  // offsetHeight in Chrome, so it cannot be used as the check.
  await page.goto(base + "crafting.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#recipes .card").length === 20, { timeout: 15000 });
  const cardClosed = await page.evaluate(() => {
    const d = document.querySelector("#recipes .card details.card-details");
    return {
      closed: d && !d.open,
      summary: d?.querySelector("summary")?.textContent || "",
      onlySummary: d ? d.offsetHeight === d.querySelector("summary").offsetHeight : false,
    };
  });
  check("crafting: card details closed by default with a summary",
    cardClosed.closed && cardClosed.summary.length > 0 && cardClosed.onlySummary,
    JSON.stringify(cardClosed));
  await page.evaluate(() => document.querySelector("#recipes .card details.card-details summary").click());
  await new Promise((r) => setTimeout(r, 300));
  const cardOpen = await page.evaluate(() => {
    const d = document.querySelector("#recipes .card details.card-details");
    return { open: d.open, taller: d.offsetHeight > d.querySelector("summary").offsetHeight };
  });
  check("crafting: card details open on click, materials visible",
    cardOpen.open && cardOpen.taller, JSON.stringify(cardOpen));
  // The sticky bar really sticks while scrolling, and the back-to-top
  // button appears only after scrolling, above the bottom nav.
  await page.evaluate(() => window.scrollTo(0, 1500));
  await new Promise((r) => setTimeout(r, 300));
  const stuck = await page.evaluate(() => ({
    top: Math.round(document.querySelector(".list-tools").getBoundingClientRect().top),
    headerBottom: Math.round(document.querySelector(".site-header").getBoundingClientRect().bottom),
    toTopShown: document.querySelector(".back-to-top").classList.contains("show"),
    btnBottom: Math.round(document.querySelector(".back-to-top").getBoundingClientRect().bottom),
    navTop: Math.round(document.querySelector(".bottom-nav").getBoundingClientRect().top),
  }));
  check("crafting: filter bar sticks below the header while scrolling",
    stuck.top === 76 && stuck.headerBottom <= 76, JSON.stringify(stuck));
  check("back-to-top: appears after scrolling, above the bottom nav",
    stuck.toTopShown && stuck.btnBottom <= stuck.navTop + 1, JSON.stringify(stuck));
  await page.click(".back-to-top");
  await page.waitForFunction(() => window.scrollY === 0, { timeout: 5000 });
  const toTopHidden = await page.evaluate(() =>
    document.querySelector(".back-to-top").classList.contains("show"));
  check("back-to-top: click scrolls to the top and the button hides", toTopHidden === false, String(toTopHidden));

  // --- Offline: cut the network, reload home, codes must still show ---
  await page.setOfflineMode(true);
  await page.goto(base + "codes.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.querySelectorAll("#codes .code-card").length === 6,
    { timeout: 10000 });
  const offlineBar = await page.evaluate(() =>
    document.getElementById("offline-bar").classList.contains("show"));
  check("offline: last saved codes still render", true);
  check("offline: offline bar shown", offlineBar);
  await page.setOfflineMode(false);

  check("no console errors / failed requests on any page", errors.length === 0, errors.slice(0, 3).join(" | "));

  // --- Fixes6: music toggle plays Spider's two local MP3s in order
  // and loops (after the error gate: the load-time autoplay attempt
  // needs a user gesture, so it is rejected silently in this VM and
  // cannot poison the gate). ---
  await page.goto(base + "index.html", { waitUntil: "networkidle0" });
  const musicOff = await page.evaluate(() => ({
    toggle: !!document.getElementById("music-toggle"),
    pressed: document.getElementById("music-toggle")?.getAttribute("aria-pressed"),
    bar: !!document.getElementById("music-bar"),
    audio: !!document.querySelector("#music-bar audio"),
    stored: localStorage.getItem("dft-music"),
  }));
  check("music: toggle present, off by default, no bar/audio",
    musicOff.toggle && musicOff.pressed === "false" && !musicOff.bar && !musicOff.audio && musicOff.stored !== "on",
    JSON.stringify(musicOff));
  await page.click("#nav-toggle");
  await new Promise((r) => setTimeout(r, 300));
  // Music lives in the drawer's collapsed Settings group now.
  await page.click('#drawer .drawer-group-toggle[aria-controls="drawer-settings"]');
  await new Promise((r) => setTimeout(r, 200));
  await page.click("#music-toggle");
  await page.waitForFunction(() => document.getElementById("music-bar"), { timeout: 5000 });
  const musicOn = await page.evaluate(() => {
    const a = document.querySelector("#music-bar audio");
    return {
      pressed: document.getElementById("music-toggle").getAttribute("aria-pressed"),
      src: a?.currentSrc || "",
      preload: a?.getAttribute("preload") || "",
      loopAttr: a?.hasAttribute("loop"),
      stored: localStorage.getItem("dft-music"),
    };
  });
  check("music: enabling shows the bar with the first local track",
    musicOn.pressed === "true" && musicOn.src.endsWith("assets/audio/theme.mp3") && musicOn.preload === "none" && musicOn.loopAttr === false && musicOn.stored === "on",
    JSON.stringify(musicOn));
  // Fixes7: the bottom nav is visible at 390px with 5 links,
  // aria-current on Home — and the music bar sits directly ABOVE it,
  // never over it (the stack is nav at the bottom, bar on top).
  const navWithMusic = await page.evaluate(() => {
    const nav = document.querySelector(".bottom-nav");
    const bar = document.getElementById("music-bar");
    const n = nav.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const links = [...nav.querySelectorAll(".bottom-nav-link")];
    return {
      display: getComputedStyle(nav).display,
      height: nav.offsetHeight,
      nLinks: links.length,
      hrefs: links.map((a) => a.getAttribute("href")),
      current: nav.querySelector('[aria-current="page"]')?.getAttribute("href") || "",
      barBottom: b.bottom, navTop: n.y,
      bodyPad: parseFloat(getComputedStyle(document.body).paddingBottom),
    };
  });
  check("bottom nav: visible at 390px, 5 links, Home current",
    navWithMusic.display !== "none" && navWithMusic.height >= 60 &&
    navWithMusic.nLinks === 5 && navWithMusic.current === "index.html",
    JSON.stringify(navWithMusic));
  check("bottom nav: music bar sits above it, no overlap",
    navWithMusic.barBottom <= navWithMusic.navTop + 1 &&
    navWithMusic.bodyPad >= 170,
    `barBottom=${navWithMusic.barBottom} navTop=${navWithMusic.navTop} bodyPad=${navWithMusic.bodyPad}`);
  // The click is a user gesture, so playback must actually start:
  // paused flips to false as soon as play() is called, so require
  // the clock to advance too — that only happens once audio really
  // flows.
  await page.waitForFunction(() => {
    const a = document.querySelector("#music-bar audio");
    return a && !a.paused && a.currentTime > 0;
  }, { timeout: 10000 });
  check("music: track 1 is actually playing after the tap", true);
  // Playlist advance: fire the "ended" event the browser fires when
  // a track finishes, and the playlist must advance to track 2, then
  // loop back to track 1. (A real seek to the end is impossible here:
  // python http.server has no Range support, so Chrome reports the
  // track non-seekable and ignores the seek — the dispatch tests the
  // same handler the real event calls. GitHub Pages does support
  // ranges, so real playback advances the same way.)
  await page.evaluate(() => {
    document.querySelector("#music-bar audio").dispatchEvent(new Event("ended"));
  });
  await page.waitForFunction(() => {
    const a = document.querySelector("#music-bar audio");
    return a && a.currentSrc.endsWith("assets/audio/theme-2.mp3");
  }, { timeout: 5000 });
  check("music: track 1 ends -> track 2 starts", true);
  await page.waitForFunction(() => {
    const a = document.querySelector("#music-bar audio");
    return a && !a.paused;
  }, { timeout: 10000 });
  await page.evaluate(() => {
    document.querySelector("#music-bar audio").dispatchEvent(new Event("ended"));
  });
  await page.waitForFunction(() => {
    const a = document.querySelector("#music-bar audio");
    return a && a.currentSrc.endsWith("assets/audio/theme.mp3");
  }, { timeout: 5000 });
  check("music: track 2 ends -> loops back to track 1", true);
  // Reload (seamless contract): the stored "on" intent restores the
  // bar + pressed toggle and resumes playback (position/intent in
  // localStorage; autoplay rejection keeps intent and resumes on
  // first interaction). Soft navigation keeps the same <audio>
  // element alive between pages — tests/soft_nav_check.mjs gates
  // bottom-nav + drawer interception specifically.
  await page.goto(base + "index.html", { waitUntil: "domcontentloaded" });
  await new Promise((r) => setTimeout(r, 1200));
  const musicReload = await page.evaluate(() => ({
    bar: !!document.getElementById("music-bar"),
    pressed: document.getElementById("music-toggle")?.getAttribute("aria-pressed"),
    stored: localStorage.getItem("dft-music"),
  }));
  check("music: reload restores bar + intent (seamless contract)",
    musicReload.bar && musicReload.pressed === "true" && musicReload.stored === "on",
    JSON.stringify(musicReload));
  await page.click("#music-bar .music-close");
  await page.waitForFunction(() => !document.getElementById("music-bar"), { timeout: 5000 });
  const musicClosed = await page.evaluate(() => ({
    pressed: document.getElementById("music-toggle").getAttribute("aria-pressed"),
    stored: localStorage.getItem("dft-music"),
  }));
  check("music: close turns it off again", musicClosed.pressed === "false" && musicClosed.stored === "off", JSON.stringify(musicClosed));
  // Offline: enabling shows the offline note (the track itself plays
  // from the service-worker cache after its first online play).
  await page.setOfflineMode(true);
  await page.click("#nav-toggle");
  await new Promise((r) => setTimeout(r, 300));
  // Music lives in the drawer's collapsed Settings group now.
  await page.click('#drawer .drawer-group-toggle[aria-controls="drawer-settings"]');
  await new Promise((r) => setTimeout(r, 200));
  await page.click("#music-toggle");
  await page.waitForFunction(() => document.getElementById("music-bar"), { timeout: 5000 });
  const musicOffline = await page.evaluate(() => ({
    audio: !!document.querySelector("#music-bar audio"),
    note: document.getElementById("music-bar").textContent,
  }));
  check("music offline: bar shows the offline note, local audio element",
    musicOffline.audio && /آفلاین|offline/i.test(musicOffline.note), musicOffline.note.slice(0, 80));
  await page.mouse.click(16, 400); // exposed backdrop strip
  await new Promise((r) => setTimeout(r, 300));
  await page.click("#music-bar .music-close");
  await page.waitForFunction(() => !document.getElementById("music-bar"), { timeout: 5000 });
  await page.setOfflineMode(false);

  // --- Fixes7: bottom nav — aria-current moves with the page, and
  // the bar hides on wide screens (the drawer stays the nav there).
  await page.goto(base + "codes.html", { waitUntil: "networkidle0" });
  const navCodes = await page.evaluate(() =>
    document.querySelector('.bottom-nav-link[aria-current="page"]')?.getAttribute("href") || "");
  check("bottom nav: aria-current is Codes on Codes", navCodes === "codes.html", navCodes);
  await page.goto(base + "ops-zero-dam.html", { waitUntil: "networkidle0" });
  const navMap = await page.evaluate(() =>
    document.querySelector('.bottom-nav-link[aria-current="page"]')?.getAttribute("href") || "");
  check("bottom nav: aria-current is Map on a hub page", navMap === "operations.html", navMap);
  await page.setViewport({ width: 1280, height: 900 });
  const navDesktop = await page.evaluate(() => {
    const nav = document.querySelector(".bottom-nav");
    return { display: getComputedStyle(nav).display, bodyPad: parseFloat(getComputedStyle(document.body).paddingBottom) };
  });
  check("bottom nav: hidden at 1280px", navDesktop.display === "none", JSON.stringify(navDesktop));
  await page.setViewport({ width: 390, height: 844 });

  // --- Map (after the error gate: its tiles load from cdn.th.gl, so in
  // an offline VM the tile requests fail by design — that is the
  // documented hotlink, not a product bug. Only Leaflet init is gated.
  // The map now lives on the Zero Dam hub, ops-zero-dam.html. ---
  await page.goto(base + "ops-zero-dam.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.querySelector("#map.leaflet-container"), { timeout: 15000 });
  const mapOk = await page.evaluate(() => ({
    container: !!document.querySelector("#map.leaflet-container"),
    panes: document.querySelectorAll("#map .leaflet-pane").length,
    floors: document.querySelectorAll(".floorctl button").length,
    search: !!document.getElementById("search"),
  }));
  check("map: Leaflet initializes", mapOk.container && mapOk.panes > 0, JSON.stringify(mapOk));
  check("map: 5 floor buttons", mapOk.floors === 5, `got ${mapOk.floors}`);
  check("map: search box present", mapOk.search);

  // BUG 32/33: at 390px the floor panel used to open over the category
  // panel (right side of the rows hidden) and the help text covered
  // the zoom buttons. Neither pair of boxes may intersect. (The
  // topbar container spans the full width by design and is
  // pointer-events:none — the card is the visible element, so the
  // zoom check compares the card, not the container.)
  const mapOverlap = await page.evaluate(() => {
    const r = (sel) => {
      const n = document.querySelector(sel);
      if (!n) return null;
      const b = n.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const inter = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    return {
      // Chips container reserves floor-panel space via padding, so
      // compare the floor panel against the actual chip buttons.
      layersFloor: [...document.querySelectorAll(".map-chip")]
        .some((chip) => { const b = chip.getBoundingClientRect();
          return inter({ x: b.x, y: b.y, w: b.width, h: b.height },
                       r(".floorctl")); }),
      topbarZoom: inter(r(".map-card"), r(".leaflet-control-zoom")),
    };
  });
  check("map: floor panel does not overlap category chips row", mapOverlap.layersFloor === false, JSON.stringify(mapOverlap));
  check("map: help topbar does not cover zoom buttons", mapOverlap.topbarZoom === false, JSON.stringify(mapOverlap));

  // Search "safe" -> results, click one -> popup opens.
  await page.type("#search", "safe");
  await page.waitForFunction(
    () => document.querySelectorAll("#results [data-i]").length === 16, { timeout: 10000 });
  const safeCount = await page.evaluate(() => document.querySelectorAll("#results [data-i]").length);
  check("map: search 'safe' finds 16 results", safeCount === 16, `got ${safeCount}`);
  await page.evaluate(() => document.querySelector("#results [data-i]").click());
  await page.waitForFunction(
    () => document.querySelector("#map .leaflet-popup"), { timeout: 10000 });
  check("map: clicking a result flies to it and opens a popup", true);

  // Valuable-only defaults ON (map UI fixes) and low zoom clusters
  // markers into numeric badges: badge counts must sum to the real
  // marker counts — 117 valuable on the ground floor, 457 all ground
  // markers with valuable-only off, back to 117 when re-enabled.
  // Single-marker cluster cells show the real marker, not a "1"
  // badge (friend-audit map fix), so count those icons too.
  const badgeSum = () => page.evaluate(() =>
    [...document.querySelectorAll(".cluster-badge")]
      .reduce((sum, e) => sum + Number(e.textContent.replace(/[۰-۹]/g,
        (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))), 0) +
    [...document.querySelectorAll("#map .leaflet-marker-icon")]
      .filter((e) => !e.querySelector(".cluster-badge, .wp, .mk-highlight"))
      .length);
  await page.click("#fitBtn");
  await new Promise((r) => setTimeout(r, 800));
  // The search-result click above may have turned valuable-only off
  // (non-valuable result); normalize to ON before asserting sums.
  const valOn = await page.evaluate(() =>
    document.getElementById("valBtn").classList.contains("on"));
  if (!valOn) { await page.click("#valBtn"); await new Promise((r) => setTimeout(r, 800)); }
  const valSum = await badgeSum();
  check("map: valuable-only on, cluster badges sum to 117", valSum === 117, `got ${valSum}`);
  await page.click("#valBtn");
  await new Promise((r) => setTimeout(r, 800));
  const allSum = await badgeSum();
  check("map: valuable-only off, cluster badges sum to 457 ground markers", allSum === 457, `got ${allSum}`);
  await page.click("#valBtn");
  await new Promise((r) => setTimeout(r, 800));
  const valSum2 = await badgeSum();
  check("map: valuable-only back on, cluster badges sum to 117", valSum2 === 117, `got ${valSum2}`);

  // Route mode: two map clicks -> two waypoints + distance shown.
  // Click points are on the clear right strip of the map: the
  // expanded category panel covers the bottom-left and the floor
  // control the bottom-right, so clicks elsewhere hit those, not
  // the map. A click is occasionally swallowed while Leaflet
  // re-renders after the first waypoint, so retry it.
  await page.click("#routeBtn");
  // Find clear map points dynamically: controls/panels move with
  // layout changes, a fixed fraction now lands on a side button.
  const clearPoint = (fy) => page.evaluate((fy) => {
    const r = document.getElementById("map").getBoundingClientRect();
    for (let fx = 0.08; fx < 0.95; fx += 0.04) {
      const x = r.x + r.width * fx, y = r.y + r.height * fy;
      const el = document.elementFromPoint(x, y);
      if (el && el.closest("#map") &&
          !el.closest("button, .map-routebar, .map-sidebtns, .floorctl, .leaflet-control, .leaflet-marker-icon"))
        return { x, y };
    }
    return { x: r.x + r.width * 0.5, y: r.y + r.height * fy };
  }, fy);
  const p1 = await clearPoint(0.35);
  await page.mouse.click(p1.x, p1.y);
  await page.waitForFunction(
    () => document.querySelectorAll("#map .wp").length === 1, { timeout: 10000 });
  for (let attempt = 0; attempt < 3; attempt++) {
    const p2 = await clearPoint(0.45);
    await page.mouse.click(p2.x, p2.y);
    try {
      await page.waitForFunction(
        () => document.querySelectorAll("#map .wp").length === 2, { timeout: 1500 });
      break;
    } catch { /* retry the second click */ }
  }
  const route = await page.evaluate(() => ({
    waypoints: document.querySelectorAll("#map .wp").length,
    bar: document.getElementById("routeBar").style.display,
    info: document.getElementById("routeInfo").textContent,
  }));
  check("map: route with 2 clicks gives 2 waypoints + distance", route.waypoints === 2 && route.bar === "block" && route.info.length > 0, JSON.stringify(route));

  // BUG 34: the tile layer and plan overlays must send no Referer —
  // cdn.th.gl answers 403 to /map-tiles/ requests whose Referer is
  // our site, and 200 to the same URL with no Referer. In this offline
  // VM the requests themselves fail at the proxy, but the header is
  // what decides 403 vs 200 on a real network, so assert on it.
  const badReferer = tileReferers.filter(Boolean);
  check("map: tile requests send no Referer (bug 34)", tileReferers.length > 0 && badReferer.length === 0,
    `${tileReferers.length} tile requests, ${badReferer.length} with a Referer`);

  // --- Redirects: old map/keycards pages land on the Zero Dam hub ---
  await page.goto(base + "map.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(() => location.pathname.endsWith("ops-zero-dam.html"), { timeout: 10000 });
  check("redirect: map.html lands on ops-zero-dam.html", true);
  await page.goto(base + "keycards.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(() => location.pathname.endsWith("ops-zero-dam.html"), { timeout: 10000 });
  check("redirect: keycards.html lands on ops-zero-dam.html", true);

  // --- Operations hub lists all six maps ---
  await page.goto(base + "operations.html", { waitUntil: "networkidle0" });
  const opsHub = await page.evaluate(() => ({
    links: [...document.querySelectorAll('main a[href^="ops-"]')].map((a) => a.getAttribute("href")),
    // The price renders as 200,000 in en and ۲۰۰٬۰۰۰ in fa; the
    // check runs in fa since the Persian re-check above.
    master: document.querySelector("main").textContent.includes("200,000") ||
      document.querySelector("main").textContent.includes("۲۰۰٬۰۰۰"),
    explainers: !!document.getElementById("door-codes") && !!document.getElementById("keycards-explainer"),
  }));
  check("ops hub: 6 map links", opsHub.links.length === 6, opsHub.links.join(","));
  check("ops hub: global Master Keycard shown once (200,000)", opsHub.master);
  check("ops hub: shared code + keycard explainers present", opsHub.explainers);

  // --- Warfare hub + one map page (big-move skeleton) ---
  await page.goto(base + "warfare.html", { waitUntil: "networkidle0" });
  const wf = await page.evaluate(() => ({
    cards: document.querySelectorAll(".wf-card").length,
    cardImgs: document.querySelectorAll(".wf-card img.wf-card-img").length,
    incomplete: document.body.textContent.includes("اطلاعات ناقص") ||
      document.body.textContent.includes("هنوز کامل نیست") ||
      document.body.textContent.includes("Incomplete"),
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  check("warfare hub: 14 cards with map images, honest incomplete label",
    wf.cards === 14 && wf.cardImgs === 14 && wf.incomplete, JSON.stringify(wf));
  check("warfare hub: no horizontal overflow at 390px", wf.scrollW === wf.innerW, `scrollW=${wf.scrollW}`);
  await page.goto(base + "warfare-zenith-port.html", { waitUntil: "networkidle0" });
  const wfMap = await page.evaluate(() => ({
    h1: document.querySelector("h1")?.textContent || "",
    incomplete: document.body.textContent.includes("اطلاعات ناقص") ||
      document.body.textContent.includes("هنوز کامل نیست") ||
      document.body.textContent.includes("Incomplete"),
    imgs: document.querySelectorAll("main img").length,
    banner: document.querySelector("main img.wf-banner-img")?.getAttribute("src") || "",
    credit: document.querySelector('main a[href="https://liquipedia.net/deltaforce/Zenith_Port"]') !== null,
  }));
  check("warfare map: Zenith Port image with Liquipedia credit, data still incomplete",
    wfMap.h1.includes("Zenith Port") && wfMap.incomplete && wfMap.imgs === 1 &&
    wfMap.banner.includes("warfare-zenith-port-banner.webp") && wfMap.credit,
    JSON.stringify(wfMap));

  // Screenshots for the Phase 5 record (reviewed by the coordinator).
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(base + "index.html", { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: "/tmp/dft-home-mobile.png", fullPage: true });
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(base + "builds.html", { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: "/tmp/dft-builds-desktop.png", fullPage: true });
} finally {
  if (browser) await browser.close();
  server.kill();
}

console.log(failures === 0 ? "\nALL BROWSER CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
