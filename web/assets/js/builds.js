/* Delta Force Tracker — Builds screen (Phase 5).
   Top Gunsmith build per weapon, with class/mode filters and search.
   The displayed mode always comes from the code's mode segment
   (feed field "mode"), never from a label. */

"use strict";

(function () {
  var DFT = window.DFT;
  var CLASSES = ["all", "assault", "smg", "lmg", "marksman", "sniper", "shotgun", "pistol", "other"];
  var MODES = ["all", "warfare", "operations", "detonation"];

  var lastResult = null;
  var classFilter = "all";
  var modeFilter = "all";
  var query = "";
  /* Fixes 9: only the first batch renders at once (LIST_PAGE_SIZE
     = 20); the "show more" button adds the next batch. */
  var shownCount = DFT.LIST_PAGE_SIZE;

  function weaponClass(build) {
    // Top-build entries carry no class; it lives in the weapons array.
    var weapons = (lastResult && lastResult.data && lastResult.data.weapons) || [];
    for (var i = 0; i < weapons.length; i++) {
      if (weapons[i].slug === build.slug) return (weapons[i].class || "other").toLowerCase();
    }
    return "other";
  }

  function matches(build) {
    if (classFilter !== "all" && weaponClass(build) !== classFilter) return false;
    if (modeFilter !== "all" && build.mode !== modeFilter) return false;
    if (query) {
      var hay = (build.weapon + " " + build.slug).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function chipRow(container, values, current, labelKey, onPick) {
    container.textContent = "";
    values.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t(labelKey === "class" ? "builds.class_all" : "builds.mode_all")
          : labelKey === "class" ? DFT.t("builds.classes." + value)
          : DFT.t("builds.modes." + value));
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === current ? "true" : "false");
      btn.addEventListener("click", function () { onPick(value); });
      container.appendChild(btn);
    });
  }

  function renderFilters() {
    chipRow(document.getElementById("class-chips"), CLASSES, classFilter, "class",
      function (v) { classFilter = v; shownCount = DFT.LIST_PAGE_SIZE; render(); });
    chipRow(document.getElementById("mode-chips"), MODES, modeFilter, "mode",
      function (v) { modeFilter = v; shownCount = DFT.LIST_PAGE_SIZE; render(); });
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
      slot.appendChild(DFT.banner("info", "status.paused", "builds.paused_note"));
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

  /* BUG 37: the feed's build notes are verbatim English source text
     ("Ranked number 1 for Long Range in Warfare at its source",
     "Copied 25,542 times at its source", "67 votes at its source").
     The three patterns are fully regular, so they render through
     i18n templates with Persian digits and translated roles/modes.
     Anything matching no pattern is shown unchanged — never hidden,
     never guessed. The tag ("Long Range", "Budget", ...) is a closed
     set and is translated the same way. */
  var ROLE_KEYS = {
    "Long Range": "long_range",
    "Close Range": "close_range",
    "Sniper": "sniper",
    "Secondary": "secondary"
  };

  function roleText(role) {
    var key = ROLE_KEYS[role];
    return key ? DFT.t("builds.roles." + key) : role;
  }

  function tagText(tag) {
    if (!tag) return "";
    var key = tag.toLowerCase().replace(/-/g, "_").replace(/ /g, "_");
    var s = DFT.t("builds.tags." + key);
    return s === "builds.tags." + key ? tag : s;
  }

  function whyText(why) {
    if (!why) return "";
    var m = why.match(/^Ranked number (\d+) for (.+) in (Warfare|Operations|Detonation) at its source$/);
    if (m) {
      return DFT.t("builds.why_ranked", {
        n: DFT.lang === "fa" ? DFT.faNum(m[1]) : m[1],
        role: roleText(m[2]),
        mode: DFT.t("builds.modes." + m[3].toLowerCase())
      });
    }
    m = why.match(/^Copied ([\d,]+) times at its source$/);
    if (m) {
      return DFT.t("builds.why_copied", {
        n: DFT.lang === "fa" ? DFT.faNum(m[1]) : m[1]
      });
    }
    m = why.match(/^(\d+) votes? at its source$/);
    if (m) {
      return DFT.t("builds.why_votes", {
        n: DFT.lang === "fa" ? DFT.faNum(m[1]) : m[1]
      });
    }
    return why;
  }

  function renderBuilds(builds) {
    var container = document.getElementById("builds");
    container.textContent = "";
    var shown = builds.filter(matches);
    var count = document.getElementById("count");
    if (count) count.textContent = DFT.t("builds.count", { n: DFT.fmtNum(shown.length) });
    if (shown.length === 0) {
      container.appendChild(DFT.stateBox("empty", "builds.empty_title", "builds.empty_body", false));
    } else {
      shown.slice(0, shownCount).forEach(function (build) {
      var card = DFT.el("article", "card");

      var top = DFT.el("div", "code-card-top");
      top.appendChild(DFT.icon(DFT.classIcon(weaponClass(build)), "icon icon-lg map-icon"));
      top.appendChild(DFT.el("h2", null, build.weapon));
      var badge = DFT.el("span", "mode-badge", DFT.t("builds.modes." + build.mode));
      top.appendChild(badge);
      card.appendChild(top);

      var meta = DFT.el("p", "muted",
        DFT.t("builds.classes." + weaponClass(build)) +
        (build.tag ? " · " + tagText(build.tag) : ""));
      card.appendChild(meta);

      var code = DFT.el("div", "build-code", build.code);
      code.setAttribute("dir", "ltr");
      card.appendChild(code);

      var btn = DFT.el("button", "btn btn-primary", null);
      btn.type = "button";
      btn.appendChild(DFT.icon("icon-copy"));
      btn.appendChild(document.createTextNode(DFT.t("builds.copy_build")));
      btn.addEventListener("click", function () {
        DFT.copyText(build.code, DFT.t("builds.build_copied"));
      });
      card.appendChild(btn);

      /* Fixes 9: compact card — the code + copy button above are
         the card's job; parts, why and the source link live in the
         collapsed details. */
      var details = DFT.cardDetails();
      if (build.parts && build.parts.length > 0) {
        details.appendChild(DFT.el("h3", null, DFT.t("builds.parts_title")));
        var list = DFT.el("ul", "parts-list");
        build.parts.forEach(function (part) {
          list.appendChild(DFT.el("li", null, part));
        });
        details.appendChild(list);
      } else {
        details.appendChild(DFT.el("p", "muted", DFT.t("builds.no_parts")));
      }

      if (build.why) {
        var why = DFT.el("p", "muted why");
        why.appendChild(DFT.el("strong", null, DFT.t("builds.why_label") + ": "));
        why.appendChild(document.createTextNode(whyText(build.why)));
        details.appendChild(why);
      }

      if (build.url) {
        details.appendChild(DFT.externalLink(
          build.url, DFT.t("common.source") + ": " + build.source));
      }
      card.appendChild(details);

      container.appendChild(card);
      });
    }
    var pager = document.getElementById("pager");
    if (pager) DFT.renderShowMore(pager, shown.length, shownCount, function () {
      shownCount += DFT.LIST_PAGE_SIZE;
      render();
    });
  }

  function render() {
    renderFilters();
    if (lastResult && lastResult.data) {
      renderStatus(lastResult);
      renderBuilds(lastResult.data.top_builds || []);
    }
  }

  function load() {
    var container = document.getElementById("builds");
    DFT.skeletonCards(container, 4);
    // Deep link from the Weapons page: builds.html#<weapon-slug>
    // pre-fills the search with that weapon.
    if (window.location.hash.length > 1) {
      query = window.location.hash.slice(1).toLowerCase();
      document.getElementById("search").value = query;
    }
    DFT.fetchFeed("weapons-feed").then(function (result) {
      lastResult = result;
      if (!result.data) {
        container.textContent = "";
        container.appendChild(DFT.stateBox("error", "builds.error_title", null, true));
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
