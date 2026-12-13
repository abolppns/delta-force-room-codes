/* Delta Force Tracker — Consumables screen (th.gl additions).
   All 38 meds and repair kits: effects, weight, size and th.gl
   Reference Price. Static reference data from data/consumables.json;
   search by name (English or Persian), filter by type. */

"use strict";

(function () {
  var DFT = window.DFT;
  var TYPES = ["all", "meds", "repair"];
  /* Fixes 2: one own icon per type (same 2 keys as consumables.type.*). */
  var TYPE_ICONS = {
    "meds": "icon-cons-meds",
    "repair": "icon-cons-repair"
  };

  var lastResult = null;
  var typeFilter = "all";
  var query = "";

  /* DFT.fmtNum: thousands separators + FA digits/decimal (\u066b). */
  function fmt(n) { return DFT.fmtNum(n); }

  var SOURCE_KEYS = {
    "Auction House": "gear.source_values.auction_house",
    "Tekniq Alloy": "gear.source_values.tekniq_alloy",
    "Tekniq Alloy (Operations Lv.12)":
      "gear.source_values.tekniq_alloy_lv12"
  };
  function sourceText(values) {
    return (values || []).map(function (v) {
      return SOURCE_KEYS[v] ? DFT.t(SOURCE_KEYS[v]) : v;
    }).join(" \u00b7 ");
  }
  /* English source description, labelled in the FA UI; no empty <p>. */
  function descriptionBlock(item) {
    var desc = item.description || {};
    var text = (DFT.lang === "fa" ? desc.fa : desc.en) ||
               desc.en || desc.fa || "";
    if (!text.trim()) return null;
    var p = DFT.el("p", "muted");
    if (DFT.lang === "fa") {
      p.appendChild(DFT.el("span", null,
        DFT.t("common.english_source_desc") + ": "));
    }
    p.appendChild(document.createTextNode(text));
    return p;
  }

  function nameOf(item) {
    var name = item.name || {};
    return (DFT.lang === "fa" ? name.fa : name.en) ||
      name.en || name.fa || "";
  }

  function matches(item) {
    if (typeFilter !== "all" && item.type !== typeFilter) return false;
    if (query) {
      var hay = (item.name.en + " " + item.name.fa).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function renderChips() {
    var container = document.getElementById("type-chips");
    container.textContent = "";
    TYPES.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t("consumables.type_all") : DFT.t("consumables.type." + value));
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === typeFilter ? "true" : "false");
      btn.addEventListener("click", function () {
        typeFilter = value;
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

  function consCard(item) {
    var card = DFT.el("article", "card");
    var row = DFT.el("div", "weapon-row");
    var thumb = DFT.el("div", "weapon-thumb");
    thumb.appendChild(DFT.icon(TYPE_ICONS[item.type] || "icon-info"));
    thumb.setAttribute("role", "img");
    thumb.setAttribute("aria-label", nameOf(item));
    row.appendChild(thumb);
    var info = DFT.el("div", "weapon-info");
    info.appendChild(DFT.el("h2", null, nameOf(item)));
    info.appendChild(DFT.el("p", "muted",
      DFT.t("consumables.type." + item.type) + " · " + DFT.t("gear.rarity." + item.rarity)));
    row.appendChild(info);
    card.appendChild(row);
    var desc = descriptionBlock(item);
    if (desc) card.appendChild(desc);

    var table = DFT.el("table", "health-table");
    statRow(table, "consumables.weight", fmt(item.weight_kg) + " " + DFT.t("gear.kg"));
    statRow(table, "consumables.size", fmt(item.size));
    statRow(table, "consumables.reference_price", fmt(item.reference_price));
    statRow(table, "consumables.source",
      !item.source || item.source.length === 0
        ? DFT.t("gear.source_not_listed") : sourceText(item.source));
    card.appendChild(table);
    return card;
  }

  function render() {
    renderChips();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var data = lastResult.data;
    var shown = (data.consumables || []).filter(matches);
    var count = document.getElementById("count");
    count.textContent = DFT.t("consumables.count", { n: fmt(shown.length) });
    var box = document.getElementById("consumables");
    box.textContent = "";
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "consumables.empty_title", "consumables.empty_body", false));
    } else {
      shown.forEach(function (c) { box.appendChild(consCard(c)); });
    }
  }

  function load() {
    DFT.skeletonCards(document.getElementById("consumables"), 6);
    DFT.fetchFeed("consumables").then(function (result) {
      lastResult = result;
      if (!result.data) {
        var box = document.getElementById("consumables");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "consumables.error_title", null, true));
        return;
      }
      render();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    var search = document.getElementById("search");
    search.addEventListener("input", function () {
      query = search.value.trim().toLowerCase();
      render();
    });
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
  });
})();
