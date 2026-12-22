import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { UsageCounter } from "../src/index.js";
import { edgeRateLimited, dailyLimited, turnstileOk } from "../src/limits.js";

const ORIGIN = "https://abolppns.github.io";
const GOOD = {
  query: "باس براکش کیه؟",
  lang: "fa",
  context: [{ label: "براکش", href: "ops-brakkesh.html", text: "باس براکش: عقاب آبی." }],
};
let ip = 0;
function ask(env, body = GOOD) {
  ip += 1;
  return worker.fetch(new Request("https://proxy.example/ask", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json",
               "cf-connecting-ip": `10.9.0.${ip}` },
    body: JSON.stringify(body),
  }), { AI: { run: async () => ({ response: "عقاب آبی." }) }, ...env });
}

/* In-memory stand-in for Durable Object storage (KV API subset). */
function fakeState() {
  const m = new Map();
  return { storage: {
    get: async (k) => m.get(k),
    put: async (k, v) => {
      if (typeof k === "object") for (const [a, b] of Object.entries(k)) m.set(a, b);
      else m.set(k, v);
    },
    deleteAll: async () => m.clear(),
  } };
}
function fakeNamespace(state = fakeState()) {
  const obj = new UsageCounter(state);
  return { idFromName: (n) => n, get: () => ({
    fetch: (url, init) => obj.fetch(new Request(url, init)) }) };
}

test("UsageCounter enforces the global and per-IP daily caps", async () => {
  const env = { USAGE_COUNTER: fakeNamespace() };
  const now = Date.parse("2026-12-22T10:00:00Z");
  for (let i = 0; i < 3; i++) {
    assert.equal((await dailyLimited(env, "1.1.1.1", 3, 5, now)).limited, false);
  }
  assert.equal((await dailyLimited(env, "1.1.1.1", 3, 5, now)).limited, true); // per IP
  assert.equal((await dailyLimited(env, "2.2.2.2", 3, 5, now)).limited, false);
  assert.equal((await dailyLimited(env, "3.3.3.3", 3, 5, now)).limited, false);
  assert.equal((await dailyLimited(env, "4.4.4.4", 3, 5, now)).limited, true); // global 5
  // A new UTC day starts from zero.
  const tomorrow = now + 86_400_000;
  assert.equal((await dailyLimited(env, "4.4.4.4", 3, 5, tomorrow)).limited, false);
});

test("missing bindings report null (in-memory brake stays in charge)", async () => {
  assert.equal(await edgeRateLimited(undefined, "x"), null);
  assert.equal(await dailyLimited({}, "x", 1, 1), null);
});

test("/ask: Rate Limiting binding and daily Durable Object return 429", async () => {
  const blocked = { limit: async () => ({ success: false }) };
  assert.equal((await ask({ ASK_RATE_LIMITER: blocked })).status, 429);
  const open = { limit: async () => ({ success: true }) };
  assert.equal((await ask({ ASK_RATE_LIMITER: open })).status, 200);
  // Global day already used up in the shared counter (another
  // isolate's traffic): this isolate's in-memory brake knows nothing
  // about it, the Durable Object does.
  const state = fakeState();
  await state.storage.put("day", new Date().toISOString().slice(0, 10));
  await state.storage.put("g", 300);
  const res = await ask({ USAGE_COUNTER: fakeNamespace(state) });
  assert.equal(res.status, 429);
  assert.equal((await res.json()).fallback, true);
});

test("/ask: a Durable Object error fails open to the old brake", async () => {
  const broken = { idFromName: () => "x", get: () => ({ fetch: async () => { throw new Error("down"); } }) };
  assert.equal((await ask({ USAGE_COUNTER: broken })).status, 200);
});

test("Turnstile is off by default; on without a secret refuses", async () => {
  assert.equal(await turnstileOk({}, ""), true);
  assert.equal(await turnstileOk({ TURNSTILE_ENABLED: "true" }, "tok"), false);
  const okFetch = async () => Response.json({ success: true });
  assert.equal(await turnstileOk(
    { TURNSTILE_ENABLED: "true", TURNSTILE_SECRET_KEY: "s" }, "tok", "1.2.3.4", okFetch), true);
  assert.equal(await turnstileOk(
    { TURNSTILE_ENABLED: "true", TURNSTILE_SECRET_KEY: "s" }, "", "1.2.3.4", okFetch), false);
  assert.equal((await ask({ TURNSTILE_ENABLED: "true" })).status, 403);
});

test("read endpoints honour the READ_RATE_LIMITER binding", async () => {
  const blocked = { limit: async () => ({ success: false }) };
  const res = await worker.fetch(new Request("https://proxy.example/usage", {
    headers: { Origin: ORIGIN, "cf-connecting-ip": "10.8.0.1" },
  }), { READ_RATE_LIMITER: blocked });
  assert.equal(res.status, 429);
});
