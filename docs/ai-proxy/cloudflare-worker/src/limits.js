/* Delta Watch assistant proxy — shared abuse limits (v48, audit sec#1).
 *
 * The CORS/Origin lock only stops other WEBSITES; a script can send
 * any Origin. The in-memory brakes in index.js are per isolate, so
 * they were not a real ceiling. This module adds the limits that ARE
 * shared, all declared in wrangler.toml (no dashboard setup, no new
 * secret):
 *
 *   1. Workers Rate Limiting bindings (env.ASK_RATE_LIMITER and
 *      env.READ_RATE_LIMITER): per-IP requests per 60 s, counted by
 *      Cloudflare across isolates in a location.
 *   2. A Durable Object (env.USAGE_COUNTER, class UsageCounter): ONE
 *      global instance holds today's /ask count and per-IP day counts,
 *      so RATE_GLOBAL_PER_DAY / RATE_PER_DAY_PER_IP are real global
 *      caps instead of per-isolate guesses.
 *   3. Optional Cloudflare Turnstile check, OFF by default: set
 *      TURNSTILE_ENABLED = "true" in wrangler.toml AND the secret
 *      TURNSTILE_SECRET_KEY (wrangler secret put) AND send the widget
 *      token as "turnstile" in the /ask body. With the flag off nothing
 *      changes and no secret is needed to deploy.
 *
 * Every binding is optional: when one is missing (local tests, an
 * older deploy) the call reports null and index.js keeps its
 * in-memory brake. A Durable Object error fails OPEN to that brake, so
 * an outage of the counter degrades to the old behaviour instead of
 * taking the assistant down.
 */

export function clientIp(request) {
  return request.headers.get("cf-connecting-ip") ||
    (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    "unknown";
}

/* true = limited, false = allowed, null = no binding / binding error. */
export async function edgeRateLimited(binding, key) {
  if (!binding || typeof binding.limit !== "function") return null;
  try {
    const { success } = await binding.limit({ key });
    return !success;
  } catch {
    return null;
  }
}

/* Global daily counter. Returns { limited, global, ip } or null. */
export async function dailyLimited(env, ip, perDay, globalPerDay, now = Date.now()) {
  const ns = env && env.USAGE_COUNTER;
  if (!ns || typeof ns.idFromName !== "function") return null;
  try {
    const stub = ns.get(ns.idFromName("global"));
    const day = new Date(now).toISOString().slice(0, 10);
    const res = await stub.fetch("https://usage-counter/hit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ day, ip, perDay, globalPerDay }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return { limited: !!data.limited, global: data.global, ip: data.ip };
  } catch {
    return null;
  }
}

/* Turnstile (optional). Returns true when the request may proceed. */
export async function turnstileOk(env, token, ip, fetchFn = fetch) {
  if (String(env && env.TURNSTILE_ENABLED).toLowerCase() !== "true") return true;
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) return false; // flag on but not configured: refuse, loudly
  if (typeof token !== "string" || !token || token.length > 4096) return false;
  try {
    const form = new FormData();
    form.append("secret", secret);
    form.append("response", token);
    if (ip && ip !== "unknown") form.append("remoteip", ip);
    const res = await fetchFn(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body: form });
    if (!res.ok) return false;
    const data = await res.json();
    return data && data.success === true;
  } catch {
    return false;
  }
}

/* Durable Object: one global instance ("global"). Single-threaded per
 * instance, so the read-modify-write below cannot race. Storage holds
 * only today's counters; a new UTC day wipes the previous one. */
export class UsageCounter {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    if (request.method !== "POST") return new Response("not found", { status: 404 });
    let body;
    try {
      body = await request.json();
    } catch {
      return new Response("bad request", { status: 400 });
    }
    const day = typeof body.day === "string" ? body.day.slice(0, 10) : "";
    const ip = typeof body.ip === "string" ? body.ip.slice(0, 64) : "unknown";
    const perDay = Number(body.perDay) > 0 ? Number(body.perDay) : 120;
    const globalPerDay = Number(body.globalPerDay) > 0 ? Number(body.globalPerDay) : 300;
    const storage = this.state.storage;
    const stored = await storage.get("day");
    if (stored !== day) {
      await storage.deleteAll();
      await storage.put("day", day);
    }
    const g = (await storage.get("g")) || 0;
    const ipKey = "ip:" + ip;
    const n = (await storage.get(ipKey)) || 0;
    if (g >= globalPerDay || n >= perDay) {
      return Response.json({ limited: true, global: g, ip: n });
    }
    await storage.put({ g: g + 1, [ipKey]: n + 1 });
    return Response.json({ limited: false, global: g + 1, ip: n + 1 });
  }
}
