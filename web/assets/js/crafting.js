/* Delta Force Tracker — Crafting screen (th.gl additions).
   All 232 recipes: output item, materials, raw materials and
   stations. Static reference data from data/crafting.json; search
   by output-item name (English), filter by station. Quantity
   scaling and share links are the th.gl calculator's job — the
   page links out to it (in crafting.html) and does not rebuild
   them. No external URLs in this file. */

"use strict";

(function () {
  var DFT = window.DFT;

  /* Fixes 2: recipe thumb by output category, reusing the icons
     from the other Database pages (bullet for ammo, toolbox for
     attachments, vest for gear, rifle for weapons, capsule for
     consumables). icon-craft is the fallback for any new output
     category; no new i18n key is needed. */
  var OUTPUT_ICONS = {
    "ammo": "icon-ammo-bullet",
    "attachments": "icon-cat-tool-material",
    "gear": "icon-gear-vest",
    "weapons": "icon-rifle",
    "consumables": "icon-cons-meds"
  };
  var lastResult = null;
  var stationFilter = "all";
  var query = "";
  var stations = []; // station names, in first-seen order
  /* Fixes 9: only the first batch renders at once (LIST_PAGE_SIZE
     = 20); the "show more" button adds the next batch. */
  var shownCount = DFT.LIST_PAGE_SIZE;

  /* DFT.fmtNum: thousands separators + FA digits/decimal (\u066b). */
  function fmt(n) { return DFT.fmtNum(n); }

  /* Station names are a closed set; map through i18n, unknown
     names pass through. Filter values stay the English names. */
  var STATION_KEYS = {
    "Workbench": "crafting.stations.workbench",
    "Armor Bench": "crafting.stations.armor_bench",
    "Pharmacy": "crafting.stations.pharmacy",
    "Cyber Warfare Division": "crafting.stations.cyber_warfare_division"
  };
  function stationLabel(name) {
    return STATION_KEYS[name] ? DFT.t(STATION_KEYS[name]) : name;
  }

  function matches(recipe) {
    if (stationFilter !== "all") {
      var atStation = recipe.stations.some(function (s) { return s.name === stationFilter; });
      if (!atStation) return false;
    }
    if (query) {
      var hay = (recipe.name.en + " " + recipe.name.fa).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function renderChips() {
    var container = document.getElementById("station-chips");
    container.textContent = "";
    var values = ["all"].concat(stations);
    values.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t("crafting.station_all")
        : stationLabel(value));
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === stationFilter ? "true" : "false");
      btn.addEventListener("click", function () {
        stationFilter = value;
        shownCount = DFT.LIST_PAGE_SIZE;
        render();
      });
      container.appendChild(btn);
    });
  }

  function renderStatus(result) {
    var data = result.data;
    var bar = document.getElementById("statusbar");
    bar.textContent = "";
    bar.appendChild(DFT.statusChip(data.status));
    bar.appendChild(DFT.el("span", "last-checked",
      DFT.t("common.last_checked", { time: DFT.relativeTime(data.last_success_at || data.generated_at) })));
    var slot = document.getElementById("banner-slot");
    slot.textContent = "";
    if (data.status === "stale") {
      slot.appendChild(DFT.banner("warning", "status.stale", "status.stale_desc"));
    }
    var offline = document.getElementById("offline-bar");
    if (result.fromCache || navigator.onLine === false) {
      offline.textContent = "";
      offline.appendChild(DFT.icon("icon-info"));
      offline.appendChild(document.createTextNode(DFT.t("common.offline")));
      offline.classList.add("show");
    } else {
      offline.classList.remove("show");
    }
  }

  function materialList(materials) {
    var list = DFT.el("ul");
    materials.forEach(function (m) {
      var item = DFT.el("li");
      item.appendChild(document.createTextNode(fmt(m.count) + "× "));
      // Same <bdi> isolation as the recipe name: material names are
      // English and may start with "." (".300 BLK FMJ").
      item.appendChild(DFT.el("bdi", null, m.name));
      list.appendChild(item);
    });
    return list;
  }

  function recipeCard(recipe) {
    var card = DFT.el("article", "card");
    var row = DFT.el("div", "weapon-row");
    var thumb = DFT.el("div", "weapon-thumb");
    thumb.appendChild(DFT.icon(OUTPUT_ICONS[recipe.output_category] || "icon-craft"));
    thumb.setAttribute("role", "img");
    thumb.setAttribute("aria-label", recipe.name.en);
    row.appendChild(thumb);
    var info = DFT.el("div", "weapon-info");
    var name = DFT.el("h2");
    // The name is English and may start with a neutral character
    // (".300 BLK FMJ") — <bdi> keeps its leading dot from jumping
    // to the line start in the RTL page (Fixes 8).
    name.appendChild(DFT.el("bdi", null, recipe.name.en));
    info.appendChild(name);
    info.appendChild(DFT.el("p", "muted",
      DFT.t("crafting.makes_per_craft", { n: fmt(recipe.makes_per_craft) })));
    row.appendChild(info);
    card.appendChild(row);

    /* Fixes 9: compact card — the header row above is all that shows
       at first. Materials, raw materials and stations live in the
       collapsed details; the card is ~130px tall closed instead of
       ~460px, so 20 recipes fit the first load. */
    var details = DFT.cardDetails();
    var mats = DFT.el("div");
    mats.appendChild(DFT.el("h3", null, DFT.t("crafting.materials_title")));
    mats.appendChild(materialList(recipe.materials));
    details.appendChild(mats);

    var raw = DFT.el("div");
    raw.appendChild(DFT.el("h3", null, DFT.t("crafting.raw_materials_title")));
    raw.appendChild(materialList(recipe.raw_materials));
    details.appendChild(raw);

    var st = DFT.el("div");
    st.appendChild(DFT.el("h3", null, DFT.t("crafting.stations_title")));
    var names = recipe.stations.map(function (s) {
      return stationLabel(s.name);
    }).join(" \u00b7 ");
    st.appendChild(DFT.el("p", "muted", names));
    details.appendChild(st);
    card.appendChild(details);
    return card;
  }

  function render() {
    renderChips();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var data = lastResult.data;
    var shown = (data.recipes || []).filter(matches);
    var count = document.getElementById("count");
    count.textContent = DFT.t("crafting.count", { n: fmt(shown.length) });
    var box = document.getElementById("recipes");
    box.textContent = "";
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "crafting.empty_title", "crafting.empty_body", false));
    } else {
      shown.slice(0, shownCount).forEach(function (r) { box.appendChild(recipeCard(r)); });
    }
    var pager = document.getElementById("pager");
    if (pager) DFT.renderShowMore(pager, shown.length, shownCount, function () {
      shownCount += DFT.LIST_PAGE_SIZE;
      render();
    });
  }

  function load() {
    DFT.skeletonCards(document.getElementById("recipes"), 6);
    DFT.fetchFeed("crafting").then(function (result) {
      lastResult = result;
      if (!result.data) {
        var box = document.getElementById("recipes");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "crafting.error_title", null, true));
        return;
      }
      stations = [];
      (result.data.recipes || []).forEach(function (r) {
        r.stations.forEach(function (s) {
          if (stations.indexOf(s.name) === -1) stations.push(s.name);
        });
      });
      render();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var search = document.getElementById("search");
    search.addEventListener("input", function () {
      query = search.value.trim().toLowerCase();
      shownCount = DFT.LIST_PAGE_SIZE;
      render();
    });
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
  });
})();
