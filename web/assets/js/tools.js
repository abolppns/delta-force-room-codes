/* Delta Force Tracker — Tools (Phase 2): loot profit calculator +
   marker-based route planner v1.

   Calculator: pure arithmetic on numbers the reader types (loot
   value, gear cost, entry/other cost). Nothing is fetched and no
   price is invented — the site has no live market feed, so every
   Tekla figure here is the reader's own. Last inputs and named
   scenarios persist in localStorage only.

   Route planner: stops are picked from the SAME marker data the
   map pages render (data/maps/<slug>.json via DFT.fetchFeed, rows
   [type, x, y, group, floor]) and ordered nearest-neighbour by
   marker coordinates. It is a suggested order of markers, NOT an
   in-building path: doors, walls, floors between stops and other
   players are not modelled, and the page says so. Four maps
   (Layali Grove, Tide Prison, Brakkesh, AZ3) carry only sparse
   "locations" markers — no safes, no extracts — so those goals
   fall back to the valuable markers that do exist and the result
   carries an honest note instead of inventing markers.

   The pure math (parseAmount, calcLoot, stopCount, planRoute) is
   exported for the node checks in tests/test_tools.py and as
   DFT.tools for reuse. Rendering is textContent / createElement
   only, like every other screen module. */

"use strict";

