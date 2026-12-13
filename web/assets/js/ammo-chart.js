/* Delta Force Tracker — Ammo vs armor chart (th.gl additions).
   One static table: 124 rounds, penetration level, damage and armor
   damage multipliers, and effectiveness against armor levels 1-6.
   Data comes from data/ammo-chart.json (th.gl reference values).
   All text is rendered with textContent / DFT.el only. */

"use strict";

(function () {
  var DFT = window.DFT;

  var lastResult = null;
  var caliberFilter = "all";
  var query = "";

  function fmtNum(value) { return DFT.fmtNum(value); }

  function fmtMult(value) {
    return "\u00d7" + DFT.fmtNum(value);
  }

  function matches(round) {
    if (caliberFilter !== "all" && round.caliber !== caliberFilter) return false;
    if (query) {
      var hay = (round.name + " " + round.caliber).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function renderFilters() {
    var container = document.getElementById("caliber-chips");
    container.textContent = "";
    var calibers = ["all"];
    if (lastResult && lastResult.data) {
      (lastResult.data.rounds || []).forEach(function (r) {
        if (calibers.indexOf(r.caliber) === -1) calibers.push(r.caliber);
      });
    }
    calibers.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t("ammo.caliber_all") : value);
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === caliberFilter ? "true" : "false");
      btn.addEventListener("click", function () {
        caliberFilter = value;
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

  function outcomeKey(outcome) {
    return "ammo.outcome_" + outcome;
  }

  function levelCell(entry) {
    var td = DFT.el("td");
    td.setAttribute("title", DFT.t(outcomeKey(entry.outcome)));
    var pct = entry.damage_pct === null || entry.damage_pct === undefined
      ? "\u2014" : fmtNum(entry.damage_pct) +
        (DFT.lang === "fa" ? "\u066a" : "%");
    td.appendChild(DFT.el("div", null, pct));
    td.appendChild(DFT.el("div", "muted", fmtMult(entry.armor_damage_mult)));
    return td;
  }

  function renderTable(rounds) {
    var box = document.getElementById("ammo-table");
    box.textContent = "";
    var count = document.getElementById("ammo-count");
    count.textContent = DFT.t("ammo.rounds_count", { n: fmtNum(rounds.length) });
    if (rounds.length === 0) {
      box.appendChild(DFT.stateBox("empty", "ammo.empty_title", "ammo.empty_body", false));
      return;
    }
    var table = DFT.el("table", "health-table");
    var head = DFT.el("thead");
    var row1 = DFT.el("tr");
    [["ammo.round", 2], ["ammo.pen_level", 2], ["ammo.damage", 2], ["ammo.armor_damage", 2]]
      .forEach(function (h) {
        var th = DFT.el("th", null, DFT.t(h[0]));
        th.rowSpan = h[1];
        row1.appendChild(th);
      });
    var group = DFT.el("th", null, DFT.t("ammo.protection_level"));
    group.colSpan = 6;
    row1.appendChild(group);
    head.appendChild(row1);
    var row2 = DFT.el("tr");
    for (var lvl = 1; lvl <= 6; lvl++) {
      row2.appendChild(DFT.el("th", null, fmtNum(lvl)));
    }
    head.appendChild(row2);
    table.appendChild(head);

    var body = DFT.el("tbody");
    var lastCaliber = null;
    rounds.forEach(function (r) {
      if (r.caliber !== lastCaliber) {
        lastCaliber = r.caliber;
        var grow = DFT.el("tr");
        /* Fixes 2: one own bullet icon per caliber group header
           (21 calibers share it; the caliber name is the label). */
        var gth = DFT.el("th");
        gth.colSpan = 10;
        gth.appendChild(DFT.icon("icon-ammo-bullet"));
        // Caliber names may start with "." (".300BLK Ammo") — <bdi>
        // keeps the leading dot from jumping to the line start in
        // the RTL page (Fixes 8).
        gth.appendChild(document.createTextNode(" "));
        gth.appendChild(DFT.el("bdi", null, r.caliber));
        grow.appendChild(gth);
        body.appendChild(grow);
      }
      var tr = DFT.el("tr");
      // Round names are English and may start with "." (".300 BLK
      // FMJ") — same <bdi> isolation as the caliber header.
      var nameCell = DFT.el("th");
      nameCell.appendChild(DFT.el("bdi", null, r.name));
      tr.appendChild(nameCell);
      tr.appendChild(DFT.el("td", null, fmtNum(r.penetration_level)));
      tr.appendChild(DFT.el("td", null, fmtMult(r.damage_mult)));
      tr.appendChild(DFT.el("td", null, fmtMult(r.armor_damage_mult)));
      r.vs_armor.forEach(function (entry) {
        tr.appendChild(levelCell(entry));
      });
      body.appendChild(tr);
    });
    table.appendChild(body);
    box.appendChild(table);
  }

  function render() {
    renderFilters();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var shown = (lastResult.data.rounds || []).filter(matches);
    renderTable(shown);
  }

  function load() {
    var box = document.getElementById("ammo-table");
    DFT.skeletonCards(box, 3);
    DFT.fetchFeed("ammo-chart").then(function (result) {
      lastResult = result;
      if (!result.data) {
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "ammo.error_title", null, true));
        document.getElementById("ammo-count").textContent = "";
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
