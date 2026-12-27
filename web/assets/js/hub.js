/* Delta Watch — Map hub screen (Phase 9 Part 1).
   One hub page per Operations map. Renders today's code for this map
   (from the room-codes feed, same status display as the codes page),
   the map's keycards (from data/keycards.json — same card UI as the
   old keycards page, including the null-rarity / null-price cases:
   Tide Prison Ghroth Judgment Card has no rarity, AZ3 Master Keycard
   has no guide price), and the no-respawn-schedule banner. The
   interactive map itself is the generic engine (map-engine.js); this
   file does not touch it. */

"use strict";

(function () {
  var DFT = window.DFT;
  var MAP_SLUGS = {
    "Zero Dam": "zero_dam",
    "Layali Grove": "layali",
    "Brakkesh": "brakkesh",
    "Space City": "space_city",
    "Tide Prison": "tide_prison",
    "AZ3": "az3"
  };

  var mapSlug = null;
  var mapName = null;
  var lastCodes = null;
  var lastKeycards = null;

  function loc(obj) {
    if (!obj) return "";
    return (DFT.lang === "fa" ? obj.fa : obj.en) || obj.en || obj.fa || "";
  }

  /* Defense in depth: the schema already enforces this pattern, but an
     image src must never be able to become a remote or javascript: URL
     even if the feed is ever tampered with. Only local keycard images. */
  function safeImagePath(path) {
    if (typeof path !== "string") return null;
    if (/^assets\/img\/keycards\/kc-[a-z0-9-]+\.webp$/.test(path)) return path;
    return null;
  }

  function mapNameLabel(code) {
    var slug = MAP_SLUGS[code.map];
    return slug ? DFT.t("maps." + slug) : code.map;
  }

  function renderCode() {
    var box = document.getElementById("hub-code-box");
    var status = document.getElementById("hub-status");
    if (!lastCodes || !lastCodes.data) return;
    var data = lastCodes.data;
    status.textContent = "";
    var found0 = null;
    (data.codes || []).forEach(function (code) {
      if (code.map === mapName) found0 = code;
    });
    var fresh0 = found0 && DFT.codeFreshness
      ? DFT.codeFreshness(found0, data, lastCodes.fromCache) : null;
    if (fresh0) {
      var chip = DFT.el("span", "chip chip-" + fresh0,
        DFT.t("home." + fresh0 + "_badge"));
      status.appendChild(chip);
    } else {
      status.appendChild(DFT.statusChip(data.status));
    }
    status.appendChild(DFT.el("span", "last-checked",
      DFT.t("common.last_checked", { time: DFT.relativeTime(data.last_success_at || data.generated_at) })));
    box.textContent = "";
    var found = null;
    (data.codes || []).forEach(function (code) {
      if (code.map === mapName) found = code;
    });
    if (!found) {
      box.appendChild(DFT.stateBox("empty", "home.empty_title", "home.empty_body", false));
      return;
    }
    var fresh = DFT.codeFreshness
      ? DFT.codeFreshness(found, data, lastCodes.fromCache) : "fresh";
    var card = DFT.el("article", "card code-card is-" + fresh);
    var top = DFT.el("div", "code-card-top");
    top.appendChild(DFT.el("h2", null, mapNameLabel(found)));
    card.appendChild(top);
    card.appendChild(DFT.el("span", "freshness-badge is-" + fresh,
      DFT.t("home." + fresh + "_badge")));
    var row = DFT.el("div", "code-row");
    var value = DFT.el("div", "code-value", found.code);
    value.setAttribute("dir", "ltr");
    row.appendChild(value);
    var btn = DFT.el("button", "btn btn-primary", null);
    btn.type = "button";
    btn.appendChild(DFT.icon("icon-copy"));
    btn.appendChild(document.createTextNode(DFT.t("home.copy_code")));
    btn.addEventListener("click", function () {
      DFT.copyText(found.code, DFT.t("home.code_copied"));
      btn.setAttribute("aria-pressed", "true");
      setTimeout(function () { btn.removeAttribute("aria-pressed"); }, 2500);
    });
    row.appendChild(btn);
    card.appendChild(row);
    box.appendChild(card);
  }

  function keycardCard(card) {
    var name = loc(card.name);
    var article = DFT.el("article", "card");
    article.id = "keycard-" + card.slug;

    var imgPath = safeImagePath(card.image);
    if (imgPath) {
      var img = document.createElement("img");
      img.setAttribute("src", imgPath);
      img.setAttribute("alt", name);
      img.setAttribute("width", "96");
      img.setAttribute("height", "96");
      img.setAttribute("loading", "lazy");
      img.setAttribute("decoding", "async");
      article.appendChild(img);
    }

    article.appendChild(DFT.el("h2", null, name));
    article.appendChild(DFT.el("p", "muted", loc(card.area)));

    var meta = DFT.el("p", "muted");
    var rarity = card.rarity
      ? DFT.t("keycards.rarities." + card.rarity)
      : DFT.t("keycards.rarities.none");
    meta.appendChild(DFT.el("span", "chip", rarity));
    var price = card.guide_price === null || card.guide_price === undefined
      ? DFT.t("keycards.price_not_listed")
      : DFT.fmtNum(card.guide_price);
    meta.appendChild(document.createTextNode(
      " " + DFT.t("keycards.uses_label", { n: DFT.fmtNum(card.uses) }) +
      " · " + DFT.t("keycards.price_label") + ": " + price));
    article.appendChild(meta);

    if (card.note) {
      article.appendChild(DFT.el("p", "muted", loc(card.note)));
    }

    /* Locked-room guide (roadmap Phase 1): route from our own area
       data, loot value honestly unknown, entrance-photo slot
       pending Spider's in-game screenshots, deep link to the room
       marker when coordinates are verified. */
    article.appendChild(DFT.el("p", "muted", DFT.t("hub.guide_keycard_needed")));
    article.appendChild(DFT.el("p", "muted",
      DFT.t("hub.guide_route", { area: loc(card.area) })));
    article.appendChild(DFT.el("p", "muted", DFT.t("hub.guide_loot_unknown")));
    article.appendChild(DFT.el("p", "muted", DFT.t("hub.guide_photo_pending")));
    if (typeof card.lat === "number" && typeof card.lng === "number") {
      var show = DFT.el("a", "btn btn-ghost", DFT.t("hub.guide_show_map"));
      show.href = window.location.pathname.split("/").pop() +
        "?focus=" + card.lat + "," + card.lng;
      article.appendChild(show);
    }

    var copyBtn = DFT.el("button", "btn btn-ghost", DFT.t("common.copy"));
    copyBtn.type = "button";
    copyBtn.addEventListener("click", function () {
      DFT.copyText(name, DFT.t("common.copied"));
    });
    article.appendChild(copyBtn);
    return article;
  }

  function renderKeycards() {
    if (!lastKeycards || !lastKeycards.data) return;
    var box = document.getElementById("hub-keycards");
    box.textContent = "";
    var shown = (lastKeycards.data.cards || []).filter(function (c) {
      return c.map === mapSlug;
    });
    var count = document.getElementById("hub-count");
    count.textContent = DFT.t("keycards.count",
                               { n: DFT.fmtNum(shown.length) });
    if (shown.length === 0) {
      box.appendChild(DFT.stateBox("empty", "keycards.empty_title", "keycards.empty_body", false));
    } else {
      shown.forEach(function (c) { box.appendChild(keycardCard(c)); });
    }
    DFT.focusHashTarget();
  }

  function renderBanner() {
    var slot = document.getElementById("hub-boss-banner");
    if (!slot) return;
    slot.textContent = "";
    slot.appendChild(DFT.banner("warning", "market.boss_no_schedule_title",
                                "hub.boss_no_schedule_body"));
  }

  function render() {
    renderCode();
    renderKeycards();
    renderBanner();
  }

  document.addEventListener("DOMContentLoaded", function () {
    var section = document.getElementById("hub-code");
    mapSlug = section.getAttribute("data-map");
    mapName = section.getAttribute("data-map-name");
    DFT.ready.then(function () {
      renderBanner();
      DFT.fetchFeed("room-codes").then(function (result) {
        lastCodes = result;
        if (!result.data) {
          var box = document.getElementById("hub-code-box");
          box.textContent = "";
          box.appendChild(DFT.stateBox("error", "home.error_title", "home.error_body", true));
          return;
        }
        renderCode();
      });
      DFT.fetchFeed("keycards").then(function (result) {
        lastKeycards = result;
        if (!result.data) {
          var kbox = document.getElementById("hub-keycards");
          kbox.textContent = "";
          kbox.appendChild(DFT.stateBox("error", "keycards.error_title", null, true));
          document.getElementById("hub-count").textContent = "";
          return;
        }
        renderKeycards();
      });
    });
    /* Chain, don't overwrite: map-engine.js registers on the same
       hook (and chains us when it loads second), so whichever
       registers last must still call the earlier handler. */
    var priorLanguageChange = DFT.onLanguageChange;
    DFT.onLanguageChange = function () {
      if (typeof priorLanguageChange === "function") {
        priorLanguageChange();
      }
      render();
    };
  });
})();
