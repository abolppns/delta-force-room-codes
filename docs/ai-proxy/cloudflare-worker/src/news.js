/* Delta Watch — live official-news endpoint (GET /news).
 *
 * Same reason as /codes (2026-12-15): GitHub's `schedule` trigger
 * silently drops almost every event for this repo, so the static
 * Steam news feed can sit days stale even though the pipeline is
 * healthy. When the static feed is older than 12 hours the site asks
 * this Worker, which fetches the same public Steam News API the
 * Python pipeline uses (app 2507950, no key) and applies the same
 * rules: official Community Announcements only (feed_type == 1),
 * title + URL + date required, stable id = last numeric URL segment,
 * HTML-stripped ~600-char summary, kind guessed from the title.
 * Nothing is invented; on any failure an empty item list is returned
 * and the site keeps the static feed with its honest stale badge.
 * Edge-cached 30 minutes, so Steam sees at most ~2 fetches/hour.
 *
 * Telegram news deliberately has NO live endpoint: those stories go
 * through a draft-approval queue (FA/EN summaries, dedupe, posters)
 * and must never auto-publish. Its workflow instead also runs on
 * every push to main (freshness-guarded), like the other feeds.
 */

export const STEAM_NEWS_URL =
  "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/" +
  "?appid=2507950&count=50&maxlength=1000";
export const NEWS_CACHE_SECONDS = 1800;
const KEEP_ITEMS = 20;
const UA = "DeltaWatch/1.0 (+https://github.com/abolppns/delta-force-room-codes)";

const EVENT_WORDS = ["event", "draw", "collab", "tournament", "lottery",
  "celebrat", "challenge", "rally", "happy hour", "giveaway", "award",
  "season"];
const UPDATE_WORDS = ["update", "patch", "version", "balance",
  "bug fix", "hotfix", "maintenance", "dev blog"];

export function cleanText(text) {
  return String(text || "")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/,([A-Za-z])/g, ", $1")
    .replace(/\s+/g, " ").trim();
}

export function summarize(text, limit = 600) {
  const clean = cleanText(text);
  if (clean.length <= limit) return clean;
  return clean.slice(0, limit).replace(/\s+\S*$/, "").trimEnd() + "…";
}

export function classify(title) {
  const low = String(title || "").toLowerCase();
  if (EVENT_WORDS.some((w) => low.includes(w))) return "event";
  if (UPDATE_WORDS.some((w) => low.includes(w))) return "update";
  return "news";
}

export function stableId(url) {
  const ids = String(url || "").match(/\/(\d{3,})(?=[/?#]|$)/g);
  return ids ? ids[ids.length - 1].slice(1) : null;
}

/* Parse the Steam API payload exactly like scripts/adapters/steam_news.py. */
export function parseSteamNews(data) {
  const rawItems = (data && data.appnews && data.appnews.newsitems) || [];
  const items = [];
  for (const raw of rawItems) {
    if (!raw || raw.feed_type !== 1) continue;
    const title = cleanText(raw.title);
    const url = String(raw.url || "").trim();
    const stamp = Number(raw.date);
    if (!title || !url || !stamp) continue;
    const summary = summarize(raw.contents || "");
    if (!summary) continue;
    const id = stableId(url);
    if (!id) continue;
    items.push({
      id, title,
      date: new Date(stamp * 1000).toISOString().replace(/\.\d{3}Z$/, "Z"),
      url, summary, kind: classify(title),
      feed: raw.feedlabel || "Community Announcements",
    });
  }
  items.sort((a, b) => (a.date < b.date ? 1 : -1));
  return items.slice(0, KEEP_ITEMS);
}

export async function liveNews(fetchFn = fetch) {
  const now = new Date().toISOString();
  try {
    const res = await fetchFn(STEAM_NEWS_URL, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (!res.ok) throw new Error("steam HTTP " + res.status);
    const items = parseSteamNews(await res.json());
    if (!items.length) throw new Error("no official items");
    return {
      schema_version: 1, status: "verified",
      generated_at: now, last_success_at: now,
      counts: {
        items: items.length,
        events: items.filter((i) => i.kind === "event").length,
        updates: items.filter((i) => i.kind === "update").length,
      },
      sources: [{ id: "steam-news", status: "ok", fetched_at: now,
                  url: STEAM_NEWS_URL }],
      items, live: true,
    };
  } catch {
    return { schema_version: 1, status: "stale", generated_at: now,
             last_success_at: null, counts: { items: 0 },
             sources: [], items: [], live: true };
  }
}
