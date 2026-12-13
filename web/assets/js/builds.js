/* Delta Force Tracker — Builds screen (Phase 5).
   Top Gunsmith build per weapon, with class/mode/tag filters and
   search. The displayed mode badge always comes from the code's mode
   segment (feed field "mode"), never from a label; the mode FILTER
   also honours the feed's "modes" list, so a build the source lists
   for Operations is findable under Operations even when its code
   segment says Warfare (3 such builds in the 2026-12-10 snapshot).
   The card's meta line lists every mode so that never looks like a
   bug.

   Honesty rule (docs/SOURCES.md §3/3b): there is NO permitted live
   build source yet — SenseOS refused weapon data (images only) and
   DF Builds is disabled pending permission. The 39 codes shown are
   the pre-refusal snapshot fetched 2026-12-10; the page says so, with
   the date, and warns codes may stop working after game updates.
   Nothing here fetches or invents codes.

   The filter logic is pure and exported for node unit tests
   (tests/test_builds.py), same pattern as assistant.js. */

"use strict";

(function () {
  var DFT = typeof window !== "undefined" ? window.DFT : null;
  var CLASSES = ["all", "assault", "smg", "lmg", "marksman", "sniper", "shotgun", "pistol", "special", "other"];
  var MODES = ["all", "warfare", "operations", "detonation"];
  var SOURCE_NAMES = { senseos: "SenseOS", dfbuilds: "Delta Force Builds" };

  /* ---------- pure logic (unit-tested) ---------- */

  function weaponClassOf(build, weapons) {
    // Top-build entries carry no class; it lives in the weapons array.
    var list = weapons || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].slug === build.slug) return (list[i].class || "other").toLowerCase();
    }
    return "other";
  }

  function buildModes(build) {
    var modes = (build.modes || []).slice();
    if (build.mode && modes.indexOf(build.mode) === -1) modes.push(build.mode);
    return modes;
  }

  /* opts: {query, classFilter, modeFilter, tagFilter}; "all"/"" = off.
     Search matches weapon name, slug and tag (all lower-cased). */
  function buildMatches(build, opts, weapons) {
    opts = opts || {};
    if (opts.classFilter && opts.classFilter !== "all" &&
        weaponClassOf(build, weapons) !== opts.classFilter) return false;
    if (opts.modeFilter && opts.modeFilter !== "all" &&
        buildModes(build).indexOf(opts.modeFilter) === -1) return false;
    if (opts.tagFilter && opts.tagFilter !== "all" &&
        (build.tag || "") !== opts.tagFilter) return false;
    var query = (opts.query || "").trim().toLowerCase();
    if (query) {
      var hay = (build.weapon + " " + build.slug + " " + (build.tag || "")).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function filterBuilds(builds, opts, weapons) {
    return (builds || []).filter(function (build) {
      return buildMatches(build, opts, weapons);
    });
  }

  /* Distinct non-empty tags present in the data, most-used first.
     15 of the 39 snapshot builds carry no tag; they stay reachable
     under "all tags" and are never given an invented tag. */
  function availableTags(builds) {
    var counts = {};
    (builds || []).forEach(function (build) {
      if (build.tag) counts[build.tag] = (counts[build.tag] || 0) + 1;
    });
    return Object.keys(counts).sort(function (a, b) {
      return counts[b] - counts[a] || (a < b ? -1 : 1);
    });
  }

  /* Snapshot date (YYYY-MM-DD) for the stale warning / per-build
     source line: the matching source's fetched_at when the feed
     records one, else the feed's generated_at. "" when unknown —
     the UI then omits the date instead of guessing one. */
  function snapshotDate(data, sourceId) {
    if (!data) return "";
    var sources = data.sources || [];
    for (var i = 0; i < sources.length; i++) {
      if (sourceId && sources[i].id === sourceId && sources[i].fetched_at) {
        return String(sources[i].fetched_at).slice(0, 10);
      }
    }
    return data.generated_at ? String(data.generated_at).slice(0, 10) : "";
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      buildMatches: buildMatches,
      filterBuilds: filterBuilds,
      availableTags: availableTags,
      buildModes: buildModes,
      weaponClassOf: weaponClassOf,
      snapshotDate: snapshotDate
    };
  }
  if (!DFT || typeof document === "undefined") return;

  /* ---------- page state ---------- */

  var lastResult = null;
  var classFilter = "all";
  var modeFilter = "all";
  var tagFilter = "all";
  var query = "";
  /* Fixes 9: only the first batch renders at once (LIST_PAGE_SIZE
     = 20); the "show more" button adds the next batch. */
  var shownCount = DFT.LIST_PAGE_SIZE;

  function currentOpts() {
    return { query: query, classFilter: classFilter,
             modeFilter: modeFilter, tagFilter: tagFilter };
  }

  function weapons() {
    return (lastResult && lastResult.data && lastResult.data.weapons) || [];
  }

  function chipRow(container, values, current, labelFor, onPick) {
    if (!container) return;
    container.textContent = "";
    values.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip", labelFor(value));
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === current ? "true" : "false");
      btn.addEventListener("click", function () { onPick(value); });
      container.appendChild(btn);
    });
  }

  function renderFilters() {
    chipRow(document.getElementById("class-chips"), CLASSES, classFilter,
      function (v) {
        return v === "all" ? DFT.t("builds.class_all")
                           : DFT.t("builds.classes." + v);
      },
      function (v) { classFilter = v; shownCount = DFT.LIST_PAGE_SIZE; render(); });
    chipRow(document.getElementById("mode-chips"), MODES, modeFilter,
      function (v) {
        return v === "all" ? DFT.t("builds.mode_all")
                           : DFT.t("builds.modes." + v);
      },
      function (v) { modeFilter = v; shownCount = DFT.LIST_PAGE_SIZE; render(); });
    var builds = (lastResult && lastResult.data && lastResult.data.top_builds) || [];
    chipRow(document.getElementById("tag-chips"),
      ["all"].concat(availableTags(builds)), tagFilter,
      function (v) {
        return v === "all" ? DFT.t("builds.tag_all") : tagText(v);
      },
      function (v) { tagFilter = v; shownCount = DFT.LIST_PAGE_SIZE; render(); });
    var clear = document.getElementById("clear-filters");
    if (clear) {
      var active = query || classFilter !== "all" ||
                   modeFilter !== "all" || tagFilter !== "all";
      clear.hidden = !active;
    }
  }

  /* Dates inside Persian sentences get a bidi isolate so
     2026-12-10 does not render segment-reversed in RTL. */
  function ltrDate(isoDate) {
    return "\u2066" + DFT.fmtNum(isoDate) + "\u2069";
  }

  /* Clear stale warning: snapshot date + feed paused + no permitted
     live source + codes may break after game updates. Shown whenever
     the feed is not fresh — never present the snapshot as live. */
  function staleBanner(data) {
    var box = DFT.el("div", "banner banner-warning");
    box.setAttribute("role", "status");
    box.appendChild(DFT.icon("icon-alert-triangle"));
    var text = DFT.el("div");
    text.appendChild(DFT.el("strong", null, DFT.t("builds.stale_title")));
    var date = snapshotDate(data);
    text.appendChild(document.createTextNode(
      DFT.t("builds.stale_warning", { date: ltrDate(date) })));
    box.appendChild(text);
    return box;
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
    if (data.status === "paused" || data.status === "stale") {
      slot.appendChild(staleBanner(data));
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
        n: DFT.fmtNum(m[1]),
        role: roleText(m[2]),
        mode: DFT.t("builds.modes." + m[3].toLowerCase())
      });
    }
    m = why.match(/^Copied ([\d,]+) times at its source$/);
    if (m) {
      return DFT.t("builds.why_copied", {
        n: DFT.fmtNum(m[1])
      });
    }
    m = why.match(/^(\d+) votes? at its source$/);
    if (m) {
      return DFT.t("builds.why_votes", {
        n: DFT.fmtNum(m[1])
      });
    }
    return why;
  }

  /* Per-build provenance, always visible (not buried in details):
     source name + snapshot date + link to the build at its source. */
  function sourceLine(build, data) {
    var line = DFT.el("p", "muted build-source");
    var name = SOURCE_NAMES[build.source] || build.source || "";
    var date = snapshotDate(data, build.source);
    line.appendChild(document.createTextNode(DFT.t("builds.source_on", {
      source: name, date: ltrDate(date)
    })));
    if (build.url) {
      line.appendChild(document.createTextNode(" · "));
      line.appendChild(DFT.externalLink(build.url, DFT.t("builds.view_source")));
    }
    return line;
  }

  function renderBuilds(builds) {
    var container = document.getElementById("builds");
    container.textContent = "";
    var shown = filterBuilds(builds, currentOpts(), weapons());
    var count = document.getElementById("count");
    if (count) count.textContent = DFT.t("builds.count", { n: DFT.fmtNum(shown.length) });
    if (shown.length === 0) {
      container.appendChild(DFT.stateBox("empty", "builds.empty_title", "builds.empty_body", false));
    } else {
      shown.slice(0, shownCount).forEach(function (build) {
      var cls = weaponClassOf(build, weapons());
      var card = DFT.el("article", "card");

      var top = DFT.el("div", "code-card-top");
      top.appendChild(DFT.icon(DFT.classIcon(cls), "icon icon-lg map-icon"));
      top.appendChild(DFT.el("h2", null, build.weapon));
      var badge = DFT.el("span", "mode-badge", DFT.t("builds.modes." + build.mode));
      top.appendChild(badge);
      card.appendChild(top);

      var modes = buildModes(build).map(function (m) {
        return DFT.t("builds.modes." + m);
      }).join(" · ");
      var meta = DFT.el("p", "muted",
        DFT.t("builds.classes." + cls) + " · " + modes +
        (build.tag ? " · " + tagText(build.tag) : ""));
      card.appendChild(meta);

      var code = DFT.el("div", "build-code", build.code);
      code.setAttribute("dir", "ltr");
      card.appendChild(code);

      /* One-tap copy; DFT.copyText only shows the success toast when
         a copy actually happened and shows common.copy_failed
         otherwise — never a false "copied". */
      var btn = DFT.el("button", "btn btn-primary", null);
      btn.type = "button";
      btn.appendChild(DFT.icon("icon-copy"));
      btn.appendChild(document.createTextNode(DFT.t("builds.copy_build")));
      btn.addEventListener("click", function () {
        DFT.copyText(build.code, DFT.t("builds.build_copied"));
      });
      card.appendChild(btn);

      card.appendChild(sourceLine(build, lastResult.data));

      /* Fixes 9: compact card — the code + copy button above are
         the card's job; parts and why live in the collapsed details. */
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
    var clear = document.getElementById("clear-filters");
    if (clear) {
      clear.addEventListener("click", function () {
        query = "";
        search.value = "";
        classFilter = "all";
        modeFilter = "all";
        tagFilter = "all";
        shownCount = DFT.LIST_PAGE_SIZE;
        render();
      });
    }
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
  });
})();
