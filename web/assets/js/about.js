/* Delta Force Tracker — About screen: public feed-health table (Phase 5). */

"use strict";

(function () {
  var DFT = window.DFT;
  var FEEDS = [
    { name: "room-codes", file: "room-codes" },
    { name: "weapons-feed", file: "weapons-feed" },
    { name: "news-feed", file: "news-feed" }
  ];

  function renderHealth(results) {
    var box = document.getElementById("health");
    box.textContent = "";
    var table = DFT.el("table", "health-table");
    var thead = DFT.el("thead");
    var headRow = DFT.el("tr");
    [DFT.t("about.status_feed"), DFT.t("about.status_state"),
     DFT.t("about.status_last_success")].forEach(function (label) {
      headRow.appendChild(DFT.el("th", null, label));
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = DFT.el("tbody");
    results.forEach(function (result, i) {
      var row = DFT.el("tr");
      row.appendChild(DFT.el("td", null, FEEDS[i].name));
      var stateCell = DFT.el("td");
      if (result.data) {
        stateCell.appendChild(DFT.statusChip(result.data.status));
      } else {
        stateCell.appendChild(DFT.statusChip("error"));
      }
      row.appendChild(stateCell);
      row.appendChild(DFT.el("td", null, result.data
        ? DFT.relativeTime(result.data.last_success_at || result.data.generated_at)
        : "—"));
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    box.appendChild(table);
  }

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(function () {
      Promise.all(FEEDS.map(function (f) { return DFT.fetchFeed(f.file); }))
        .then(renderHealth);
    });
  });
})();
