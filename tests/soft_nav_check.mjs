#!/usr/bin/env node
/* Soft-navigation check: music element identity + continuity across
   home -> news -> operators -> codes, back button, direct load. */
import { spawn } from "node:child_process";
import http from "node:http";
import puppeteer from "puppeteer-core";

const ROOT = process.cwd();
const PORT = 8137;
const CHROME = process.env.CHROME_PATH ||
  "/home/hatch/.agent-browser/browsers/chrome-158.0.8127.107/chrome";
let failures = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
  if (!ok) failures++;
};
const server = spawn("python3", ["-m", "http.server", String(PORT),
  "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
const wait = () => new Promise((res) => {
  const tick = () => http.get(`http://127.0.0.1:${PORT}/web/index.html`,
    (r) => { r.resume(); res(); }).on("error", () => setTimeout(tick, 200));
  tick();
});
const base = `http://127.0.0.1:${PORT}/web/`;
let browser;
try {
  await wait();
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ["--no-sandbox", "--disable-gpu",
           "--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const errors = [];
  // Hermetic: never hit the real analytics endpoint in tests.
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = r.url();
    if (u.includes("gc.zgo.at") || u.includes(".goatcounter.com")) r.respond({status:200,contentType:"application/javascript",body:""});
    else r.continue();
  });
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base + "index.html", { waitUntil: "networkidle2" });
  // Turn music on and tag the audio element.
  const already = await page.evaluate(() => {
    const a = document.querySelector("#music-bar audio");
    return !!(a && !a.paused);
  });
  if (!already) { await page.click("#nav-toggle"); await new Promise((r) => setTimeout(r, 300)); await page.click("#music-toggle"); }
  await page.waitForFunction(() => {
    const a = document.querySelector("#music-bar audio");
    return a && !a.paused;
  }, { timeout: 10000 });
  await page.evaluate(() => {
    const a = document.querySelector("#music-bar audio");
    a.dataset.tag = "same-element";
    window.__pauses = 0;
    a.addEventListener("pause", () => { window.__pauses++; });
  });
  const t0 = await page.evaluate(() =>
    document.querySelector("#music-bar audio").currentTime);
  const nav = async (href, marker) => {
    await page.evaluate((h) => {
      const a = [...document.querySelectorAll(`a[href="${h}"]`)][0];
      a.click();
    }, href);
    await page.waitForFunction((h) => location.pathname.endsWith(h),
      { timeout: 10000 }, href);
    await page.waitForSelector(marker, { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 700));
  };
  await nav("news.html", "main");
  check("news soft-loaded", await page.evaluate(() =>
    !!document.querySelector("main") && document.title.length > 0),
    await page.title());
  await page.screenshot({ path: "/tmp/soft-news.png" });
  await nav("operators.html", "main");
  await new Promise((r) => setTimeout(r, 1200));
  check("operators rendered after soft nav", await page.evaluate(() =>
    document.querySelectorAll("main .card, main article, main li").length > 3));
  await nav("codes.html", "main");
  await new Promise((r) => setTimeout(r, 1200));
  const state = await page.evaluate(() => {
    const a = document.querySelector("#music-bar audio");
    return { tag: a && a.dataset.tag, paused: a && a.paused,
             time: a && a.currentTime, pauses: window.__pauses,
             title: document.title,
             current: document.querySelector(
               '.bottom-nav-link[aria-current="page"]')?.getAttribute("href") };
  });
  check("same audio element survived", state.tag === "same-element");
  check("music never paused", state.paused === false && state.pauses === 0,
        `pauses=${state.pauses}`);
  check("music time advanced", state.time > t0, `${t0} -> ${state.time}`);
  // Bottom nav (mockup-13): codes.html lives under the Map tab.
  check("bottom nav aria-current=map tab on codes", state.current === "operations.html");
  await page.screenshot({ path: "/tmp/soft-codes.png" });
  // Back button returns to operators, music still playing.
  await page.goBack();
  await page.waitForFunction(() => location.pathname.endsWith("operators.html"),
    { timeout: 10000 });
  await new Promise((r) => setTimeout(r, 800));
  const back = await page.evaluate(() => {
    const a = document.querySelector("#music-bar audio");
    return { tag: a && a.dataset.tag, paused: a && a.paused };
  });
  check("back button soft + music alive",
        back.tag === "same-element" && back.paused === false);
  // Bottom-nav link specifically (not just any anchor): Loadout tab.
  await page.evaluate(() =>
    document.querySelector('.bottom-nav-link[href="builds.html"]').click());
  await page.waitForFunction(() => location.pathname.endsWith("builds.html"),
    { timeout: 10000 });
  await new Promise((r) => setTimeout(r, 800));
  const bn = await page.evaluate(() => {
    const a = document.querySelector("#music-bar audio");
    return { tag: a && a.dataset.tag, paused: a && a.paused,
             current: document.querySelector(
               '.bottom-nav-link[aria-current="page"]')?.getAttribute("href") };
  });
  check("bottom-nav click soft-navs, music alive, aria-current moves",
        bn.tag === "same-element" && bn.paused === false &&
        bn.current === "builds.html", JSON.stringify(bn));
  // Drawer link specifically: open drawer, tap News.
  await page.click("#nav-toggle");
  await page.waitForFunction(() =>
    document.getElementById("drawer").classList.contains("open"),
    { timeout: 5000 });
  await page.click('#drawer a[href="news.html"]');
  await page.waitForFunction(() => location.pathname.endsWith("news.html"),
    { timeout: 10000 });
  await new Promise((r) => setTimeout(r, 800));
  const dr = await page.evaluate(() => {
    const a = document.querySelector("#music-bar audio");
    return { tag: a && a.dataset.tag, paused: a && a.paused,
             drawerOpen: document.getElementById("drawer").classList.contains("open") };
  });
  check("drawer click soft-navs, music alive, drawer closes",
        dr.tag === "same-element" && dr.paused === false && !dr.drawerOpen,
        JSON.stringify(dr));
  // Search form soft-nav with query.
  await page.goto(base + "index.html", { waitUntil: "networkidle2" });
  await page.type(".home-search input", "ak-12");
  await page.click(".home-search button[type=submit]");
  await page.waitForFunction(() => location.pathname.endsWith("search.html"),
    { timeout: 10000 });
  await new Promise((r) => setTimeout(r, 1200));
  check("search form soft-nav keeps query", page.url().includes("q=ak-12"),
        page.url());
  // Direct load still works.
  await page.goto(base + "news.html", { waitUntil: "networkidle2" });
  check("direct load news", await page.evaluate(() =>
    !!document.querySelector("main")));
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth <= 391);
  check("no horizontal overflow 390px", overflow);
  check("no console/page errors", errors.length === 0, errors.join(" | "));
} finally {
  if (browser) await browser.close();
  server.kill();
}
console.log(failures ? `${failures} FAILURES` : "ALL PASS");
process.exit(failures ? 1 : 0);
