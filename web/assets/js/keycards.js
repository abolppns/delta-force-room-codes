/* Delta Force Tracker — Keycards screen.
   All 19 Zero Dam keycards from the static data/keycards.json feed
   (transcribed from the th.gl guide; checked 2026-12-09/10).
   Card images are local files under assets/img/keycards/ — the
   feed's image paths are validated against that pattern before use,
   and no remote URL is ever rendered. Prices are th.gl guide prices
   (reference values), never live market prices. */

"use strict";

(function () {
  var DFT = window.DFT;
  var RARITIES = ["all", "gold", "purple", "red", "blue"];

  var lastResult = null;
  var rarityFilter = "all";
  var query = "";

  function loc(obj) {
    if (!obj) return "";
    return DFT.lang === "fa" ? obj.fa : obj.en;
  }

  /* Defense in depth: the schema already enforces this pattern, but an
     image src must never be able to become a remote or javascript: URL
     even if the feed is ever tampered with. Only local keycard images. */
  function safeImagePath(path) {
    if (typeof path !== "string") return null;
    if (/^assets\/img\/keycards\/kc-[a-z0-9-]+\.webp$/.test(path)) return path;
    return null;
  }

  function matches(card) {
    if (rarityFilter !== "all" && card.rarity !== rarityFilter) return false;
    if (query) {
      var hay = ((card.name.en || "") + " " + (card.name.fa || "")).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function renderFilters() {
    var container = document.getElementById("rarity-chips");
    container.textContent = "";
    RARITIES.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t("common.all") : DFT.t("keycards.rarities." + value));
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === rarityFilter ? "true" : "false");
      btn.addEventListener("click", function () {
        rarityFilter = value;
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

  function keycardCard(card) {
    var name = loc(card.name);
    var article = DFT.el("article", "card");

    var imgPath = safeImagePath(card.image);
    if (imgPath) {
      var img = document.createElement("img");
      img.setAttribute("src", imgPath);
      img.setAttribute("alt", name);
      img.setAttribute("width", "96");
      img.setAttribute("height", "96");
      img.setAttribute("loading", "lazy");
      article.appendChild(img);
    }

    article.appendChild(DFT.el("h2", null, name));
    article.appendChild(DFT.el("p", "muted", loc(card.area)));

    var meta = DFT.el("p", "muted");
    meta.appendChild(DFT.el("span", "chip", DFT.t("keycards.rarities." + card.rarity)));
    meta.appendChild(document.createTextNode(
      " " + DFT.t("keycards.uses_label", { n: card.uses }) +
      " · " + DFT.t("keycards.price_label") + ": " +
      card.guide_price.toLocaleString("en-US")));
    article.appendChild(meta);

    if (card.note) {
      article.appendChild(DFT.el("p", "muted", loc(card.note)));
    }

    var copyBtn = DFT.el("button", "btn btn-ghost", DFT.t("common.copy"));
    copyBtn.type = "button";
    copyBtn.addEventListener("click", function () {
      DFT.copyText(name, DFT.t("common.copied"));
    });
    article.appendChild(copyBtn);
    return article;
  }

  function render() {
    renderFilters();
    if (!lastResult || !lastResult.data) return;
    renderStatus(lastResult);
    var data = lastResult.data;

    var box = document.getElementById("keycards");
    box.textContent = "";
    var shown = (data.cards || []).filter(matches);
    var count = document.getElementById("count");
    count.textContent = DFT.t("keycards.count", { n: shown.length });
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "keycards.empty_title", "keycards.empty_body", false));
    } else {
      shown.forEach(function (c) { box.appendChild(keycardCard(c)); });
    }
  }

  function load() {
    DFT.skeletonCards(document.getElementById("keycards"), 6);
    DFT.fetchFeed("keycards").then(function (result) {
      lastResult = result;
      if (!result.data) {
        var box = document.getElementById("keycards");
        box.textContent = "";
        box.appendChild(DFT.stateBox("error", "keycards.error_title", null, true));
        document.getElementById("count").textContent = "";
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
