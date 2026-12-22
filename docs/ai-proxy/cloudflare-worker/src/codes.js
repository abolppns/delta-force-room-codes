/* Delta Watch — live door-codes endpoint (GET /codes).
 *
 * Why this exists (2026-12-15 incident): GitHub's `schedule` trigger
 * silently drops almost every event for this repo — 6 scheduled
 * room-code runs in 5 days against a 30-minute cron — so the static
 * feed went stale at rotation even though the pipeline, the sources
 * and the Pages deploy were all healthy. The site now asks this
 * Worker when the static feed is not today's: the Worker fetches the
 * same three public voter pages the Python pipeline uses, parses
 * them with the same structure anchors, and applies the same vote
 * (complete six-map set + source's own date == today UTC; a strict
 * majority of 2+ fresh voters with the same six-map set = verified,
 * the odd one out is reported as outvoted; a single fresh voter or
 * no majority returns NO codes — status "single-source" / "conflict"). Nothing is invented and no secret is
 * involved: the sources are public pages, fetched with an honest
 * User-Agent, at most once per cache window (10 min) no matter how
 * many visitors ask.
 */

export const MAPS = [
  "Zero Dam", "Layali Grove", "Brakkesh",
  "Space City", "Tide Prison", "AZ3",
];

const ALIASES = {
  "zero dam": "Zero Dam", "dam": "Zero Dam",
  "đập nước zero": "Zero Dam",
  "layali grove": "Layali Grove", "layali": "Layali Grove",
  "thung lũng layali": "Layali Grove", "longbow valley": "Layali Grove",
  "brakkesh": "Brakkesh", "phố cổ brakkesh": "Brakkesh",
  "bakshe": "Brakkesh",
  "space city": "Space City", "trạm không gian": "Space City",
  "spaceport": "Space City",
  "tide prison": "Tide Prison", "ngục giam thủy triều": "Tide Prison",
  "tide_prison": "Tide Prison",
  "az3": "AZ3",
};

const DFLOADOUT_PANELS = {
  zero_dam: "Zero Dam", longbow_valley: "Layali Grove",
  bakshe: "Brakkesh", spaceport: "Space City",
  tide_prison: "Tide Prison", az3: "AZ3",
};

export const CODE_SOURCES = [
  { id: "deltaforcetools", url: "https://deltaforcetools.gg/",
    parse: parseDeltaforceTools },
  { id: "aimsector",
    url: "https://www.aimsector.com/games/deltaforce/daily-door-codes",
    parse: parseAimSector },
  { id: "dfloadout", url: "https://dfloadout.gg/en/mat-khau-hang-ngay",
    parse: parseDfLoadout },
];

const CODE_RE = /^[0-9]{4}$/;
const UA = "DeltaWatch/1.0 (+https://github.com/abolppns/delta-force-room-codes)";
export const CODES_CACHE_SECONDS = 600;
/* An empty answer ("not yet rotated", conflict, single source) is
 * cached briefly too, so a crowd in that window does not turn every
 * visit into three upstream scrapes. */
export const CODES_NEGATIVE_CACHE_SECONDS = 120;

function canonical(name) {
  return ALIASES[String(name || "").trim().toLowerCase()] || null;
}

function decodeEntities(s) {
  return String(s)
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/* deltaforcetools.gg — one card per map:
 * <div data-track-module="daily_codes"
 *      data-track-prop="{&quot;card_name&quot;:&quot;Dam&quot;}">
 *   ... <div class="... font-din ...">0713</div>
 *   ... <div>2026/12/10</div> ... </div> */
export function parseDeltaforceTools(html) {
  const codes = {};
  const dates = new Set();
  const parts = html.split(/data-track-module="daily_codes"/).slice(1);
  for (const part of parts) {
    const card = part.slice(0, 4000);
    const nameM = card.match(/card_name&quot;:&quot;([^&]+)&quot;/)
      || card.match(/"card_name"\s*:\s*"([^"]+)"/);
    const map = nameM && canonical(decodeEntities(nameM[1]));
    if (!map || codes[map]) continue;
    const codeM = card.match(
      /class="[^"]*(?:font-din|text-3xl)[^"]*"[^>]*>\s*([0-9]{4})\s*</)
      || card.match(/>\s*([0-9]{4})\s*</);
    if (codeM) codes[map] = codeM[1];
    const dateM = card.match(/>\s*(\d{4})\/(\d{2})\/(\d{2})\s*</);
    if (dateM) dates.add(`${dateM[1]}-${dateM[2]}-${dateM[3]}`);
  }
  return { codes,
           source_date: dates.size === 1 ? [...dates][0] : null };
}

/* aimsector.com — <section id="door-N"><h2>Zero Dam — door code</h2>
 * <p class="... font-mono ...">0713</p></section>, page stamp in
 * <time datetime="2026-12-10T02:29:01.439Z">. */
