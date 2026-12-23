#!/usr/bin/env node
/* Delta Watch — Phase 6 render-state tests.
 *
 * Serves a TEMPORARY COPY of the site (so the real data files are never
 * touched) with doctored feed files, and checks every UI state from
 * DESIGN.md section 5 in a real browser, plus keyboard access, small
 * screens, and slow-network loading.
 *
 * Scenarios (codes page unless noted — Phase 9 Part 1 moved the
 * codes from index.html to codes.html; index.html is the wiki now):
 *   stale       — status stale, last success 3 days ago -> amber banner
 *   conflict    — status conflict -> red banner, old codes still shown
 *   unverified  — status unverified -> amber banner
 *   empty       — codes [] -> "No codes yet" empty state
 *   error       — feed file missing + fresh profile -> error box + retry
 *   builds-empty — top_builds [] -> "No builds match" empty state
 *   operators-empty — operators [] -> empty state (th.gl additions)
 *   operators-abilities — D-Wolf lists its 4 abilities; Martelo lists
 *     its 4 abilities too (Fixes4 — no operator is empty any more)
 *   360px       — home at 360px wide: no horizontal overflow
 *   slow-3g     — Slow 3G emulation: skeletons first, 6 cards < 30 s
 *   keyboard    — Tab reaches nav links and copy buttons; Enter on a
 *                 copy button shows the toast
 *   a11y-names  — every button has an accessible name; every svg icon
 *                 is aria-hidden; no <img> without alt
 *
 * Usage: node tests/render_states.mjs [--root DIR] [--port N]
 * Exits non-zero on any failure.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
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
const PORT = portIdx >= 0 ? Number(args[portIdx + 1]) : 8131;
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

// Temporary copy of the site so doctored feeds never touch the real ones.
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dft-states-"));
fs.cpSync(ROOT, TMP, { recursive: true, filter: (src) => {
  const rel = path.relative(ROOT, src);
  const top = rel.split(path.sep)[0];
  return ![".git", "chrome", "node_modules"].includes(top) &&
    !rel.includes("node_modules") && !rel.includes("__pycache__");
} });
const dataDir = path.join(TMP, "data");
const roomCodesPath = path.join(dataDir, "room-codes.json");
const weaponsPath = path.join(dataDir, "weapons-feed.json");
const roomCodesOrig = fs.readFileSync(roomCodesPath, "utf-8");
const weaponsOrig = fs.readFileSync(weaponsPath, "utf-8");
const operatorsPath = path.join(dataDir, "operators.json");
const operatorsOrig = fs.readFileSync(operatorsPath, "utf-8");

function writeRoomCodes(mutator) {
  const data = JSON.parse(roomCodesOrig);
  mutator(data);
  fs.writeFileSync(roomCodesPath, JSON.stringify(data));
  // http.server Last-Modified has 1s granularity: bump mtime so a
  // same-second rewrite is never answered 304 with the old body.
  const future = new Date(Date.now() + 5000);
  fs.utimesSync(roomCodesPath, future, future);
}
function restoreAll() {
  fs.writeFileSync(roomCodesPath, roomCodesOrig);
  fs.writeFileSync(weaponsPath, weaponsOrig);
  fs.writeFileSync(operatorsPath, operatorsOrig);
}

const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {
  cwd: TMP, stdio: "ignore",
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

  async function freshPage(width = 390, delayFeedMs = 0) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width, height: 844 });
    const errors = [];
  // Hermetic: never hit the real analytics endpoint in tests, and
    // never the live Worker either — since 2026-12-15 the page asks
    // it for today's codes whenever the static feed is not today's,
    // which in CI (network available) rescued the empty/error
    // scenarios below with real codes and broke the state checks.
    // An empty JSON answer is exactly the Worker's "nothing usable"
    // case, so each doctored state renders as designed.
    await page.setRequestInterception(true);
    let feedDelayed = false;
    page.on("request", (r) => {
      const u = r.url();
      if (delayFeedMs && u.includes("room-codes.json") && !feedDelayed) {
        feedDelayed = true;
        setTimeout(() => { if (!r.isInterceptResolutionHandled()) r.continue(); }, delayFeedMs);
        return;
      }
      if (u.includes("gc.zgo.at") || u.includes(".goatcounter.com") || u.endsWith("/sw.js")) r.respond({status:200,contentType:"application/javascript",body:""});
      else if (u.includes(".workers.dev/")) r.respond({status:200,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:"{}"});
      else r.continue();
    });
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    return { page, ctx, errors };
  }

  // --- stale ---
  {
    writeRoomCodes((d) => {
      d.status = "stale";
      d.last_success_at = "2026-12-07T01:08:33Z";
      d.generated_at = "2026-12-07T01:08:33Z";
    });
    const { page, ctx, errors } = await freshPage();
    await page.goto(base + "codes.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelectorAll("#codes .code-card").length === 6, { timeout: 10000 });
    const r = await page.evaluate(() => ({
      chip: document.querySelector("#statusbar .chip").textContent,
      banner: document.querySelector("#banner-slot .banner")?.textContent || "",
      codes: document.querySelectorAll(".code-value").length,
    }));
    check("stale: chip says Out of date", r.chip.includes("Out of date") || /قدیمی/.test(r.chip), r.chip);
    check("stale: banner shown", r.banner.length > 0, r.banner.slice(0, 60));
    check("stale: old codes still visible", r.codes === 6);
    check("stale: no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // --- conflict ---
  {
    writeRoomCodes((d) => {
      d.status = "conflict";
      const today = new Date().toISOString().slice(0, 10);
      d.generated_at = new Date().toISOString();
      d.last_success_at = d.generated_at;
      d.codes.forEach((c) => { c.valid_from = today; c.status = "conflict"; });
    });
    const { page, ctx } = await freshPage();
    await page.goto(base + "codes.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelectorAll("#codes .code-card").length === 6, { timeout: 10000 });
    await page.waitForFunction(
      () => /دریافت تازه نشد|Fresh fetch failed/.test(
        document.querySelector("#statusbar .chip")?.textContent || ""),
      { timeout: 10000 }).catch(() => {});
    const r = await page.evaluate(() => ({
      chip: document.querySelector("#statusbar .chip").textContent,
      bannerClass: document.querySelector("#banner-slot .banner")?.className || "",
      banner: document.querySelector("#banner-slot .banner")?.textContent || "",
    }));
    check("conflict: chip says fetch failed", /دریافت تازه نشد|Fresh fetch failed/.test(r.chip), r.chip);
    check("conflict: red banner", r.bannerClass.includes("banner-danger"), r.bannerClass);
    check("conflict: banner explains no guessing", r.banner.length > 0);
    await ctx.close();
  }

  // --- unverified ---
  {
    writeRoomCodes((d) => {
      d.status = "unverified";
      const today = new Date().toISOString().slice(0, 10);
      d.generated_at = new Date().toISOString();
      d.last_success_at = d.generated_at;
      d.codes.forEach((c) => { c.valid_from = today; c.status = "unverified"; });
    });
    const { page, ctx } = await freshPage();
    await page.goto(base + "codes.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelectorAll("#codes .code-card").length === 6, { timeout: 10000 });
    await page.waitForFunction(
      () => /تأیید کامل نشده|not fully verified/.test(
        document.querySelector("#statusbar .chip")?.textContent || ""),
      { timeout: 10000 }).catch(() => {});
    const r = await page.evaluate(() => ({
      chip: document.querySelector("#statusbar .chip").textContent,
      banner: document.querySelector("#banner-slot .banner")?.textContent || "",
    }));
    check("unverified: chip says not fully verified", /تأیید کامل نشده|not fully verified/.test(r.chip), r.chip);
    check("unverified: banner shown", r.banner.length > 0);
    await ctx.close();
  }

  // --- empty ---
  {
    writeRoomCodes((d) => { d.codes = []; });
    const { page, ctx } = await freshPage();
    await page.goto(base + "codes.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelector("#codes .state-box") !== null, { timeout: 10000 });
    const title = await page.evaluate(() => document.querySelector("#codes .state-box h2").textContent);
    check("empty: 'No codes yet' state shown", /No codes yet|هنوز کدی/.test(title), title);
    await ctx.close();
  }

  // --- error (feed missing, fresh profile so no cache can rescue it) ---
  {
    fs.unlinkSync(roomCodesPath);
    const { page, ctx } = await freshPage();
    await page.goto(base + "codes.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelector("#codes .state-box") !== null, { timeout: 10000 });
    const r = await page.evaluate(() => ({
      cls: document.querySelector("#codes .state-box").className,
      retry: !!document.querySelector("#codes .state-box .btn"),
    }));
    check("error: error box shown when feed is missing", r.cls.includes("state-error"), r.cls);
    check("error: retry button present", r.retry);
    await ctx.close();
    restoreAll();
  }

  // --- builds empty ---
  {
    const data = JSON.parse(weaponsOrig);
    data.top_builds = [];
    fs.writeFileSync(weaponsPath, JSON.stringify(data));
    const { page, ctx } = await freshPage();
    await page.goto(base + "builds.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelector("#builds .state-box") !== null, { timeout: 10000 });
    const title = await page.evaluate(() => document.querySelector("#builds .state-box h2").textContent);
    check("builds empty: 'No builds match' shown", /No builds match|بیلد/.test(title), title);
    await ctx.close();
    restoreAll();
  }

  // --- operators empty (th.gl additions) ---
  {
    const data = JSON.parse(operatorsOrig);
    data.operators = [];
    fs.writeFileSync(operatorsPath, JSON.stringify(data));
    const { page, ctx } = await freshPage();
    await page.goto(base + "operators.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelector("#operators .state-box") !== null, { timeout: 10000 });
    const title = await page.evaluate(() => document.querySelector("#operators .state-box h2").textContent);
    check("operators empty: empty state shown", title.length > 0, title);
    await ctx.close();
    restoreAll();
  }

  // --- operators abilities (Fixes2 item 1): real data, no doctoring ---
  {
    const { page, ctx } = await freshPage();
    await page.goto(base + "operators.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelectorAll("#operators .card").length === 18, { timeout: 10000 });
    const r = await page.evaluate(() => {
      const cards = [...document.querySelectorAll("#operators .card")];
      const find = (name) => cards.find((c) => c.textContent.includes(name));
      const dwolf = find("D-Wolf");
      const martelo = find("Martelo");
      return {
        dwolfAbilities: dwolf ? ["Motorized Exoskeleton", "Triple Blaster", "Tactical Smoke Grenade", "Tactical Slide"].every((n) => dwolf.textContent.includes(n)) : false,
        marteloAbilities: martelo ? ["Ariete", "Smoke Halo", "HE Grenade", "Guerreira"].every((n) => martelo.textContent.includes(n)) : false,
      };
    });
    check("operators abilities: D-Wolf card lists its 4 abilities", r.dwolfAbilities);
    check("operators abilities: Martelo card lists its 4 abilities", r.marteloAbilities);
    await ctx.close();
  }

  // --- xss: tampered feed with a javascript: URL must not become a link ---
  // (The schema validator already rejects it at generation time; this
  // proves the frontend is safe even if a feed file is ever tampered
  // with after validation.)
  {
    const newsPath = path.join(dataDir, "news-feed.json");
    const newsOrig = fs.readFileSync(newsPath, "utf-8");
    const data = JSON.parse(newsOrig);
    const tampered = data.items.find((i) => i.kind !== "security") || data.items[0];
    tampered.url = "javascript:alert(1)";
    fs.writeFileSync(newsPath, JSON.stringify(data));
    const { page, ctx } = await freshPage();
    await page.goto(base + "news.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelectorAll("#news .card").length > 0, { timeout: 10000 });
    const r = await page.evaluate(() => ({
      jsLinks: [...document.querySelectorAll("#news a")].filter((a) =>
        (a.getAttribute("href") || "").startsWith("javascript:")).length,
      // Scope to the FIRST card: "#news .card a" would match the second
      // card's link when the first card has none.
      firstCardLink: document.querySelector("#news .card").querySelector("a") === null,
    }));
    check("xss: javascript: URL never becomes a link href", r.jsLinks === 0, `${r.jsLinks} bad links`);
    check("xss: tampered item renders as plain text (no link)", r.firstCardLink);
    await ctx.close();
    fs.writeFileSync(newsPath, newsOrig);
  }

  // --- 360px small screen ---
  {
    const { page, ctx } = await freshPage(360);
    await page.goto(base + "codes.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelectorAll("#codes .code-card").length === 6, { timeout: 10000 });
    const r = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    check("360px: no horizontal overflow", r.scrollW === r.innerW, `scrollW=${r.scrollW}`);
    await ctx.close();
  }

  // --- slow 3G ---
  {
    const { page, ctx } = await freshPage();
    const cdp = await page.createCDPSession();
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 20 * 1024,
    });
    const start = Date.now();
    await page.goto(base + "codes.html", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => document.querySelectorAll("#codes .code-card").length === 6, { timeout: 30000 });
    const elapsed = Date.now() - start;
    check("slow 3G: 6 cards within 30 s", elapsed < 30000, `${(elapsed / 1000).toFixed(1)} s`);
    await ctx.close();
  }

  // --- loading skeleton: deterministic check ---
  // Delay the feed response by 2.5 s with request interception; the
  // skeleton cards must be visible during the wait (not a race).
  {
    const { page, ctx } = await freshPage(390, 2500);
    await page.goto(base + "codes.html", { waitUntil: "domcontentloaded" });
    const sawSkeleton = await page.waitForFunction(
      () => document.querySelectorAll("#codes .skeleton").length === 6,
      { timeout: 8000 }).then(() => true).catch(() => false);
    check("loading: 6 skeleton cards while the feed is delayed", sawSkeleton);
    await page.waitForFunction(
      () => document.querySelectorAll("#codes .code-card").length === 6, { timeout: 10000 });
    await ctx.close();
  }

  // --- keyboard + a11y names ---
  {
    const { page, ctx } = await freshPage();
    await page.goto(base + "codes.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(
      () => document.querySelectorAll("#codes .code-card").length === 6, { timeout: 10000 });
    // Tab through the page: hamburger, brand, theme, lang, then the
    // six copy buttons (the drawer links are hidden while the drawer
    // is closed, so Tab must skip them), then the footer link.
    const focused = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const f = await page.evaluate(() => {
        const a = document.activeElement;
        if (!a || a === document.body) return null;
        return (a.tagName + ":" + (a.id || "") + ":" + (a.textContent || a.getAttribute("aria-label") || "").trim().slice(0, 30));
      });
      if (f) focused.push(f);
    }
    const reachedMenu = focused.some((f) => f.includes("nav-toggle"));
    const reachedCopy = focused.some((f) => f.includes("Copy code") || f.includes("کپی"));
    const reachedDrawerLink = focused.some((f) => f.includes("ops-") || f.includes("Builds") || f.includes("بیلد"));
    check("keyboard: Tab reaches the hamburger button", reachedMenu, focused.slice(0, 6).join(" | "));
    check("keyboard: Tab reaches copy buttons", reachedCopy, focused.slice(0, 8).join(" | "));
    check("keyboard: Tab skips hidden drawer links while closed", !reachedDrawerLink, focused.slice(0, 8).join(" | "));
    // Focus ring: a keyboard-focused element must show an outline.
    const outline = await page.evaluate(() => {
      const a = document.activeElement;
      const cs = getComputedStyle(a);
      return cs.outlineWidth + " " + cs.outlineStyle;
    });
    check("keyboard: visible focus outline", !outline.startsWith("0px"), outline);
    // Enter on a copy button triggers the toast (focus it directly:
    // after 12 tabs the focus has wrapped past the footer link).
    await page.evaluate(() =>
      document.querySelector("#codes .code-card .btn-primary").focus());
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () => document.getElementById("toast").classList.contains("show"),
      { timeout: 5000 }).catch(() => {});
    const toastShown = await page.evaluate(() =>
      document.getElementById("toast").classList.contains("show"));
    check("keyboard: Enter on copy button shows toast", toastShown);
    // Drawer by keyboard: focus the hamburger, Enter opens it, Tab
    // reaches the first drawer link, Esc closes it and focus returns.
    await page.evaluate(() => document.getElementById("nav-toggle").focus());
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () => document.getElementById("drawer").classList.contains("open"),
      { timeout: 5000 });
    check("keyboard: Enter on hamburger opens the drawer", true);
    await page.keyboard.press("Tab");
    const drawerFocus = await page.evaluate(() => ({
      href: document.activeElement.getAttribute("href") || "",
      inDrawer: !!document.activeElement.closest("#drawer"),
    }));
    check("keyboard: Tab inside the open drawer reaches a drawer link", drawerFocus.inDrawer && drawerFocus.href.length > 0, JSON.stringify(drawerFocus));
    await page.keyboard.press("Escape");
    await page.waitForFunction(
      () => !document.getElementById("drawer").classList.contains("open"),
      { timeout: 5000 });
    const backFocus = await page.evaluate(() => document.activeElement.id);
    check("keyboard: Esc closes the drawer and focus returns to the button", backFocus === "nav-toggle", backFocus);
    // Accessible names: every button has text or an aria-label.
    const unnamed = await page.evaluate(() =>
      [...document.querySelectorAll("button")].filter((b) =>
        !(b.textContent || "").trim() && !(b.getAttribute("aria-label") || "").trim()
      ).length);
    check("a11y: every button has an accessible name", unnamed === 0, `${unnamed} unnamed`);
    const badImg = await page.evaluate(() =>
      [...document.querySelectorAll("img")].filter((i) => !i.hasAttribute("alt")).length);
    const badSvg = await page.evaluate(() =>
      [...document.querySelectorAll("svg")].filter((s) => !s.hasAttribute("aria-hidden")).length);
    check("a11y: no <img> without alt", badImg === 0, `${badImg}`);
    check("a11y: all decorative svg are aria-hidden", badSvg === 0, `${badSvg}`);
    await ctx.close();
  }
} finally {
  if (browser) await browser.close();
  server.kill();
  restoreAll();
  fs.rmSync(TMP, { recursive: true, force: true });
}

console.log(failures === 0 ? "\nALL STATE CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
