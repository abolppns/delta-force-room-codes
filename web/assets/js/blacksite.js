/* Delta Force Tracker — Black Site screen (th.gl additions).
   All 11 facilities: per-level materials, Tekniq Alloy costs,
   requirements and effects. Static tables only — the interactive
   planner stays on th.gl (linked from blacksite.html). Material
   prices are th.gl Reference Prices, not live market prices. */

"use strict";

(function () {
  var DFT = window.DFT;

  /* Fixes 2: one own icon per facility. The two benches share the
     bench icon and the two divisions share the badge icon, so 11
     facilities use 9 icons; no new i18n key is needed (facility
     names come from the data). */
  var FACILITY_ICONS = {
    "central-command-hq": "icon-fac-hq",
    "cyber-warfare-division": "icon-fac-division",
    "csd": "icon-fac-division",
    "armor-bench": "icon-fac-bench",
    "pharmacy": "icon-fac-pharmacy",
    "workbench": "icon-fac-bench",
    "stash": "icon-fac-stash",
    "firing-range": "icon-fac-range",
    "diving-center": "icon-fac-diving",
    "collection-room": "icon-fac-collection",
    "decon-chamber": "icon-fac-decon"
  };
  var lastResult = null;
  var query = "";
  /* Fixes 9: only the first batch renders at once (LIST_PAGE_SIZE
     = 20 — all 11 facilities fit in one batch); the "show more"
     button adds the next batch when a filter narrows nothing. */
  var shownCount = DFT.LIST_PAGE_SIZE;

  function fmt(n) { return DFT.fmtNum(n); }
  /* Effect change strings ("0 \u2192 +1%"): FA digits + \u066a in fa. */
  function fmtChange(text) {
    if (DFT.lang !== "fa") return String(text || "");
    return DFT.fmtNum(String(text || "")).replace(/%/g, "\u066a");
  }

  function langField(obj) {
    if (!obj) return "";
    return (DFT.lang === "fa" ? obj.fa : obj.en) || obj.en || obj.fa || "";
  }
  function nameOf(facility) { return langField(facility.name); }
  function descOf(facility) { return langField(facility.description); }

  function tekniqTotal(facility) {
    var total = 0;
    facility.levels.forEach(function (level) {
      level.materials.forEach(function (m) {
        if (m.id === "tekniq_alloy") total += m.count;
      });
    });
    return total;
  }

  function matches(facility) {
    if (!query) return true;
    var hay = (facility.name.en + " " + facility.name.fa).toLowerCase();
    return hay.indexOf(query) !== -1;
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

  function materialsTable(level) {
    var table = DFT.el("table", "health-table");
    var head = DFT.el("tr");
    head.appendChild(DFT.el("th", null, DFT.t("blacksite.col_material")));
    head.appendChild(DFT.el("th", null, DFT.t("blacksite.col_count")));
    head.appendChild(DFT.el("th", null, DFT.t("blacksite.col_price")));
    table.appendChild(head);
    level.materials.forEach(function (m) {
      var row = DFT.el("tr");
      row.appendChild(DFT.el("td", null, m.name));
      row.appendChild(DFT.el("td", null, "×" + fmt(m.count)));
      row.appendChild(DFT.el("td", null,
        m.guide_price === null || m.guide_price === undefined
          ? "\u2014" : fmt(m.guide_price)));
      table.appendChild(row);
    });
    return table;
  }

  function levelBlock(level) {
    var block = DFT.el("div");
    block.appendChild(DFT.el("h3", null,
      DFT.t("blacksite.level_label", { n: fmt(level.to_level) })));
    block.appendChild(DFT.el("p", "muted",
      DFT.t("blacksite.requires_label") + ": " + fmt(level.requires)));
    block.appendChild(DFT.el("p", null, DFT.t("blacksite.materials_label")));
    block.appendChild(materialsTable(level));
    block.appendChild(DFT.el("p", null, DFT.t("blacksite.effects_label")));
    if (level.effects.length === 0) {
      block.appendChild(DFT.el("p", "muted", DFT.t("blacksite.no_effects")));
    } else {
      var list = DFT.el("ul");
      level.effects.forEach(function (eff) {
        var effectName = langField(eff.effect);
        list.appendChild(DFT.el("li", null,
          effectName + ": " + fmtChange(eff.change)));
      });
      block.appendChild(list);
    }
    return block;
  }

  function facilityCard(facility) {
    var card = DFT.el("article", "card");
    var row = DFT.el("div", "weapon-row");
    var thumb = DFT.el("div", "weapon-thumb");
    thumb.appendChild(DFT.icon(FACILITY_ICONS[facility.slug] || "icon-info"));
    thumb.setAttribute("role", "img");
    thumb.setAttribute("aria-label", nameOf(facility));
    row.appendChild(thumb);
    var info = DFT.el("div", "weapon-info");
    info.appendChild(DFT.el("h2", null, nameOf(facility)));
    info.appendChild(DFT.el("p", "muted", descOf(facility)));
    row.appendChild(info);
    card.appendChild(row);
    card.appendChild(DFT.el("p", null,
      DFT.t("blacksite.max_level", { n: fmt(facility.max_level) }) +
      " · " +
      DFT.t("blacksite.tekniq_total", { n: fmt(tekniqTotal(facility)) })));
    /* Fixes 9: compact card — the per-level tables are the tall
       part, so they live in the collapsed details. */
    var details = DFT.cardDetails();
    facility.levels.forEach(function (level) {
      details.appendChild(levelBlock(level));
    });
    card.appendChild(details);
    return card;
  }

  function render() {
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var data = lastResult.data;
    var shown = (data.facilities || []).filter(matches);
    var count = document.getElementById("count");
    count.textContent = DFT.t("blacksite.count", { n: fmt(shown.length) });
    var box = document.getElementById("facilities");
    box.textContent = "";
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "blacksite.empty_title", "blacksite.empty_body", false));
    } else {
      shown.slice(0, shownCount).forEach(function (f) { box.appendChild(facilityCard(f)); });
    }
    var pager = document.getElementById("pager");
    if (pager) DFT.renderShowMore(pager, shown.length, shownCount, function () {
      shownCount += DFT.LIST_PAGE_SIZE;
      render();
    });
  }

  function load() {
    DFT.skeletonCards(document.getElementById("facilities"), 3);
    DFT.fetchFeed("blacksite").then(function (result) {
      lastResult = result;
      if (!result.data) {
        var box = document.getElementById("facilities");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "blacksite.error_title", null, true));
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
