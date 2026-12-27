/* Delta Watch — Gear screen (th.gl additions).
   All 115 helmets, vests, rigs and backpacks: protection, durability,
   weight, size and th.gl Reference Price. Static reference data from
   data/gear.json; search by name (English or Persian), filter by slot.
   Helmets and vests carry protection level, durability and protected
   parts; rigs and backpacks carry slot counts in their description. */

"use strict";

(function () {
  var DFT = window.DFT;
  var SLOTS = ["all", "helmet", "vest", "rig", "backpack"];
  /* Fixes 2: one own icon per slot (same 4 keys as gear.slot.*). */
  var SLOT_ICONS = {
    "helmet": "icon-gear-helmet",
    "vest": "icon-gear-vest",
    "rig": "icon-gear-rig",
    "backpack": "icon-gear-backpack"
  };

  var lastResult = null;
  var slotFilter = "all";
  var query = "";
  /* Fixes 9: only the first batch renders at once (LIST_PAGE_SIZE
     = 20); the "show more" button adds the next batch. */
  var shownCount = DFT.LIST_PAGE_SIZE;

  /* DFT.fmtNum: thousands separators + FA digits/decimal (\u066b). */
  function fmt(n) { return DFT.fmtNum(n); }

  /* Closed vocabularies from the feed, mapped through i18n;
     unknown values pass through unchanged (never guessed). */
  var SOURCE_KEYS = {
    "Auction House": "gear.source_values.auction_house",
    "Tekniq Alloy": "gear.source_values.tekniq_alloy",
    "Tekniq Alloy (Operations Lv.12)":
      "gear.source_values.tekniq_alloy_lv12"
  };
  function sourceText(values) {
    return (values || []).map(function (v) {
      return SOURCE_KEYS[v] ? DFT.t(SOURCE_KEYS[v]) : v;
    }).join(" \u00b7 ");
  }
  /* Full literal keys (same pattern as operators KIND_LABELS) so
     i18n coverage tests can see every referenced key. */
  var PART_KEYS = {
    "Head": "gear.protected_parts_values.head",
    "Chest": "gear.protected_parts_values.chest",
    "Abdomen": "gear.protected_parts_values.abdomen",
    "Shoulders": "gear.protected_parts_values.shoulders",
    "Ears": "gear.protected_parts_values.ears",
    "Face": "gear.protected_parts_values.face",
    "Upper Face": "gear.protected_parts_values.upper_face",
    "Lower Face": "gear.protected_parts_values.lower_face",
    "Face Only": "gear.protected_parts_values.face_only"
  };
  function protectedPartsText(value) {
    return String(value).split("/").map(function (part) {
      var key = PART_KEYS[part.trim()];
      return key ? DFT.t(key) : part.trim();
    }).join(" / ");
  }
  /* Descriptions are English source text in both languages; in the
     FA UI label them as such. Empty description -> no empty <p>. */
  function descriptionBlock(item) {
    var desc = item.description || {};
    var text = (DFT.lang === "fa" ? desc.fa : desc.en) ||
               desc.en || desc.fa || "";
    if (!text.trim()) return null;
    var p = DFT.el("p", "muted");
    if (DFT.lang === "fa") {
      p.appendChild(DFT.el("span", null,
        DFT.t("common.english_source_desc") + ": "));
    }
    p.appendChild(document.createTextNode(text));
    return p;
  }

  function nameOf(item) {
    var name = item.name || {};
    return (DFT.lang === "fa" ? name.fa : name.en) ||
      name.en || name.fa || "";
  }

  function matches(item) {
    if (slotFilter !== "all" && item.slot !== slotFilter) return false;
    if (query) {
      var hay = (item.name.en + " " + item.name.fa).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function renderChips() {
    var container = document.getElementById("slot-chips");
    container.textContent = "";
    SLOTS.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t("gear.slot_all") : DFT.t("gear.slot." + value));
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === slotFilter ? "true" : "false");
      btn.addEventListener("click", function () {
        slotFilter = value;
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

  function statRow(table, labelKey, value) {
    var row = DFT.el("tr");
    row.appendChild(DFT.el("td", null, DFT.t(labelKey)));
    row.appendChild(DFT.el("td", null, value));
    table.appendChild(row);
  }

  function gearCard(item) {
    var card = DFT.el("article", "card");
    card.id = "gear-" + item.slug;
    var row = DFT.el("div", "weapon-row");
    var thumb = DFT.el("div", "weapon-thumb");
    thumb.appendChild(DFT.icon(SLOT_ICONS[item.slot] || "icon-info"));
    thumb.setAttribute("role", "img");
    thumb.setAttribute("aria-label", nameOf(item));
    row.appendChild(thumb);
    var info = DFT.el("div", "weapon-info");
    info.appendChild(DFT.el("h2", null, nameOf(item)));
    info.appendChild(DFT.el("p", "muted",
      DFT.t("gear.slot." + item.slot) + " · " + DFT.t("gear.rarity." + item.rarity)));
    row.appendChild(info);
    card.appendChild(row);
    /* Fixes 9: compact card — weight + guide price are the key
       fields under the name; the description and the full stats
       table live in the collapsed details. */
    card.appendChild(DFT.el("p", "muted",
      fmt(item.weight_kg) + " " + DFT.t("gear.kg") + " · " +
      (item.reference_price === null
        ? DFT.t("gear.price_not_listed") : fmt(item.reference_price))));
    var details = DFT.cardDetails();
    var desc = descriptionBlock(item);
    if (desc) details.appendChild(desc);

    var table = DFT.el("table", "health-table");
    statRow(table, "gear.weight", fmt(item.weight_kg) + " " + DFT.t("gear.kg"));
    statRow(table, "gear.size", fmt(item.size));
    statRow(table, "gear.reference_price",
      item.reference_price === null
        ? DFT.t("gear.price_not_listed") : fmt(item.reference_price));
    if (item.protection_level !== undefined &&
        item.protection_level !== null) {
      statRow(table, "gear.protection_level", fmt(item.protection_level));
    }
    if (item.durability !== undefined && item.durability !== null) {
      statRow(table, "gear.durability", fmt(item.durability));
    }
    if (item.protected_parts !== undefined) {
      statRow(table, "gear.protected_parts",
        protectedPartsText(item.protected_parts));
    }
    if (item.slots !== undefined) {
      statRow(table, "gear.slots",
        DFT.t(item.slots_kind === "quick_use"
          ? "gear.slots_quick_use" : "gear.slots_storage",
          { n: fmt(item.slots) }));
    }
    statRow(table, "gear.source",
      !item.source || item.source.length === 0
        ? DFT.t("gear.source_not_listed") : sourceText(item.source));
    details.appendChild(table);
    card.appendChild(details);
    return card;
  }

  function render() {
    renderChips();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var data = lastResult.data;
    var shown = (data.gear || []).filter(matches);
    var hashSlug = window.location.hash.replace("#gear-", "");
    var hashIdx = shown.findIndex(function (g) { return g.slug === hashSlug; });
    if (hashIdx >= shownCount) shownCount = hashIdx + 1;
    var count = document.getElementById("count");
    count.textContent = DFT.t("gear.count", { n: fmt(shown.length) });
    var box = document.getElementById("gear");
    box.textContent = "";
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "gear.empty_title", "gear.empty_body", false));
    } else {
      shown.slice(0, shownCount).forEach(function (g) { box.appendChild(gearCard(g)); });
    }
    var pager = document.getElementById("pager");
    if (pager) DFT.renderShowMore(pager, shown.length, shownCount, function () {
      shownCount += DFT.LIST_PAGE_SIZE;
      render();
    });
    DFT.focusHashTarget();
  }

  function load() {
    DFT.skeletonCards(document.getElementById("gear"), 6);
    DFT.fetchFeed("gear").then(function (result) {
      lastResult = result;
      if (!result.data) {
        var box = document.getElementById("gear");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "gear.error_title", null, true));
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
