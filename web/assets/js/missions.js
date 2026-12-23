/* Delta Watch — Missions & Quests (roadmap Phase 1).
   Renders data/missions.json. The list is intentionally empty until
   a verified source exists (in-game screenshots transcribed by
   hand); the page says so instead of inventing missions. When
   entries arrive they render with map, prerequisites, rewards and
   a done checkbox kept only in this browser. */

"use strict";

(function () {
  var DFT = window.DFT;
  var last = null;

  function loc(obj) {
    if (!obj) return "";
    return (DFT.lang === "fa" ? obj.fa : obj.en) || obj.en || obj.fa || "";
  }

  function doneSet() {
    try {
      return new Set(JSON.parse(localStorage.getItem("dft-missions-done") || "[]"));
    } catch (e) { return new Set(); }
  }

  function render() {
    var root = document.getElementById("missions-root");
    if (!root || !last) return;
    root.textContent = "";
    var missions = (last.data && last.data.missions) || [];
    if (!missions.length) {
      root.appendChild(DFT.stateBox("empty",
        "missions.empty_title", "missions.empty_body", false));
      var cats = DFT.el("div", "cards cols-3");
      ["operation-directive", "collector", "fate-contract"].forEach(function (c) {
        var card = DFT.el("article", "card");
        card.appendChild(DFT.el("h2", null, DFT.t("missions.cat_" + c)));
        card.appendChild(DFT.el("p", "muted", DFT.t("missions.cat_" + c + "_body")));
        cats.appendChild(card);
      });
      root.appendChild(cats);
      return;
    }
    ["season", "events", "fate", "achievements", "lore"].forEach(function (key) {
      var host = DFT.el("section");
      host.setAttribute("data-snapshot", key);
      root.appendChild(host);
    });
    if (window.DFTSnapshotRender) window.DFTSnapshotRender(last);
    var done = doneSet();
    var box = DFT.el("div", "cards cols-2");
    missions.forEach(function (m) {
      var card = DFT.el("article", "card");
      card.appendChild(DFT.el("h2", null, loc(m.name)));
      card.appendChild(DFT.el("p", null, loc(m.objective)));
      var meta = [];
      if (m.map) meta.push(DFT.t("missions.map_label") + ": " + m.map);
      if (m.phase) meta.push(DFT.t("missions.phase_label") + " " + DFT.fmtNum(m.phase));
      if (meta.length) card.appendChild(DFT.el("p", "muted", meta.join(" · ")));
      var label = DFT.el("label", "mission-done");
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = done.has(m.id);
      cb.addEventListener("change", function () {
        var s = doneSet();
        if (cb.checked) s.add(m.id); else s.delete(m.id);
        try {
          localStorage.setItem("dft-missions-done",
            JSON.stringify(Array.from(s)));
        } catch (e) { /* private mode */ }
      });
      label.appendChild(cb);
      label.appendChild(document.createTextNode(" " + DFT.t("missions.done_label")));
      card.appendChild(label);
      box.appendChild(card);
    });
    root.appendChild(box);
  }

  document.addEventListener("DOMContentLoaded", function () {
    DFT.ready.then(function () {
      DFT.fetchFeed("missions").then(function (result) {
        last = result;
        if (!result.data) {
          var root = document.getElementById("missions-root");
          root.textContent = "";
          root.appendChild(DFT.stateBox("error",
            "missions.error_title", "missions.empty_body", true));
          return;
        }
        render();
      });
    });
    var prior = DFT.onLanguageChange;
    DFT.onLanguageChange = function () {
      if (typeof prior === "function") prior();
      render();
    };
  });
})();

/* Section 5: step checklist ticks saved locally. */
document.addEventListener("DOMContentLoaded",function(){
  setTimeout(function(){
    document.querySelectorAll("#missions-root h3, #missions-root h4").forEach(function(h,i){
      var b=document.createElement("button");b.type="button";b.className="btn";
      var key="mission-step-"+i; b.textContent=localStorage.getItem(key)?"✓":"○";
      b.addEventListener("click",function(){ if(localStorage.getItem(key)){localStorage.removeItem(key);b.textContent="○";}else{localStorage.setItem(key,"1");b.textContent="✓";} });
      h.appendChild(b);
    });
  },800);
});