export function parseAimSector(html) {
  const codes = {};
  const sections = html.split(/<section[^>]*id="door-/).slice(1);
  for (const part of sections) {
    const chunk = part.slice(0, 6000);
    const h2 = chunk.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
    const name = h2 && decodeEntities(h2[1].replace(/<[^>]+>/g, ""))
      .split("—")[0].trim();
    const map = name && canonical(name);
    if (!map || codes[map]) continue;
    const codeM = chunk.match(
      /<p[^>]*class="[^"]*font-mono[^"]*"[^>]*>\s*([0-9]{4})\s*</);
    if (codeM) codes[map] = codeM[1];
  }
  const timeM = html.match(/<time[^>]*datetime="(\d{4}-\d{2}-\d{2})/i);
  return { codes, source_date: timeM ? timeM[1] : null };
}

/* dfloadout.gg — href="#dp-panel-<slug>" + <b class="dp-item__code">,
 * "Updated 12/10/26" stamp whose day/month order is ambiguous, so it
 * only counts when exactly one reading equals today (same rule as
 * the Python adapter). */
export function parseDfLoadout(html, today) {
  const codes = {};
  const re = /href="#dp-panel-([a-z0-9_]+)"[\s\S]{0,600}?<b[^>]*class="[^"]*dp-item__code[^"]*"[^>]*>\s*([0-9]{4})\s*</g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const map = DFLOADOUT_PANELS[m[1]];
    if (map && !codes[map]) codes[map] = m[2];
  }
  let sourceDate = null;
  const dateM = html.match(/Updated\s+(\d{1,2})\/(\d{1,2})\/(\d{2})\b/);
  if (dateM && today) {
    const [a, b, y] = [dateM[1], dateM[2], dateM[3]];
    const candidates = new Set([
      `20${y}-${a.padStart(2, "0")}-${b.padStart(2, "0")}`,
      `20${y}-${b.padStart(2, "0")}-${a.padStart(2, "0")}`,
    ]);
    if (candidates.has(today) && candidates.size >= 1 &&
        [...candidates].filter((c) => c === today).length === 1) {
      sourceDate = today;
    }
  }
  return { codes, source_date: sourceDate };
}

export function isComplete(codes) {
  return !!codes && MAPS.every(
    (m) => typeof codes[m] === "string" && CODE_RE.test(codes[m]));
}

/* Same vote as scripts/core/vote.py (v48, 2-of-3 majority). Returns
 * { status, codes|null, fresh:[ids], outvoted:[ids] }. */
function sameSet(a, b) {
  return MAPS.every((m) => a[m] === b[m]);
}

export function vote(results, today) {
  const fresh = results.filter(
    (r) => r.ok && isComplete(r.codes) && r.source_date === today);
  if (!fresh.length) return { status: "stale", codes: null, fresh: [], outvoted: [] };
  if (fresh.length === 1) {
    // One voice never publishes.
    return { status: "single-source", codes: null,
             fresh: fresh.map((r) => r.id), outvoted: [] };
  }
  const groups = [];
  for (const r of fresh) {
    const g = groups.find((x) => sameSet(x.codes, r.codes));
    if (g) g.members.push(r); else groups.push({ codes: r.codes, members: [r] });
  }
  groups.sort((a, b) => b.members.length - a.members.length);
  const top = groups[0];
  const runnerUp = groups[1] ? groups[1].members.length : 0;
  if (top.members.length >= 2 && top.members.length > runnerUp) {
    return {
      status: "verified",
      codes: top.codes,
      fresh: top.members.map((r) => r.id),
      outvoted: fresh.filter((r) => !top.members.includes(r)).map((r) => r.id),
    };
  }
  return { status: "conflict", codes: null,
           fresh: fresh.map((r) => r.id), outvoted: [] };
}

async function fetchSource(source, today, fetchFn) {
  const fetchedAt = new Date().toISOString();
  try {
    const res = await fetchFn(source.url, {
      headers: { "User-Agent": UA, Accept: "text/html" },
      signal: AbortSignal.timeout(8000),
      // cacheEverything: HTML is only edge-cached with it on, so the
      // public sources see one fetch per window (audit sec#7).
      cf: { cacheTtl: CODES_CACHE_SECONDS, cacheEverything: true },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    const { codes, source_date } = source.parse(html, today);
    return { id: source.id, url: source.url, ok: true, codes,
             source_date, fetched_at: fetchedAt };
  } catch (err) {
    return { id: source.id, url: source.url, ok: false, codes: null,
             source_date: null, fetched_at: fetchedAt,
             error: String(err && err.message || err).slice(0, 120) };
  }
}

/* Builds the same feed shape as data/room-codes.json. On conflict /
 * no fresh source, codes is [] and status says why — the site keeps
 * showing its static feed with the stale badge instead. */
export async function liveCodes(fetchFn = fetch, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const results = await Promise.all(
    CODE_SOURCES.map((s) => fetchSource(s, today, fetchFn)));
  const outcome = vote(results, today);
  const generated = now.toISOString();
  const sources = results.map((r) => ({
    id: r.id, url: r.url, fetched_at: r.fetched_at,
    source_date: r.source_date,
    status: !r.ok ? "failed"
      : !isComplete(r.codes) ? "incomplete"
      : r.source_date !== today ? "stale" : "ok",
  }));
  if (!outcome.codes) {
    return { schema_version: 1, status: outcome.status, codes: [],
             generated_at: generated, last_success_at: null,
             sources, live: true };
  }
  return {
    schema_version: 1,
    status: outcome.status,
    generated_at: generated,
    last_success_at: generated,
    rotation_note: "Codes rotate daily; the exact reset time is not " +
      "officially published (observed around midnight UTC).",
    live: true,
    sources,
    codes: MAPS.map((map) => ({
      map, code: outcome.codes[map], valid_from: today,
      valid_until: null, fetched_at: generated,
      status: "verified",
      sources: outcome.fresh,
    })),
  };
}
