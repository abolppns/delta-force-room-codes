import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseDeltaforceTools, parseAimSector, parseDfLoadout,
  vote, liveCodes, MAPS,
} from "../src/codes.js";
import worker from "../src/index.js";

const TODAY = "2026-12-15";
const CODES = {
  "Zero Dam": "5002", "Layali Grove": "5600", "Brakkesh": "0246",
  "Space City": "5852", "Tide Prison": "0226", "AZ3": "5057",
};

const DFT_HTML = Object.entries({
  Dam: "5002", Layali: "5600", Brakkesh: "0246",
  "Space City": "5852", "Tide Prison": "0226", AZ3: "5057",
}).map(([name, code]) => `
  <div data-track-module="daily_codes"
       data-track-prop="{&quot;card_name&quot;:&quot;${name}&quot;}">
    <div>${name}</div>
    <div class="font-din text-3xl">${code}</div>
    <div><div>2026/12/15</div><div>08:00</div></div>
  </div>`).join("");

const AIM_HTML = `<time datetime="2026-12-15T00:10:00.000Z">x</time>` +
  MAPS.map((map, i) => `
  <section id="door-${i}"><h2>${map} — door code</h2>
  <p class="x font-mono y">${CODES[map]}</p></section>`).join("");

const DF_HTML = `<div data-daily-passwords>
  <p class="dp-strip__date">Updated 12/15/26, 7:00 AM</p>` +
  Object.entries({
    zero_dam: "5002", longbow_valley: "5600", bakshe: "0246",
    spaceport: "5852", tide_prison: "0226", az3: "5057",
  }).map(([slug, code]) =>
    `<a href="#dp-panel-${slug}"><b class="dp-item__code">${code}</b></a>`)
    .join("") + "</div>";

test("parsers extract the complete set and source date", () => {
  assert.deepEqual(parseDeltaforceTools(DFT_HTML),
    { codes: CODES, source_date: TODAY });
  assert.deepEqual(parseAimSector(AIM_HTML),
    { codes: CODES, source_date: TODAY });
  assert.deepEqual(parseDfLoadout(DF_HTML, TODAY),
    { codes: CODES, source_date: TODAY });
});

test("dfloadout ambiguous date only counts when it resolves to today", () => {
  assert.equal(parseDfLoadout(DF_HTML, "2026-12-16").source_date, null);
});

test("vote: 2-of-3 majority verified, single source/no majority return no codes", () => {
  const fresh = (id, codes = CODES) =>
    ({ id, ok: true, codes, source_date: TODAY });
  assert.equal(vote([fresh("a"), fresh("b")], TODAY).status, "verified");
  const single = vote([fresh("a")], TODAY);
  assert.equal(single.status, "single-source");
  assert.equal(single.codes, null);
  const other = { ...CODES, AZ3: "9999" };
  const majority = vote([fresh("a"), fresh("b"), fresh("c", other)], TODAY);
  assert.equal(majority.status, "verified");
  assert.deepEqual(majority.codes, CODES);
  assert.deepEqual(majority.fresh, ["a", "b"]);
  assert.deepEqual(majority.outvoted, ["c"]);
  const three = vote([fresh("a"), fresh("b", other),
    fresh("c", { ...CODES, AZ3: "1111" })], TODAY);
  assert.equal(three.status, "conflict");
  const conflict = vote([fresh("a"), fresh("b", other)], TODAY);
  assert.equal(conflict.status, "conflict");
  assert.equal(conflict.codes, null);
  const stale = vote(
    [{ id: "a", ok: true, codes: CODES, source_date: "2026-12-14" }],
    TODAY);
  assert.equal(stale.status, "stale");
  assert.equal(stale.codes, null);
});

test("liveCodes builds the feed shape from fetched sources", async () => {
  const pages = [DFT_HTML, AIM_HTML, DF_HTML];
  let i = 0;
  const fetchFn = async () =>
    new Response(pages[i++], { status: 200 });
  const feed = await liveCodes(fetchFn, new Date("2026-12-15T01:00:00Z"));
  assert.equal(feed.status, "verified");
  assert.equal(feed.codes.length, 6);
  assert.equal(feed.codes[0].valid_from, TODAY);
  assert.deepEqual(feed.codes.map((c) => c.code),
    MAPS.map((m) => CODES[m]));
});

test("GET /codes is origin-locked", async () => {
  const res = await worker.fetch(new Request("https://proxy.example/codes", {
    headers: { Origin: "https://evil.example" },
  }), {});
  assert.equal(res.status, 403);
});
