/* Delta Force Tracker — Fishing screen (th.gl additions).
   All 27 fish: tiers, spots, bait, rods, certificates and ecology
   records. Static reference data from data/fishing.json; filter by
   map and by tier, search by name (English or Persian). Ecology
   records are shown in English, as published by the source. */

"use strict";

(function () {
  var DFT = window.DFT;
  var MAPS = ["all", "zero-dam", "layali-grove", "az3"];
  var TIERS = ["all", "white", "green", "blue", "purple", "gold", "red"];
  var MAP_KEY = { "zero-dam": "zero_dam", "layali-grove": "layali", "az3": "az3" };
  /* Fixes 2: one own fish icon per rarity tier. The card shows the
     fish's highest tier (rarity order below); the tier label is
     already shown in the tier table, so no new i18n key is needed. */
  var RARITY_ORDER = ["white", "green", "blue", "purple", "gold", "red"];

  function highestTier(fish) {
    var best = "white";
    fish.tiers.forEach(function (t) {
      if (RARITY_ORDER.indexOf(t.rarity) > RARITY_ORDER.indexOf(best)) {
        best = t.rarity;
      }
    });
    return best;
  }

  var lastResult = null;
  var mapFilter = "all";
  var tierFilter = "all";
  var query = "";
  /* Fixes 9: only the first batch renders at once (LIST_PAGE_SIZE
     = 20); the "show more" button adds the next batch. */
  var shownCount = DFT.LIST_PAGE_SIZE;

  /* DFT.fmtNum: thousands separators + FA digits/decimal (\u066b). */
  function fmt(n) { return DFT.fmtNum(n); }

  function nameOf(fish) {
    var name = fish.name || {};
    return (DFT.lang === "fa" ? name.fa : name.en) ||
      name.en || name.fa || "";
  }

  function matches(fish) {
    if (mapFilter !== "all") {
      var onMap = fish.distribution.some(function (d) { return d.map === mapFilter; });
      if (!onMap) return false;
    }
    if (tierFilter !== "all") {
      var hasTier = fish.tiers.some(function (t) { return t.rarity === tierFilter; });
      if (!hasTier) return false;
    }
    if (query) {
      var hay = (fish.name.en + " " + fish.name.fa).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function renderChips(containerId, values, current, labelFn, onPick) {
    var container = document.getElementById(containerId);
    container.textContent = "";
    values.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip", labelFn(value));
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === current ? "true" : "false");
      btn.addEventListener("click", function () { onPick(value); });
      container.appendChild(btn);
    });
  }

  function renderFilters() {
    renderChips("map-chips", MAPS, mapFilter, function (value) {
      return value === "all" ? DFT.t("fishing.map_all") : DFT.t("maps." + MAP_KEY[value]);
    }, function (value) { mapFilter = value; shownCount = DFT.LIST_PAGE_SIZE; render(); });
    renderChips("tier-chips", TIERS, tierFilter, function (value) {
      return value === "all" ? DFT.t("fishing.tier_all") : DFT.t("fishing.rarity." + value);
    }, function (value) { tierFilter = value; shownCount = DFT.LIST_PAGE_SIZE; render(); });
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

  function tierTable(fish) {
    var table = DFT.el("table", "health-table");
    var head = DFT.el("tr");
    head.appendChild(DFT.el("th", null, DFT.t("fishing.filter_tier_label")));
    head.appendChild(DFT.el("th", null, DFT.t("fishing.weight")));
    head.appendChild(DFT.el("th", null, DFT.t("fishing.size")));
    table.appendChild(head);
    fish.tiers.forEach(function (tier) {
      var row = DFT.el("tr");
      row.appendChild(DFT.el("td", null, DFT.t("fishing.rarity." + tier.rarity)));
      row.appendChild(DFT.el("td", null, fmt(tier.weight_kg) + " " + DFT.t("fishing.kg")));
      row.appendChild(DFT.el("td", null, fmt(tier.size)));
      table.appendChild(row);
    });
    return table;
  }

  function section(titleKey, build) {
    var box = DFT.el("div");
    box.appendChild(DFT.el("h3", null, DFT.t(titleKey)));
    build(box);
    return box;
  }

  function fishCard(fish) {
    var card = DFT.el("article", "card");
    var row = DFT.el("div", "weapon-row");
    var thumb = DFT.el("div", "weapon-thumb");
    thumb.appendChild(DFT.icon("icon-fish-" + highestTier(fish)));
    thumb.setAttribute("role", "img");
    thumb.setAttribute("aria-label", nameOf(fish));
    row.appendChild(thumb);
    var info = DFT.el("div", "weapon-info");
    info.appendChild(DFT.el("h2", null, nameOf(fish)));
    info.appendChild(DFT.el("p", "muted",
      (DFT.lang === "fa" ? (fish.description || {}).fa
        : (fish.description || {}).en) ||
      (fish.description || {}).en || ""));
    row.appendChild(info);
    card.appendChild(row);

    /* Fixes 9: compact card — the header row (name + description)
       is all that shows at first. Tiers, spots, bait, rods, tags
       and ecology records live in the collapsed details. */
    var details = DFT.cardDetails();
    details.appendChild(section("fishing.tiers_title", function (box) {
      box.appendChild(tierTable(fish));
    }));

    details.appendChild(section("fishing.distribution_title", function (box) {
      var list = DFT.el("ul");
      fish.distribution.forEach(function (d) {
        var spot = DFT.lang === "fa" ? d.spot.fa : d.spot.en;
        list.appendChild(DFT.el("li", null,
          DFT.t("maps." + MAP_KEY[d.map]) + " · " + spot));
      });
      box.appendChild(list);
    }));

    details.appendChild(section("fishing.bait_title", function (box) {
      var list = DFT.el("ul");
      fish.bait.forEach(function (b) { list.appendChild(DFT.el("li", null, b)); });
      box.appendChild(list);
    }));

    details.appendChild(section("fishing.rods_title", function (box) {
      fish.rods.forEach(function (group) {
        box.appendChild(DFT.el("p", "muted", DFT.t("fishing.rod_type." + group.type)));
        var list = DFT.el("ul");
        group.rods.forEach(function (r) { list.appendChild(DFT.el("li", null, r)); });
        box.appendChild(list);
      });
    }));

    details.appendChild(section("fishing.tags_title", function (box) {
      var list = DFT.el("ul");
      fish.special_tags.forEach(function (tag) {
        list.appendChild(DFT.el("li", null,
          DFT.t("fishing.tag." + tag.tag) + " — " + tag.condition));
      });
      box.appendChild(list);
    }));

    var eco = DFT.el("div");
    eco.appendChild(DFT.el("h3", null, DFT.t("fishing.ecology_title")));
    eco.appendChild(DFT.el("p", "muted", DFT.t("fishing.ecology_note")));
    fish.ecology.forEach(function (record) {
      var details2 = DFT.el("details");
      details2.appendChild(DFT.el("summary", null, record.title));
      details2.appendChild(DFT.el("p", null, record.text));
      details2.appendChild(DFT.el("p", "muted",
        DFT.t("fishing.task_label") + ": " + record.task));
      eco.appendChild(details2);
    });
    details.appendChild(eco);
    card.appendChild(details);
    return card;
  }

  function render() {
    renderFilters();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var data = lastResult.data;
    var shown = (data.fish || []).filter(matches);
    var count = document.getElementById("count");
    count.textContent = DFT.t("fishing.count", { n: fmt(shown.length) });
    var box = document.getElementById("fish");
    box.textContent = "";
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "fishing.empty_title", "fishing.empty_body", false));
    } else {
      shown.slice(0, shownCount).forEach(function (f) { box.appendChild(fishCard(f)); });
    }
    var pager = document.getElementById("pager");
    if (pager) DFT.renderShowMore(pager, shown.length, shownCount, function () {
      shownCount += DFT.LIST_PAGE_SIZE;
      render();
    });
  }

  function load() {
    DFT.skeletonCards(document.getElementById("fish"), 6);
    DFT.fetchFeed("fishing").then(function (result) {
      lastResult = result;
      if (!result.data) {
        var box = document.getElementById("fish");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "fishing.error_title", null, true));
        return;
      }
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
