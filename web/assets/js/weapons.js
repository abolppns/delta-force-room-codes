/* Delta Force Tracker — Weapons screen (Phase 5).
   New weapons first, then the full catalogue. Weapon images are
   class placeholders (own SVG) — the feed's SenseOS CDN image URLs
   are NEVER rendered (no hotlinking). */

"use strict";

(function () {
  var DFT = window.DFT;
  var CLASSES = ["all", "assault", "smg", "lmg", "marksman", "sniper", "shotgun", "pistol", "other"];

  var lastResult = null;
  var classFilter = "all";
  var query = "";

  function matches(weapon) {
    if (classFilter !== "all" && (weapon.class || "other") !== classFilter) return false;
    if (query && weapon.name.toLowerCase().indexOf(query) === -1) return false;
    return true;
  }

  function renderFilters() {
    var container = document.getElementById("class-chips");
    container.textContent = "";
    CLASSES.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t("builds.class_all") : DFT.t("builds.classes." + value));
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
    if (data.status === "paused") {
      slot.appendChild(DFT.banner("info", "status.paused", "weapons.paused_note"));
    } else if (data.status === "stale") {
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

  function weaponCard(weapon, isNew) {
    var card = DFT.el("article", "card");
    var row = DFT.el("div", "weapon-row");

    var thumb = DFT.el("div", "weapon-thumb");
    thumb.appendChild(DFT.icon("icon-rifle"));
    thumb.setAttribute("role", "img");
    thumb.setAttribute("aria-label", weapon.name);
    row.appendChild(thumb);

    var info = DFT.el("div", "weapon-info");
    var title = DFT.el("h2", null, weapon.name);
    if (isNew) {
      title.appendChild(DFT.el("span", "new-badge", DFT.t("weapons.new_badge")));
    }
    info.appendChild(title);
    var meta = DFT.el("p", "muted",
      DFT.t("builds.classes." + (weapon.class || "other")) +
      (weapon.season ? " · " + DFT.t("weapons.season_label") + ": " + weapon.season : "") +
      (weapon.note ? " · " + weapon.note : ""));
    info.appendChild(meta);
    row.appendChild(info);
    card.appendChild(row);

    var link = DFT.el("a", "btn btn-ghost", DFT.t("weapons.view_build"));
    link.href = "builds.html#" + weapon.slug;
    card.appendChild(link);
    return card;
  }

  function render() {
    renderFilters();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var data = lastResult.data;

    var newBox = document.getElementById("new-weapons");
    newBox.textContent = "";
    var fresh = (data.new_weapons || [])
      .map(function (slug) {
        return (data.weapons || []).find(function (w) { return w.slug === slug; });
      })
      .filter(Boolean);
    if (fresh.length === 0) {
      newBox.appendChild(DFT.el("p", "muted", DFT.t("weapons.new_empty")));
    } else {
      fresh.forEach(function (w) { newBox.appendChild(weaponCard(w, true)); });
    }

    var allBox = document.getElementById("weapons");
    allBox.textContent = "";
    var shown = (data.weapons || []).filter(matches);
    if (shown.length === 0) {
      allBox.appendChild(DFT.stateBox("empty", "weapons.empty_title", "weapons.empty_body", false));
    } else {
      shown.forEach(function (w) { allBox.appendChild(weaponCard(w, false)); });
    }
  }

  function load() {
    DFT.skeletonCards(document.getElementById("new-weapons"), 1);
    DFT.skeletonCards(document.getElementById("weapons"), 6);
    DFT.fetchFeed("weapons-feed").then(function (result) {
      lastResult = result;
      if (!result.data) {
        var box = document.getElementById("weapons");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "weapons.error_title", null, true));
        document.getElementById("new-weapons").textContent = "";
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
