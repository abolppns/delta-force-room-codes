/* Delta Watch — Collectibles / loot price guide (th.gl additions).
   All 816 collectibles: reference price, weight, size and source.
   Static reference data from data/collectibles.json; search by name
   (English or Persian), filter by category / rarity / map.
   The list is paged at 40 cards: 816 rows are never dumped into the
   DOM at once, so a phone does not freeze. Fixes 9 lowered this
   from 50 — 50 compact cards measured 9,591px tall at 390px, over
   the ~8,000px first-load budget; 40 cards measure ~7,100px.
   Prices are th.gl Reference Prices (guide values), never live
   market prices. */

"use strict";

(function () {
  var DFT = window.DFT;
  var PAGE_SIZE = 40;
  var CATEGORIES = ["all", "household-item", "medical-item", "craftwork",
    "tool-material", "energy-fuel", "electronic-product", "food-drink",
    "intel", "dfg-109", "fish", "rare-fish"];
  var RARITIES = ["all", "white", "green", "blue", "purple", "gold", "red"];
  var MAPS = ["all", "zero-dam", "layali-grove", "space-city",
    "tide-prison", "brakkesh", "az3"];
  var MAP_KEY = {
    "zero-dam": "zero_dam", "layali-grove": "layali",
    "space-city": "space_city", "tide-prison": "tide_prison",
    "brakkesh": "brakkesh", "az3": "az3"
  };
  /* Fixes 2: one own icon per category (same 11 keys as
     collectibles.category.* — no new i18n key is needed). */
  var CATEGORY_ICONS = {
    "household-item": "icon-cat-household-item",
    "medical-item": "icon-cat-medical-item",
    "craftwork": "icon-cat-craftwork",
    "tool-material": "icon-cat-tool-material",
    "energy-fuel": "icon-cat-energy-fuel",
    "electronic-product": "icon-cat-electronic-product",
    "food-drink": "icon-cat-food-drink",
    "intel": "icon-cat-intel",
    "dfg-109": "icon-cat-dfg-109",
    "fish": "icon-cat-fish",
    "rare-fish": "icon-cat-rare-fish"
  };

  var lastResult = null;
  var categoryFilter = "all";
  var rarityFilter = "all";
  var mapFilter = "all";
  var query = "";
  var page = 1;

  /* DFT.fmtNum: thousands separators + FA digits/decimal (\u066b). */
  function fmt(n) { return DFT.fmtNum(n); }

  function nameOf(item) {
    var name = item.name || {};
    return (DFT.lang === "fa" ? name.fa : name.en) ||
      name.en || name.fa || "";
  }

  function matches(item) {
    if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
    if (rarityFilter !== "all" && item.rarity !== rarityFilter) return false;
    if (mapFilter !== "all") {
      var onMap = item.sources.some(function (s) { return s.map === mapFilter; });
      if (!onMap) return false;
    }
    if (query) {
      var hay = (item.name.en + " " + item.name.fa).toLowerCase();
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
    renderChips("category-chips", CATEGORIES, categoryFilter, function (value) {
      return value === "all" ? DFT.t("collectibles.category_all")
        : DFT.t("collectibles.category." + value);
    }, function (value) { categoryFilter = value; page = 1; render(); });
    renderChips("rarity-chips", RARITIES, rarityFilter, function (value) {
      return value === "all" ? DFT.t("collectibles.rarity_all")
        : DFT.t("collectibles.rarity." + value);
    }, function (value) { rarityFilter = value; page = 1; render(); });
    renderChips("map-chips", MAPS, mapFilter, function (value) {
      return value === "all" ? DFT.t("collectibles.map_all")
        : DFT.t("maps." + MAP_KEY[value]);
    }, function (value) { mapFilter = value; page = 1; render(); });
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

  function sourceText(source) {
    if (source.kind === "pickup") {
      var area = DFT.lang === "fa" ? source.area.fa : source.area.en;
      return DFT.t("collectibles.pickup") + " · " +
        DFT.t("maps." + MAP_KEY[source.map]) + " · " + area;
    }
    if (source.kind === "auction_house") return DFT.t("collectibles.auction_house");
    if (source.kind === "tekniq_alloy") return DFT.t("collectibles.tekniq_alloy");
    return DFT.t("collectibles.fishing_source");
  }

  function itemCard(item) {
    var card = DFT.el("article", "card");
    var row = DFT.el("div", "weapon-row");
    var thumb = DFT.el("div", "weapon-thumb");
    thumb.appendChild(DFT.icon(CATEGORY_ICONS[item.category] || "icon-info"));
    thumb.setAttribute("role", "img");
    thumb.setAttribute("aria-label", nameOf(item));
    row.appendChild(thumb);
    var info = DFT.el("div", "weapon-info");
    info.appendChild(DFT.el("h2", null, nameOf(item)));
    info.appendChild(DFT.el("p", "muted",
      DFT.t("collectibles.category." + item.category) +
      " · " + (item.rarity ? DFT.t("collectibles.rarity." + item.rarity)
        : DFT.t("collectibles.no_rarity"))));
    row.appendChild(info);
    card.appendChild(row);

    /* Fixes 9: compact card — the header row is all that shows at
       first. The stats table and the sources live in the collapsed
       details. The page size is 40 (see the header comment): 50
       compact cards measured 9,591px at 390px, over the ~8,000px
       first-load budget. The prev/next pager is untouched. */
    var details = DFT.cardDetails();
    var table = DFT.el("table", "health-table");
    var body = DFT.el("tbody");
    var rows = [
      [DFT.t("collectibles.weight"),
        item.weight_kg === null || item.weight_kg === undefined
          ? DFT.t("collectibles.not_listed")
          : fmt(item.weight_kg) + " " + DFT.t("collectibles.kg")],
      [DFT.t("collectibles.size"),
        item.size === null || item.size === undefined
          ? DFT.t("collectibles.not_listed") : fmt(item.size)],
      [DFT.t("collectibles.reference_price"),
        item.reference_price === null || item.reference_price === undefined
          ? DFT.t("collectibles.no_price")
          : fmt(item.reference_price)]
    ];
    rows.forEach(function (r) {
      var tr = DFT.el("tr");
      tr.appendChild(DFT.el("th", null, r[0]));
      tr.appendChild(DFT.el("td", null, r[1]));
      body.appendChild(tr);
    });
    table.appendChild(body);
    details.appendChild(table);

    details.appendChild(DFT.el("h3", null, DFT.t("collectibles.source")));
    if (!item.sources || item.sources.length === 0) {
      details.appendChild(DFT.el("p", "muted", DFT.t("collectibles.no_source")));
    } else {
      var list = DFT.el("ul");
      item.sources.forEach(function (s) {
        list.appendChild(DFT.el("li", null, sourceText(s)));
      });
      details.appendChild(list);
    }
    card.appendChild(details);
    return card;
  }

  function renderPager(totalPages) {
    var pager = document.getElementById("pager");
    pager.textContent = "";
    if (totalPages <= 1) return;
    var prev = DFT.el("button", "btn btn-ghost", DFT.t("collectibles.prev"));
    prev.type = "button";
    prev.disabled = page <= 1;
    prev.addEventListener("click", function () {
      if (page > 1) { page -= 1; render(); }
    });
    pager.appendChild(prev);
    pager.appendChild(DFT.el("span", "muted",
      DFT.t("collectibles.page_label", { n: fmt(page), total: fmt(totalPages) })));
    var next = DFT.el("button", "btn btn-ghost", DFT.t("collectibles.next"));
    next.type = "button";
    next.disabled = page >= totalPages;
    next.addEventListener("click", function () {
      if (page < totalPages) { page += 1; render(); }
    });
    pager.appendChild(next);
  }

  function render() {
    renderFilters();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var data = lastResult.data;
    var shown = (data.items || []).filter(matches);
    var total = (data.items || []).length;
    var count = document.getElementById("count");
    count.textContent = DFT.t("collectibles.count",
      { n: fmt(shown.length), total: fmt(total) });
    var totalPages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
    if (page > totalPages) page = totalPages;
    var box = document.getElementById("items");
    box.textContent = "";
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "collectibles.empty_title",
        "collectibles.empty_body", false));
    } else {
      var start = (page - 1) * PAGE_SIZE;
      shown.slice(start, start + PAGE_SIZE).forEach(function (item) {
        box.appendChild(itemCard(item));
      });
    }
    renderPager(totalPages);
  }

  function load() {
    DFT.skeletonCards(document.getElementById("items"), 6);
    DFT.fetchFeed("collectibles").then(function (result) {
      lastResult = result;
      if (!result.data) {
        var box = document.getElementById("items");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "collectibles.error_title", null, true));
        return;
      }
      render();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var search = document.getElementById("search");
    search.addEventListener("input", function () {
      query = search.value.trim().toLowerCase();
      page = 1;
      render();
    });
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
  });
})();

/* Section 5: best loot ranking by value per weight (reference prices). */
document.addEventListener("DOMContentLoaded",function(){
  fetch("../data/collectibles.json").then(function(r){return r.json();}).catch(function(){return fetch("data/collectibles.json").then(function(r){return r.json();});}).then(function(d){
    var items=(d.items||[]).filter(function(i){return i.reference_price&&i.weight_kg;});
    items.sort(function(a,b){return b.reference_price/b.weight_kg-a.reference_price/a.weight_kg;});
    var sec=document.createElement("section");sec.className="card";sec.style.padding="8px 12px";sec.style.margin="0 0 8px";
    var h=document.createElement("h2");h.style.margin="0 0 4px";h.style.fontSize="1rem";h.textContent=(window.DFT&&DFT.t)?DFT.t("guide.loot_rank_title"):"Best loot";sec.appendChild(h);
    var line=document.createElement("p");line.style.margin="0";line.textContent=items.slice(0,5).map(function(i){return ((i.name&&(i.name.fa||i.name.en))||i.slug)+" · "+i.reference_price;}).join(" | ");sec.appendChild(line);
    var main=document.querySelector("main");if(main)main.insertBefore(sec,main.firstChild);
  }).catch(function(){});
});