(function () {
  var DFT = (typeof window !== "undefined" && window.DFT) || null;

  /* ---------- pure calculator math ---------- */

  var FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
  var AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

  /* Reader-typed amount -> number. Accepts Persian/Arabic digits,
     thousands separators (comma, ٬, spaces), a decimal point (or
     ٫) and a trailing k/K/هزار for thousands. Empty means 0;
     anything unparseable is NaN so the UI can flag the field
     instead of silently treating a typo as zero. */
  function parseAmount(raw) {
    if (raw === null || raw === undefined) return 0;
    var s = String(raw).trim();
    if (!s) return 0;
    s = s.replace(/[۰-۹]/g, function (d) { return FA_DIGITS.indexOf(d); })
         .replace(/[٠-٩]/g, function (d) { return AR_DIGITS.indexOf(d); });
    var mult = 1;
    if (/(?:k|هزار)$/i.test(s)) {
      mult = 1000;
      s = s.replace(/(?:k|هزار)$/i, "").trim();
    }
    s = s.replace(/[,\s٬]/g, "").replace(/٫/g, ".");
    if (!/^\d+(?:\.\d+)?$/.test(s)) return NaN;
    return Number(s) * mult;
  }

  /* Net, break-even loot and margin on cost. Margin is null when
     there is no cost to divide by (free run): the UI shows a dash
     rather than an infinite percentage. */
  function calcLoot(loot, gear, other) {
    var cost = gear + other;
    var net = loot - cost;
    return {
      loot: loot,
      cost: cost,
      net: net,
      breakEven: cost,
      stillNeed: Math.max(0, cost - loot),
      marginPct: cost > 0 ? (net / cost) * 100 : null
    };
  }

  /* ---------- pure route planning ---------- */

  var MAPS = ["zero-dam", "layali-grove", "space-city",
              "tide-prison", "brakkesh", "az3"];
  var GOALS = ["valuable", "keycard", "safes", "extract"];
  var TIMES = [10, 15, 25, 40];
  var RISKS = ["low", "med", "high"];

  /* Marker types per goal, best first (the order is the tier used
     to weight distances: a high_value marker a little farther away
     still beats a mandel brick next door). */
  var GOAL_TYPES = {
    valuable: ["high_value", "mandel_brick", "code_room"],
    keycard: ["keycard_room"],
    safes: ["c_safe", "c_small_safe"],
    extract: ["high_value", "keycard_room", "c_safe", "c_small_safe"]
  };
  var EXTRACT_RANK = {
    extract: 0, extract_conditional: 1,
    extract_random: 2, extract_paid: 3
  };

  /* Stops scale with the time budget; low risk trims one stop
     (leave earlier), high risk adds one. */
  function stopCount(minutes, risk) {
    var base = { 10: 3, 15: 4, 25: 6, 40: 8 }[minutes] || 4;
    if (risk === "low") base -= 1;
    if (risk === "high") base += 1;
    return Math.max(2, Math.min(10, base));
  }

  function dist(a, b) {
    var dx = a.x - b.x;
    var dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /* Plan one route over marker rows [type, x, y, group, floor].
     Returns {stops, notes, poolSize}: stops in visit order, each
     {type, x, y, group, floor, legPct, isExtract} where legPct is
     the straight-line distance from the previous stop as a percent
     of the map width (coordinates are game units with no published
     metre scale, so a relative leg is the honest unit). notes are
     i18n suffixes ("tools.note_<code>") for every fallback taken. */
  function planRoute(markers, bounds, goal, minutes, risk) {
    var rows = (markers || []).filter(function (r) {
      return Array.isArray(r) && typeof r[1] === "number" &&
        typeof r[2] === "number";
    }).map(function (r) {
      return { type: r[0], x: r[1], y: r[2], group: r[3], floor: r[4] };
    });
    var width = bounds && bounds.length === 2
      ? Math.abs(bounds[1][0] - bounds[0][0]) : 0;
    var height = bounds && bounds.length === 2
      ? Math.abs(bounds[1][1] - bounds[0][1]) : 0;
    var diag = Math.sqrt(width * width + height * height) || 1;
    var notes = [];

    var types = (GOAL_TYPES[goal] || GOAL_TYPES.valuable).slice();
    /* Low risk skips code rooms: they are the contested doors the
       whole lobby races to. */
    if (risk === "low") {
      types = types.filter(function (t) { return t !== "code_room"; });
    }
    var pool = rows.filter(function (m) {
      return types.indexOf(m.type) !== -1;
    });
    if (goal === "safes" && !pool.length) {
      /* No safe markers on this map: secure-loot group next, then
         the valuable markers that exist. Never invent a safe. */
      pool = rows.filter(function (m) { return m.group === "loot_secure"; });
      if (!pool.length) {
        types = ["high_value", "keycard_room"];
        pool = rows.filter(function (m) {
          return types.indexOf(m.type) !== -1;
        });
      }
      if (pool.length) notes.push("safes_fallback");
    }
    if (goal === "valuable" && pool.length &&
        !pool.some(function (m) { return m.type === "high_value"; })) {
      notes.push("valuable_partial");
    }

    var want = stopCount(minutes, risk);
    var lootWant = goal === "extract" ? Math.max(1, want - 1) : want;

    function tier(m) {
      var i = types.indexOf(m.type);
      return i === -1 ? types.length : i;
    }
    /* Effective distance: real distance, nudged by goal tier and,
       on low risk, by floor (ground stops need no stairwell). */
    function eff(from, m) {
      var d = dist(from, m) * (1 + 0.3 * tier(m));
      if (risk === "low" && m.floor && m.floor !== "ground") d *= 1.15;
      return d;
    }
    function nearer(from) {
      return function (a, b) {
        var d = eff(from, a) - eff(from, b);
        if (d) return d;
        if (a.type !== b.type) return a.type < b.type ? -1 : 1;
        return (a.x - b.x) || (a.y - b.y);
      };
    }

    var stops = [];
    if (pool.length) {
      /* Start near the pool's centre so the route is a compact
         loop of nearby stops, not a cross-map trek. */
      var centre = {
        x: pool.reduce(function (s, m) { return s + m.x; }, 0) / pool.length,
        y: pool.reduce(function (s, m) { return s + m.y; }, 0) / pool.length
      };
      var remaining = pool.slice();
      var minSep = diag * 0.015;
      var from = centre;
      /* Two greedy passes: the first keeps stops at least ~1.5% of
         the map diagonal apart (no two pins in the same room); if
         the pool is too clustered to fill the route, the second
         pass takes the nearest of what is left. */
      for (var pass = 0; pass < 2 && stops.length < lootWant; pass++) {
        while (stops.length < lootWant && remaining.length) {
          remaining.sort(nearer(from));
          var pick = null;
          for (var i = 0; i < remaining.length; i++) {
            var cand = remaining[i];
            var crowded = pass === 0 && stops.some(function (s) {
              return dist(s, cand) < minSep;
            });
            if (!crowded) { pick = cand; break; }
          }
          if (!pick) break;
          remaining.splice(remaining.indexOf(pick), 1);
          stops.push(pick);
          from = pick;
        }
      }
    }

    var expected = lootWant;
    if (goal === "extract") {
      var extracts = rows.filter(function (m) {
        return m.type.indexOf("extract") === 0;
      });
      if (!extracts.length) {
        notes.push("no_extract");
      } else if (stops.length) {
        var last = stops[stops.length - 1];
        extracts.sort(function (a, b) {
          /* Low/medium risk prefer a plain extract over a paid or
             conditional one; high risk just takes the nearest. */
          if (risk !== "high") {
            var r = (EXTRACT_RANK[a.type] || 0) -
                    (EXTRACT_RANK[b.type] || 0);
            if (r) return r;
          }
          return dist(last, a) - dist(last, b);
        });
        var exit = extracts[0];
        exit.isExtract = true;
        stops.push(exit);
        expected += 1;
      }
    }

    /* pool_small only when the marker pool itself ran dry — an
       extract-goal route on a map with no extract markers is one
       stop short by data, already covered by no_extract. */
    if (stops.length && stops.length < expected) notes.push("pool_small");
    stops.forEach(function (s, i) {
      s.legPct = i === 0 || !width ? null
        : Math.round((dist(stops[i - 1], s) / width) * 1000) / 10;
    });
    return { stops: stops, notes: notes, poolSize: pool.length };
  }

  /* Marker (game lat/lng = row x/y) -> normalized map position
     using the same th.gl transformation Leaflet uses:
     px = trans[0]*lng + trans[1], py = trans[2]*lat + trans[3].
     Returns {u, v} in 0..1 across the map bounds, or null when
     the data carries no usable transformation/bounds. */
  function projectStop(stop, bounds, trans) {
    if (!stop || !Array.isArray(bounds) || bounds.length !== 2 ||
        !Array.isArray(trans) || trans.length !== 4) return null;
    var px = trans[0] * stop.y + trans[1];
    var py = trans[2] * stop.x + trans[3];
    var px0 = trans[0] * bounds[0][1] + trans[1];
    var px1 = trans[0] * bounds[1][1] + trans[1];
    var py0 = trans[2] * bounds[0][0] + trans[3];
    var py1 = trans[2] * bounds[1][0] + trans[3];
    if (px1 === px0 || py1 === py0) return null;
    return { u: (px - px0) / (px1 - px0), v: (py - py0) / (py1 - py0) };
  }

  var api = {
    projectStop: projectStop,
    parseAmount: parseAmount,
    calcLoot: calcLoot,
    stopCount: stopCount,
    planRoute: planRoute,
    MAPS: MAPS, GOALS: GOALS, TIMES: TIMES, RISKS: RISKS
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (!DFT || typeof document === "undefined") return;
  DFT.tools = api;

  /* ---------- persistence (this browser only) ---------- */

  var CALC_KEY = "dft-tools-calc";
  var SCENARIO_KEY = "dft-tools-scenarios";
  var ROUTE_KEY = "dft-tools-routes";
  var MAP_NAME_KEY = {
    "zero-dam": "maps.zero_dam", "layali-grove": "maps.layali",
    "space-city": "maps.space_city", "tide-prison": "maps.tide_prison",
    "brakkesh": "maps.brakkesh", "az3": "maps.az3"
  };

  function readList(key) {
    try {
      var v = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function writeList(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list)); }
    catch (e) { /* private mode */ }
  }

  /* ---------- calculator UI ---------- */

  var calcInputs = {};
  function calcValues() {
    return {
      loot: parseAmount(calcInputs.loot.value),
      gear: parseAmount(calcInputs.gear.value),
      other: parseAmount(calcInputs.other.value)
    };
  }

  function renderCalc() {
    var v = calcValues();
    ["loot", "gear", "other"].forEach(function (k) {
      if (isNaN(v[k])) calcInputs[k].setAttribute("aria-invalid", "true");
      else calcInputs[k].removeAttribute("aria-invalid");
    });
    var r = calcLoot(v.loot || 0, v.gear || 0, v.other || 0);
    var net = document.getElementById("calc-net");
    var box = document.getElementById("calc-net-box");
    net.textContent = DFT.fmtNum(r.net);
    box.className = "tools-out " + (r.net > 0 ? "is-profit"
      : r.net < 0 ? "is-loss" : "is-even");
    document.getElementById("calc-net-note").textContent = DFT.t(
      r.net > 0 ? "tools.net_profit"
        : r.net < 0 ? "tools.net_loss" : "tools.net_even");
    document.getElementById("calc-breakeven").textContent =
      DFT.fmtNum(r.breakEven);
    document.getElementById("calc-breakeven-note").textContent =
      r.stillNeed > 0
        ? DFT.t("tools.still_need", { n: DFT.fmtNum(r.stillNeed) })
        : DFT.t("tools.already_even");
    document.getElementById("calc-margin").textContent =
      r.marginPct === null ? "—"
        : DFT.t("tools.percent",
            { n: DFT.fmtNum(Math.round(r.marginPct * 10) / 10) });
    try {
      localStorage.setItem(CALC_KEY, JSON.stringify({
        loot: calcInputs.loot.value, gear: calcInputs.gear.value,
        other: calcInputs.other.value
      }));
    } catch (e) { /* private mode */ }
  }

  function renderScenarios() {
    var root = document.getElementById("scenario-list");
    if (!root) return;
    root.textContent = "";
    var list = readList(SCENARIO_KEY);
    if (!list.length) {
      root.appendChild(DFT.el("p", "muted tools-empty",
        DFT.t("tools.scenarios_empty")));
      return;
    }
    list.forEach(function (s, idx) {
      var r = calcLoot(s.loot || 0, s.gear || 0, s.other || 0);
      var row = DFT.el("div", "tools-row");
      var main = DFT.el("div", "tools-row-main");
      main.appendChild(DFT.el("strong", null, s.name));
      main.appendChild(DFT.el("span", "muted", DFT.t(
        "tools.scenario_summary", {
          loot: DFT.fmtNum(r.loot), cost: DFT.fmtNum(r.cost),
          net: DFT.fmtNum(r.net)
        })));
      row.appendChild(main);
      var load = DFT.el("button", "btn btn-ghost tools-row-btn",
        DFT.t("tools.scenario_load"));
      load.type = "button";
      load.addEventListener("click", function () {
        calcInputs.loot.value = s.loot || "";
        calcInputs.gear.value = s.gear || "";
        calcInputs.other.value = s.other || "";
        renderCalc();
      });
      var del = DFT.el("button", "btn btn-ghost tools-row-btn",
        DFT.t("tools.scenario_delete"));
      del.type = "button";
      del.addEventListener("click", function () {
        var next = readList(SCENARIO_KEY);
        next.splice(idx, 1);
        writeList(SCENARIO_KEY, next);
        renderScenarios();
        DFT.showToast(DFT.t("tools.scenario_deleted"));
      });
      row.appendChild(load);
      row.appendChild(del);
      root.appendChild(row);
    });
  }

  function saveScenario() {
    var v = calcValues();
    var nameInput = document.getElementById("scenario-name");
    var list = readList(SCENARIO_KEY);
    var name = nameInput.value.trim() || DFT.t("tools.scenario_default",
      { n: DFT.fmtNum(list.length + 1) });
    list.unshift({
      name: name, loot: v.loot || 0, gear: v.gear || 0,
      other: v.other || 0, ts: Date.now()
    });
    writeList(SCENARIO_KEY, list.slice(0, 30));
    nameInput.value = "";
    renderScenarios();
    DFT.showToast(DFT.t("tools.scenario_saved"));
  }

  /* ---------- route UI ---------- */

  var routeSelects = {};
  var mapCache = {};
  var routeSeq = 0;
  var currentRoute = null; /* {params, plan, data} for image export */

  function routeParams() {
    return {
      map: routeSelects.map.value,
      goal: routeSelects.goal.value,
      time: Number(routeSelects.time.value),
      risk: routeSelects.risk.value
    };
  }

  function syncRouteUrl(p) {
    try {
      var url = new URL(window.location.href);
      url.searchParams.set("map", p.map);
      url.searchParams.set("goal", p.goal);
      url.searchParams.set("time", String(p.time));
      url.searchParams.set("risk", p.risk);
      /* Keep history.state: soft nav stores its scroll position
         there and a bare replaceState would wipe it. */
      window.history.replaceState(window.history.state, "", url.href);
    } catch (e) { /* file:// or history unavailable */ }
  }

  function routeLabel(p) {
    return [DFT.t(MAP_NAME_KEY[p.map] || "maps.zero_dam"),
            DFT.t("tools.goal_" + p.goal),
            DFT.t("tools.time_" + p.time),
            DFT.t("tools.risk_" + p.risk)].join(" · ");
  }

  function renderRouteResult(p, plan, data) {
    currentRoute = { params: p, plan: plan, data: data };
    var root = document.getElementById("route-result");
    root.textContent = "";
    root.appendChild(DFT.el("h3", "tools-subhead", DFT.t(
      "tools.stops_title", { n: DFT.fmtNum(plan.stops.length) })));
    plan.notes.forEach(function (code) {
      root.appendChild(DFT.el("p", "tools-note", DFT.t(
        "tools.note_" + code, { n: DFT.fmtNum(plan.stops.length) })));
    });
    var canvas = document.createElement("canvas");
    canvas.className = "route-map-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", DFT.t("tools.route_map_alt",
      { map: DFT.t(MAP_NAME_KEY[p.map] || "maps.zero_dam") }));
    root.appendChild(canvas);
    drawRouteMap(canvas, p, plan, data, 900, false);
    var list = DFT.el("ol", "route-stops");
    plan.stops.forEach(function (s, i) {
      var li = DFT.el("li", "route-stop" + (s.isExtract ? " is-extract" : ""));
      li.appendChild(DFT.el("span", "route-stop-num", DFT.fmtNum(i + 1)));
      var main = DFT.el("div", "tools-row-main");
      var name = DFT.t("map.names." + s.type);
      if (s.floor && s.floor !== "ground") {
        name += " · " + DFT.t("map.floors." + s.floor);
      }
      main.appendChild(DFT.el("strong", null, name));
      main.appendChild(DFT.el("span", "muted", i === 0
        ? DFT.t("tools.leg_first")
        : DFT.t("tools.leg_label", { n: DFT.fmtNum(s.legPct) })));
      li.appendChild(main);
      list.appendChild(li);
    });
    root.appendChild(list);
    var open = document.getElementById("route-open-map");
    open.href = "ops-" + p.map + ".html";
    open.textContent = DFT.t("tools.open_map",
      { map: DFT.t(MAP_NAME_KEY[p.map] || "maps.zero_dam") });
  }


  /* ---------- route map drawing + PNG export ---------- */

  function loadTile(url) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.crossOrigin = "anonymous";
      img.referrerPolicy = "no-referrer";
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = url;
    });
  }

  /* Draw map tiles (zoom 2) cropped to bounds, then the route
     polyline + numbered pins. When `exportMode`, a header and a
     stop legend are added so the downloaded PNG stands alone.
     Tile failures (offline) leave the dark background and the
     route still draws — the pins use marker coordinates, not
     the tiles. Returns a Promise resolving when drawn. */
  function drawRouteMap(canvas, p, plan, data, width, exportMode) {
    var bounds = data && data.bounds;
    var trans = data && data.transformation;
    var pts = plan.stops.map(function (s) {
      return projectStop(s, bounds, trans);
    });
    /* Crop to the route (min 38% of the map) so a compact loop
       is readable instead of five pins in one corner. */
    var view = { u0: 0, v0: 0, u1: 1, v1: 1 };
    var valid = pts.filter(Boolean);
    if (valid.length) {
      var us = valid.map(function (q) { return q.u; });
      var vs = valid.map(function (q) { return q.v; });
      var cu = (Math.min.apply(null, us) + Math.max.apply(null, us)) / 2;
      var cv = (Math.min.apply(null, vs) + Math.max.apply(null, vs)) / 2;
      var spanU = Math.max(0.38, (Math.max.apply(null, us) - Math.min.apply(null, us)) * 1.7);
      var spanV = Math.max(0.38, (Math.max.apply(null, vs) - Math.min.apply(null, vs)) * 1.7);
      var span = Math.min(1, Math.max(spanU, spanV));
      view.u0 = Math.min(Math.max(0, cu - span / 2), 1 - span);
      view.v0 = Math.min(Math.max(0, cv - span / 2), 1 - span);
      view.u1 = view.u0 + span; view.v1 = view.v0 + span;
    }
    var ratio = 1;
    if (bounds && trans) {
      var wpx = Math.abs(trans[0] * (bounds[1][1] - bounds[0][1]));
      var hpx = Math.abs(trans[2] * (bounds[1][0] - bounds[0][0]));
      if (wpx > 0) ratio = hpx / wpx;
    }
    var mapH = Math.round(width * Math.min(1.15, Math.max(0.55, ratio)));
    var headH = exportMode ? 150 : 0;
    var legendH = exportMode ? plan.stops.length * 56 + 96 : 0;
    canvas.width = width;
    canvas.height = headH + mapH + legendH;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#101418";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    function paintRoute() {
      var xy = pts.map(function (pt) {
        return pt ? { x: (pt.u - view.u0) / (view.u1 - view.u0) * width,
          y: headH + (pt.v - view.v0) / (view.v1 - view.v0) * mapH } : null;
      }).filter(Boolean);
      if (xy.length > 1) {
        ctx.beginPath();
        xy.forEach(function (pt, i) {
          if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
        });
        ctx.strokeStyle = "rgba(0,0,0,0.65)";
        ctx.lineWidth = Math.max(7, width / 110);
        ctx.lineJoin = "round"; ctx.lineCap = "round";
        ctx.stroke();
        ctx.strokeStyle = "#ff8a2a";
        ctx.lineWidth = Math.max(4, width / 170);
        ctx.stroke();
      }
      var r = Math.max(17, width / 42);
      xy.forEach(function (pt, i) {
        var stop = plan.stops[i];
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fillStyle = stop && stop.isExtract ? "#2fbf71" : "#ff8a2a";
        ctx.fill();
        ctx.lineWidth = 4; ctx.strokeStyle = "#101418"; ctx.stroke();
        ctx.fillStyle = "#14100a";
        ctx.font = "800 " + Math.round(r * 1.05) + "px system-ui, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(String(i + 1), pt.x, pt.y + 1);
      });
      if (!exportMode) return;
      var rtl = document.documentElement.lang === "fa";
      ctx.fillStyle = "#f5f0e8";
      ctx.textAlign = rtl ? "right" : "left";
      var tx = rtl ? width - 36 : 36;
      ctx.font = "800 44px system-ui, sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillText(DFT.t("tools.route_title") + " · " +
        DFT.t(MAP_NAME_KEY[p.map] || "maps.zero_dam"), tx, 52);
      ctx.font = "500 30px system-ui, sans-serif";
      ctx.fillStyle = "#c9c2b4";
      var date = new Date().toLocaleDateString(
        rtl ? "fa-IR" : "en-GB",
        { year: "numeric", month: "long", day: "numeric" });
      ctx.fillText(routeLabel(p) + " · " + date, tx, 108);
      var ly = headH + mapH + 44;
      plan.stops.forEach(function (s, i) {
        var name = DFT.t("map.names." + s.type);
        if (s.floor && s.floor !== "ground") {
          name += " · " + DFT.t("map.floors." + s.floor);
        }
        ctx.beginPath();
        ctx.arc(rtl ? width - 52 : 52, ly, 19, 0, Math.PI * 2);
        ctx.fillStyle = s.isExtract ? "#2fbf71" : "#ff8a2a";
        ctx.fill();
        ctx.fillStyle = "#14100a";
        ctx.font = "800 24px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(String(i + 1), rtl ? width - 52 : 52, ly + 1);
        ctx.fillStyle = "#f5f0e8";
        ctx.font = "600 31px system-ui, sans-serif";
        ctx.textAlign = rtl ? "right" : "left";
        ctx.fillText(name, rtl ? width - 92 : 92, ly);
        ly += 56;
      });
      ctx.fillStyle = "#9a937f";
      ctx.font = "500 24px system-ui, sans-serif";
      ctx.textAlign = rtl ? "right" : "left";
      ctx.fillText(DFT.t("tools.image_credit"), tx, ly + 6);
    }

    if (!data || !data.tile_template || !bounds || !trans) {
      paintRoute();
      return Promise.resolve(false);
    }
    var z = 2, scale = Math.pow(2, z), tile = data.tile_size || 512;
    var left = (trans[0] * bounds[0][1] + trans[1]) * scale;
    var right = (trans[0] * bounds[1][1] + trans[1]) * scale;
    var top = (trans[2] * bounds[0][0] + trans[3]) * scale;
    var bottom = (trans[2] * bounds[1][0] + trans[3]) * scale;
    if (right < left) { var tmp = left; left = right; right = tmp; }
    if (bottom < top) { var tmp2 = top; top = bottom; bottom = tmp2; }
    var jobs = [];
    for (var ty = Math.floor(top / tile); ty <= Math.floor(bottom / tile); ty++) {
      for (var tx2 = Math.floor(left / tile); tx2 <= Math.floor(right / tile); tx2++) {
        (function (tx2, ty) {
          var url = data.tile_template
            .replace("{z}", z).replace("{x}", tx2).replace("{y}", ty);
          jobs.push(loadTile(url).then(function (img) {
            if (!img) return false;
            ctx.drawImage(img,
              ((tx2 * tile - left) / (right - left) - view.u0) /
                (view.u1 - view.u0) * width,
              headH + ((ty * tile - top) / (bottom - top) - view.v0) /
                (view.v1 - view.v0) * mapH,
              tile / (right - left) / (view.u1 - view.u0) * width,
              tile / (bottom - top) / (view.v1 - view.v0) * mapH);
            return true;
          }));
        })(tx2, ty);
      }
    }
    return Promise.all(jobs).then(function (ok) {
      /* Slight dark veil so the orange route reads on bright tiles. */
      ctx.fillStyle = "rgba(10,12,14,0.18)";
      ctx.fillRect(0, headH, width, mapH);
      paintRoute();
      return ok.some(Boolean);
    });
  }

  function downloadRouteImage() {
    if (!currentRoute || !currentRoute.plan.stops.length) {
      DFT.showToast(DFT.t("tools.route_image_none"));
      return;
    }
    var canvas = document.createElement("canvas");
    drawRouteMap(canvas, currentRoute.params, currentRoute.plan,
      currentRoute.data, 1400, true).then(function () {
      canvas.toBlob(function (blob) {
        if (!blob) {
          DFT.showToast(DFT.t("tools.route_image_failed"));
          return;
        }
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "delta-force-route-" + currentRoute.params.map + ".png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        DFT.showToast(DFT.t("tools.route_image_saved"));
      }, "image/png");
    });
  }

  function renderRoute() {
    var p = routeParams();
    syncRouteUrl(p);
    var root = document.getElementById("route-result");
    var seq = ++routeSeq;
    function show(data) {
      if (seq !== routeSeq) return; /* a newer selection won */
      renderRouteResult(p,
        planRoute(data.markers, data.bounds, p.goal, p.time, p.risk), data);
    }
    if (mapCache[p.map]) { show(mapCache[p.map]); return; }
    root.textContent = "";
    root.appendChild(DFT.el("p", "muted", DFT.t("tools.route_loading")));
    DFT.fetchFeed("maps/" + p.map).then(function (result) {
      if (seq !== routeSeq) return;
      if (!result.data || !Array.isArray(result.data.markers)) {
        root.textContent = "";
        root.appendChild(DFT.stateBox("error",
          "tools.route_error_title", "tools.route_error_body", true));
        return;
      }
      mapCache[p.map] = result.data;
      show(result.data);
    });
  }

  function renderFavorites() {
    var root = document.getElementById("favorite-list");
    if (!root) return;
    root.textContent = "";
    var list = readList(ROUTE_KEY);
    if (!list.length) {
      root.appendChild(DFT.el("p", "muted tools-empty",
        DFT.t("tools.favorites_empty")));
      return;
    }
    list.forEach(function (p, idx) {
      var row = DFT.el("div", "tools-row");
      var main = DFT.el("div", "tools-row-main");
      main.appendChild(DFT.el("strong", null, routeLabel(p)));
      row.appendChild(main);
      var load = DFT.el("button", "btn btn-ghost tools-row-btn",
        DFT.t("tools.favorite_load"));
      load.type = "button";
      load.addEventListener("click", function () {
        routeSelects.map.value = p.map;
        routeSelects.goal.value = p.goal;
        routeSelects.time.value = String(p.time);
        routeSelects.risk.value = p.risk;
        renderRoute();
      });
      var del = DFT.el("button", "btn btn-ghost tools-row-btn",
        DFT.t("tools.favorite_delete"));
      del.type = "button";
      del.addEventListener("click", function () {
        var next = readList(ROUTE_KEY);
        next.splice(idx, 1);
        writeList(ROUTE_KEY, next);
        renderFavorites();
        DFT.showToast(DFT.t("tools.route_deleted"));
      });
      row.appendChild(load);
      row.appendChild(del);
      root.appendChild(row);
    });
  }

  function saveRoute() {
    var p = routeParams();
    var list = readList(ROUTE_KEY);
    var dup = list.some(function (f) {
      return f.map === p.map && f.goal === p.goal &&
        Number(f.time) === p.time && f.risk === p.risk;
    });
    if (dup) {
      DFT.showToast(DFT.t("tools.route_already_saved"));
      return;
    }
    p.ts = Date.now();
    list.unshift(p);
    writeList(ROUTE_KEY, list.slice(0, 30));
    renderFavorites();
    DFT.showToast(DFT.t("tools.route_saved"));
  }

  /* Shared route link (?map=&goal=&time=&risk=): every value is
     checked against the allowed set, so a hand-edited link can
     only ever select a real map/goal/time/risk. */
  function applyUrlParams() {
    var q;
    try { q = new URLSearchParams(window.location.search); }
    catch (e) { return; }
    if (MAPS.indexOf(q.get("map")) !== -1) {
      routeSelects.map.value = q.get("map");
    }
    if (GOALS.indexOf(q.get("goal")) !== -1) {
      routeSelects.goal.value = q.get("goal");
    }
    if (TIMES.indexOf(Number(q.get("time"))) !== -1) {
      routeSelects.time.value = q.get("time");
    }
    if (RISKS.indexOf(q.get("risk")) !== -1) {
      routeSelects.risk.value = q.get("risk");
    }
  }

  function renderAll() {
    renderCalc();
    renderScenarios();
    renderRoute();
    renderFavorites();
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (!document.getElementById("calc-loot")) return;
    calcInputs = {
      loot: document.getElementById("calc-loot"),
      gear: document.getElementById("calc-gear"),
      other: document.getElementById("calc-other")
    };
    routeSelects = {
      map: document.getElementById("route-map"),
      goal: document.getElementById("route-goal"),
      time: document.getElementById("route-time"),
      risk: document.getElementById("route-risk")
    };
    try {
      var saved = JSON.parse(localStorage.getItem(CALC_KEY) || "null");
      if (saved) {
        calcInputs.loot.value = saved.loot || "";
        calcInputs.gear.value = saved.gear || "";
        calcInputs.other.value = saved.other || "";
      }
    } catch (e) { /* private mode / corrupt value: start empty */ }
    applyUrlParams();
    ["loot", "gear", "other"].forEach(function (k) {
      calcInputs[k].addEventListener("input", renderCalc);
    });
    document.getElementById("scenario-save")
      .addEventListener("click", saveScenario);
    ["map", "goal", "time", "risk"].forEach(function (k) {
      routeSelects[k].addEventListener("change", renderRoute);
    });
    document.getElementById("route-save")
      .addEventListener("click", saveRoute);
    var dl = document.getElementById("route-download");
    if (dl) dl.addEventListener("click", downloadRouteImage);
    document.getElementById("route-copy")
      .addEventListener("click", function () {
        syncRouteUrl(routeParams());
        DFT.copyText(window.location.href, DFT.t("tools.link_copied"));
      });
    DFT.ready.then(renderAll);
    var prior = DFT.onLanguageChange;
    DFT.onLanguageChange = function () {
      if (typeof prior === "function") prior();
      if (document.getElementById("calc-loot")) renderAll();
    };
  });
})();
