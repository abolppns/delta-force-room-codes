/* Delta Watch — generic interactive-map engine (Phase 9).
   Generalizes the Zero Dam map (Leaflet 1.9.4, vendored locally in
   assets/leaflet/). One engine serves every Operations map: a hub page
   includes Leaflet + this file and has <div id="map" data-map="<slug>">;
   the engine fetches data/maps/<slug>.json and builds the map from it.
   Tile/sprite/overlay URLs live in the data file (cdn.th.gl, the
   documented hotlink — the tile set is far too large to vendor), so no
   third-party URL appears in this file. All user-facing strings come
   from i18n map.* keys via DFT.t() — there is no second i18n table.
   Behavior matches the Zero Dam map: floor switcher, search + fly-to
   with auto floor switch, category toggles, route drawing with live
   distance, valuable-only filter, fit button, popups built with
   createElement/textContent only. No cheats, no game-file access,
   no backend. */

"use strict";

(function () {
  var DFT = window.DFT;

  /* ---------- data (fetched per map in init) ---------- */

  var ICONS = null;      // type -> [x, y, w, h] in the sprite
  var SPRITE = null;
  var SPRITE_SIZE = null; // [width, height] of the sprite image
  var TILE = null;
  var BOUNDS = null;
  var TRANS = null;
  var MARKERS = null;    // [type, lat, lng, group, floor]
  var OVERLAYS = null;   // floor -> [{url, bounds, label}]
  var VALUABLE = null;   // Set of marker types
  var GROUPS = null;     // group ids, in layer-control order
  var FLOORS = null;     // floor ids, ground first
  var TILE_OPTS = null;  // {tileSize, minNativeZoom, maxNativeZoom}
  var MIN_ZOOM = -5;
  var MAX_ZOOM = 12;

  /* ---------- i18n (all strings via DFT.t("map.*")) ---------- */

  /* DFT.t() returns the key itself when a string is missing; fall back
     to the raw type id so a missing translation never shows a key. */
  function nameFor(type) {
    var key = "map.names." + type;
    var s = DFT.t(key);
    return s === key ? type : s;
  }

  function groupName(group) {
    var key = "map.groups." + group;
    var s = DFT.t(key);
    return s === key ? group : s;
  }

  function floorName(floor) {
    var key = "map.floors." + floor;
    var s = DFT.t(key);
    return s === key ? floor : s;
  }

  function isFa() { return DFT.lang === "fa"; }

  /* New strings whose i18n keys do not exist yet: try the key first
     (so adding it to fa/en.json later just works), else fall back to
     the inline fa/en text. Keys needed: tools.route_line_note (shared
     with the tools route planner). */
  function tOr(key, fa, en) {
    var s = DFT.t(key);
    return s === key ? (isFa() ? fa : en) : s;
  }

  /* ---------- state ---------- */

  var valuableOnly = true; // clean start (Spider, 2026-12-12)
  var routeMode = false;
  var routePts = [];
  var routeLine = null;
  var routeWpMarkers = [];
  var currentFloor = "ground";
  var groupOn = {};
  var switchingFloor = false; // guards groupOn while setFloor moves layers
  var markerObjs = [];
  var pinnedMarker = null; /* search go-to marker added outside its group */
  var map = null;
  var dimRect = null;
  var planLayer = null;
  var floorGroups = {}; // floor -> group -> layerGroup
  var chipsBox = null;
  var clusterLayer = null;
  var highlightMarker = null;

  /* ---------- map setup ---------- */

  /* Marker sprite scale by zoom. At fit-bounds zoom on a phone the
     whole map is ~360px wide, so the old fixed 0.5 scale (~32px
     icons, hundreds of them) merged into one white blob covering
     the map centre (Spider, 2026-12-12). Icons shrink at low zoom
     and reach full size once zoomed in; the tap target (.mk-hit)
     never drops below 36px, so markers stay tappable. */
  function iconScale() {
    var z = map ? map.getZoom() : 0;
    if (z >= 2) return 0.5;
    if (z >= 1) return 0.36;
    if (z >= 0) return 0.26;
    return 0.19;
  }

  function iconFor(type) {
    var r = ICONS && ICONS[type];
    if (!Array.isArray(r) || r.length < 4 || !SPRITE ||
        !Array.isArray(SPRITE_SIZE)) {
      /* Unknown/malformed icon entry: a plain hit box, never a crash
         that takes the whole map down with it. */
      var empty = document.createElement("div");
      empty.className = "mk-hit";
      empty.style.width = "44px";
      empty.style.height = "44px";
      return L.divIcon({ className: "", html: empty,
        iconSize: [44, 44], iconAnchor: [22, 22] });
    }
    var k = iconScale();
    var w = Math.round(r[2] * k);
    var h = Math.round(r[3] * k);
    // 44px touch target (audit M4); the sprite stays its own size.
    var hit = Math.max(44, w, h);
    var wrap = document.createElement("div");
    wrap.className = "mk-hit";
    wrap.style.width = hit + "px";
    wrap.style.height = hit + "px";
    var div = document.createElement("div");
    div.className = "mk";
    div.style.width = w + "px";
    div.style.height = h + "px";
    div.style.backgroundImage = "url(" + SPRITE + ")";
    div.style.backgroundSize = (SPRITE_SIZE[0] * k) + "px " +
      (SPRITE_SIZE[1] * k) + "px";
    div.style.backgroundPosition = (-r[0] * k) + "px " + (-r[1] * k) + "px";
    wrap.appendChild(div);
    return L.divIcon({
      className: "",
      html: wrap,
      iconSize: [hit, hit],
      iconAnchor: [Math.round(hit / 2), Math.round(hit / 2)]
    });
  }

  /* Re-scale every marker when the zoom crosses a scale band. */
  var lastIconScale = null;
  function refreshMarkerIcons() {
    var k = iconScale();
    if (k === lastIconScale) return;
    lastIconScale = k;
    markerObjs.forEach(function (m) {
      if (m) m.setIcon(iconFor(m._vtype));
    });
  }

  function popupContent(type, floor, group) {
    var box = document.createElement("div");
    box.appendChild(DFT.el("b", null, nameFor(type)));
    /* Always say which category and floor this marker is, ground
       included: a bare type name repeated across the map (e.g. many
       high-value markers) tells the player nothing about this one. */
    var meta = [];
    if (group) meta.push(groupName(group));
    if (floor) {
      meta.push(floor === "ground" ? floorName(floor)
        : DFT.t("map.indoor") + " \u2014 " + floorName(floor));
    }
    if (meta.length) {
      box.appendChild(document.createElement("br"));
      box.appendChild(document.createTextNode(meta.join(" \u00b7 ")));
    }
    return box;
  }

  /* Accessible name for a marker (audit M4): Leaflet markers are
     role=button, and an unnamed one is announced as just "button".
     The title gives the type, category and floor. */
  function markerLabel(type, floor, group) {
    var parts = [nameFor(type)];
    if (group) parts.push(groupName(group));
    if (floor && floor !== "ground") parts.push(floorName(floor));
    return parts.filter(Boolean).join(" \u00b7 ");
  }

  function buildMarkers() {
    FLOORS.forEach(function (f) { floorGroups[f] = {}; });
    MARKERS.forEach(function (r, i) {
      var type = r[0], lat = r[1], lng = r[2], group = r[3], floor = r[4];
      if (!floorGroups[floor]) floorGroups[floor] = {};
      if (!floorGroups[floor][group]) floorGroups[floor][group] = L.layerGroup();
      var m = L.marker([lat, lng], { icon: iconFor(type),
        title: markerLabel(type, floor, group) });
      m._vtype = type;
      m._vgroup = floorGroups[floor][group];
      m.bindPopup(function () { return popupContent(type, floor, group); });
      m.on("click", function (e) {
        if (routeMode) {
          addWaypoint(m.getLatLng());
          if (e.originalEvent) e.originalEvent.stopPropagation();
        }
      });
      floorGroups[floor][group].addLayer(m);
      markerObjs[i] = m;
    });
  }

  /* ---------- layer control (rebuilt on language / floor change) ---------- */

  function floorCount(floor) {
    var n = 0;
    MARKERS.forEach(function (r) { if (r[4] === floor) n++; });
    return n;
  }

  /* Chip counts are the group's real size on this floor, never the
     valuable-only subset: with valuable-only on, every loot chip
     read "(0)" even though the map holds dozens of loot markers
     (Spider's screenshots, 2026-12-27), so the categories looked
     empty and miscategorized. */
  function groupCount(floor, group) {
    var n = 0;
    MARKERS.forEach(function (r) {
      if (r[4] === floor && r[3] === group) n++;
    });
    return n;
  }

  function groupValuableCount(floor, group) {
    var n = 0;
    MARKERS.forEach(function (r) {
      if (r[4] === floor && r[3] === group && VALUABLE.has(r[0])) n++;
    });
    return n;
  }

  /* Category chips row (replaces Leaflet's white layers panel;
     reference-site pattern: th.gl / deltaforcetools.gg filter chips,
     design language only). One toggle chip per group + floor plan. */
  function buildCategoryChips() {
    if (!chipsBox) {
      chipsBox = document.createElement("div");
      chipsBox.className = "map-chips";
      chipsBox.setAttribute("role", "group");
      document.querySelector(".map-wrap").appendChild(chipsBox);
    }
    chipsBox.setAttribute("aria-label", DFT.t("map.categories"));
    chipsBox.textContent = "";
    GROUPS.forEach(function (g) {
      if (!floorGroups[currentFloor][g]) return;
      var chip = document.createElement("button");
      chip.type = "button";
      chip.className = "map-chip" + (groupOn[g] ? " on" : "");
      chip.setAttribute("aria-pressed", groupOn[g] ? "true" : "false");
      chip.appendChild(document.createTextNode(groupName(g) + " "));
      chip.appendChild(DFT.el("span", "ct",
        "(" + fmtNum(groupCount(currentFloor, g)) + ")"));
      chip.addEventListener("click", function () {
        /* Tapping a category that valuable-only is hiding entirely
           (every loot group) is an explicit "show me these": drop
           the valuable-only filter and keep the group on, instead
           of toggling an already-invisible group off. */
        if (valuableOnly && groupOn[g] &&
            groupCount(currentFloor, g) > 0 &&
            groupValuableCount(currentFloor, g) === 0) {
          valuableOnly = false;
          applyValuable();
          return;
        }
        groupOn[g] = !groupOn[g];
        syncMarkerLayers();
        buildCategoryChips();
      });
      chipsBox.appendChild(chip);
    });
    if (currentFloor !== "ground") {
      var plan = document.createElement("button");
      plan.type = "button";
      var planOn = map.hasLayer(planLayer);
      plan.className = "map-chip" + (planOn ? " on" : "");
      plan.setAttribute("aria-pressed", planOn ? "true" : "false");
      plan.textContent = DFT.t("map.plan");
      plan.addEventListener("click", function () {
        if (map.hasLayer(planLayer)) map.removeLayer(planLayer);
        else planLayer.addTo(map);
        buildCategoryChips();
      });
      chipsBox.appendChild(plan);
    }
  }

  /* ---------- clustering / declutter at low zoom ----------
     Below zoom 1 individual markers merge into numeric cluster
     badges (grid cells in screen space); tapping a badge zooms in
     and the cluster expands. At zoom >= 1 real markers show,
     scaled by iconScale(). Valuable-only + category chips + floor
     all feed the cluster counts, so badges never lie. */
  function clustered() { return map && map.getZoom() < 1; }

  function visibleMarkerRows() {
    return MARKERS.filter(function (r) {
      return r[4] === currentFloor && groupOn[r[3]] &&
        (!valuableOnly || VALUABLE.has(r[0]));
    });
  }

  function buildClusters() {
    if (!clusterLayer) clusterLayer = L.layerGroup();
    clusterLayer.clearLayers();
    /* 44px cells (was 64): at the fit-whole-map zoom on a phone the
       valuable markers of the sparse maps (Layali Grove: 67 of 96,
       spread over the central ~45% of the map) collapsed into a
       handful of badges and read as "only one marker on the map".
       Smaller cells keep the counts honest and visibly spread out,
       and a cell holding a single marker shows that real marker
       (icon + popup) instead of a badge that just says "1". */
    var cell = 44;
    var cells = {};
    visibleMarkerRows().forEach(function (r) {
      var pt = map.latLngToContainerPoint([r[1], r[2]]);
      var key = Math.floor(pt.x / cell) + ":" + Math.floor(pt.y / cell);
      if (!cells[key]) cells[key] = [];
      cells[key].push(r);
    });
    Object.keys(cells).forEach(function (key) {
      var rows = cells[key];
      if (rows.length === 1) {
        var r = rows[0];
        var single = L.marker([r[1], r[2]], { icon: iconFor(r[0]),
          title: markerLabel(r[0], r[4], r[3]) });
        single.bindPopup(function () {
          return popupContent(r[0], r[4], r[3]);
        });
        single.on("click", function (e) {
          if (routeMode) {
            addWaypoint(single.getLatLng());
            if (e.originalEvent) e.originalEvent.stopPropagation();
          }
        });
        clusterLayer.addLayer(single);
        return;
      }
      var lat = 0, lng = 0;
      rows.forEach(function (r) { lat += r[1]; lng += r[2]; });
      lat /= rows.length; lng /= rows.length;
      var n = rows.length;
      var size = n >= 50 ? 52 : n >= 15 ? 44 : 38;
      var badge = document.createElement("div");
      badge.className = "cluster-badge";
      badge.style.width = size + "px";
      badge.style.height = size + "px";
      badge.style.lineHeight = (size - 4) + "px";
      badge.textContent = fmtNum(n);
      var m = L.marker([lat, lng], {
        title: fmtNum(n),
        icon: L.divIcon({ className: "", html: badge,
          iconSize: [size, size],
          iconAnchor: [Math.round(size / 2), Math.round(size / 2)] })
      });
      m.on("click", function () {
        map.flyTo([lat, lng], Math.min(map.getZoom() + 2, MAX_ZOOM),
          { duration: 0.7 });
      });
      clusterLayer.addLayer(m);
    });
  }

  /* Single source of truth for what is on the map: cluster badges
     at low zoom, group layers otherwise. */
  function syncMarkerLayers() {
    if (!map) return;
    /* The pinned search marker duplicates its cluster/group marker
       after any re-sync; drop it so counts and icons stay honest. */
    if (pinnedMarker) { map.removeLayer(pinnedMarker); pinnedMarker = null; }
    if (clustered()) {
      GROUPS.forEach(function (g) {
        var lg = floorGroups[currentFloor][g];
        if (lg) map.removeLayer(lg);
      });
      buildClusters();
      if (!map.hasLayer(clusterLayer)) clusterLayer.addTo(map);
    } else {
      if (clusterLayer) map.removeLayer(clusterLayer);
      GROUPS.forEach(function (g) {
        var lg = floorGroups[currentFloor][g];
        if (!lg) return;
        if (groupOn[g]) { if (!map.hasLayer(lg)) map.addLayer(lg); }
        else map.removeLayer(lg);
      });
    }
  }

  /* ---------- floor switcher ---------- */

  function updateFloorButtons() {
    var title = document.querySelector(".floorctl .ft");
    if (title) title.textContent = DFT.t("map.floor");
    document.querySelectorAll(".floorctl button").forEach(function (b) {
      var f = b.getAttribute("data-floor");
      b.classList.toggle("on", f === currentFloor);
      b.textContent = "";
      b.appendChild(document.createTextNode(floorName(f) + " "));
      b.appendChild(DFT.el("span", "ct", "(" + fmtNum(floorCount(f)) + ")"));
    });
  }

  function setFloor(f) {
    currentFloor = f;
    switchingFloor = true;
    Object.keys(floorGroups).forEach(function (fl) {
      Object.keys(floorGroups[fl]).forEach(function (g) {
        map.removeLayer(floorGroups[fl][g]);
      });
    });
    switchingFloor = false;
    planLayer.clearLayers();
    (OVERLAYS[f] || []).forEach(function (o) {
      // Same hotlink protection as the tiles (bug 34): the floor-plan
      // images live under /map-tiles/ and 403 with our Referer. Leaflet
      // 1.9.4 ImageOverlay has no referrerPolicy option, so hand it an
      // <img> whose policy is already set — it uses the element as-is
      // and does not reassign src — instead of a URL string.
      var planImg = document.createElement("img");
      planImg.referrerPolicy = "no-referrer";
      planImg.src = o.url;
      L.imageOverlay(planImg,
        [[o.bounds[0][0], o.bounds[0][1]], [o.bounds[1][0], o.bounds[1][1]]],
        { opacity: 0.9 }).addTo(planLayer);
    });
    if (f === "ground") {
      map.removeLayer(dimRect);
      map.removeLayer(planLayer);
    } else {
      dimRect.addTo(map);
      planLayer.addTo(map);
    }
    syncMarkerLayers();
    buildCategoryChips();
    updateFloorButtons();
  }

  function addFloorControl() {
    var floorCtl = L.control({ position: "bottomright" });
    floorCtl.onAdd = function () {
      var d = L.DomUtil.create("div", "floorctl");
      /* Single-floor maps (AZ3, Brakkesh, ...) get no switcher at
         all — one button that does nothing is just clutter. */
      if (!FLOORS || FLOORS.length < 2) d.style.display = "none";
      d.appendChild(DFT.el("div", "ft", DFT.t("map.floor")));
      FLOORS.forEach(function (f) {
        var b = document.createElement("button");
        b.type = "button";
        b.setAttribute("data-floor", f);
        b.addEventListener("click", function () { setFloor(f); });
        d.appendChild(b);
      });
      L.DomEvent.disableClickPropagation(d);
      L.DomEvent.disableScrollPropagation(d);
      return d;
    };
    floorCtl.addTo(map);
  }

  /* ---------- search ---------- */

  var searchBox = null;
  var resultsBox = null;

  function typeSearchText(type) {
    // "c_bird_nest" -> "bird nest": lets an English query match while
    // the UI is Persian (the other language's display name is not
    // available through DFT.t, so the type id is the cross-language key).
    return type.replace(/^c_/, "").replace(/_/g, " ");
  }

  /* Persian/Arabic spelling variants must match each other:
     Arabic ي/ك vs Persian ی/ک, and ZWNJ vs space (e.g. «آشیانه‌پرنده»
     typed with a space). Applied to both query and haystack. */
  function normalizeSearch(text) {
    return String(text || "").toLowerCase()
      .replace(/\u064a/g, "\u06cc")   /* ي -> ی */
      .replace(/\u0643/g, "\u06a9")   /* ك -> ک */
      .replace(/[\u200c\u00a0]/g, " ") /* ZWNJ / NBSP -> space */
      .replace(/\s+/g, " ").trim();
  }

  function renderSearch() {
    if (!searchBox || !resultsBox) return;
    var q = normalizeSearch(searchBox.value);
    if (!q) {
      resultsBox.style.display = "none";
      resultsBox.textContent = "";
      return;
    }
    var hits = [];
    MARKERS.forEach(function (r, i) {
      var nm = normalizeSearch(nameFor(r[0]));
      var typed = normalizeSearch(typeSearchText(r[0]));
      if (nm.indexOf(q) !== -1 || typed.indexOf(q) !== -1 ||
        normalizeSearch(r[0]).indexOf(q) !== -1) hits.push(i);
    });
    hits = hits.slice(0, 30);
    resultsBox.textContent = "";
    if (!hits.length) {
      resultsBox.appendChild(DFT.el("div", "nr", DFT.t("map.no_results")));
    } else {
      hits.forEach(function (i) {
        var r = MARKERS[i];
        /* Real <button>: keyboard-focusable/activatable. CSS editor:
           .map-search-result needs display:block;width:100%;
           min-height:44px;text-align:start (rows were divs). */
        var row = document.createElement("button");
        row.type = "button";
        row.className = "map-search-result";
        row.setAttribute("data-i", String(i));
        row.appendChild(document.createTextNode(nameFor(r[0]) + " "));
        row.appendChild(DFT.el("span", "fl",
          floorName(r[4])));
        resultsBox.appendChild(row);
      });
    }
    resultsBox.style.display = "block";
  }

  /* Pulsing ring on the searched marker (static under
     prefers-reduced-motion via map.css). */
  var highlightSeq = 0;
  function highlightAt(lat, lng) {
    var seq = ++highlightSeq;
    if (highlightMarker) map.removeLayer(highlightMarker);
    var ring = document.createElement("div");
    ring.className = "mk-highlight";
    highlightMarker = L.marker([lat, lng], {
      interactive: false,
      icon: L.divIcon({ className: "", html: ring,
        iconSize: [54, 54], iconAnchor: [27, 27] })
    }).addTo(map);
    setTimeout(function () {
      /* A newer search replaced the ring: its timer must not
         remove the new one early. */
      if (seq !== highlightSeq) return;
      if (highlightMarker) { map.removeLayer(highlightMarker); highlightMarker = null; }
    }, 4500);
  }

  /* One go-to sequence for a marker row, shared by the search
     results and the ?focus= deep link: switch to the marker's
     floor, turn its group on, drop the valuable-only filter when
     it would hide the marker, fly to it, ring it, open its popup. */
  function goToMarker(i) {
    var r = MARKERS[i];
    if (!r) return;
    if (r[4] !== currentFloor) setFloor(r[4]);
    if (!groupOn[r[3]]) groupOn[r[3]] = true;
    if (valuableOnly && !VALUABLE.has(r[0])) {
      valuableOnly = false;
      applyValuable();
    }
    buildCategoryChips();
    syncMarkerLayers();
    map.flyTo([r[1], r[2]], 3, { duration: 0.8 });
    highlightAt(r[1], r[2]);
    /* Open after the fly actually ends: a fixed timer raced the
       moveend layer sync, which removed/re-added the group layer
       and closed (or pre-empted) the popup on slower phones. */
    var opened = false;
    var openIt = function () {
      if (opened) return;
      opened = true;
      var m = markerObjs[i];
      if (!m) return;
      if (!map.hasLayer(m)) { m.addTo(map); pinnedMarker = m; }
      m.openPopup();
    };
    map.once("moveend", openIt);
    setTimeout(openIt, 1800);
  }

  function wireSearch() {
    searchBox = document.getElementById("search");
    resultsBox = document.getElementById("results");
    searchBox.addEventListener("input", renderSearch);
    searchBox.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        var first = resultsBox.querySelector("[data-i]");
        if (first) first.click();
      }
    });
    resultsBox.addEventListener("click", function (e) {
      var row = e.target.closest("[data-i]");
      if (!row) return;
      var i = parseInt(row.getAttribute("data-i"), 10);
      resultsBox.style.display = "none";
      searchBox.blur();
      goToMarker(i);
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".map-card")) resultsBox.style.display = "none";
    });
  }

  /* ---------- route drawing ---------- */

  // Map units are game centimeters: 100 units = 1 m (calibrated against
  // published spawn-to-vault distances: 180-220 / 280-320 / 350-400 / 420-480 m)
  function fmtNum(n) {
    if (DFT.fmtNum) return DFT.fmtNum(n);
    if (!isFa()) return String(n);
    return String(n).replace(/\d/g, function (d) { return "\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9"[d]; });
  }

  function fmtDist(m) {
    if (m >= 1000) {
      var s = String(Math.round(m / 1000 * 100) / 100);
      return fmtNum(s) + (isFa() ? " \u06a9\u06cc\u0644\u0648\u0645\u062a\u0631" : " km");
    }
    return fmtNum(Math.round(m)) + (isFa() ? " \u0645\u062a\u0631" : " m");
  }

  function routeDistance() {
    var total = 0;
    for (var i = 1; i < routePts.length; i++) {
      total += Math.hypot(routePts[i].lat - routePts[i - 1].lat,
        routePts[i].lng - routePts[i - 1].lng);
    }
    return total / 100;
  }

  function updateRoutePanel() {
    var info = document.getElementById("routeInfo");
    if (!info) return;
    info.textContent = fmtNum(routePts.length) + " " + DFT.t("map.points") +
      " \u00b7 " + DFT.t("map.distance") + " " + fmtDist(routeDistance()) +
      " \u00b7 " + tOr("tools.route_line_note",
        "خط‌چین فقط ترتیب پیشنهادی نقطه‌هاست، نه مسیر قابل عبور",
        "Dashed line = suggested order of points, not a walkable path");
    document.getElementById("routeBar").style.display = routeMode ? "block" : "none";
    document.getElementById("routeBtn").classList.toggle("on", routeMode);
  }

  function wpIcon(n) {
    var div = document.createElement("div");
    div.className = "wp";
    div.style.width = "26px";
    div.style.height = "26px";
    div.style.lineHeight = "22px";
    div.style.fontSize = "13px";
    div.textContent = fmtNum(n);
    return L.divIcon({
      className: "",
      html: div,
      iconSize: [26, 26],
      iconAnchor: [13, 13]
    });
  }

  function rebuildRoute() {
    if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
    routeWpMarkers.forEach(function (w) { map.removeLayer(w); });
    routeWpMarkers = [];
    if (routePts.length) {
      /* Dotted, never solid: this is the suggested order between
         points, not a walkable path — a solid straight line reads
         as "walk through this building/water" (friend audit). */
      routeLine = L.polyline(routePts,
        { color: "#ffd76a", weight: 5, opacity: 0.95,
          dashArray: "1 12", lineCap: "round" }).addTo(map);
      routePts.forEach(function (p, idx) {
        var w = L.marker(p, { icon: wpIcon(idx + 1) });
        w.on("click", function (e) {
          routePts.splice(idx, 1);
          rebuildRoute();
          if (e.originalEvent) e.originalEvent.stopPropagation();
        });
        w.addTo(map);
        routeWpMarkers.push(w);
      });
    }
    updateRoutePanel();
  }

  function addWaypoint(ll) {
    routePts.push(L.latLng(ll.lat, ll.lng));
    rebuildRoute();
  }

  function setRouteMode(on) {
    routeMode = on;
    updateRoutePanel();
  }

  function wireRoute() {
    map.on("click", function (e) { if (routeMode) addWaypoint(e.latlng); });
    document.getElementById("routeBtn").addEventListener("click",
      function () { setRouteMode(!routeMode); });
    document.getElementById("undoBtn").addEventListener("click",
      function () { routePts.pop(); rebuildRoute(); });
    document.getElementById("clearRouteBtn").addEventListener("click",
      function () { routePts = []; rebuildRoute(); setRouteMode(false); });
    document.getElementById("doneRouteBtn").addEventListener("click",
      function () { setRouteMode(false); });
  }

  /* ---------- valuable-only filter ---------- */

  function applyValuable() {
    markerObjs.forEach(function (m) {
      if (!m) return;
      if (valuableOnly) {
        if (!VALUABLE.has(m._vtype)) m._vgroup.removeLayer(m);
      } else {
        m._vgroup.addLayer(m);
      }
    });
    syncMarkerLayers();
    buildCategoryChips();
    document.getElementById("valBtn").classList.toggle("on", valuableOnly);
  }

  /* ---------- language change (site shell owns the toggle) ---------- */

  function onLanguageChange() {
    buildCategoryChips();
    syncMarkerLayers();
    var fs = document.getElementById("fsBtn");
    if (fs) { fs.title = DFT.t("map.fullscreen"); fs.setAttribute("aria-label", DFT.t("map.fullscreen")); }
    updateFloorButtons();
    updateRoutePanel();
    renderSearch();
  }

  /* Fullscreen map for mobile: native Fullscreen API where
     available, pseudo-fullscreen class as fallback (iOS Safari).
     Leaflet needs invalidateSize after either transition. */
  function addFullscreenButton() {
    var btns = document.querySelector(".map-sidebtns");
    if (!btns || document.getElementById("fsBtn")) return;
    var b = document.createElement("button");
    b.type = "button";
    b.id = "fsBtn";
    b.className = "map-sbtn";
    b.textContent = "\u26f6";
    b.title = DFT.t("map.fullscreen");
    b.setAttribute("aria-label", DFT.t("map.fullscreen"));
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", function () {
      var wrap = document.querySelector(".map-wrap");
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else if (wrap.requestFullscreen) {
        wrap.requestFullscreen().catch(function () {
          wrap.classList.toggle("map-pseudo-fs");
          afterFsChange();
        });
      } else {
        wrap.classList.toggle("map-pseudo-fs");
        afterFsChange();
      }
    });
    btns.appendChild(b);
    document.addEventListener("fullscreenchange", afterFsChange);
    function afterFsChange() {
      var wrap = document.querySelector(".map-wrap");
      var on = !!document.fullscreenElement ||
        wrap.classList.contains("map-pseudo-fs");
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      setTimeout(function () { map.invalidateSize(); syncMarkerLayers(); }, 120);
    }
  }

  /* ---------- init ---------- */

  /* A data file is usable when it carries the tile config, the sprite
     (with its pixel size, for the icon background-size), the bounds,
     the transformation and at least one marker. */
  function dataUsable(data) {
    return !!data && !!data.tile_template && !!data.sprite &&
      Array.isArray(data.sprite_size) && data.sprite_size.length === 2 &&
      Array.isArray(data.bounds) && data.bounds.length === 2 &&
      Array.isArray(data.transformation) && data.transformation.length === 4 &&
      Array.isArray(data.markers) && data.markers.length > 0 &&
      Array.isArray(data.floors) && data.floors.length > 0 &&
      Array.isArray(data.groups) && data.groups.length > 0 &&
      !!data.icons && typeof data.icons === "object" &&
      data.sprite_size.every(function (n) {
        return typeof n === "number" && n > 0;
      }) &&
      data.markers.every(function (r) {
        return Array.isArray(r) && r.length >= 5 &&
          typeof r[1] === "number" && typeof r[2] === "number";
      });
  }

  /* Load this map's data file, then build the map. On failure (offline
     with nothing cached, or a bad slug) show an error box instead of
     a grey pane. The slug comes from #map's data-map attribute, so a
     hub page needs no JavaScript of its own to pick a map. */
  function init() {
    var el = document.getElementById("map");
    var slug = el ? el.getAttribute("data-map") : null;
    if (!slug) {
      el.textContent = "";
      el.appendChild(DFT.stateBox("error", "map.error_title", "map.error_body", true));
      return;
    }
    DFT.fetchFeed("maps/" + slug).then(function (result) {
      var data = result.data;
      if (!dataUsable(data)) {
        el.textContent = "";
        el.appendChild(DFT.stateBox("error", "map.error_title", "map.error_body", true));
        return;
      }
      TILE = data.tile_template;
      SPRITE = data.sprite;
      SPRITE_SIZE = data.sprite_size;
      BOUNDS = L.latLngBounds([[data.bounds[0][0], data.bounds[0][1]],
        [data.bounds[1][0], data.bounds[1][1]]]);
      TRANS = data.transformation;
      MARKERS = data.markers;
      OVERLAYS = data.overlays || {};
      VALUABLE = new Set(data.valuable || []);
      GROUPS = data.groups;
      FLOORS = data.floors;
      TILE_OPTS = {
        tileSize: data.tile_size || 512,
        minNativeZoom: data.min_native_zoom || 0,
        maxNativeZoom: data.max_native_zoom || 4
      };
      MIN_ZOOM = data.min_zoom;
      /* Cap zoom one level past the tiles' native zoom (Layali
         Grove / Brakkesh / Tide Prison native 2 -> max 3, Zero Dam /
         Space City native 4 -> max 5). The data's max_zoom 12 let
         players zoom until one upscaled, blurry tile filled the
         screen with a single marker in view and no new detail —
         the "over-zoomed, blurry, one marker" report. One level
         past native still helps precise taps; more is only blur. */
      MAX_ZOOM = Math.max(3, Math.min(data.max_zoom || 12,
        (data.max_native_zoom || 0) + 1));
      ICONS = data.icons;
      initMap();
    });
  }

  /* Fit the WHOLE map into the current container. Every map's
     bounds project to the same 512x512px square at zoom 0, so this
     is the same initial view on all six maps. zoomSnap 0.1 (set
     in initMap) is what makes it actually fill a phone screen:
     Leaflet's default integer snap floors the fit zoom, so on a
     ~360px-wide phone the whole map rendered 256px wide in the
     middle of a 440px+ tall box — small, soft-looking, and with
     the markers clustered into a few badges. */
  var userTouchedMap = false;
  function fitWholeMap() {
    if (!map || !BOUNDS) return;
    map.invalidateSize({ pan: false });
    map.fitBounds(BOUNDS, { padding: [8, 8], animate: false });
  }

  function initMap() {
    GROUPS.forEach(function (g) { groupOn[g] = true; });

    // NOTE (bug 34 investigation): th.gl's transformation maps game
    // coordinates to pixels in a 512px-wide world at zoom 0 (one 512px
    // tile per map) and is passed verbatim on purpose — Leaflet's
    // CRS.Simple scale is 2^zoom (NOT 256 * 2^zoom; that is the base
    // CRS), so no division is needed. Dividing the coefficients by 256
    // was tried and reverted: it shrinks the map to a 32px speck at
    // zoom 4 and the tile layer then loads only the north-west corner.
    var crs = L.extend({}, L.CRS.Simple, {
      transformation: new L.Transformation(TRANS[0], TRANS[1], TRANS[2], TRANS[3])
    });
    map = L.map("map", {
      crs: crs,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      maxBounds: BOUNDS,
      maxBoundsViscosity: 0.8,
      zoomControl: true,
      attributionControl: false,
      /* Fractional zoom so fitBounds fills the container instead
         of flooring to the next whole level (see fitWholeMap). */
      zoomSnap: 0.1,
      zoomDelta: 0.5
    });
    /* Any real interaction cancels the settle-refit below. */
    ["pointerdown", "wheel", "touchstart"].forEach(function (ev) {
      map.getContainer().addEventListener(ev, function () {
        userTouchedMap = true;
      }, { passive: true });
    });
    // Bug 34: cdn.th.gl hotlink-protects /map-tiles/ — a tile request
    // whose Referer is our site (or any non-th.gl host) is answered 403,
    // while the same URL with no Referer is 200 (verified with curl).
    // Leaflet sets the img referrerPolicy from this option, so the
    // browser sends no Referer and the CDN serves the tiles. The icon
    // sprite is not protected the same way (200 with our Referer), so
    // markers always loaded while the map stayed empty. Do not remove
    // this option: without it every tile 403s in a real browser.
    L.tileLayer(TILE, {
      tileSize: TILE_OPTS.tileSize,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      minNativeZoom: TILE_OPTS.minNativeZoom,
      maxNativeZoom: TILE_OPTS.maxNativeZoom,
      bounds: BOUNDS,
      noWrap: true,
      referrerPolicy: "no-referrer"
    }).addTo(map);
    fitWholeMap();

    // Dim pane for indoor floors (tiles dimmed, plan + markers stay bright)
    dimRect = L.rectangle(BOUNDS, {
      interactive: false,
      color: "transparent",
      fillColor: "#000",
      fillOpacity: 0.38,
      weight: 0
    });
    planLayer = L.layerGroup();

    buildMarkers();
    lastIconScale = iconScale();
    map.on("zoomend", refreshMarkerIcons);

    map.on("zoomend moveend", syncMarkerLayers);

    addFloorControl();
    wireSearch();
    wireRoute();

    document.getElementById("fitBtn").addEventListener("click",
      function () { fitWholeMap(); });
    document.getElementById("valBtn").addEventListener("click",
      function () { valuableOnly = !valuableOnly; applyValuable(); });

    /* Valuable-only starts ON (clean first view) — but never when
       it would hide nearly everything on the ground floor: if the
       valuable ground markers are under 5% of ground markers (or
       fewer than 8), start with the filter OFF so the first view
       is not an empty map. Checked against the real data this
       keeps the default ON on all six current maps (Layali Grove
       67/96 valuable; Space City 39/410 is the lowest share at
       ~9.5%), so it only guards future/sparser data. */
    var groundRows = MARKERS.filter(function (r) {
      return r[4] === "ground";
    });
    var groundValuable = groundRows.filter(function (r) {
      return VALUABLE.has(r[0]);
    }).length;
    if (groundValuable < 8 ||
        (groundRows.length &&
         groundValuable / groundRows.length < 0.05)) {
      valuableOnly = false;
    }
    setFloor("ground");
    applyValuable(); // valuable-only starts ON unless guarded above
    /* Four maps (Layali Grove, Tide Prison, Brakkesh, AZ3) have no
       loot-container markers in the source data at all — only
       locations. Say so plainly under the map instead of leaving
       the player to wonder where the loot filters went; never
       invent marker positions the source does not give. */
    var hasLoot = MARKERS.some(function (r) {
      return r[3].indexOf("loot_") === 0;
    });
    if (!hasLoot && !document.querySelector(".map-loot-note")) {
      var note = DFT.el("p", "foot-note map-loot-note",
        DFT.t("map.no_loot_markers"));
      note.setAttribute("data-i18n", "map.no_loot_markers");
      var wrapEl = document.querySelector(".map-wrap");
      if (wrapEl && wrapEl.parentNode) {
        wrapEl.parentNode.insertBefore(note, wrapEl.nextSibling);
      }
    }
    /* Focus deep link (locked-room guides + assistant, Phase 3):
       ?focus=<lat>,<lng> with optional &floor=<floor id>. The
       coordinates must be finite and inside the map bounds and
       the floor must be one of this map's floors — anything else
       is ignored, never trusted. When a marker row matches the
       coordinates (and the floor, when given), the full
       search-click sequence runs on it (setFloor, group on,
       flyTo, highlight, popup); otherwise the view pans to the
       point on the requested floor and rings it. */
    try {
      var params = new URLSearchParams(window.location.search);
      var focus = params.get("focus");
      var parts = focus ? focus.split(",").map(Number) : [];
      var floorParam = params.get("floor");
      var floor = floorParam && FLOORS.indexOf(floorParam) !== -1
        ? floorParam : null;
      var inBounds = parts.length === 2 && parts.every(isFinite) &&
        BOUNDS.contains([parts[0], parts[1]]);
      if (inBounds) {
        userTouchedMap = true; /* deep link owns the first view */
        var match = -1;
        MARKERS.forEach(function (r, i) {
          if (match !== -1) return;
          if (r[1] === parts[0] && r[2] === parts[1] &&
              (!floor || r[4] === floor)) match = i;
        });
        if (match !== -1) {
          goToMarker(match);
        } else {
          if (floor && floor !== currentFloor) setFloor(floor);
          valuableOnly = false;
          applyValuable();
          map.setView([parts[0], parts[1]],
                      Math.max(map.getZoom(), 2));
          highlightAt(parts[0], parts[1]);
        }
        var wrap = document.querySelector(".map-wrap");
        if (wrap) wrap.scrollIntoView({ behavior: "smooth",
                                        block: "center" });
      }
    } catch (e) { /* deep link is best-effort */ }
    /* The container can still change size right after init (banner
       image, fonts, scrollbar, rotation): refit the whole map once
       it settles, unless the player (or a ?focus= link) already
       took over the view. Without this the first fit can be
       computed against a stale size and open over-zoomed. */
    setTimeout(function () {
      if (!userTouchedMap) { fitWholeMap(); syncMarkerLayers(); }
    }, 350);
    addFullscreenButton();
    updateRoutePanel();
    /* hub.js registers its render on the same hook before the map
       data arrives; chain it instead of overwriting, so a language
       switch re-renders hub code/keycards AND the map controls. */
    var priorLanguageChange = DFT.onLanguageChange;
    DFT.onLanguageChange = function () {
      if (typeof priorLanguageChange === "function") {
        priorLanguageChange();
      }
      onLanguageChange();
    };
  }

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(init);
  });
})();
