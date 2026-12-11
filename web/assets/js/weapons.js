/* Delta Force Tracker — Weapons screen (Phase 5).
   New weapons first, then the full catalogue. Weapon images are
   class placeholders (own SVG) — the feed's SenseOS CDN image URLs
   are NEVER rendered (no hotlinking). */

"use strict";

(function () {
  var DFT = window.DFT;
  var CLASSES = ["all", "assault", "smg", "lmg", "marksman", "sniper", "shotgun", "pistol", "other"];

  var lastResult = null;
  var lastStats = null;
  var statsBySlug = {};
  var classFilter = "all";
  var query = "";
  /* Fixes 9: only the first batch of the catalogue renders at once
     (LIST_PAGE_SIZE = 20); the "show more" button adds the next
     batch. The small "new weapons" section above it is not paged. */
  var shownCount = DFT.LIST_PAGE_SIZE;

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

  /* BUG 36: the feed's season/note are raw English fragments
     ("Genesis", "6 changes", "No changes yet"). Rendered verbatim
     inside a Persian RTL sentence, the bidi algorithm scrambled the
     Latin runs — "فصل: 6 · Genesis changes", "فصل: No changes yet".
     Season names are proper nouns and stay as-is ("Not stated" is the
     one non-name); the changes count is translated, with Persian
     digits, so the line keeps a single Latin run. Unknown note
     formats are shown unchanged — never hidden, never guessed. */
  function seasonText(season) {
    if (!season) return "";
    if (season === "Not stated") return DFT.t("weapons.season_not_stated");
    return season;
  }

  function noteText(note) {
    if (!note) return "";
    if (note === "No changes yet") return DFT.t("weapons.changes_none");
    var m = note.match(/^(\d+) changes?$/);
    if (m) {
      var n = parseInt(m[1], 10);
      return DFT.t(n === 1 ? "weapons.changes_one" : "weapons.changes_count",
        { n: DFT.lang === "fa" ? DFT.faNum(n) : String(n) });
    }
    return note;
  }

  function fmtNum(value) {
    var s = String(value);
    return DFT.lang === "fa" ? DFT.faNum(s) : s;
  }

  /* Base stats from data/weapon-stats.json (th.gl reference values).
     Every catalogue weapon has an entry; only Tenglong has
     stats_available false (no th.gl page). A weapon with no entry at
     all renders no stats block — never a guessed number. */
  function statsBlock(weapon) {
    var s = statsBySlug[weapon.slug];
    if (!s) return null;
    if (!s.stats_available) {
      return DFT.el("p", "muted", DFT.t("weapons.stats_unavailable"));
    }
    var wrap = DFT.el("div");
    var table = DFT.el("table", "health-table");
    var body = DFT.el("tbody");
    var rows = [
      ["weapons.stats_damage", fmtNum(s.damage)],
      ["weapons.stats_armor_damage", fmtNum(s.armor_damage)],
      ["weapons.stats_fire_rate", DFT.t("weapons.stats_rpm", { n: fmtNum(s.fire_rate_rpm) })],
      ["weapons.stats_capacity", fmtNum(s.capacity)],
      ["weapons.stats_ammo", s.ammo],
      ["weapons.stats_weight", DFT.t("weapons.stats_kg", { n: fmtNum(s.weight_kg) })],
      ["weapons.stats_reference_price", fmtNum(s.reference_price.toLocaleString("en-US"))]
    ];
    rows.forEach(function (r) {
      var tr = DFT.el("tr");
      tr.appendChild(DFT.el("th", null, DFT.t(r[0])));
      tr.appendChild(DFT.el("td", null, r[1]));
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    wrap.appendChild(DFT.el("p", "muted", DFT.t("weapons.stats_guide_note")));
    return wrap;
  }

  function weaponCard(weapon, isNew) {
    var card = DFT.el("article", "card");
    var row = DFT.el("div", "weapon-row");

    var thumb = DFT.el("div", "weapon-thumb");
    /* BUG 38: one identical rifle glyph for all 70 weapons read as a
       "missing picture". Each class now gets its own icon. */
    thumb.appendChild(DFT.icon(DFT.classIcon(weapon.class)));
    thumb.setAttribute("role", "img");
    thumb.setAttribute("aria-label", weapon.name);
    row.appendChild(thumb);

    var info = DFT.el("div", "weapon-info");
    var title = DFT.el("h2");
    // Weapon names are English and may start with "." (".357
    // Revolver") — <bdi> keeps the leading dot from jumping to the
    // line start in the RTL page (Fixes 8).
    title.appendChild(DFT.el("bdi", null, weapon.name));
    if (isNew) {
      title.appendChild(DFT.el("span", "new-badge", DFT.t("weapons.new_badge")));
    }
    info.appendChild(title);
    var meta = DFT.el("p", "muted",
      DFT.t("builds.classes." + (weapon.class || "other")) +
      (weapon.season ? " · " + DFT.t("weapons.season_label") + ": " + seasonText(weapon.season) : "") +
      (weapon.note ? " · " + noteText(weapon.note) : ""));
    info.appendChild(meta);
    row.appendChild(info);
    card.appendChild(row);

    var link = DFT.el("a", "btn btn-ghost", DFT.t("weapons.view_build"));
    link.href = "builds.html#" + weapon.slug;
    card.appendChild(link);

    /* Fixes 9: compact card — the stats table is the tall part, so
       it lives in the collapsed details; the view-build link stays
       in the compact part (it is the card's main action). */
    var stats = statsBlock(weapon);
    if (stats) {
      var details = DFT.cardDetails();
      details.appendChild(stats);
      card.appendChild(details);
    }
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
      shown.slice(0, shownCount).forEach(function (w) { allBox.appendChild(weaponCard(w, false)); });
    }
    var count = document.getElementById("count");
    if (count) count.textContent = DFT.t("weapons.count", { n: fmtNum(shown.length) });
    var pager = document.getElementById("pager");
    if (pager) DFT.renderShowMore(pager, shown.length, shownCount, function () {
      shownCount += DFT.LIST_PAGE_SIZE;
      render();
    });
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
    /* Stats are a separate static feed; if it fails to load the page
       still works, the cards just show no stats block. */
    DFT.fetchFeed("weapon-stats").then(function (result) {
      if (!result.data) return;
      lastStats = result.data;
      statsBySlug = {};
      (result.data.weapons || []).forEach(function (s) { statsBySlug[s.slug] = s; });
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
