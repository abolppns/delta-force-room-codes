/* Delta Force Tracker — Operators screen (th.gl additions, Phase 9 Part 3).
   All 18 operators, text only: portraits are official game art and are
   never copied or hotlinked. Class icons are the site's own SVG set
   (assault = rifle, support = shield, engineer = wrench, recon = search).
   Numbers go through DFT.faNum in the fa UI (BUG 36/37: bare Latin
   digits inside Persian sentences scramble under bidi). */

"use strict";

(function () {
  var DFT = window.DFT;
  var CLASSES = ["all", "assault", "support", "engineer", "recon"];
  var CLASS_ICONS = {
    assault: "icon-rifle",
    support: "icon-shield",
    engineer: "icon-wrench",
    recon: "icon-search"
  };

  var lastResult = null;
  var classFilter = "all";
  var query = "";

  /* Bilingual {en, fa} field from the feed, in the active language. */
  function langStr(obj) {
    if (!obj) return "";
    return DFT.lang === "fa" ? obj.fa : obj.en;
  }

  /* Digits in the active language: Persian digits in fa, Latin in en. */
  function num(value) {
    var s = String(value);
    return DFT.lang === "fa" ? DFT.faNum(s) : s;
  }

  function matches(op) {
    if (classFilter !== "all" && op.class !== classFilter) return false;
    if (query) {
      var hay = (op.name.en + " " + op.real_name.en + " " +
        op.real_name.fa).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function renderFilters() {
    var container = document.getElementById("class-chips");
    container.textContent = "";
    CLASSES.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t("operators.class_all") : DFT.t("operators.classes." + value));
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === classFilter ? "true" : "false");
      btn.addEventListener("click", function () {
        classFilter = value;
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

  function detailsText(op) {
    var parts = [];
    parts.push(DFT.t("operators.dob_label") + ": " + num(op.dob));
    parts.push(DFT.t("operators.height_label") + ": " + num(op.height_cm) +
      " " + DFT.t("operators.unit_cm"));
    if (op.weight_kg === null || op.weight_kg === undefined) {
      parts.push(DFT.t("operators.weight_label") + ": " +
        DFT.t("operators.weight_redacted"));
    } else {
      /* Whole-kilo weights (82.0 in the feed) render as "82", not "82.0". */
      var w = op.weight_kg === Math.floor(op.weight_kg)
        ? String(Math.floor(op.weight_kg)) : String(op.weight_kg);
      parts.push(DFT.t("operators.weight_label") + ": " + num(w) +
        " " + DFT.t("operators.unit_kg"));
    }
    return parts.join(" · ");
  }

  function operatorCard(op) {
    var card = DFT.el("article", "card");
    var row = DFT.el("div", "weapon-row");

    var thumb = DFT.el("div", "weapon-thumb");
    thumb.appendChild(DFT.icon(CLASS_ICONS[op.class] || "icon-rifle"));
    thumb.setAttribute("role", "img");
    thumb.setAttribute("aria-label", op.name.en);
    row.appendChild(thumb);

    var info = DFT.el("div", "weapon-info");
    info.appendChild(DFT.el("h2", null, op.name.en));
    var meta = DFT.el("p", "muted",
      DFT.t("operators.classes." + op.class) + " · " + langStr(op.real_name) +
      " · " + (op.division ? langStr(op.division) : DFT.t("operators.division_none")));
    info.appendChild(meta);
    row.appendChild(info);
    card.appendChild(row);

    card.appendChild(DFT.el("p", "muted", detailsText(op)));
    if (op.description) {
      card.appendChild(DFT.el("p", null, langStr(op.description)));
    }
    return card;
  }

  function render() {
    renderFilters();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var data = lastResult.data;

    var box = document.getElementById("operators");
    box.textContent = "";
    var shown = (data.operators || []).filter(matches);
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "operators.empty_title", "operators.empty_body", false));
    } else {
      shown.forEach(function (op) { box.appendChild(operatorCard(op)); });
    }
  }

  function load() {
    DFT.skeletonCards(document.getElementById("operators"), 6);
    DFT.fetchFeed("operators").then(function (result) {
      lastResult = result;
      if (!result.data) {
        var box = document.getElementById("operators");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "operators.error_title", null, true));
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
