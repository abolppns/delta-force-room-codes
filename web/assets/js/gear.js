/* Delta Force Tracker — Gear screen (th.gl additions).
   All 115 helmets, vests, rigs and backpacks: protection, durability,
   weight, size and th.gl Reference Price. Static reference data from
   data/gear.json; search by name (English or Persian), filter by slot.
   Helmets and vests carry protection level, durability and protected
   parts; rigs and backpacks carry slot counts in their description. */

"use strict";

(function () {
  var DFT = window.DFT;
  var SLOTS = ["all", "helmet", "vest", "rig", "backpack"];
  /* Fixes 2: one own icon per slot (same 4 keys as gear.slot.*). */
  var SLOT_ICONS = {
    "helmet": "icon-gear-helmet",
    "vest": "icon-gear-vest",
    "rig": "icon-gear-rig",
    "backpack": "icon-gear-backpack"
  };

  var lastResult = null;
  var slotFilter = "all";
  var query = "";
  /* Fixes 9: only the first batch renders at once (LIST_PAGE_SIZE
     = 20); the "show more" button adds the next batch. */
  var shownCount = DFT.LIST_PAGE_SIZE;

  function fmt(n) {
    var s = String(n);
    return DFT.lang === "fa" ? DFT.faNum(s) : s;
  }

  function nameOf(item) {
    return DFT.lang === "fa" ? item.name.fa : item.name.en;
  }

  function matches(item) {
    if (slotFilter !== "all" && item.slot !== slotFilter) return false;
    if (query) {
      var hay = (item.name.en + " " + item.name.fa).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function renderChips() {
    var container = document.getElementById("slot-chips");
    container.textContent = "";
    SLOTS.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t("gear.slot_all") : DFT.t("gear.slot." + value));
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === slotFilter ? "true" : "false");
      btn.addEventListener("click", function () {
        slotFilter = value;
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

  function statRow(table, labelKey, value) {
    var row = DFT.el("tr");
    row.appendChild(DFT.el("td", null, DFT.t(labelKey)));
    row.appendChild(DFT.el("td", null, value));
    table.appendChild(row);
  }

  function gearCard(item) {
    var card = DFT.el("article", "card");
    var row = DFT.el("div", "weapon-row");
    var thumb = DFT.el("div", "weapon-thumb");
    thumb.appendChild(DFT.icon(SLOT_ICONS[item.slot] || "icon-info"));
    thumb.setAttribute("role", "img");
    thumb.setAttribute("aria-label", nameOf(item));
    row.appendChild(thumb);
    var info = DFT.el("div", "weapon-info");
    info.appendChild(DFT.el("h2", null, nameOf(item)));
    info.appendChild(DFT.el("p", "muted",
      DFT.t("gear.slot." + item.slot) + " · " + DFT.t("gear.rarity." + item.rarity)));
    row.appendChild(info);
    card.appendChild(row);
    /* Fixes 9: compact card — weight + guide price are the key
       fields under the name; the description and the full stats
       table live in the collapsed details. */
    card.appendChild(DFT.el("p", "muted",
      fmt(item.weight_kg) + " " + DFT.t("gear.kg") + " · " +
      (item.reference_price === null
        ? DFT.t("gear.price_not_listed") : fmt(item.reference_price))));
    var details = DFT.cardDetails();
    details.appendChild(DFT.el("p", "muted",
      DFT.lang === "fa" ? item.description.fa : item.description.en));

    var table = DFT.el("table", "health-table");
    statRow(table, "gear.weight", fmt(item.weight_kg) + " " + DFT.t("gear.kg"));
    statRow(table, "gear.size", item.size);
    statRow(table, "gear.reference_price",
      item.reference_price === null
        ? DFT.t("gear.price_not_listed") : fmt(item.reference_price));
    if (item.protection_level !== undefined) {
      statRow(table, "gear.protection_level", fmt(item.protection_level));
    }
    if (item.durability !== undefined) {
      statRow(table, "gear.durability", fmt(item.durability));
    }
    if (item.protected_parts !== undefined) {
      statRow(table, "gear.protected_parts", item.protected_parts);
    }
    if (item.slots !== undefined) {
      statRow(table, "gear.slots",
        DFT.t(item.slots_kind === "quick_use"
          ? "gear.slots_quick_use" : "gear.slots_storage",
          { n: fmt(item.slots) }));
    }
    statRow(table, "gear.source",
      item.source.length === 0
        ? DFT.t("gear.source_not_listed") : item.source.join(" · "));
    details.appendChild(table);
    card.appendChild(details);
    return card;
  }

  function render() {
    renderChips();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var data = lastResult.data;
    var shown = (data.gear || []).filter(matches);
    var count = document.getElementById("count");
    count.textContent = DFT.t("gear.count", { n: fmt(shown.length) });
    var box = document.getElementById("gear");
    box.textContent = "";
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "gear.empty_title", "gear.empty_body", false));
    } else {
      shown.slice(0, shownCount).forEach(function (g) { box.appendChild(gearCard(g)); });
    }
    var pager = document.getElementById("pager");
    if (pager) DFT.renderShowMore(pager, shown.length, shownCount, function () {
      shownCount += DFT.LIST_PAGE_SIZE;
      render();
    });
  }

  function load() {
    DFT.skeletonCards(document.getElementById("gear"), 6);
    DFT.fetchFeed("gear").then(function (result) {
      lastResult = result;
      if (!result.data) {
        var box = document.getElementById("gear");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "gear.error_title", null, true));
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
