/* Delta Watch — global search (Fixes 7).
   One search across the whole database: keycards, operators,
   weapons, ammo, fishing, Black Site, collectibles, crafting,
   gear, consumables. The index (data/search-index.json) is built
   offline by scripts/generate_search_index.py — this page only
   filters it, client-side, by substring on the name in both
   languages (plus operator real names). Map markers are not in
   the index: they have no human-readable name, only an icon id.

   The query comes from ?q= (a plain GET form, so the home search
   box works the same way and results are bookmarkable). Matching
   is a plain substring after lower-casing and folding Arabic
   Yeh/Kaf to their Persian forms, so a Persian query typed on an
   Arabic keyboard still matches. Results are grouped by type,
   20 per group, each a plain link to its page. */

"use strict";

(function () {
  var DFT = window.DFT;
  var GROUP_ORDER = ["page", "keycard", "operator", "weapon", "ammo", "fish",
    "blacksite", "collectible", "crafting", "gear", "consumable",
    "warfare"];
  var GROUP_NAV_KEY = {
    page: "pages",
    keycard: "keycards",
    operator: "operators",
    weapon: "weapons",
    ammo: "ammo_chart",
    fish: "fishing",
    blacksite: "blacksite",
    collectible: "collectibles",
    crafting: "crafting",
    gear: "gear",
    consumable: "consumables",
    warfare: "warfare"
  };
  var PER_GROUP = 20;
  var GROUP_ICON = {
    page: "icon-globe", keycard: "icon-key", operator: "icon-shield",
    weapon: "icon-rifle", ammo: "icon-ammo-bullet", fish: "icon-cat-fish",
    blacksite: "icon-fac-hq", collectible: "icon-cat-craftwork",
    crafting: "icon-wrench", gear: "icon-gear-vest",
    consumable: "icon-cons-meds", warfare: "icon-globe"
  };
  var SUGGESTIONS = ["چرخش", "کد در", "بیلد", "جلیقه", "ماهی", "کی‌کارت"];

  /* Lower-case + fold Arabic Yeh/Kaf to Persian Yeh/Kaf, drop the
     tatweel — the same query typed on either keyboard must match. */
  function norm(value) {
    return (value || "").toLowerCase()
      .replace(/[\u064A]/g, "\u06CC")
      .replace(/[\u0643]/g, "\u06A9")
      .replace(/[\u0640]/g, "")
      .trim();
  }

  function matches(entry, q) {
    var hay = [entry.n.en, entry.n.fa].concat(entry.a || []);
    for (var i = 0; i < hay.length; i++) {
      if (norm(hay[i]).indexOf(q) !== -1) return true;
    }
    return false;
  }

  function displayName(entry) {
    return DFT.lang === "fa" ? entry.n.fa : entry.n.en;
  }

  function renderResults(index, query) {
    var container = document.getElementById("results");
    var countEl = document.getElementById("results-count");
    container.textContent = "";
    countEl.textContent = "";
    if (query.length < 2) {
      container.appendChild(DFT.stateBox("empty", "search.hint", null, false));
      return;
    }
    var q = norm(query);
    var groups = {};
    var total = 0;
    GROUP_ORDER.forEach(function (type) { groups[type] = []; });
    index.entries.forEach(function (entry) {
      if (matches(entry, q) && groups[entry.t]) {
        groups[entry.t].push(entry);
        total += 1;
      }
    });
    /* Rank exact-prefix matches first so typing suggestions surface
       the intended item immediately. */
    GROUP_ORDER.forEach(function (type) {
      groups[type].sort(function (a, b) {
        function rank(e) {
          var names = [e.n.en, e.n.fa].concat(e.a || []);
          for (var i = 0; i < names.length; i++) {
            if (norm(names[i]).indexOf(q) === 0) return 0;
          }
          return 1;
        }
        return rank(a) - rank(b);
      });
    });
    if (total === 0) {
      // stateBox cannot substitute {q}, so build this empty state
      // by hand with the query in the text.
      var box = DFT.el("div", "state-box");
      box.appendChild(DFT.el("h2", null, DFT.t("search.no_results", { q: query })));
      box.appendChild(DFT.el("p", "muted", DFT.t("search.try_suggestions")));
      var sug = DFT.el("div", "search-suggestions");
      SUGGESTIONS.forEach(function (word) {
        var a = DFT.el("a", "search-suggestion", word);
        a.href = "search.html?q=" + encodeURIComponent(word);
        sug.appendChild(a);
      });
      box.appendChild(sug);
      container.appendChild(box);
      return;
    }
    countEl.textContent = DFT.t("search.results_count", { n: DFT.faNum(total) });
    GROUP_ORDER.forEach(function (type) {
      var rows = groups[type];
      if (rows.length === 0) return;
      var section = DFT.el("section", "search-group");
      var head = DFT.el("div", "search-group-head");
      head.appendChild(DFT.el("h2", null, DFT.t("nav." + GROUP_NAV_KEY[type])));
      head.appendChild(DFT.el("span", "search-count-badge", DFT.faNum(rows.length)));
      section.appendChild(head);
      var list = DFT.el("div", "search-results");
      rows.slice(0, PER_GROUP).forEach(function (entry) {
        var link = DFT.el("a", "search-result");
        link.href = entry.u;
        var iconBox = DFT.el("span", "search-result-icon");
        iconBox.appendChild(DFT.icon(GROUP_ICON[type] || "icon-search"));
        link.appendChild(iconBox);
        var body = DFT.el("span", "search-result-body");
        // <bdi> keeps names starting with "." from jumping in RTL.
        var name = DFT.el("bdi", "search-result-name", displayName(entry));
        body.appendChild(name);
        var alt = DFT.lang === "fa" ? entry.n.en : entry.n.fa;
        if (alt && alt !== displayName(entry)) {
          body.appendChild(DFT.el("bdi", "search-result-alt", alt));
        }
        var meta = DFT.el("span", "search-result-meta");
        meta.appendChild(DFT.el("span", "search-cat-badge",
          DFT.t("nav." + GROUP_NAV_KEY[type])));
        var detail = entry.d && (DFT.lang === "fa" ? entry.d.fa : entry.d.en);
        if (detail) meta.appendChild(DFT.el("span", "search-result-detail", detail));
        body.appendChild(meta);
        link.appendChild(body);
        link.appendChild(DFT.el("span", "search-result-arrow", "›"));
        list.appendChild(link);
      });
      section.appendChild(list);
      if (rows.length > PER_GROUP) {
        section.appendChild(DFT.el("p", "muted",
          DFT.t("search.more_in_group", {
            shown: DFT.faNum(PER_GROUP),
            total: DFT.faNum(rows.length)
          })));
      }
      container.appendChild(section);
    });
  }

  function queryParam() {
    var params = new URLSearchParams(window.location.search);
    return (params.get("q") || "").trim();
  }

  var cachedIndex = null;
  function load() {
    var input = document.getElementById("search-input");
    var query = queryParam();
    if (input) input.value = query;
    var container = document.getElementById("results");
    DFT.skeletonCards(container, 3);
    DFT.fetchFeed("search-index").then(function (result) {
      if (!result.data || !result.data.entries) {
        container.textContent = "";
        container.appendChild(DFT.stateBox("error", "home.error_title", "home.error_body", true));
        return;
      }
      cachedIndex = result.data;
      renderResults(cachedIndex, input ? input.value.trim() : query);
    });
    if (input && !input.dataset.liveBound) {
      input.dataset.liveBound = "1";
      var timer = null;
      input.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          var q = input.value.trim();
          try {
            history.replaceState(null, "",
              q ? "search.html?q=" + encodeURIComponent(q) : "search.html");
          } catch (e) { /* file:// */ }
          if (cachedIndex) renderResults(cachedIndex, q);
        }, 120);
      });
    }
    var voiceBtn = document.getElementById("voice-search");
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (voiceBtn) {
      if (!SR) { voiceBtn.hidden = true; }
      else if (!voiceBtn.dataset.bound) {
        voiceBtn.dataset.bound = "1";
        voiceBtn.addEventListener("click", function () {
          var rec = new SR();
          rec.lang = DFT.lang === "fa" ? "fa-IR" : "en-US";
          rec.interimResults = false;
          voiceBtn.setAttribute("aria-pressed", "true");
          rec.onresult = function (ev) {
            var text = ev.results[0][0].transcript;
            if (input) {
              input.value = text;
              input.dispatchEvent(new Event("input", { bubbles: true }));
            }
          };
          rec.onend = rec.onerror = function () {
            voiceBtn.setAttribute("aria-pressed", "false");
          };
          try { rec.start(); } catch (e) {
            voiceBtn.setAttribute("aria-pressed", "false");
          }
        });
      }
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(load);
    DFT.onLanguageChange = function () {
      // Re-render in the new language: the input keeps its query.
      var input = document.getElementById("search-input");
      var query = input ? input.value.trim() : queryParam();
      if (input) input.value = query;
      DFT.fetchFeed("search-index").then(function (result) {
        if (result.data && result.data.entries) renderResults(result.data, query);
      });
    };
  });
})();
