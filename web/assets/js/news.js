/* Delta Force Tracker — News screen (Phase 5). */

"use strict";

(function () {
  var DFT = window.DFT;
  var KINDS = ["all", "news", "event", "update"];
  var lastResult = null;
  var kindFilter = "all";
  /* Fixes 9: only the first batch renders at once (LIST_PAGE_SIZE
     = 20 — all 20 items fit in one batch); the "show more" button
     adds the next batch when the feed grows. */
  var shownCount = DFT.LIST_PAGE_SIZE;

  function renderFilters() {
    var container = document.getElementById("kind-chips");
    container.textContent = "";
    KINDS.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t("common.all") : DFT.t("news.kinds." + value));
      btn.type = "button";
      btn.setAttribute("aria-pressed", value === kindFilter ? "true" : "false");
      btn.addEventListener("click", function () {
        kindFilter = value;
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

  function renderNews(items) {
    var container = document.getElementById("news");
    container.textContent = "";
    var shown = items.filter(function (item) {
      return kindFilter === "all" || item.kind === kindFilter;
    });
    var count = document.getElementById("count");
    if (count) count.textContent = DFT.t("news.count", { n: DFT.fmtNum(shown.length) });
    if (shown.length === 0) {
      container.appendChild(DFT.stateBox("empty", "news.empty_title", "news.empty_body", false));
    } else {
      shown.slice(0, shownCount).forEach(function (item) {
      var card = DFT.el("article", "card news-item");
      var badge = DFT.el("span", "mode-badge", DFT.t("news.kinds." + item.kind));
      card.appendChild(badge);
      card.appendChild(DFT.el("h3", null, item.title));
      var date = new Date(item.date);
      var meta = DFT.el("p", "news-meta",
        isNaN(date) ? "" : date.toLocaleDateString(DFT.lang === "fa" ? "fa-IR" : "en-GB",
          { year: "numeric", month: "short", day: "numeric" }));
      card.appendChild(meta);
      /* Fixes 9: compact card — badge + title + date are all that
         show at first; the summary and the read-more link live in
         the collapsed details, so 20 items fit the first load. */
      var details = DFT.cardDetails();
      if (item.summary) {
        details.appendChild(DFT.el("p", null, item.summary));
      }
      details.appendChild(DFT.externalLink(item.url, DFT.t("news.read_more")));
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
      renderNews(lastResult.data.items || []);
    }
  }

  function load() {
    var container = document.getElementById("news");
    DFT.skeletonCards(container, 4);
    DFT.fetchFeed("news-feed").then(function (result) {
      lastResult = result;
      if (!result.data) {
        container.textContent = "";
        container.appendChild(DFT.stateBox("error", "news.error_title", null, true));
        return;
      }
      render();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
  });
})();
