#!/usr/bin/env node
/* Delta Force Tracker — Phase 5 browser smoke test.
 *
 * Serves the repo root over HTTP (python3 http.server) and drives the
 * real site in Chrome for Testing via puppeteer-core:
 *  - every page loads with zero console errors and zero failed requests
 *  - home renders 6 code cards with the Dec 10 codes, in Persian (RTL)
 *  - copy button shows the toast
 *  - language toggle switches to English (LTR), theme toggle to dark
 *  - builds: class filter narrows the list; search narrows it
 *  - weapons: 70 rows render; news: 20 items render
 *  - about: feed-health table has 3 rows
 *  - offline: after a first load, reload with the network cut — the
 *    home page still shows the last saved codes (SW + localStorage)
 *  - no horizontal overflow at 390px on any page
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
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("requestfailed", (r) => errors.push("request failed: " + r.url()));

  // --- Home (Persian default) ---
  await page.goto(base + "index.html", { waitUntil: "networkidle0" });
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
  }));
  check("home: dir=rtl, lang=fa", home.dir === "rtl" && home.lang === "fa", `${home.dir}/${home.lang}`);
  check("home: Persian heading", home.h1.includes("کد"), home.h1);
  check("home: 6 codes, Dec 10 set", JSON.stringify(home.codes) === JSON.stringify(["0713", "0402", "0841", "0239", "0535", "0020"]), home.codes.join(","));
  check("home: verified chip", home.status.includes("تأیید") || home.status.includes("Verified"), home.status);
  check("home: last-checked shown", home.checked.length > 0, home.checked);
  check("home: countdown mentions midnight UTC", /midnight UTC|نیمه‌شب/.test(home.countdown), home.countdown.slice(0, 80));
  check("home: no horizontal overflow at 390px", home.scrollW === home.innerW, `scrollW=${home.scrollW}`);

  // Copy button -> toast
  await page.click("#codes .code-card:first-child .btn-primary");
  await page.waitForFunction(
    () => document.getElementById("toast").classList.contains("show"),
    { timeout: 5000 });
  const toast = await page.evaluate(() => document.getElementById("toast").textContent);
  check("home: copy shows toast", toast.length > 0, toast);

  // Language toggle -> English LTR
  await page.click("#lang-toggle");
  await page.waitForFunction(() => document.documentElement.dir === "ltr", { timeout: 5000 });
  const en = await page.evaluate(() => ({
    h1: document.querySelector("h1").textContent,
    chip: document.querySelector("#statusbar .chip").textContent,
  }));
  check("lang toggle: English heading", en.h1 === "Today's door codes", en.h1);
  check("lang toggle: verified chip in English", en.chip === "Verified", en.chip);

  // Theme toggle -> dark
  await page.click("#theme-toggle");
  const theme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  check("theme toggle: dark", theme === "dark", theme);

  // --- Builds ---
  await page.goto(base + "builds.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#builds .card").length > 0, { timeout: 10000 });
  const buildsTotal = await page.evaluate(() => document.querySelectorAll("#builds .card").length);
  check("builds: 39 top builds render", buildsTotal === 39, `got ${buildsTotal}`);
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
  const wCount = await page.evaluate(() => document.querySelectorAll("#weapons .card").length);
  check("weapons: 70 rows render", wCount === 70, `got ${wCount}`);
  const hotlink = await page.evaluate(() => [...document.querySelectorAll("img")].map((i) => i.src));
  check("weapons: no <img> hotlinks at all", hotlink.length === 0, hotlink.join(","));

  // --- News ---
  await page.goto(base + "news.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#news .card").length > 0, { timeout: 10000 });
  const nCount = await page.evaluate(() => document.querySelectorAll("#news .card").length);
  check("news: 20 items render", nCount === 20, `got ${nCount}`);
  const ext = await page.evaluate(() => [...document.querySelectorAll("#news a")].every((a) => a.href.startsWith("https://")));
  check("news: links point to Steam (https)", ext);

  // --- History ---
  await page.goto(base + "history.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#history .card").length > 0, { timeout: 10000 });
  const hCount = await page.evaluate(() => document.querySelectorAll("#history .card").length);
  check("history: 2 day cards render (Dec 9 + Dec 10)", hCount === 2, `got ${hCount}`);
  const hCodes = await page.evaluate(() => document.querySelector("#history").textContent);
  check("history: Dec 10 codes present (0713)", hCodes.includes("0713"), hCodes.slice(0, 80));
  check("history: Dec 9 codes present (9669)", hCodes.includes("9669"), hCodes.slice(0, 80));

  // --- About ---
  await page.goto(base + "about.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#health tbody tr").length === 3, { timeout: 10000 });
  check("about: feed-health table has 3 rows", true);

  // --- Keycards ---
  await page.goto(base + "keycards.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#keycards .card").length === 19, { timeout: 10000 });
  const kCount = await page.evaluate(() => document.querySelectorAll("#keycards .card").length);
  check("keycards: 19 cards render", kCount === 19, `got ${kCount}`);
  const kImgs = await page.evaluate(() => [...document.querySelectorAll("#keycards img")].map((i) => i.getAttribute("src")));
  check("keycards: all images local", kImgs.length === 19 && kImgs.every((s) => s.startsWith("assets/img/keycards/")), kImgs.slice(0, 2).join(","));
  await page.evaluate(() => {
    // Language is English by this point (the lang toggle ran on home),
    // but match either language so the check survives a reorder.
    [...document.querySelectorAll("#rarity-chips .filter-chip")]
      .find((b) => b.textContent.includes("طلایی") || b.textContent.includes("Gold")).click();
  });
  await new Promise((r) => setTimeout(r, 500));
  const goldCount = await page.evaluate(() => document.querySelectorAll("#keycards .card").length);
  check("keycards: gold filter narrows to 7", goldCount === 7, `got ${goldCount}`);

  // --- Market ---
  await page.goto(base + "market.html", { waitUntil: "networkidle0" });
  await page.waitForFunction(
    () => document.querySelectorAll("#spread .card").length === 3, { timeout: 10000 });
  const sCount = await page.evaluate(() => document.querySelectorAll("#spread .card").length);
  check("market: 3 spread cards render", sCount === 3, `got ${sCount}`);
  const trackers = await page.evaluate(() => [...document.querySelectorAll("main a.btn")].map((a) => a.href));
  check("market: 3 tracker links", trackers.length === 3 &&
    trackers.some((h) => h.includes("dfloadout.gg")) &&
    trackers.some((h) => h.includes("deltaforcetools.gg")) &&
    trackers.some((h) => h.includes("arenyze.com")), trackers.join(","));
  const bossCount = await page.evaluate(() => document.querySelectorAll("#boss-groups .card").length);
  check("market: 4 boss groups render", bossCount === 4, `got ${bossCount}`);

  // --- Offline: cut the network, reload home, codes must still show ---
  await page.setOfflineMode(true);
  await page.goto(base + "index.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.querySelectorAll("#codes .code-card").length === 6,
    { timeout: 10000 });
  const offlineBar = await page.evaluate(() =>
    document.getElementById("offline-bar").classList.contains("show"));
  check("offline: last saved codes still render", true);
  check("offline: offline bar shown", offlineBar);
  await page.setOfflineMode(false);

  check("no console errors / failed requests on any page", errors.length === 0, errors.slice(0, 3).join(" | "));

  // --- Map (after the error gate: its tiles load from cdn.th.gl, so in
  // an offline VM the tile requests fail by design — that is the
  // documented hotlink, not a product bug. Only Leaflet init is gated. ---
  await page.goto(base + "map.html", { waitUntil: "domcontentloaded" });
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

  // Search "safe" -> results, click one -> popup opens.
  await page.type("#search", "safe");
  await page.waitForFunction(
    () => document.querySelectorAll("#results div[data-i]").length === 16, { timeout: 10000 });
  const safeCount = await page.evaluate(() => document.querySelectorAll("#results div[data-i]").length);
  check("map: search 'safe' finds 16 results", safeCount === 16, `got ${safeCount}`);
  await page.evaluate(() => document.querySelector("#results div[data-i]").click());
  await page.waitForFunction(
    () => document.querySelector("#map .leaflet-popup"), { timeout: 10000 });
  check("map: clicking a result flies to it and opens a popup", true);

  // Valuable-only on the ground floor -> 68 markers (83 across all floors).
  await page.click("#fitBtn");
  await new Promise((r) => setTimeout(r, 500));
  await page.click("#valBtn");
  await page.waitForFunction(
    () => document.querySelectorAll("#map .leaflet-marker-icon").length === 68, { timeout: 10000 });
  const valCount = await page.evaluate(() => document.querySelectorAll("#map .leaflet-marker-icon").length);
  check("map: valuable-only shows 68 markers on ground", valCount === 68, `got ${valCount}`);
  await page.click("#valBtn");

  // Route mode: two map clicks -> two waypoints + distance shown.
  // Click points are on the clear right strip of the map: the
  // expanded category panel covers the bottom-left and the floor
  // control the bottom-right, so clicks elsewhere hit those, not
  // the map. A click is occasionally swallowed while Leaflet
  // re-renders after the first waypoint, so retry it.
  await page.click("#routeBtn");
  const box = await page.evaluate(() => {
    const r = document.getElementById("map").getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  await page.mouse.click(box.x + box.w * 0.85, box.y + box.h * 0.35);
  await page.waitForFunction(
    () => document.querySelectorAll("#map .wp").length === 1, { timeout: 10000 });
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.mouse.click(box.x + box.w * 0.85, box.y + box.h * 0.45);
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
