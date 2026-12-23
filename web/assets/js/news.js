/* Delta Watch — News screen.
   Two sources, one page:
   - Telegram channels (data/telegram-news.json): merged stories from
     six public channels; approved + fresh draft items render,
     drafts labelled «گزارش کانال» (unverified).
     Category filter tabs, poster cards (mockup-15), relative time,
     source channel, «مهم» badge, share + original link, 20/page.
   - Official Steam announcements (data/news-feed.json): the original
     Phase 5 feed, unchanged behaviour.
   All text goes through textContent (DFT.el); never HTML injection. */

"use strict";

(function () {
  var DFT = window.DFT;
  var KINDS = ["all", "event", "update", "news", "security"];
  var CATS = ["all", "event", "update", "code", "guide", "general"];
  var CAT_FA = { all: "همه", event: "رویداد", update: "به‌روزرسانی",
                 code: "کد", guide: "آموزش", general: "خبر عمومی" };
  var CAT_EN = { all: "All", event: "Event", update: "Update",
                 code: "Code", guide: "Guide", general: "General news" };
  /* No poster on the post -> the section's existing local banner. */
  var DEFAULT_POSTER = {
    event: "assets/img/maps/space-city-banner.webp",
    update: "assets/img/maps/zero-dam-banner.webp",
    code: "assets/img/maps/layali-grove-banner.webp",
    guide: "assets/img/maps/brakkesh-banner.webp",
    general: "assets/img/maps/tide-prison-banner.webp"
  };

  var sourceTab = "telegram";
  var lastResult = null;
  var tgResult = null;
  var kindFilter = "all";
  var catFilter = "all";
  var shownCount = DFT.LIST_PAGE_SIZE;
  /* Telegram poster cards are ~600px tall at 390px, so the first
     batch is 8 (20 measured 11,235px, over the 8,000px first-load
     budget); "show more" adds 8 at a time. */
  var TG_PAGE_SIZE = 8;
  var tgShownCount = TG_PAGE_SIZE;

  /* i18n with a built-in fallback until the news.* keys land in
     fa.json/en.json (DFT.t returns the key itself when missing). */
  function tt(key, fa, en, vars) {
    var value = DFT.t(key, vars);
    if (value === key) {
      value = DFT.lang === "fa" ? fa : en;
      if (vars) {
        Object.keys(vars).forEach(function (k) {
          value = value.replace("{" + k + "}", String(vars[k]));
        });
      }
    }
    return value;
  }
  function catLabel(cat) {
    return tt("news.categories." + cat, CAT_FA[cat], CAT_EN[cat]);
  }
  function pick(item, faField, enField, sourceField) {
    var primary = DFT.lang === "fa" ? item[faField] : item[enField];
    return primary || item[sourceField] || item[faField] ||
           item[enField] || "";
  }

  /* Fresh = published within 48h; older items are labelled honestly. */
  function freshnessChip(dateStr) {
    var d = new Date(dateStr);
    if (isNaN(d)) return null;
    var fresh = (Date.now() - d.getTime()) <= 48 * 3600 * 1000;
    return DFT.el("span", "fresh-chip " + (fresh ? "is-fresh" : "is-stale"),
      fresh ? tt("news.fresh", "تازه", "Fresh")
            : tt("news.stale", "قدیمی‌تر", "Older"));
  }
  function tehranDate(dateStr) {
    var d = new Date(dateStr);
    if (isNaN(d)) return "";
    return d.toLocaleString(DFT.lang === "fa" ? "fa-IR" : "en-GB",
      { timeZone: "Asia/Tehran", year: "numeric", month: "short",
        day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  /* Poster src must be a local webp under assets/img/ — never a
     remote or javascript: URL, even if the feed is tampered with
     (same defense-in-depth pattern as hub.js keycard images). */
  function safePoster(path) {
    if (typeof path !== "string") return null;
    if (/^assets\/img\/[a-z0-9][a-z0-9/_-]*\.webp$/.test(path)) return path;
    return null;
  }
  function listSep() { return DFT.lang === "fa" ? "\u060c " : ", "; }
  function fmtVal(v) {
    return /^-?\d+(\.\d+)?$/.test(String(v)) ? DFT.fmtNum(v) : String(v);
  }
  /* Telegram batches are TG_PAGE_SIZE (8), but DFT.renderShowMore
     labels the button with LIST_PAGE_SIZE (20) — render our own so
     the label matches what the next tap actually adds. */
  function renderTgShowMore(pager, total, shown, onMore) {
    pager.textContent = "";
    if (shown >= total) return;
    var n = Math.min(TG_PAGE_SIZE, total - shown);
    var btn = DFT.el("button", "btn btn-ghost show-more-btn",
      DFT.t("common.show_more", { n: DFT.fmtNum(n) }));
    btn.type = "button";
    btn.addEventListener("click", onMore);
    pager.appendChild(btn);
  }

  function renderTabs() {
    var tg = document.getElementById("tab-telegram");
    var off = document.getElementById("tab-official");
    tg.textContent = tt("news.tab_telegram", "کانال‌های تلگرام",
                        "Telegram channels");
    off.textContent = tt("news.tab_official", "اطلاعیه‌های رسمی",
                         "Official announcements");
    [[tg, "telegram"], [off, "official"]].forEach(function (pair) {
      var on = sourceTab === pair[1];
      pair[0].setAttribute("aria-selected", on ? "true" : "false");
    });
    document.getElementById("telegram-section").hidden =
      sourceTab !== "telegram";
    document.getElementById("official-section").hidden =
      sourceTab !== "official";
  }

  /* ---------- Telegram section ---------- */
  function renderCatFilters() {
    var container = document.getElementById("tg-cat-chips");
    container.textContent = "";
    /* Hide categories with no approved items (e.g. "code" today):
       a chip that only ever shows the empty state is a dead end.
       Before the feed loads, show all — render() re-runs on load. */
    var present = null;
    if (tgResult && tgResult.data) {
      present = {};
      (tgResult.data.items || []).forEach(function (item) {
        if (item.status !== "rejected") present[item.category] = true;
      });
      if (catFilter !== "all" && !present[catFilter]) catFilter = "all";
    }
    CATS.forEach(function (value) {
      if (present && value !== "all" && !present[value]) return;
      var btn = DFT.el("button", "filter-chip", catLabel(value));
      btn.type = "button";
      btn.setAttribute("aria-pressed",
                       value === catFilter ? "true" : "false");
      btn.addEventListener("click", function () {
        catFilter = value;
        tgShownCount = TG_PAGE_SIZE;
        renderTelegram();
      });
      container.appendChild(btn);
    });
  }

  function shareItem(item, title, btn) {
    var url = item.sources && item.sources[0] ? item.sources[0].url : "";
    if (navigator.share) {
      navigator.share({ title: title, text: title, url: url })
        .catch(function () { /* user cancelled */ });
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(title + "\n" + url).then(function () {
        var old = btn.textContent;
        btn.textContent = tt("news.copied", "کپی شد", "Copied");
        setTimeout(function () { btn.textContent = old; }, 1500);
      });
    }
  }

  function tgCard(item) {
    var card = DFT.el("article", "tg-card");
    var title = pick(item, "title_fa", "title_en", "title_source");
    var summary = pick(item, "summary_fa", "summary_en",
                       "summary_source");
    var primary = (item.sources || [])[0] || {};

    var poster = DFT.el("div", "tg-poster");
    var img = document.createElement("img");
    img.src = safePoster(item.image) ||
              DEFAULT_POSTER[item.category] || DEFAULT_POSTER.general;
    img.alt = title;
    img.loading = "lazy";
    poster.appendChild(img);
    poster.appendChild(DFT.el("span", "tg-badge",
                              catLabel(item.category)));
    if (item.important) {
      poster.appendChild(DFT.el("span", "tg-important",
        tt("news.important", "مهم", "Important")));
    }
    card.appendChild(poster);

    var body = DFT.el("div", "tg-body");
    var meta = DFT.el("div", "tg-meta");
    meta.appendChild(DFT.el("span", "tg-chan",
      DFT.lang === "fa" ? (primary.name_fa || primary.channel || "")
                        : (primary.name_en || primary.channel || "")));
    meta.appendChild(DFT.el("span", null, "·"));
    var time = DFT.el("time", null, DFT.relativeTime(item.date));
    if (item.date) time.setAttribute("datetime", item.date);
    meta.appendChild(time);
    var chip = freshnessChip(item.date);
    if (chip) meta.appendChild(chip);
    body.appendChild(meta);

    body.appendChild(DFT.el("h3", null, title));
    if (summary) body.appendChild(DFT.el("p", null, summary));
    if (DFT.lang === "fa" && item.title_fa &&
        item.source_lang && item.source_lang !== "fa") {
      body.appendChild(DFT.el("p", "tg-translated",
        tt("news.translated",
           "ترجمه ماشینی فارسی؛ اصل خبر لینک شده است.",
           "Machine-translated to Persian; original linked.")));
    }

    /* extra_detail is a plain source-language string (no fa/en
       variants in the feed — mostly Russian), so it renders as-is
       under an honest "full source text" label, collapsed. */
    if (typeof item.extra_detail === "string" &&
        item.extra_detail.trim()) {
      var extra = DFT.el("details", "tg-extra");
      extra.appendChild(DFT.el("summary", null,
        tt("news.extra_detail", "متن کامل منبع", "Full source text")));
      var extraText = DFT.el("p", null, item.extra_detail.trim());
      extraText.setAttribute("dir", "auto");
      extra.appendChild(extraText);
      body.appendChild(extra);
    }

    if (item.disagreements && item.disagreements.length) {
      var disagreeText = tt("news.disagreement",
        "کانال‌ها روی عددها اختلاف دارن؛ عدد قطعی اعلام نمی‌شه. اصل خبرها رو ببین.",
        "Channels disagree on the numbers; no confirmed figure. See the original posts.");
      /* Show each channel's own figures — the reader can see what
         actually conflicts instead of a bare "they disagree". */
      var perChannel = [];
      item.disagreements.forEach(function (d) {
        var values = (d && d.values) || {};
        Object.keys(values).forEach(function (channel) {
          var vals = (values[channel] || []).map(fmtVal);
          if (vals.length) {
            perChannel.push(channel + ": " + vals.join(listSep()));
          }
        });
      });
      if (perChannel.length) {
        disagreeText += " " + tt("news.disagreement_values",
          "عددهای کانال‌ها: {values}", "Channel figures: {values}",
          { values: perChannel.join(" \u00b7 ") });
      }
      body.appendChild(DFT.el("p", "tg-disagree", disagreeText));
    }

    var src = DFT.el("div", "tg-src");
    var label = item.verified && item.status === "approved"
      ? tt("news.official_source", "کانال رسمی", "Official channel")
      : tt("news.channel_report", "گزارش کانال", "Channel report");
    /* Other channels, deduped (merged stories can list the same
       channel many times), each linked to its original post when
       the feed carries a URL. */
    var seen = {};
    if (primary.channel) seen[primary.channel] = true;
    var others = [];
    (item.sources || []).forEach(function (s) {
      if (!s.channel || seen[s.channel]) return;
      seen[s.channel] = true;
      others.push(s);
    });
    src.appendChild(document.createTextNode(label));
    if (others.length) {
      src.appendChild(document.createTextNode(
        " \u00b7 " + tt("news.other_sources", "منابع دیگر",
                        "Other sources") + ": "));
      others.forEach(function (s, i) {
        if (i) src.appendChild(document.createTextNode(listSep()));
        src.appendChild(s.url ? DFT.externalLink(s.url, s.channel)
                              : document.createTextNode(s.channel));
      });
    }
    if (safePoster(item.image) && item.image_credit) {
      src.appendChild(document.createTextNode(
        " \u00b7 " + tt("news.image_credit", "عکس از",
                        "Photo via") + " " + item.image_credit));
    }
    body.appendChild(src);

    var actions = DFT.el("div", "tg-actions");
    var share = DFT.el("button", null,
      tt("news.share", "اشتراک‌گذاری", "Share"));
    share.type = "button";
    share.addEventListener("click", function () {
      shareItem(item, title, share);
    });
    actions.appendChild(share);
    if (primary.url) {
      actions.appendChild(DFT.externalLink(primary.url,
        tt("news.original", "اصل خبر", "Original post")));
    }
    body.appendChild(actions);
    card.appendChild(body);
    return card;
  }

  function renderTelegram() {
    renderCatFilters();
    var container = document.getElementById("tg-news");
    if (!tgResult || !tgResult.data) return;
    var items = (tgResult.data.items || []).filter(function (item) {
      return item.status === "approved" || item.status === "draft";
    });
    var shown = items.filter(function (item) {
      return catFilter === "all" || item.category === catFilter;
    });
    var count = document.getElementById("tg-count");
    if (count) {
      count.textContent = tt("news.count", "{n} خبر", "{n} news items",
                             { n: DFT.fmtNum(shown.length) });
    }
    container.textContent = "";
    if (shown.length === 0) {
      container.appendChild(DFT.stateBox("empty", "news.empty_title",
                                         "news.empty_body", false));
    } else {
      shown.slice(0, tgShownCount).forEach(function (item) {
        container.appendChild(tgCard(item));
      });
    }
    var pager = document.getElementById("tg-pager");
    if (pager) {
      renderTgShowMore(pager, shown.length, tgShownCount, function () {
        tgShownCount += TG_PAGE_SIZE;
        renderTelegram();
      });
    }
  }

  /* ---------- official section (original Phase 5 behaviour) ---------- */
  function renderFilters() {
    var container = document.getElementById("kind-chips");
    container.textContent = "";
    KINDS.forEach(function (value) {
      var btn = DFT.el("button", "filter-chip",
        value === "all" ? DFT.t("common.all")
                        : DFT.t("news.kinds." + value));
      btn.type = "button";
      btn.setAttribute("aria-pressed",
                       value === kindFilter ? "true" : "false");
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
      DFT.t("common.last_checked",
            { time: DFT.relativeTime(data.last_success_at ||
                                     data.generated_at) })));
    var slot = document.getElementById("banner-slot");
    slot.textContent = "";
    if (data.status === "stale") {
      slot.appendChild(DFT.banner("warning", "status.stale",
                                  "status.stale_desc"));
    }
    var offline = document.getElementById("offline-bar");
    if (result.fromCache || navigator.onLine === false) {
      offline.textContent = "";
      offline.appendChild(DFT.icon("icon-info"));
      offline.appendChild(document.createTextNode(
        DFT.t("common.offline")));
      offline.classList.add("show");
    } else {
      offline.classList.remove("show");
    }
  }

  function officialCard(item) {
    var card = DFT.el("article", "card news-item");
    var badges = DFT.el("div", "news-badges");
    badges.appendChild(DFT.el("span", "mode-badge official-badge",
      tt("news.official_badge", "رسمی", "Official")));
    badges.appendChild(DFT.el("span", "mode-badge",
      DFT.t("news.kinds." + item.kind)));
    var chip = freshnessChip(item.date);
    if (chip) badges.appendChild(chip);
    card.appendChild(badges);
    var title = (DFT.lang === "fa" && item.title_fa) || item.title;
    var summary = (DFT.lang === "fa" && item.summary_fa) || item.summary;
    card.appendChild(DFT.el("h3", null, title));
    card.appendChild(DFT.el("p", "news-meta", tehranDate(item.date)));
    var details = DFT.cardDetails();
    if (summary) details.appendChild(DFT.el("p", null, summary));
    details.appendChild(DFT.externalLink(item.url,
                                         DFT.t("news.read_more")));
    card.appendChild(details);
    return card;
  }

  function renderNews(items) {
    var container = document.getElementById("news");
    container.textContent = "";
    var shown = items.filter(function (item) {
      return kindFilter === "all" || item.kind === kindFilter;
    });
    var count = document.getElementById("count");
    if (count) {
      count.textContent = DFT.t("news.count",
                                { n: DFT.fmtNum(shown.length) });
    }
    if (shown.length === 0) {
      container.appendChild(DFT.stateBox("empty", "news.empty_title",
                                         "news.empty_body", false));
    } else if (kindFilter === "all") {
      /* Security notices are official but separated below the main
         list so weekly penalty posts do not crowd out events. */
      var main = shown.filter(function (i) { return i.kind !== "security"; });
      var security = shown.filter(function (i) { return i.kind === "security"; });
      main.slice(0, shownCount).forEach(function (item) {
        container.appendChild(officialCard(item));
      });
      if (security.length) {
        container.appendChild(DFT.el("h3", "security-heading",
          tt("news.security_title", "اطلاعیه‌های امنیتی رسمی",
             "Official security notices")));
        security.forEach(function (item) {
          container.appendChild(officialCard(item));
        });
      }
    } else {
      shown.slice(0, shownCount).forEach(function (item) {
        container.appendChild(officialCard(item));
      });
    }
    var pager = document.getElementById("pager");
    if (pager) {
      DFT.renderShowMore(pager, shown.length, shownCount, function () {
        shownCount += DFT.LIST_PAGE_SIZE;
        render();
      });
    }
  }

  /* Events calendar (Tehran time): event announcements from both
     feeds, newest first. Dates are announcement dates — the feeds
     carry no reliable event start/end, so none is invented. */
  function renderCalendar() {
    var box = document.getElementById("events-calendar");
    if (!box) return;
    var events = [];
    if (tgResult && tgResult.data) {
      (tgResult.data.items || []).forEach(function (item) {
        if (item.category !== "event" || item.status === "rejected") return;
        events.push({ date: item.date,
          title: pick(item, "title_fa", "title_en", "title_source"),
          url: item.sources && item.sources[0] ? item.sources[0].url : "",
          official: false });
      });
    }
    if (lastResult && lastResult.data) {
      (lastResult.data.items || []).forEach(function (item) {
        if (item.kind !== "event") return;
        events.push({ date: item.date,
          title: (DFT.lang === "fa" && item.title_fa) || item.title,
          url: item.url, official: true });
      });
    }
    events.sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date));
    });
    box.textContent = "";
    events.slice(0, 6).forEach(function (ev) {
      var row = DFT.el("div", "calendar-row");
      row.appendChild(DFT.el("time", "calendar-date", tehranDate(ev.date)));
      if (ev.official) {
        row.appendChild(DFT.el("span", "mode-badge official-badge",
          tt("news.official_badge", "رسمی", "Official")));
      }
      row.appendChild(ev.url ? DFT.externalLink(ev.url, ev.title)
                             : DFT.el("span", null, ev.title));
      box.appendChild(row);
    });
  }

  function render() {
    renderCalendar();
    renderTabs();
    renderTelegram();
    renderFilters();
    if (lastResult && lastResult.data) {
      renderStatus(lastResult);
      renderNews(lastResult.data.items || []);
    }
  }

  function load() {
    var tgContainer = document.getElementById("tg-news");
    DFT.skeletonCards(tgContainer, 4);
    DFT.fetchFeed("telegram-news").then(function (result) {
      tgResult = result;
      if (!result.data) {
        tgContainer.textContent = "";
        tgContainer.appendChild(DFT.stateBox("error",
          "news.error_title", null, true));
        return;
      }
      render();
    });
    var container = document.getElementById("news");
    DFT.skeletonCards(container, 4);
    DFT.fetchFeed("news-feed").then(function (result) {
      lastResult = result;
      if (!result.data) {
        container.textContent = "";
        container.appendChild(DFT.stateBox("error",
          "news.error_title", null, true));
        return;
      }
      render();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    document.getElementById("tab-telegram")
      .addEventListener("click", function () {
        sourceTab = "telegram"; renderTabs();
      });
    document.getElementById("tab-official")
      .addEventListener("click", function () {
        sourceTab = "official"; renderTabs();
      });
    DFT.ready.then(load);
    DFT.onLanguageChange = render;
  });
})();
