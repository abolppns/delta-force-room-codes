/* Delta Watch — Telegram mini app logic (moved out of miniapp.html in
   v48 so the page CSP needs no 'unsafe-inline', audit sec#5).
   All feed text is rendered with textContent; external hrefs are
   https-only. telegram-web-app.js is Telegram's own unversioned SDK:
   SRI is not possible for it (Telegram changes it in place). */
"use strict";
var PROD = "https://abolppns.github.io/delta-force-room-codes/";
var BASES = [window.location.pathname.indexOf("/web/") !== -1 ? "../" : "", PROD];
var tg = null, lastCodes = [], lastSignature = "", pollDelay = 5 * 60 * 1000, pollTimer = null;
var favs = [];
try { favs = JSON.parse(localStorage.getItem("dw-mini-favs") || "[]"); } catch (e) { favs = []; }
var notifyOn = false;
try { notifyOn = localStorage.getItem("dw-mini-notify") === "1"; } catch (e) {}

function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
function toast(msg) {
  var t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show");
  setTimeout(function () { t.classList.remove("show"); }, 1700);
  if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred("success");
}
function fetchJson(path) {
  var attempt = function (i) {
    return fetch(BASES[i] + path, { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch(function (e) { if (i + 1 < BASES.length) return attempt(i + 1); throw e; });
  };
  return attempt(0).then(function (data) {
    try { localStorage.setItem("dw-mini-cache-" + path, JSON.stringify(data)); } catch (e) {}
    return { data: data, offline: false };
  }).catch(function () {
    try {
      var cached = localStorage.getItem("dw-mini-cache-" + path);
      if (cached) return { data: JSON.parse(cached), offline: true };
    } catch (e) {}
    throw new Error("no data");
  });
}
function copyText(text) {
  function done() { toast("کپی شد ✓"); }
  function fail() { toast("کپی نشد؛ کد را دستی وارد کن"); }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail);
  else {
    var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy") ? done() : fail(); } catch (e) { fail(); }
    ta.remove();
  }
}
function shareText(text, url) {
  var full = text + (url ? "\n" + url : "");
  if (tg && tg.openTelegramLink) {
    tg.openTelegramLink("https://t.me/share/url?url=" + encodeURIComponent(url || PROD + "miniapp.html") + "&text=" + encodeURIComponent(text));
  } else if (navigator.share) { navigator.share({ text: full }).catch(function () {}); }
  else copyText(full);
}
function copyAll() {
  if (!lastCodes.length) { toast("هنوز کدی نیامده است"); return; }
  copyText(lastCodes.map(function (c) { return c.map + ": " + c.code; }).join("\n"));
}
function fmtTime(iso) {
  var d = new Date(iso); if (isNaN(d)) return "نامشخص";
  return d.toLocaleString("fa-IR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });
}
function relTime(iso) {
  var then = new Date(iso).getTime(); if (isNaN(then)) return "";
  var mins = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (mins < 1) return "همین الان";
  if (mins < 60) return mins + " دقیقه پیش";
  var h = Math.round(mins / 60); if (h < 24) return h + " ساعت پیش";
  return Math.round(h / 24) + " روز پیش";
}
function freshness(c, data) {
  var todayUtc = new Date().toISOString().slice(0, 10);
  if (c.valid_from && c.valid_from < todayUtc) return "stale";
  if (data.status === "stale" || c.status === "stale") return "stale";
  if (data.status === "conflict" || data.status === "paused") return "failed";
  if (data.status === "unverified" || c.status === "unverified" || !c.valid_from) return "unverified";
  return "fresh";
}
var BADGES = { fresh: "کد امروز", stale: "قدیمی — کد امروز نیست", failed: "دریافت تازه نشد", unverified: "کد امروز، تأیید کامل نشده" };
var GUIDES = {
  "Zero Dam": "اتاق کد این نقشه در داده‌ی سایت نشانگر دارد و روی نقشه دیده می‌شود؛ عکس ورودی هنوز تأیید نشده است.",
  "Space City": "اتاق کد این نقشه در داده‌ی سایت نشانگر دارد و روی نقشه دیده می‌شود؛ عکس ورودی هنوز تأیید نشده است.",
  "Layali Grove": "برای این نقشه هنوز نشانگر دقیق اتاق کد و عکس ورودی تأییدشده نداریم؛ چیزی حدس زده نمی‌شود.",
  "Brakkesh": "برای این نقشه هنوز نشانگر دقیق اتاق کد و عکس ورودی تأییدشده نداریم؛ چیزی حدس زده نمی‌شود.",
  "Tide Prison": "برای این نقشه هنوز نشانگر دقیق اتاق کد و عکس ورودی تأییدشده نداریم؛ چیزی حدس زده نمی‌شود.",
  "AZ3": "برای این نقشه هنوز نشانگر دقیق اتاق کد و عکس ورودی تأییدشده نداریم؛ چیزی حدس زده نمی‌شود."
};
function renderGuides() {
  var box = document.getElementById("guides"); box.replaceChildren();
  Object.keys(GUIDES).forEach(function (map) {
    var d = el("details", "glass");
    var s = el("summary", null, "راهنمای اتاق کد " + map);
    d.append(s, el("p", "muted", GUIDES[map]));
    box.appendChild(d);
  });
}
function renderCodes(data, justUpdated, offline) {
  var grid = document.getElementById("grid"); grid.replaceChildren();
  lastCodes = (Array.isArray(data.codes) ? data.codes.slice() : []).sort(function (a, b) {
    return (favs.indexOf(b.map) !== -1) - (favs.indexOf(a.map) !== -1);
  });
  lastCodes.forEach(function (c, i) {
    var fresh = freshness(c, data);
    var card = el("section", "card glass" + (fresh === "stale" ? " stale" : ""));
    card.style.animationDelay = (i * 60) + "ms";
    var star = el("button", "star" + (favs.indexOf(c.map) !== -1 ? " on" : ""), favs.indexOf(c.map) !== -1 ? "★" : "☆");
    star.type = "button"; star.setAttribute("aria-label", "علاقه‌مندی " + c.map);
    star.addEventListener("click", function () {
      var idx = favs.indexOf(c.map);
      if (idx === -1) favs.push(c.map); else favs.splice(idx, 1);
      try { localStorage.setItem("dw-mini-favs", JSON.stringify(favs)); } catch (e) {}
      renderCodes(data, false, offline);
    });
    var btn = el("button", null, "کپی کد"); btn.type = "button";
    btn.setAttribute("aria-label", "کپی کد " + c.map);
    btn.addEventListener("click", function () { copyText(String(c.code)); });
    card.append(el("div", "map", c.map), el("span", "badge " + fresh, BADGES[fresh]),
      el("div", "code", String(c.code)), btn, star);
    grid.appendChild(card);
  });
  var anyStale = lastCodes.some(function (c) { return freshness(c, data) === "stale"; });
  var stale = document.getElementById("stale");
  if (anyStale) {
    stale.textContent = "هشدار: این کدها قدیمی‌اند و کد امروز نیستند. منبع‌ها هنوز کد تازه نداده‌اند؛ قبل از استفاده صبر کن تا به‌روز شوند.";
    stale.classList.add("show");
  } else stale.classList.remove("show");
  var lastIso = data.last_success_at || data.generated_at;
  var meta = document.getElementById("meta"); meta.replaceChildren();
  meta.appendChild(document.createTextNode("آخرین دریافت موفق: " + fmtTime(lastIso) +
    " به وقت تهران (" + relTime(lastIso) + ") · وضعیت: " + (data.status || "نامشخص") +
    (offline ? " · نسخه‌ی آفلاین" : "")));
  if (justUpdated) { var u = el("span", "updated", " · به‌روز شد"); meta.appendChild(u); }
}
function schedulePoll() { clearTimeout(pollTimer); pollTimer = setTimeout(function () { loadCodes(true); }, pollDelay); }
function loadCodes(silent) {
  if (silent && (document.hidden || navigator.onLine === false)) { schedulePoll(); return; }
  fetchJson("data/room-codes.json").then(function (res) {
    pollDelay = 5 * 60 * 1000;
    var data = res.data;
    var sig = JSON.stringify([data.status, data.generated_at, (data.codes || []).map(function (c) { return [c.map, c.code, c.valid_from]; })]);
    var changed = sig !== lastSignature && lastSignature !== "";
    lastSignature = sig;
    renderCodes(data, silent && changed, res.offline);
    if (changed && notifyOn && "Notification" in window && Notification.permission === "granted") {
      new Notification("کدهای تازه‌ی دیده‌بان دلتا رسید");
    }
    schedulePoll();
  }).catch(function () {
    pollDelay = Math.min(pollDelay * 2, 30 * 60 * 1000);
    if (!lastCodes.length) document.getElementById("meta").textContent = "گرفتن کدها نشد؛ اینترنت را چک کن و دوباره به‌روزرسانی را بزن.";
    schedulePoll();
  });
}
var rotationData = null;
function renderRotation() {
  if (!rotationData) return;
  var box = document.getElementById("rotation"); box.replaceChildren();
  var now = new Date(), utcH = now.getUTCHours();
  var block = null;
  (rotationData.rotating.blocks || []).forEach(function (b) {
    if (utcH >= b.start_utc && utcH < b.start_utc + rotationData.rotating.block_hours) block = b;
  });
  var end = new Date(now); end.setUTCMinutes(0, 0, 0);
  if (block) end.setUTCHours(block.start_utc + rotationData.rotating.block_hours);
  var remain = Math.max(0, Math.floor((end - now) / 1000));
  var timer = [remain / 3600, remain % 3600 / 60, remain % 60].map(function (n) {
    return String(Math.floor(n)).padStart(2, "0");
  }).join(":");
  (rotationData.permanent || []).slice(0, 3).forEach(function (m) {
    var item = el("div", "item glass");
    var dot = el("span", "dot"); item.append(dot, document.createTextNode(m.map + " — " + m.variant + " · همیشه باز است"));
    box.appendChild(item);
  });
  if (block) block.maps.forEach(function (m) {
    var item = el("div", "item glass");
    var dot = el("span", "dot");
    item.append(dot, document.createTextNode(m.map + " — " + m.variant + " · "));
    item.appendChild(el("span", "timer", timer));
    item.appendChild(document.createTextNode(" مانده"));
    box.appendChild(item);
  });
}
var searchEntries = [];
function renderSearch(q) {
  var box = document.getElementById("results"); box.replaceChildren();
  q = (q || "").trim().toLowerCase(); if (!q) { box.appendChild(el("p", "muted", "نتیجه‌ها اینجا دیده می‌شوند.")); return; }
  var hits = searchEntries.filter(function (e) {
    return ["keycard", "operator", "weapon"].indexOf(e.t) !== -1 &&
      ((e.n.fa + " " + e.n.en).toLowerCase().indexOf(q) !== -1);
  }).slice(0, 20);
  if (!hits.length) { box.appendChild(el("p", "muted", "چیزی پیدا نشد؛ نام دیگری را امتحان کن.")); return; }
  hits.forEach(function (e) {
    var item = el("div", "item glass");
    var a = el("a", null, e.n.fa || e.n.en); a.href = e.u;
    item.append(a, el("div", "muted", (e.d && (e.d.fa || e.d.en)) || ""));
    box.appendChild(item);
  });
}
function renderNews(items) {
  var box = document.getElementById("news"); box.replaceChildren();
  var approved = items.filter(function (i) { return i.status === "approved" && (i.title_fa || i.summary_fa); }).slice(0, 10);
  if (!approved.length) { box.appendChild(el("p", "muted", "خبر تأییدشده‌ی تازه‌ای نیست.")); return; }
  approved.forEach(function (i) {
    var item = el("article", "item glass");
    item.append(el("b", null, i.title_fa || "خبر بازی"), el("p", "muted", i.summary_fa || ""),
      el("div", "muted", relTime(i.date) + (i.verified ? " · تأییدشده" : " · گزارش کانال")));
    if (i.sources && i.sources[0] && i.sources[0].url) {
      // Feed-driven href: only https links (same rule as the main
      // site's safeUrl); anything else is dropped (audit sec#5).
      var srcUrl = String(i.sources[0].url);
      if (/^https:\/\//i.test(srcUrl)) {
        var a = el("a", null, "منبع خبر"); a.href = srcUrl; a.target = "_blank"; a.rel = "noopener noreferrer";
        item.appendChild(a);
      }
    }
    box.appendChild(item);
  });
}
var weapons = [];
function renderCompare() {
  var a = weapons[document.getElementById("w1").selectedIndex];
  var b = weapons[document.getElementById("w2").selectedIndex];
  var out = document.getElementById("compareOut"); out.replaceChildren();
  if (!a || !b) return;
  var rows = [["آسیب", "damage"], ["آسیب زره", "armor_damage"], ["نرخ آتش", "fire_rate_rpm"],
    ["ظرفیت خشاب", "capacity"], ["قیمت مرجع", "reference_price"]];
  var table = el("table"), head = el("tr");
  head.append(el("th", null, "ویژگی"), el("th", null, a.name), el("th", null, b.name)); table.appendChild(head);
  rows.forEach(function (r) {
    var tr = el("tr"); tr.appendChild(el("td", null, r[0]));
    [a, b].forEach(function (w, i) {
      var v = w[r[1]], other = (i === 0 ? b : a)[r[1]];
      var td = el("td", (typeof v === "number" && typeof other === "number" && v > other) ? "win" : null,
        v == null ? "نامشخص" : String(v));
      tr.appendChild(td);
    });
    table.appendChild(tr);
  });
  out.appendChild(table);
}
function calc() {
  var loot = +document.getElementById("loot").value || 0;
  var gear = +document.getElementById("gear").value || 0;
  var entry = +document.getElementById("entry").value || 0;
  var net = loot - gear - entry;
  var margin = loot > 0 ? Math.round(net / loot * 100) : 0;
  document.getElementById("calcOut").textContent =
    "سود خالص: " + net.toLocaleString("fa-IR") + " · حاشیه: " + margin + "٪ · نقطه‌ی سربه‌سر: " +
    (gear + entry).toLocaleString("fa-IR");
}
/* الگوهای مینی‌اپ تلگرام: هر قابلیت قبل از استفاده بررسی می‌شود تا
   نسخه‌های قدیمی تلگرام خطا ندهند. نام کاربر فقط برای نمایش است و
   چون سرور نداریم، هویت او هرگز مبنای اعتماد امنیتی نیست. */
function tgCall(fn) { try { if (typeof fn === "function") fn(); } catch (e) {} }
function syncTelegramTheme() {
  if (!tg) return;
  if (tg.colorScheme) document.documentElement.dataset.scheme = tg.colorScheme;
  var p = tg.themeParams || {};
  if (p.bg_color) {
    tgCall(function () { tg.setHeaderColor(p.bg_color); });
    tgCall(function () { tg.setBackgroundColor(p.bg_color); });
    tgCall(function () { if (tg.setBottomBarColor) tg.setBottomBarColor(p.secondary_bg_color || p.bg_color); });
  }
  var inset = tg.safeAreaInset || tg.contentSafeAreaInset;
  if (inset) {
    document.documentElement.style.setProperty("--tg-safe-bottom", (inset.bottom || 0) + "px");
    document.documentElement.style.setProperty("--tg-safe-top", (inset.top || 0) + "px");
  }
}
function initTelegram() {
  tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (!tg) return;
  tgCall(function () { tg.ready(); });
  tgCall(function () { tg.expand(); });
  syncTelegramTheme();
  if (tg.onEvent) {
    tg.onEvent("themeChanged", syncTelegramTheme);
    tg.onEvent("viewportChanged", syncTelegramTheme);
    tg.onEvent("safeAreaChanged", syncTelegramTheme);
  }
  var u = tg.initDataUnsafe && tg.initDataUnsafe.user;
  if (u && u.first_name) document.getElementById("hello").textContent =
    "سلام " + u.first_name + "، کدها و نقشه‌های زنده اینجاست.";
  if (tg.MainButton) tgCall(function () {
    tg.MainButton.setText("کپی همه‌ی کدها"); tg.MainButton.onClick(copyAll); tg.MainButton.show();
  });
  if (tg.SecondaryButton) tgCall(function () {
    tg.SecondaryButton.setText("به‌روزرسانی");
    tg.SecondaryButton.onClick(function () { loadCodes(false); });
    tg.SecondaryButton.show();
  });
  if (tg.BackButton) tgCall(function () {
    tg.BackButton.onClick(function () {
      document.querySelector('nav button[data-view="home"]').click();
    });
  });
  tgCall(function () { if (tg.disableVerticalSwipes) tg.disableVerticalSwipes(); });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initTelegram);
else initTelegram();
if (window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches && !tg) {
  document.documentElement.dataset.scheme = "light";
}
document.querySelectorAll("nav button").forEach(function (btn) {
  btn.addEventListener("click", function () {
    document.querySelectorAll("nav button").forEach(function (b) { b.classList.toggle("on", b === btn); });
    document.querySelectorAll(".view").forEach(function (v) {
      v.classList.toggle("on", v.id === "view-" + btn.dataset.view);
    });
    if (tg && tg.HapticFeedback) tg.HapticFeedback.selectionChanged();
    if (tg && tg.BackButton) tgCall(function () { btn.dataset.view === "home" ? tg.BackButton.hide() : tg.BackButton.show(); });
    window.scrollTo(0, 0);
  });
});
document.getElementById("copyAll").addEventListener("click", copyAll);
document.getElementById("refresh").addEventListener("click", function () { loadCodes(false); });
document.getElementById("shareCodes").addEventListener("click", function () {
  if (!lastCodes.length) { toast("هنوز کدی نیامده است"); return; }
  shareText("کدهای امروز دیده‌بان دلتا:\n" + lastCodes.map(function (c) { return c.map + ": " + c.code; }).join("\n"), PROD + "miniapp.html");
});
document.getElementById("shareRoute").addEventListener("click", function () {
  shareText("مسیر پیشنهادی دیده‌بان دلتا را اینجا بساز:", PROD + "tools.html#route-heading");
});
document.getElementById("q").addEventListener("input", function (e) { renderSearch(e.target.value); });
["loot", "gear", "entry"].forEach(function (id) { document.getElementById(id).addEventListener("input", calc); });
document.getElementById("w1").addEventListener("change", renderCompare);
document.getElementById("w2").addEventListener("change", renderCompare);
var fsSel = document.getElementById("fontSize");
try { fsSel.value = localStorage.getItem("dw-mini-fs") || "16"; } catch (e) {}
document.documentElement.style.setProperty("--fs", fsSel.value + "px");
fsSel.addEventListener("change", function () {
  document.documentElement.style.setProperty("--fs", fsSel.value + "px");
  try { localStorage.setItem("dw-mini-fs", fsSel.value); } catch (e) {}
});
document.getElementById("notifyBtn").addEventListener("click", function () {
  if (!("Notification" in window)) { toast("این دستگاه اعلان مرورگر ندارد"); return; }
  Notification.requestPermission().then(function (p) {
    notifyOn = p === "granted";
    try { localStorage.setItem("dw-mini-notify", notifyOn ? "1" : "0"); } catch (e) {}
    toast(notifyOn ? "اعلان کد تازه روشن شد" : "اجازه‌ی اعلان داده نشد");
  });
});
document.getElementById("fullBtn").addEventListener("click", function () {
  if (tg && tg.requestFullscreen) tg.requestFullscreen();
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
  else toast("تمام‌صفحه در این دستگاه پشتیبانی نمی‌شود");
});
var touchY = null;
document.addEventListener("touchstart", function (e) { if (window.scrollY === 0) touchY = e.touches[0].clientY; }, { passive: true });
document.addEventListener("touchmove", function (e) {
  if (touchY == null) return;
  var dy = e.touches[0].clientY - touchY;
  document.getElementById("ptr").style.height = dy > 10 ? Math.min(dy, 60) + "px" : "0";
}, { passive: true });
document.addEventListener("touchend", function (e) {
  var ptr = document.getElementById("ptr");
  if (touchY != null && e.changedTouches[0].clientY - touchY > 70) { loadCodes(false); toast("در حال تازه‌کردن…"); }
  ptr.style.height = "0"; touchY = null;
});
document.addEventListener("visibilitychange", function () { if (!document.hidden) loadCodes(true); });
window.addEventListener("online", function () { loadCodes(true); });
renderGuides(); calc(); renderSearch("");
loadCodes(false);
fetchJson("data/rotation.json").then(function (r) { rotationData = r.data; renderRotation(); setInterval(renderRotation, 1000); })
  .catch(function () { document.getElementById("rotation").replaceChildren(el("p", "muted", "چرخش نقشه‌ها گرفته نشد.")); });
fetchJson("data/search-index.json").then(function (r) { searchEntries = r.data.entries || []; }).catch(function () {});
fetchJson("data/telegram-news.json").then(function (r) { renderNews(r.data.items || []); })
  .catch(function () { document.getElementById("news").replaceChildren(el("p", "muted", "خبرها گرفته نشد.")); });
fetchJson("data/weapon-stats.json").then(function (r) {
  weapons = r.data.weapons || [];
  ["w1", "w2"].forEach(function (id, sel) {
    var s = document.getElementById(id);
    weapons.forEach(function (w) { var o = el("option", null, w.name); s.appendChild(o); });
    s.selectedIndex = Math.min(sel, weapons.length - 1);
  });
  renderCompare();
}).catch(function () {});
