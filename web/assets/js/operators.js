/* Delta Watch — Operators screen (th.gl additions, Phase 9 Part 3).
   All 18 operators carry a local portrait (Fixes 5, 2026-12-11): a square
   96x96 headshot avatar supplied by Spider, plus a landscape 386x259
   promotional render for 9 of them — 27 photos in total, stored as WebP
   under assets/img/operators/. Portraits are never hotlinked and every
   image path is validated to the local folder before use (same pattern
   as hub.js). The class icon survives only as a fallback for an operator
   with no photos at all (none at present). Class icons are the site's own
   SVG set (assault = rifle, support = shield, engineer = wrench,
   recon = search). Numbers go through DFT.faNum (= DFT.fmtNum) in the fa UI (BUG 36/37:
   bare Latin digits inside Persian sentences scramble under bidi). */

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
  /* Fixes 9: only the first batch renders at once (LIST_PAGE_SIZE
     = 20 — all 18 operators fit in one batch); the "show more"
     button adds the next batch when the roster grows. */
  var shownCount = DFT.LIST_PAGE_SIZE;

  /* Bilingual {en, fa} field from the feed, in the active language. */
  function langStr(obj) {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    return (DFT.lang === "fa" ? obj.fa : obj.en) || obj.en || obj.fa || "";
  }

  /* Numbers in the active language: separators + FA digits/decimal.
     DFT.faNum is app.js's alias of DFT.fmtNum (same formatter). */
  function num(value) { return DFT.faNum(value); }

  /* DOB: fa-IR calendar date in the FA UI; ISO stays in EN. */
  function dobText(dob) {
    if (!dob) return DFT.t("operators.not_announced");
    if (DFT.lang !== "fa") return String(dob);
    var m = String(dob).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return num(dob);
    var date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return date.toLocaleDateString("fa-IR",
      { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });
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
    parts.push(DFT.t("operators.dob_label") + ": " + dobText(op.dob));
    if (op.height_cm !== null && op.height_cm !== undefined) {
      parts.push(DFT.t("operators.height_label") + ": " +
        num(op.height_cm) + " " + DFT.t("operators.unit_cm"));
    }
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

  /* Ability kind labels: full literal keys so the i18n coverage tests
     can see them (same pattern as the classes keys). Names are English
     proper nouns, identical in both languages. */
  var KIND_LABELS = {
    tactical: "operators.kind_tactical",
    gadget: "operators.kind_gadget",
    ultimate: "operators.kind_ultimate",
    trait: "operators.kind_trait",
    passive: "operators.kind_passive"
  };

  /* Seconds value, or "not announced" when the source publishes none. */
  function secondsText(value) {
    if (value === null || value === undefined) {
      return DFT.t("operators.not_announced");
    }
    return num(value) + " " + DFT.t("operators.unit_s");
  }

  function abilitiesSection(op) {
    var section = DFT.el("div", "abilities");
    section.appendChild(DFT.el("h3", null, DFT.t("operators.abilities_title")));
    var abilities = op.abilities || [];
    if (abilities.length === 0) {
      section.appendChild(DFT.el("p", "muted",
        DFT.t("operators.abilities_empty")));
      return section;
    }
    var list = DFT.el("ul", "parts-list");
    abilities.forEach(function (ab) {
      var item = DFT.el("li", null);
      var kindKey = KIND_LABELS[ab.kind];
      var abName = langStr(ab.name);
      var head = kindKey ? abName + " \u00b7 " + DFT.t(kindKey) : abName;
      item.appendChild(DFT.el("div", null, head));
      if (ab.description) {
        item.appendChild(DFT.el("p", "muted", langStr(ab.description)));
      }
      var noCooldown = ab.cooldown_s === null ||
        ab.cooldown_s === undefined;
      var noDuration = ab.duration_s === null ||
        ab.duration_s === undefined;
      if (noCooldown && noDuration) {
        /* One honest line instead of "not announced" twice. */
        item.appendChild(DFT.el("p", "muted",
          DFT.t("operators.cooldown_label") + " \u00b7 " +
          DFT.t("operators.duration_label") + ": " +
          DFT.t("operators.not_announced")));
      } else {
        item.appendChild(DFT.el("p", "muted",
          DFT.t("operators.cooldown_label") + ": " +
          secondsText(ab.cooldown_s) +
          " \u00b7 " + DFT.t("operators.duration_label") + ": " +
          secondsText(ab.duration_s)));
      }
      list.appendChild(item);
    });
    section.appendChild(list);
    return section;
  }

  /* Local portrait path only — never a remote or javascript: URL, even
     if the feed is ever tampered with (same pattern as hub.js). */
  function safeImagePath(path) {
    if (typeof path !== "string") return null;
    if (/^assets\/img\/operators\/[a-z0-9-]+\.webp$/.test(path)) return path;
    return null;
  }

  function operatorCard(op) {
    var card = DFT.el("article", "card");
    card.id = "operator-" + op.slug;
    var row = DFT.el("div", "weapon-row");

    var thumb = DFT.el("div", "weapon-thumb");
    var images = Array.isArray(op.images) ? op.images : [];
    var headPath = images.length ? safeImagePath(images[0]) : null;
    if (headPath) {
      /* Square 96x96 headshot avatar: shown at 96px, its own size —
         never upscaled. */
      thumb.classList.add("head");
      var img = document.createElement("img");
      img.setAttribute("src", headPath);
      img.setAttribute("alt", op.name.en);
      img.setAttribute("loading", "lazy");
      img.setAttribute("decoding", "async");
      thumb.appendChild(img);
    } else {
      thumb.appendChild(DFT.icon(CLASS_ICONS[op.class] || "icon-rifle"));
      thumb.setAttribute("role", "img");
      thumb.setAttribute("aria-label", op.name.en);
    }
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

    /* Fixes 9: compact card — only the headshot shows above (the
       row) plus the facts line. The landscape render, the
       description and the abilities live in the collapsed details. */
    var details = DFT.cardDetails();
    var shotPath = images.length > 1 ? safeImagePath(images[1]) : null;
    if (shotPath) {
      /* Landscape 386x259 render: a second, wider shot inside the
         collapsed details (Fixes 9) — the compact card shows the
         headshot only. At most 386px wide (its own size),
         object-fit cover — never stretched or upscaled. */
      var shot = DFT.el("figure", "operator-shot");
      var shotImg = document.createElement("img");
      shotImg.setAttribute("src", shotPath);
      shotImg.setAttribute("alt", op.name.en);
      shotImg.setAttribute("loading", "lazy");
      shotImg.setAttribute("decoding", "async");
      shot.appendChild(shotImg);
      details.appendChild(shot);
    }

    if (op.description) {
      details.appendChild(DFT.el("p", null, langStr(op.description)));
    }
    details.appendChild(abilitiesSection(op));
    card.appendChild(details);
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
    var count = document.getElementById("count");
    if (count) count.textContent = DFT.t("operators.count", { n: num(shown.length) });
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "operators.empty_title", "operators.empty_body", false));
    } else {
      shown.slice(0, shownCount).forEach(function (op) { box.appendChild(operatorCard(op)); });
    }
    var pager = document.getElementById("pager");
    if (pager) DFT.renderShowMore(pager, shown.length, shownCount, function () {
      shownCount += DFT.LIST_PAGE_SIZE;
      render();
    });
    DFT.focusHashTarget();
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
      shownCount = DFT.LIST_PAGE_SIZE;
      render();
    });
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
  });
})();
