/* Delta Force Tracker — generic interactive-map engine (Phase 9).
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

  /* ---------- state ---------- */

  var valuableOnly = false;
  var routeMode = false;
  var routePts = [];
  var routeLine = null;
  var routeWpMarkers = [];
  var currentFloor = "ground";
  var groupOn = {};
  var switchingFloor = false; // guards groupOn while setFloor moves layers
  var markerObjs = [];
  var map = null;
  var dimRect = null;
  var planLayer = null;
  var floorGroups = {}; // floor -> group -> layerGroup
  var layerControl = null;
  var layerToGroup = new Map();

  /* ---------- map setup ---------- */

  function iconFor(type) {
    var r = ICONS[type];
    var k = 0.5;
    var w = Math.round(r[2] * k);
    var h = Math.round(r[3] * k);
    var div = document.createElement("div");
    div.className = "mk";
    div.style.width = w + "px";
    div.style.height = h + "px";
    div.style.backgroundImage = "url(" + SPRITE + ")";
    div.style.backgroundSize = (SPRITE_SIZE[0] * k) + "px " +
      (SPRITE_SIZE[1] * k) + "px";
    div.style.backgroundPosition = (-r[0] * k) + "px " + (-r[1] * k) + "px";
    return L.divIcon({
      className: "",
      html: div,
      iconSize: [w, h],
      iconAnchor: [Math.round(w / 2), Math.round(h / 2)]
    });
  }

  function popupContent(type, floor) {
    var box = document.createElement("div");
    box.appendChild(DFT.el("b", null, nameFor(type)));
    box.appendChild(document.createElement("br"));
    var code = DFT.el("span", null, type);
    code.style.color = "#666";
    box.appendChild(code);
    if (floor !== "ground") {
      box.appendChild(document.createElement("br"));
      box.appendChild(document.createTextNode(
        DFT.t("map.indoor") + " \u2014 " + floorName(floor)));
    }
    return box;
  }

  function buildMarkers() {
    FLOORS.forEach(function (f) { floorGroups[f] = {}; });
    MARKERS.forEach(function (r, i) {
      var type = r[0], lat = r[1], lng = r[2], group = r[3], floor = r[4];
      if (!floorGroups[floor]) floorGroups[floor] = {};
      if (!floorGroups[floor][group]) floorGroups[floor][group] = L.layerGroup();
      var m = L.marker([lat, lng], { icon: iconFor(type) });
      m._vtype = type;
      m._vgroup = floorGroups[floor][group];
      m.bindPopup(function () { return popupContent(type, floor); });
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

  function groupCount(floor, group) {
    var n = 0;
    MARKERS.forEach(function (r) {
      if (r[4] === floor && r[3] === group &&
        (!valuableOnly || VALUABLE.has(r[0]))) n++;
    });
    return n;
  }

  function buildLayerControl() {
    if (layerControl) map.removeControl(layerControl);
    var overlays = {};
    GROUPS.forEach(function (g) {
      var lg = floorGroups[currentFloor][g];
      if (lg) {
        overlays[groupName(g) + " (" + groupCount(currentFloor, g) + ")"] = lg;
        layerToGroup.set(lg, g);
      }
    });
    overlays[DFT.t("map.plan")] = planLayer;
    layerControl = L.control.layers(null, overlays,
      { collapsed: false, position: "bottomleft" }).addTo(map);
  }

  /* ---------- floor switcher ---------- */

  function updateFloorButtons() {
    document.querySelectorAll(".floorctl button").forEach(function (b) {
      var f = b.getAttribute("data-floor");
      b.classList.toggle("on", f === currentFloor);
      b.textContent = "";
      b.appendChild(document.createTextNode(floorName(f) + " "));
      b.appendChild(DFT.el("span", "ct", "(" + floorCount(f) + ")"));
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
    GROUPS.forEach(function (g) {
      if (groupOn[g] && floorGroups[f][g]) map.addLayer(floorGroups[f][g]);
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
    buildLayerControl();
    updateFloorButtons();
  }

  function addFloorControl() {
    var floorCtl = L.control({ position: "bottomright" });
    floorCtl.onAdd = function () {
      var d = L.DomUtil.create("div", "floorctl");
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

  function renderSearch() {
    if (!searchBox || !resultsBox) return;
    var q = searchBox.value.trim().toLowerCase();
    if (!q) {
      resultsBox.style.display = "none";
      resultsBox.textContent = "";
      return;
    }
    var hits = [];
    MARKERS.forEach(function (r, i) {
      var nm = nameFor(r[0]).toLowerCase();
      var typed = typeSearchText(r[0]);
      if (nm.indexOf(q) !== -1 || typed.indexOf(q) !== -1 ||
        r[0].indexOf(q) !== -1) hits.push(i);
    });
    hits = hits.slice(0, 30);
    resultsBox.textContent = "";
    if (!hits.length) {
      resultsBox.appendChild(DFT.el("div", "nr", DFT.t("map.no_results")));
    } else {
      hits.forEach(function (i) {
        var r = MARKERS[i];
        var row = document.createElement("div");
        row.setAttribute("data-i", String(i));
        row.appendChild(document.createTextNode(nameFor(r[0]) + " "));
        row.appendChild(DFT.el("span", "fl",
          floorName(r[4]) + " \u00b7 " + r[0]));
        resultsBox.appendChild(row);
      });
    }
    resultsBox.style.display = "block";
  }

  function wireSearch() {
    searchBox = document.getElementById("search");
    resultsBox = document.getElementById("results");
    searchBox.addEventListener("input", renderSearch);
    searchBox.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        var first = resultsBox.querySelector("div[data-i]");
        if (first) first.click();
      }
    });
    resultsBox.addEventListener("click", function (e) {
      var row = e.target.closest("div[data-i]");
      if (!row) return;
      var i = parseInt(row.getAttribute("data-i"), 10);
      var r = MARKERS[i];
      resultsBox.style.display = "none";
      searchBox.blur();
      if (r[4] !== currentFloor) setFloor(r[4]);
      if (!groupOn[r[3]] && floorGroups[r[4]][r[3]]) {
        groupOn[r[3]] = true;
        map.addLayer(floorGroups[r[4]][r[3]]);
        buildLayerControl();
      }
      map.flyTo([r[1], r[2]], 3, { duration: 0.8 });
      setTimeout(function () { markerObjs[i].openPopup(); }, 900);
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".map-card")) resultsBox.style.display = "none";
    });
  }

  /* ---------- route drawing ---------- */

  // Map units are game centimeters: 100 units = 1 m (calibrated against
  // published spawn-to-vault distances: 180-220 / 280-320 / 350-400 / 420-480 m)
  function fmtNum(n) {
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
      " \u00b7 " + DFT.t("map.distance") + " " + fmtDist(routeDistance());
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
      routeLine = L.polyline(routePts,
        { color: "#ffd76a", weight: 4, opacity: 0.95 }).addTo(map);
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
    buildLayerControl();
    document.getElementById("valBtn").classList.toggle("on", valuableOnly);
  }

  /* ---------- language change (site shell owns the toggle) ---------- */

  function onLanguageChange() {
    buildLayerControl();
    updateFloorButtons();
    updateRoutePanel();
    renderSearch();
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
      Array.isArray(data.groups) && !!data.icons;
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
      MAX_ZOOM = data.max_zoom;
      ICONS = data.icons;
      initMap();
    });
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
      attributionControl: false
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
    map.fitBounds(BOUNDS);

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

    map.on("overlayadd", function (e) {
      if (switchingFloor) return;
      var g = layerToGroup.get(e.layer);
      if (g) groupOn[g] = true;
    });
    map.on("overlayremove", function (e) {
      if (switchingFloor) return;
      var g = layerToGroup.get(e.layer);
      if (g) groupOn[g] = false;
    });

    addFloorControl();
    wireSearch();
    wireRoute();

    document.getElementById("fitBtn").addEventListener("click",
      function () { map.fitBounds(BOUNDS); });
    document.getElementById("valBtn").addEventListener("click",
      function () { valuableOnly = !valuableOnly; applyValuable(); });

    setFloor("ground");
    updateRoutePanel();
    DFT.onLanguageChange = onLanguageChange;
  }

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(init);
  });
})();
