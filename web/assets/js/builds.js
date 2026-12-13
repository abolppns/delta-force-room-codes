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

   Phase 2 part B adds: favorites (star, localStorage), a two-build
   compare panel, share-code copy, and importing a pasted code as a
   personal build. Personal builds live only in localStorage, are
   always labelled personal/unverified, and never join the feed
   snapshot or its stale warning claims. Weapon/mode for a personal
   build come only from the code's own segments when they parse;
   anything else stays unknown, never guessed.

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
    if (opts.favoritesOnly &&
        (opts.favorites || []).indexOf(build.code) === -1) return false;
    var query = (opts.query || "").trim().toLowerCase();
    if (query) {
      var hay = (build.weapon + " " + build.slug + " " + (build.tag || "") +
                 " " + (build.name || "")).toLowerCase();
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

  /* A Gunsmith share code is "<weapon>-<Mode>-<hash>"; the weapon
     part may contain spaces ("CI-19 Assault Rifle-Warfare-6HL...").
     Extract that shape from pasted text (a bare code, or a code
     inside a shared message). A single spaceless token is accepted
     as an opaque code with unknown weapon/mode. Anything else is
     rejected (null) rather than stored as a guessed build. */
  function parseShareCode(text) {
    var raw = String(text || "").trim();
    if (!raw) return null;
    var m = raw.match(/(.+?)-(Warfare|Operations|Detonation)-([A-Za-z0-9]{6,})/);
    if (m) {
      var weapon = m[1].replace(/^[\s"'«»<(\[]+/, "").trim();
      // A shared message may precede the code on the same line; the
      // weapon segment is the part after the last sentence break.
      var cut = Math.max(weapon.lastIndexOf("\n"), weapon.lastIndexOf(": "));
      if (cut !== -1) weapon = weapon.slice(cut + 1).trim();
      if (!weapon) return null;
      return {
        code: weapon + "-" + m[2] + "-" + m[3],
        weapon: weapon,
        mode: m[2].toLowerCase()
      };
    }
    if (!/\s/.test(raw) && raw.length >= 8) {
      return { code: raw, weapon: "", mode: "" };
    }
    return null;
  }

  /* Stored personal entry {name, code, added_at} -> build-shaped
     object for the list/compare. The catalogue slug is matched only
     when the code's weapon segment names a catalogue weapon (exact,
     or the catalogue name extends it, e.g. "RM277" ->
     "RM277 Assault Rifle"); otherwise slug stays "" and no class
     is claimed. */
  function personalBuild(entry, weapons) {
    var parsed = parseShareCode(entry.code) ||
      { code: entry.code, weapon: "", mode: "" };
    var slug = "";
    (weapons || []).forEach(function (w) {
      if (!parsed.weapon || slug) return;
      if (w.name === parsed.weapon ||
          w.name.indexOf(parsed.weapon + " ") === 0) slug = w.slug;
    });
    return {
      weapon: parsed.weapon || entry.name,
      name: entry.name,
      slug: slug,
      mode: parsed.mode,
      modes: parsed.mode ? [parsed.mode] : [],
      tag: "",
      source: "personal",
      code: entry.code,
      parts: [],
      why: "",
      personal: true,
      added_at: entry.added_at || ""
    };
  }

  function toggleInList(list, id) {
    var out = (list || []).slice();
    var i = out.indexOf(id);
    if (i === -1) out.push(id); else out.splice(i, 1);
    return out;
  }

  /* Compare selection holds at most two codes; picking a third
     replaces the oldest pick instead of dead-ending the user. */
  function toggleCompare(list, id) {
    var out = toggleInList(list, id);
    while (out.length > 2) out.shift();
    return out;
  }

  /* Fields whose values differ AND are known on both sides — the
     compare panel highlights exactly these, never a missing value. */
  function differingFields(a, b, fields) {
    return (fields || []).filter(function (f) {
      return a[f] && b[f] && a[f] !== b[f];
    });
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      buildMatches: buildMatches,
      filterBuilds: filterBuilds,
      availableTags: availableTags,
      buildModes: buildModes,
      weaponClassOf: weaponClassOf,
      snapshotDate: snapshotDate,
      parseShareCode: parseShareCode,
      personalBuild: personalBuild,
      toggleInList: toggleInList,
      toggleCompare: toggleCompare,
      differingFields: differingFields
    };
  }
  if (!DFT || typeof document === "undefined") return;

  /* ---------- page state ---------- */

  var FAVORITES_KEY = "dft-build-favorites";
  var PERSONAL_KEY = "dft-personal-builds";

  var lastResult = null;
  var classFilter = "all";
  var modeFilter = "all";
  var tagFilter = "all";
  var query = "";
  var favoritesOnly = false;
  var compareIds = [];

  function loadStored(key, fallback) {
    try {
      var parsed = JSON.parse(localStorage.getItem(key) || "null");
      return Array.isArray(parsed) ? parsed : fallback;
    } catch (e) { return fallback; }
  }

  function saveStored(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (e) { /* private mode: state still works for the session */ }
  }

  var favorites = loadStored(FAVORITES_KEY, []);
  var personalEntries = loadStored(PERSONAL_KEY, []).filter(function (e) {
    return e && e.name && e.code;
  });
  /* Fixes 9: only the first batch renders at once (LIST_PAGE_SIZE
     = 20); the "show more" button adds the next batch. */
  var shownCount = DFT.LIST_PAGE_SIZE;

  function currentOpts() {
    return { query: query, classFilter: classFilter,
             modeFilter: modeFilter, tagFilter: tagFilter,
             favoritesOnly: favoritesOnly, favorites: favorites };
  }

  /* Personal builds first (they are the user's own), then the feed
     snapshot. Compare/favorites key on the code, which is unique
     across both lists (import rejects duplicates). */
  function allBuilds() {
    var feed = (lastResult && lastResult.data &&
                lastResult.data.top_builds) || [];
    return personalEntries.map(function (entry) {
      return personalBuild(entry, weapons());
    }).concat(feed);
  }

  function buildByCode(code) {
    var list = allBuilds();
    for (var i = 0; i < list.length; i++) {
      if (list[i].code === code) return list[i];
    }
    return null;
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
    var favBtn = document.getElementById("fav-filter");
    if (favBtn) {
      favBtn.setAttribute("aria-pressed", favoritesOnly ? "true" : "false");
    }
    var clear = document.getElementById("clear-filters");
    if (clear) {
      var active = query || classFilter !== "all" ||
                   modeFilter !== "all" || tagFilter !== "all" ||
                   favoritesOnly;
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
    if (build.personal) {
      line.appendChild(document.createTextNode(
        DFT.t("builds.personal_source") +
        (build.added_at
          ? " · " + ltrDate(String(build.added_at).slice(0, 10)) : "")));
      return line;
    }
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
      container.appendChild(favoritesOnly && favorites.length === 0
        ? DFT.stateBox("empty", "builds.favorites_empty_title",
                       "builds.favorites_empty_body", false)
        : DFT.stateBox("empty", "builds.empty_title", "builds.empty_body", false));
    } else {
      shown.slice(0, shownCount).forEach(function (build) {
      var cls = weaponClassOf(build, weapons());
      var card = DFT.el("article", "card" + (build.personal ? " card-personal" : ""));

      var top = DFT.el("div", "code-card-top");
      top.appendChild(DFT.icon(DFT.classIcon(cls), "icon icon-lg map-icon"));
      var heading = DFT.el("h2");
      heading.appendChild(DFT.el("bdi", null,
        build.personal ? build.name : build.weapon));
      top.appendChild(heading);
      if (build.personal) {
        top.appendChild(DFT.el("span", "mode-badge badge-personal",
          DFT.t("builds.personal_badge")));
      }
      if (build.mode) {
        top.appendChild(DFT.el("span", "mode-badge",
          DFT.t("builds.modes." + build.mode)));
      }
      var isFav = favorites.indexOf(build.code) !== -1;
      var star = DFT.el("button", "star-btn", isFav ? "★" : "☆");
      star.type = "button";
      star.setAttribute("aria-pressed", isFav ? "true" : "false");
      star.setAttribute("aria-label", DFT.t(isFav
        ? "builds.favorite_remove" : "builds.favorite_add"));
      star.addEventListener("click", function () {
        favorites = toggleInList(favorites, build.code);
        saveStored(FAVORITES_KEY, favorites);
        render();
      });
      top.appendChild(star);
      card.appendChild(top);

      var modes = buildModes(build).map(function (m) {
        return DFT.t("builds.modes." + m);
      }).join(" · ");
      /* A personal build whose weapon matched no catalogue entry
         claims no class; its parsed weapon name (when it differs
         from the user's name) is shown instead of being hidden. */
      var metaParts = [];
      if (!build.personal || build.slug) {
        metaParts.push(DFT.t("builds.classes." + cls));
      }
      if (build.personal && build.weapon !== build.name) {
        metaParts.push(build.weapon);
      }
      if (modes) metaParts.push(modes);
      if (build.tag) metaParts.push(tagText(build.tag));
      if (metaParts.length) {
        card.appendChild(DFT.el("p", "muted", metaParts.join(" · ")));
      }

      var code = DFT.el("div", "build-code", build.code);
      code.setAttribute("dir", "ltr");
      card.appendChild(code);

      /* One-tap copy; DFT.copyText only shows the success toast when
         a copy actually happened and shows common.copy_failed
         otherwise — never a false "copied". */
      var actions = DFT.el("div", "card-actions");
      var btn = DFT.el("button", "btn btn-primary", null);
      btn.type = "button";
      btn.appendChild(DFT.icon("icon-copy"));
      btn.appendChild(document.createTextNode(DFT.t("builds.copy_build")));
      btn.addEventListener("click", function () {
        DFT.copyText(build.code, DFT.t("builds.build_copied"));
      });
      actions.appendChild(btn);

      /* Share = the same code, copied for sending to another player,
         who imports it above; the toast says exactly that. */
      var share = DFT.el("button", "btn btn-ghost",
        DFT.t("builds.share_build"));
      share.type = "button";
      share.addEventListener("click", function () {
        DFT.copyText(build.code, DFT.t("builds.share_copied"));
      });
      actions.appendChild(share);

      var inCompare = compareIds.indexOf(build.code) !== -1;
      var compareBtn = DFT.el("button", "btn btn-ghost",
        DFT.t(inCompare ? "builds.compare_remove" : "builds.compare_add"));
      compareBtn.type = "button";
      compareBtn.setAttribute("aria-pressed", inCompare ? "true" : "false");
      compareBtn.addEventListener("click", function () {
        compareIds = toggleCompare(compareIds, build.code);
        render();
        var panel = document.getElementById("compare-panel");
        if (panel && compareIds.length === 2) {
          panel.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
      actions.appendChild(compareBtn);

      if (build.personal) {
        var del = DFT.el("button", "btn btn-ghost btn-danger",
          DFT.t("builds.delete_personal"));
        del.type = "button";
        del.addEventListener("click", function () {
          personalEntries = personalEntries.filter(function (e) {
            return e.code !== build.code;
          });
          saveStored(PERSONAL_KEY, personalEntries);
          compareIds = compareIds.filter(function (id) {
            return id !== build.code;
          });
          DFT.showToast(DFT.t("builds.personal_deleted"));
          render();
        });
        actions.appendChild(del);
      }
      card.appendChild(actions);

      card.appendChild(sourceLine(build, lastResult.data));

      /* Fixes 9: compact card — the code + copy button above are
         the card's job; parts and why live in the collapsed details.
         Personal builds have neither, so no empty details box. */
      if (build.personal) {
        container.appendChild(card);
        return;
      }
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

  /* Display values for one compare column. "" means the data does
     not exist (no tag, unparsed personal code, ...); the panel
     renders builds.unknown for it and never highlights it as a
     difference. */
  function compareValues(build) {
    var data = lastResult && lastResult.data;
    return {
      weapon: build.personal ? build.name : build.weapon,
      weaponSub: build.personal && build.weapon !== build.name
        ? build.weapon : "",
      mode: buildModes(build).map(function (m) {
        return DFT.t("builds.modes." + m);
      }).join(" · "),
      tag: build.tag ? tagText(build.tag) : "",
      source: build.personal
        ? DFT.t("builds.personal_source")
        : (SOURCE_NAMES[build.source] || build.source || ""),
      date: build.personal
        ? String(build.added_at || "").slice(0, 10)
        : snapshotDate(data, build.source)
    };
  }

  function renderCompare() {
    var panel = document.getElementById("compare-panel");
    if (!panel) return;
    panel.textContent = "";
    panel.appendChild(DFT.el("h2", "section-title",
      DFT.t("builds.compare_title")));
    var picked = compareIds.map(buildByCode).filter(Boolean);
    if (picked.length < 2) {
      panel.appendChild(DFT.el("p", "muted", picked.length === 1
        ? DFT.t("builds.compare_selected", { n: DFT.fmtNum(1) }) +
          " · " + DFT.t("builds.compare_hint")
        : DFT.t("builds.compare_hint")));
    }
    if (picked.length > 0) {
      var clear = DFT.el("button", "btn btn-ghost",
        DFT.t("builds.compare_clear"));
      clear.type = "button";
      clear.addEventListener("click", function () {
        compareIds = [];
        render();
      });
      panel.appendChild(clear);
    }
    if (picked.length !== 2) return;

    var values = picked.map(compareValues);
    var fields = ["weapon", "mode", "tag", "source", "date"];
    var labels = {
      weapon: "builds.compare_weapon",
      mode: "builds.compare_mode",
      tag: "builds.compare_tag",
      source: "builds.compare_source",
      date: "builds.compare_date"
    };
    var diff = differingFields(values[0], values[1], fields);
    var table = DFT.el("table", "compare-table");
    var body = DFT.el("tbody");
    fields.forEach(function (field) {
      var tr = DFT.el("tr", diff.indexOf(field) !== -1 ? "compare-diff" : null);
      tr.appendChild(DFT.el("th", null, DFT.t(labels[field])));
      values.forEach(function (v) {
        var td = DFT.el("td");
        if (v[field]) {
          td.appendChild(DFT.el("bdi", null,
            field === "date" ? ltrDate(v[field]) : v[field]));
          if (field === "weapon" && v.weaponSub) {
            td.appendChild(DFT.el("div", "muted", v.weaponSub));
          }
        } else {
          td.appendChild(DFT.el("span", "muted",
            DFT.t("builds.unknown")));
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    /* Code row: each side keeps its own one-tap copy. */
    var codeRow = DFT.el("tr", picked[0].code !== picked[1].code
      ? "compare-diff" : null);
    codeRow.appendChild(DFT.el("th", null, DFT.t("builds.import_code_label")));
    picked.forEach(function (build) {
      var td = DFT.el("td");
      var code = DFT.el("div", "build-code compare-code", build.code);
      code.setAttribute("dir", "ltr");
      td.appendChild(code);
      var copy = DFT.el("button", "btn btn-primary",
        DFT.t("builds.copy_build"));
      copy.type = "button";
      copy.addEventListener("click", function () {
        DFT.copyText(build.code, DFT.t("builds.build_copied"));
      });
      td.appendChild(copy);
      codeRow.appendChild(td);
    });
    body.appendChild(codeRow);
    table.appendChild(body);
    var wrap = DFT.el("div", "compare-wrap");
    wrap.appendChild(table);
    panel.appendChild(wrap);
  }

  function render() {
    renderFilters();
    if (lastResult && lastResult.data) {
      renderStatus(lastResult);
      renderCompare();
      renderBuilds(allBuilds());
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
        favoritesOnly = false;
        shownCount = DFT.LIST_PAGE_SIZE;
        render();
      });
    }
    var favBtn = document.getElementById("fav-filter");
    if (favBtn) {
      favBtn.addEventListener("click", function () {
        favoritesOnly = !favoritesOnly;
        shownCount = DFT.LIST_PAGE_SIZE;
        render();
      });
    }
    var importAdd = document.getElementById("import-add");
    if (importAdd) {
      importAdd.addEventListener("click", function () {
        var nameInput = document.getElementById("import-name");
        var codeInput = document.getElementById("import-code");
        var name = nameInput.value.trim();
        var parsed = parseShareCode(codeInput.value);
        if (!name || !parsed) {
          DFT.showToast(DFT.t("builds.import_invalid"), false);
          return;
        }
        var duplicate = personalEntries.some(function (e) {
          return e.code === parsed.code;
        });
        if (duplicate) {
          DFT.showToast(DFT.t("builds.import_duplicate"), false);
          return;
        }
        personalEntries.unshift({
          name: name,
          code: parsed.code,
          added_at: new Date().toISOString()
        });
        saveStored(PERSONAL_KEY, personalEntries);
        nameInput.value = "";
        codeInput.value = "";
        DFT.showToast(DFT.t("builds.personal_added"));
        shownCount = DFT.LIST_PAGE_SIZE;
        render();
      });
    }
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
  });
})();
