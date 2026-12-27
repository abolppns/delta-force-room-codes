/* Delta Watch — Weapons screen (Phase 5).
   New weapons first, then the full catalogue. Weapon images are
   class placeholders (own SVG) — the feed's SenseOS CDN image URLs
   are NEVER rendered (no hotlinking).

   Phase 2 part B adds a two-weapon compare panel over the existing
   weapon-stats data. A value is highlighted as better ONLY where
   the direction is unambiguous (higher damage / armor damage /
   capacity, lower weight); fire rate and reference price are shown
   without a winner, and missing stats render as "unknown" — never
   an invented number. */

"use strict";

(function () {
  var DFT = typeof window !== "undefined" ? window.DFT : null;
  var CLASSES = ["all", "assault", "smg", "lmg", "marksman", "sniper", "shotgun", "pistol", "special", "other"];

  /* Compare rows: [stats field, i18n label key, direction].
     direction "high"/"low" = that side is unambiguously better;
     null = shown side by side with no winner claimed. */
  var COMPARE_ROWS = [
    ["class", "weapons.stats_class", null],
    ["damage", "weapons.stats_damage", "high"],
    ["armor_damage", "weapons.stats_armor_damage", "high"],
    ["fire_rate_rpm", "weapons.stats_fire_rate", null],
    ["capacity", "weapons.stats_capacity", "high"],
    ["ammo", "weapons.stats_ammo", null],
    ["firing_modes", "weapons.stats_firing_modes", null],
    ["weight_kg", "weapons.stats_weight", "low"],
    ["size", "weapons.stats_size", null],
    ["reference_price", "weapons.stats_reference_price", null],
    ["source", "weapons.stats_source", null]
  ];

  function statValue(weapon, field) {
    if (!weapon) return null;
    var v = weapon[field];
    if (v === null || v === undefined || v === "") return null;
    if (Array.isArray(v)) return v.length ? v.join(" · ") : null;
    return v;
  }

  /* 0 = first weapon better, 1 = second, -1 = no winner (tie,
     missing value, or ambiguous direction). */
  function betterSide(a, b, field, direction) {
    if (!direction) return -1;
    var va = statValue(a, field);
    var vb = statValue(b, field);
    if (typeof va !== "number" || typeof vb !== "number" || va === vb) {
      return -1;
    }
    var firstWins = direction === "high" ? va > vb : va < vb;
    return firstWins ? 0 : 1;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      COMPARE_ROWS: COMPARE_ROWS,
      statValue: statValue,
      betterSide: betterSide
    };
  }
  if (!DFT || typeof document === "undefined") return;

  var lastResult = null;
  var lastStats = null;
  var statsBySlug = {};
  var classFilter = "all";
  var query = "";
  /* Fixes 9: only the first batch of the catalogue renders at once
     (LIST_PAGE_SIZE = 20); the "show more" button adds the next
     batch. The small "new weapons" section above it is not paged. */
  var shownCount = DFT.LIST_PAGE_SIZE;
  /* Compare selection (slugs into weapon-stats); null until the
     stats feed lands, then defaulted to the first two weapons with
     stats so the panel is never an empty shell. */
  var compareSlugs = [null, null];
  var compareLang = null;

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
        { n: DFT.fmtNum(n) });
    }
    return note;
  }

  function fmtNum(value) { return DFT.fmtNum(value); }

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
      ["weapons.stats_reference_price", fmtNum(s.reference_price)]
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
    if (!isNew) card.id = "weapon-" + weapon.slug;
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

  function compareCellText(field, value) {
    if (value === null) return null;
    if (field === "class") return DFT.t("builds.classes." + value);
    if (field === "fire_rate_rpm") {
      return DFT.t("weapons.stats_rpm", { n: fmtNum(value) });
    }
    if (field === "weight_kg") {
      return DFT.t("weapons.stats_kg", { n: fmtNum(value) });
    }
    if (typeof value === "number") return fmtNum(value);
    return String(value);
  }

  function renderCompareTable(box) {
    box.textContent = "";
    var picked = compareSlugs.map(function (slug) {
      return statsBySlug[slug] || null;
    });
    if (!picked[0] || !picked[1]) return;
    var table = DFT.el("table", "compare-table");
    var body = DFT.el("tbody");
    var head = DFT.el("tr", "compare-head");
    head.appendChild(DFT.el("th"));
    picked.forEach(function (w) {
      var th = DFT.el("th");
      th.appendChild(DFT.el("bdi", null, w.name));
      head.appendChild(th);
    });
    body.appendChild(head);
    COMPARE_ROWS.forEach(function (row) {
      var field = row[0];
      var winner = betterSide(picked[0], picked[1], field, row[2]);
      var tr = DFT.el("tr");
      tr.appendChild(DFT.el("th", null, DFT.t(row[1])));
      picked.forEach(function (w, i) {
        var td = DFT.el("td", winner === i ? "compare-better" : null);
        var text = compareCellText(field, statValue(w, field));
        if (text === null) {
          td.appendChild(DFT.el("span", "muted",
            DFT.t("weapons.unknown")));
        } else {
          td.appendChild(DFT.el("bdi", null, text));
          if (winner === i) {
            td.appendChild(document.createTextNode(" ✓"));
          }
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    table.appendChild(body);
    var wrap = DFT.el("div", "compare-wrap");
    wrap.appendChild(table);
    box.appendChild(wrap);

    var chart = DFT.el("div", "compare-chart");
    ["damage","armor_damage","fire_rate_rpm","capacity"].forEach(function(f){
      var vals = picked.map(function(w){return Number(statValue(w,f))||0;});
      var max = Math.max(vals[0],vals[1],1);
      var row = DFT.el("div","chart-row");
      row.appendChild(DFT.el("span","chart-label",f));
      vals.forEach(function(v){ var bar=DFT.el("span","chart-bar"); bar.style.width=Math.round(v/max*100)+"%"; bar.textContent=String(v); row.appendChild(bar); });
      chart.appendChild(row);
    });
    box.appendChild(chart);
    var sug = DFT.el("div","weapon-suggest");
    sug.appendChild(DFT.el("h3",null,DFT.t("guide.suggest_title")));
    [["close","guide.suggest_close"],["long","guide.suggest_long"],["balanced","guide.suggest_balanced"]].forEach(function(s){
      var b=DFT.el("button","btn",DFT.t(s[1])); b.type="button";
      b.addEventListener("click",function(){
        var all=(lastStats.weapons||[]).filter(function(w){return w.stats_available;});
        all.sort(function(a,c){
          function score(w){ return s[0]==="close" ? (w.fire_rate_rpm||0)+(w.damage||0)*10 : s[0]==="long" ? (w.damage||0)*20+(w.armor_damage||0)*10 : (w.damage||0)*10+(w.fire_rate_rpm||0)/2; }
          return score(c)-score(a);
        });
        var out=sug.querySelector(".suggest-out")||DFT.el("p","suggest-out"); out.textContent=all.slice(0,3).map(function(w){return w.name;}).join(" · "); sug.appendChild(out);
      });
      sug.appendChild(b);
    });
    box.appendChild(sug);
    box.appendChild(DFT.el("p", "muted compare-note",
      DFT.t("weapons.compare_better_note")));
    box.appendChild(DFT.el("p", "muted",
      DFT.t("weapons.stats_guide_note")));
  }

  function renderCompare() {
    var panel = document.getElementById("compare-panel");
    if (!panel || !lastStats) return;
    var statsWeapons = lastStats.weapons || [];
    if (!compareSlugs[0] || !compareSlugs[1]) {
      var withStats = statsWeapons.filter(function (w) {
        return w.stats_available;
      });
      if (withStats.length >= 2) {
        compareSlugs = [withStats[0].slug, withStats[1].slug];
      }
    }
    /* Rebuild the shell only when empty or the language changed, so
       changing a select does not steal focus mid-interaction. */
    if (panel.childNodes.length && compareLang === DFT.lang) {
      var box = document.getElementById("compare-table-box");
      if (box) renderCompareTable(box);
      return;
    }
    compareLang = DFT.lang;
    panel.textContent = "";
    panel.appendChild(DFT.el("h2", "section-title",
      DFT.t("weapons.compare_title")));
    panel.appendChild(DFT.el("p", "muted",
      DFT.t("weapons.compare_hint")));
    var pickers = DFT.el("div", "compare-pickers");
    [0, 1].forEach(function (side) {
      var wrap = DFT.el("div", "compare-picker");
      var label = DFT.el("label", "field-label",
        DFT.t(side === 0 ? "weapons.compare_first"
                         : "weapons.compare_second"));
      var select = DFT.el("select", "compare-select");
      select.id = "compare-weapon-" + side;
      label.setAttribute("for", select.id);
      statsWeapons.forEach(function (w) {
        var opt = DFT.el("option", null, w.name);
        opt.value = w.slug;
        if (w.slug === compareSlugs[side]) opt.selected = true;
        select.appendChild(opt);
      });
      select.addEventListener("change", function () {
        compareSlugs[side] = select.value;
        renderCompareTable(document.getElementById("compare-table-box"));
      });
      wrap.appendChild(label);
      wrap.appendChild(select);
      pickers.appendChild(wrap);
    });
    panel.appendChild(pickers);
    var tableBox = DFT.el("div");
    tableBox.id = "compare-table-box";
    panel.appendChild(tableBox);
    renderCompareTable(tableBox);
  }

  function render() {
    renderFilters();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    renderCompare();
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
    var hashSlug = window.location.hash.replace("#weapon-", "");
    var hashIdx = shown.findIndex(function (w) { return w.slug === hashSlug; });
    if (hashIdx >= shownCount) shownCount = hashIdx + 1;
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
    DFT.focusHashTarget();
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
