/* Delta Watch — Tools hub overview (approved polished mockup
   2026-12-14): live rotation timers, today's door codes and the
   organized tool cards above the existing calculator + route
   planner on tools.html. Rotation state comes from the shared
   DFT.rotation.stateAt math (rotation.js) over data/rotation.json;
   codes come from the same room-codes feed as codes.html/home,
   with the same honesty rule: a code whose valid_from is before
   today (UTC) is labelled old, never shown as today's. Nothing is
   invented — a failed load says so. Rendering is textContent /
   createElement only. */

"use strict";

(function () {
  var DFT = (typeof window !== "undefined" && window.DFT) || null;
  if (!DFT || typeof document === "undefined") return;

  var MAP_SLUGS = {
    "Zero Dam": "zero_dam", "Layali Grove": "layali",
    "Brakkesh": "brakkesh", "Space City": "space_city",
    "Tide Prison": "tide_prison", "AZ3": "az3"
  };
  var MAP_BANNERS = {
    zero_dam: "zero-dam-banner.webp", layali: "layali-grove-banner.webp",
    brakkesh: "brakkesh-banner.webp", space_city: "space-city-banner.webp",
    tide_prison: "tide-prison-banner.webp", az3: "az3-banner.webp"
  };

  var rotationData = null;
  var rotationFailed = false;
  var codesData = null;
  var codesFromCache = false;
  var codesFailed = false;

  function mapLabel(entry) {
    var name = DFT.t("maps." + entry.map_key);
    if (name === "maps." + entry.map_key) name = entry.map;
    var variant = DFT.t("rotation.variant_" +
      String(entry.variant || "").toLowerCase());
    return variant.indexOf("rotation.") === 0
      ? name : name + " · " + variant;
  }

  function mmss(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return h > 0 ? h + ":" + pad(m) + ":" + pad(s)
                 : pad(m) + ":" + pad(s);
  }

  function liveRow(entry, timerText, timerNote, isNext) {
    var row = DFT.el("div", "hub-live-row");
    var img = document.createElement("img");
    img.className = "hub-thumb" + (isNext ? " is-next" : "");
    img.src = "assets/img/maps/" +
      (MAP_BANNERS[entry.map_key] || "zero-dam-banner.webp");
    img.alt = "";
    img.loading = "lazy";
    row.appendChild(img);
    var text = DFT.el("div", "hub-live-text");
    text.appendChild(DFT.el("b", null, mapLabel(entry)));
    var en = DFT.el("span", null, entry.map);
    en.setAttribute("dir", "ltr");
    text.appendChild(en);
    row.appendChild(text);
    var timer = DFT.el("div", "hub-timer" + (isNext ? " is-next" : ""));
    if (timerNote) timer.appendChild(DFT.el("small", null, timerNote));
    /* v48 (audit M8): a countdown, not a clock time — localized
       digits plus a visible unit ("min:sec"), and a spoken label. */
    var isClock = /^\d+(:\d\d){1,2}$/.test(timerText);
    var value = DFT.el("span", "hub-timer-value",
      isClock ? DFT.fmtNum(timerText) : timerText);
    value.setAttribute("dir", "ltr");
    timer.appendChild(value);
    if (isClock) {
      var unit = DFT.t(timerText.split(":").length === 3
        ? "tools.hub_timer_hms" : "tools.hub_timer_ms");
      timer.appendChild(DFT.el("small", "hub-timer-unit", unit));
      timer.setAttribute("role", "timer");
      timer.setAttribute("aria-label",
        DFT.t("tools.hub_timer_aria", { t: DFT.fmtNum(timerText) + " " + unit }));
    }
    row.appendChild(timer);
    return row;
  }

  function renderLive() {
    var body = document.getElementById("hub-live-body");
    var count = document.getElementById("hub-live-count");
    if (!body) return;
    body.textContent = "";
    if (!rotationData || !DFT.rotation) {
      body.appendChild(DFT.el("p", "muted",
        DFT.t(rotationFailed ? "rotation.error_body"
                             : "rotation.loading")));
      if (count) count.textContent = "";
      return;
    }
    var state = DFT.rotation.stateAt(rotationData, new Date());
    var active = state.activeRotating.concat(state.weekendActive);
    if (count) {
      count.textContent = DFT.t("tools.hub_maps_count",
        { n: DFT.fmtNum(active.length) });
    }
    active.forEach(function (entry) {
      body.appendChild(liveRow(entry, mmss(state.countdownMs),
        DFT.t("tools.hub_ends_in"), false));
    });
    /* Always-open maps are part of "what can I play now", shown
       honestly as always open instead of a fake countdown. */
    state.permanent.slice(0, 2).forEach(function (entry) {
      body.appendChild(liveRow(entry, DFT.t("tools.hub_always_open"),
        DFT.t("tools.hub_permanent"), false));
    });
    var nextHead = DFT.el("div", "hub-next-head");
    nextHead.appendChild(DFT.el("b", null, DFT.t("tools.hub_next")));
    nextHead.appendChild(DFT.el("span", "muted",
      DFT.t("tools.hub_starts_in")));
    body.appendChild(nextHead);
    state.nextRotating.forEach(function (entry) {
      body.appendChild(liveRow(entry, mmss(state.countdownMs), null, true));
    });
  }

  function renderCodes() {
    var body = document.getElementById("hub-codes-body");
    if (!body) return;
    body.textContent = "";
    var codes = (codesData && codesData.codes) || [];
    if (!codes.length) {
      body.appendChild(DFT.el("p", "muted",
        DFT.t(codesFailed ? "tools.hub_codes_error"
                          : "rotation.loading")));
      return;
    }
    var today = new Date().toISOString().slice(0, 10);
    var stale = codes.some(function (c) {
      return c.valid_from && c.valid_from < today;
    }) || codesData.status === "stale";
    if (stale || codesFromCache) {
      body.appendChild(DFT.el("p", "hub-codes-note",
        DFT.t(stale ? "home.stale_badge" : "tools.hub_codes_cached")));
    }
    var grid = DFT.el("div", "hub-codes-grid");
    codes.forEach(function (code) {
      var slug = MAP_SLUGS[code.map];
      var cell = DFT.el("a", "hub-code");
      cell.href = "codes.html";
      cell.appendChild(DFT.el("span", null,
        slug ? DFT.t("maps." + slug) : code.map));
      var value = DFT.el("b", null, code.code);
      value.setAttribute("dir", "ltr");
      cell.appendChild(value);
      grid.appendChild(cell);
    });
    body.appendChild(grid);
  }

  function render() { renderLive(); renderCodes(); }

  function load() {
    DFT.fetchFeed("rotation").then(function (result) {
      if (result.data && result.data.rotating) {
        rotationData = result.data;
        rotationFailed = false;
      } else {
        rotationFailed = true;
      }
      renderLive();
    });
    DFT.fetchFeed("room-codes").then(function (result) {
      if (result.data && result.data.codes) {
        codesData = result.data;
        codesFromCache = !!result.fromCache;
        codesFailed = false;
      } else {
        codesFailed = true;
      }
      renderCodes();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!document.getElementById("hub-live-body")) return;
    var prev = DFT.onLanguageChange;
    DFT.onLanguageChange = function () {
      if (typeof prev === "function") prev();
      render();
    };
    DFT.ready.then(load);
    /* Timers tick every second while visible; soft navigation
       clears page intervals (app.js), so this never leaks. */
    setInterval(function () {
      if (!document.hidden && rotationData) renderLive();
    }, 1000);
  });
})();
