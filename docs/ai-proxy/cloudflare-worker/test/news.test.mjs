import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSteamNews, liveNews, stableId, classify }
  from "../src/news.js";

const PAYLOAD = { appnews: { newsitems: [
  { feed_type: 1, title: "Season Update &amp; Event",
    url: "https://store.steampowered.com/news/app/2507950/view/123456789",
    date: 1765756800, contents: "<p>Hello <b>operators</b></p>",
    feedlabel: "Community Announcements" },
  { feed_type: 0, title: "Fansite rumour",
    url: "https://example.com/news/987654321",
    date: 1765756800, contents: "third party" },
  { feed_type: 1, title: "No id item", url: "https://example.com/news",
    date: 1765756800, contents: "dropped" },
] } };

test("only official announcements, stable id, clean summary", () => {
  const items = parseSteamNews(PAYLOAD);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, "123456789");
  assert.equal(items[0].summary, "Hello operators");
  assert.equal(items[0].kind, "event");
});

test("stableId takes last numeric segment, classify labels", () => {
  assert.equal(stableId("https://x/news"), null);
  assert.equal(stableId("https://x/games/2507950/detail/424242"), "424242");
  assert.equal(classify("Hotfix notes"), "update");
  assert.equal(classify("Hello operators"), "news");
});

test("liveNews returns feed shape; failure returns empty, never throws", async () => {
  const ok = await liveNews(async () => ({
    ok: true, json: async () => PAYLOAD }));
  assert.equal(ok.status, "verified");
  assert.equal(ok.items.length, 1);
  const bad = await liveNews(async () => { throw new Error("down"); });
  assert.equal(bad.items.length, 0);
  assert.equal(bad.status, "stale");
});
