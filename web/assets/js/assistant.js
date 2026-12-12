/* Delta Force Tracker — «دستیار دلتا» assistant environment.
 *
 * Two layers, deliberately separate:
 *
 * 1. AssistantEngine (the adapter interface). Any engine is an object
 *    with `answer(query, lang)` returning a Promise of
 *    { text, sources: [{label, href}], codes: [{map, code}],
 *      suggestions: [string], intent }.
 *    The page only talks to this interface, so a future model-backed
 *    engine can replace the local one without touching the UI.
 *    See docs/ai-assistant.md — a model API key must NEVER ship in
 *    this static site; it needs a proxy. Hybrid model mode below is
 *    wired but OFF by default (assistant-config.js).
 *
 * 2. LocalEngine (the default, shipped engine): deterministic keyword
 *    matching over the site's own JSON data (room codes, operators,
 *    keycards) plus the hub texts already in i18n (map areas, bosses).
 *    It never invents a number or a code: every figure in an answer is
 *    copied from the loaded data, and anything it cannot find gets an
 *    honest «در داده‌های سایت نیست» fallback. No network beyond the
 *    site's own data files, no secrets, works offline from the PWA
 *    cache / DFT.fetchFeed localStorage fallback.
 *
 * Rendering rule (same as the rest of the app): user text and data
 * text go through textContent / createElement only.
 */

"use strict";

/* ==================================================================
   Static site knowledge: map table + navigation table.
   Names match web/i18n maps keys; aliases are extra spellings users
   type (matching aids only — never shown as facts).
   ================================================================== */

var ASSISTANT_MAPS = [
  { slug: "zero-dam", codeName: "Zero Dam", page: "ops-zero-dam.html",
    fa: "زیرو دم", en: "Zero Dam",
    aliases: ["zero dam", "zerodam", "زیرو دم", "زیرو دام", "سد صفر"],
    bossKeys: ["market.boss_subtitle", "market.boss_drops_body"],
    bossAliases: ["saeed", "سعید"],
    areasKey: "hub.areas_zero_dam", overviewKey: "hub.overview_zero_dam" },
  { slug: "layali-grove", codeName: "Layali Grove", page: "ops-layali-grove.html",
    fa: "لایالی گروو", en: "Layali Grove",
    aliases: ["layali grove", "layali", "لایالی گروو", "لیالی گروو", "لایالی", "لیالی"],
    bossKeys: ["hub.boss_layali_name", "hub.boss_layali_body"],
    bossAliases: ["reis", "ریس", "کوسه اعماق"],
    areasKey: "hub.areas_layali_grove", overviewKey: "hub.overview_layali_grove" },
  { slug: "space-city", codeName: "Space City", page: "ops-space-city.html",
    fa: "اسپیس سیتی", en: "Space City",
    aliases: ["space city", "spacecity", "اسپیس سیتی", "شهر فضایی"],
    bossKeys: ["hub.boss_space_name", "hub.boss_space_body",
               "hub.boss_space2_name", "hub.boss_space2_body",
               "hub.boss_space_note"],
    bossAliases: ["desmoulins", "hudson", "دسمولن", "هادسون"],
    areasKey: "hub.areas_space_city", overviewKey: "hub.overview_space_city" },
  { slug: "tide-prison", codeName: "Tide Prison", page: "ops-tide-prison.html",
    fa: "تاید پریزون", en: "Tide Prison",
    aliases: ["tide prison", "tide", "تاید پریزون", "تاید پریزن", "زندان جزر و مد"],
    bossKeys: ["hub.boss_tide_name", "hub.boss_tide_body"],
    bossAliases: ["ghroth", "warden", "گروث", "رئیس زندان"],
    areasKey: "hub.areas_tide_prison", overviewKey: "hub.overview_tide_prison" },
  { slug: "brakkesh", codeName: "Brakkesh", page: "ops-brakkesh.html",
    fa: "براکش", en: "Brakkesh",
    aliases: ["brakkesh", "براکش"],
    bossKeys: ["hub.boss_brakkesh_name", "hub.boss_brakkesh_body",
               "hub.boss_brakkesh_note"],
    bossAliases: ["blue eagle", "عقاب آبی", "rometheus", "رومتئوس"],
    areasKey: "hub.areas_brakkesh", overviewKey: "hub.overview_brakkesh" },
  { slug: "az3", codeName: "AZ3", page: "ops-az3.html",
    fa: "AZ3", en: "AZ3",
    aliases: ["az3", "ای زد 3", "ای‌زد۳", "ای زد سه"],
    bossKeys: ["hub.boss_az3_name", "hub.boss_az3_body"],
    bossAliases: ["h1000", "اچ1000", "اچ۱۰۰۰"],
    areasKey: "hub.areas_az3", overviewKey: "hub.overview_az3" }
];

/* Persian spellings users type for operators (data names are Latin).
   Matching aids only. */
var OPERATOR_ALIASES_FA = {
  "d-wolf": ["دی وولف", "دیوولف"], "martelo": ["مارتلو"],
  "nox": ["ناکس", "نکس"], "tempest": ["تمپست"], "vyron": ["وایرون"],
  "rover": ["روور"], "stinger": ["استینگر"], "toxik": ["توکسیک"],
  "vlinder": ["ولیندر"], "gizmo": ["گیزمو"], "n-two": ["ان تو"],
  "shepherd": ["شپرد"], "sineva": ["سینوا"], "uluru": ["اولورو"],
  "hackclaw": ["هک کلا", "هککلا"], "luna": ["لونا"],
  "morse": ["مورس"], "raptor": ["رپتور", "راپتور"]
};

var CLASS_WORDS = {
  assault: ["assault", "تهاجمی"],
  recon: ["recon", "شناسایی", "رکن"],
  support: ["support", "پشتیبانی", "ساپورت"],
  engineer: ["engineer", "مهندس"]
};

/* Site sections for the navigation intent. Labels reuse existing
   nav.* i18n keys; aliases are what users call the section. */
var ASSISTANT_SECTIONS = [
  { page: "codes.html", labelKey: "nav.codes",
    aliases: ["کد در", "کدها", "door code", "codes page"] },
  { page: "operators.html", labelKey: "nav.operators",
    aliases: ["اپراتورها", "operators page"] },
  { page: "keycards.html", labelKey: "nav.keycards",
    aliases: ["کی کارت", "کیکارت", "keycard"] },
  { page: "weapons.html", labelKey: "nav.weapons",
    aliases: ["سلاح", "weapon", "تفنگ"] },
  { page: "builds.html", labelKey: "nav.builds",
    aliases: ["بیلد", "build"] },
  { page: "news.html", labelKey: "nav.news",
    aliases: ["خبر", "news"] },
  { page: "operations.html", labelKey: "nav.operations",
    aliases: ["عملیات", "operations", "نقشه ها", "maps"] },
  { page: "search.html", labelKey: "nav.search",
    aliases: ["جستجو", "search"] },
  { page: "market.html", labelKey: "nav.market",
    aliases: ["بازار", "market", "باس ها"] },
  { page: "history.html", labelKey: "nav.history",
    aliases: ["تاریخچه", "history", "کدهای قبلی"] },
  { page: "warfare.html", labelKey: "nav.warfare",
    aliases: ["وارفر", "warfare"] },
  { page: "about.html", labelKey: "nav.about",
    aliases: ["درباره", "about"] }
];

/* ==================================================================
   UI strings. The assistant keys are handed to worker A to add to
   web/i18n/fa.json + en.json (see docs/ai-assistant.md); until they
   land, DFT.t returns the key itself and we fall back to this table,
   so the page is never broken by the missing keys.
   ================================================================== */

var ASSISTANT_STRINGS = {
  fa: {
    "assistant.title": "دستیار دلتا",
    "assistant.subtitle": "پاسخ از داده‌های همین سایت",
    "assistant.heading": "از دستیار بپرس",
    "assistant.heading_sub": "فارسی و انگلیسی",
    "assistant.greeting": "سلام! درباره‌ی کدهای امروز، نقشه‌ها، باس‌ها، اپراتورها و کی‌کارت‌ها ازم بپرس. جواب‌ها را از داده‌های همین سایت می‌دهم و منبعش را هم نشانت می‌دهم.",
    "assistant.placeholder": "سؤالت را بنویس…",
    "assistant.send": "فرستادن",
    "assistant.input_label": "سؤال تو از دستیار",
    "assistant.disclaimer": "پاسخ‌ها از داده‌های همین سایت است و اگر چیزی در داده‌ها نباشد حدس نمی‌زند. دستیار فقط دربارهٔ بازی دلتا فورس جواب می‌دهد؛ سؤال‌های باز ممکن است همراه با تکه‌هایی از داده‌های سایت به یک سرویس مدل فرستاده شوند و هیچ حساب یا هویتی فرستاده نمی‌شود.",
    "assistant.off_topic": "من فقط دربارهٔ بازی دلتا فورس و داده‌های همین سایت جواب می‌دهم؛ این سؤال بیرون از بازی است، پس جوابش نمی‌دهم. دربارهٔ کدها، نقشه‌ها، باس‌ها، اپراتورها یا کی‌کارت‌ها بپرس.",
    "assistant.typing": "دستیار دارد جواب را آماده می‌کند",
    "assistant.copy": "کپی کن",
    "assistant.copied": "کپی شد.",
    "assistant.chip_all_codes": "کدهای امروز همه‌ی نقشه‌ها",
    "assistant.chip_space_city": "کد امروز اسپیس سیتی چیه؟",
    "assistant.chip_luna": "لونا چه توانایی‌هایی دارد؟",
    "assistant.chip_boss": "باس براکش کیه؟",
    "assistant.chip_keycards": "زیرو دم چند کی‌کارت دارد؟",
    "assistant.chip_help": "چه سؤال‌هایی می‌توانم بپرسم؟",
    "assistant.unknown": "این را در داده‌های سایت پیدا نکردم، پس حدس نمی‌زنم. درباره‌ی کدهای امروز، نقشه‌ها، باس‌ها، اپراتورها و کی‌کارت‌ها می‌توانم از روی داده‌های سایت جواب بدهم؛ یکی از پیشنهادهای زیر را امتحان کن.",
    "assistant.data_missing": "داده‌های سایت هنوز بارگذاری نشده‌اند، پس نمی‌توانم جواب بدهم. اتصالت را چک کن و دوباره امتحان کن."
  },
  en: {
    "assistant.title": "Delta Assistant",
    "assistant.subtitle": "Answers from this site's own data",
    "assistant.heading": "Ask the assistant",
    "assistant.heading_sub": "Persian and English",
    "assistant.greeting": "Hi! Ask me about today's codes, maps, bosses, operators and keycards. I answer from this site's own data and show you the source.",
    "assistant.placeholder": "Type your question…",
    "assistant.send": "Send",
    "assistant.input_label": "Your question for the assistant",
    "assistant.disclaimer": "Answers come from this site's own data; if something is not in the data, it does not guess. The assistant only answers about the Delta Force game; open-ended questions may be sent to a model service together with slices of the site data, and no account or identity is sent.",
    "assistant.off_topic": "I only answer about the Delta Force game and this site's data; that question is outside the game, so I will not answer it. Ask me about codes, maps, bosses, operators or keycards.",
    "assistant.typing": "The assistant is preparing an answer",
    "assistant.copy": "Copy",
    "assistant.copied": "Copied.",
    "assistant.chip_all_codes": "Today's codes for all maps",
    "assistant.chip_space_city": "What is today's Space City code?",
    "assistant.chip_luna": "What are Luna's abilities?",
    "assistant.chip_boss": "Who is the Brakkesh boss?",
    "assistant.chip_keycards": "How many keycards does Zero Dam have?",
    "assistant.chip_help": "What can I ask?",
    "assistant.unknown": "I could not find that in the site's data, so I will not guess. I can answer from the site data about today's codes, maps, bosses, operators and keycards — try one of the suggestions below.",
    "assistant.data_missing": "The site data has not loaded yet, so I cannot answer. Check your connection and try again."
  }
};

/* ==================================================================
   Text normalization for matching (never for display).
   ================================================================== */

function normalizeText(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[۰-۹]/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹".indexOf(d); })
    .replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); })
    .replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/ة/g, "ه")
    .replace(/[‌ً-ٰٟ]/g, " ")
    .replace(/[-_]/g, " ")
    .replace(/[؟?!.،,؛:«»"']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsWord(haystack, needle) {
  var n = normalizeText(needle);
  if (!n) return false;
  return (" " + haystack + " ").indexOf(" " + n + " ") !== -1 ||
         haystack.indexOf(n) !== -1;
}

function hasAny(haystack, words) {
  for (var i = 0; i < words.length; i++) {
    if (containsWord(haystack, words[i])) return true;
  }
  return false;
}

/* ==================================================================
   LocalEngine — deterministic answers from site data.

   data: { codes: room-codes.json|null, operators: operators.json|null,
           keycards: keycards.json|null }
   translate(key): i18n lookup for hub and nav texts (DFT.t in the
   browser; a plain dictionary in tests). Missing keys return the key.
   ================================================================== */

function createLocalEngine(data, translate) {
  data = data || {};
  var tr = typeof translate === "function"
    ? translate
    : function (key) { return key; };

  function str(lang, key) {
    var v = tr(key);
    if (v && v !== key) return v;
    var table = ASSISTANT_STRINGS[lang] || ASSISTANT_STRINGS.fa;
    return table[key] || key;
  }

  function mapName(map, lang) { return lang === "fa" ? map.fa : map.en; }

  function findMap(q) {
    var best = null;
    ASSISTANT_MAPS.forEach(function (map) {
      map.aliases.forEach(function (alias) {
        if (containsWord(q, alias) &&
            (!best || alias.length > best.alias.length)) {
          best = { map: map, alias: alias };
        }
      });
    });
    return best ? best.map : null;
  }

  function findBossMap(q) {
    var found = null;
    ASSISTANT_MAPS.forEach(function (map) {
      if (hasAny(q, map.bossAliases)) found = map;
    });
    return found;
  }

  function operators() {
    return (data.operators && data.operators.operators) || [];
  }

  function findOperator(q) {
    var found = null;
    operators().forEach(function (op) {
      var names = [op.name.en, op.slug]
        .concat(OPERATOR_ALIASES_FA[op.slug] || []);
      if (op.real_name) names.push(op.real_name.en, op.real_name.fa);
      if (hasAny(q, names)) found = op;
    });
    return found;
  }

  function codeEntry(map) {
    var list = (data.codes && data.codes.codes) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].map === map.codeName) return list[i];
    }
    return null;
  }

  /* Honesty about freshness: a code is only called "today's" when its
     valid_from is today (UTC, the rotation the site documents). */
  function codeFreshness(entry, lang) {
    var today = new Date().toISOString().slice(0, 10);
    var parts = [];
    if (entry.valid_from && entry.valid_from !== today) {
      parts.push(lang === "fa"
        ? "این آخرین کد تأییدشده در داده‌های سایت است و تاریخش " +
          entry.valid_from + " است؛ ممکن است دیگر معتبر نباشد."
        : "This is the latest confirmed code in the site data, dated " +
          entry.valid_from + "; it may no longer be valid.");
    }
    if (entry.status && entry.status !== "verified") {
      parts.push(lang === "fa"
        ? "وضعیتش در داده‌ها «" + entry.status + "» ثبت شده است."
        : "Its status in the data is \"" + entry.status + "\".");
    } else if (entry.sources && entry.sources.length) {
      parts.push(lang === "fa"
        ? "با " + entry.sources.length + " منبع عمومی چک شده است."
        : "Checked against " + entry.sources.length + " public sources.");
    }
    return parts.join(" ");
  }

  function suggestions(lang) {
    return ["assistant.chip_all_codes", "assistant.chip_space_city",
            "assistant.chip_luna", "assistant.chip_boss",
            "assistant.chip_keycards"]
      .map(function (k) { return str(lang, k); });
  }

  function unknown(lang) {
    return { intent: "unknown", text: str(lang, "assistant.unknown"),
             sources: [], codes: [], suggestions: suggestions(lang) };
  }

  function dataMissing(lang) {
    return { intent: "data-missing",
             text: str(lang, "assistant.data_missing"),
             sources: [], codes: [], suggestions: suggestions(lang) };
  }

  /* ---------- intents ---------- */

  function answerCodes(q, lang, map) {
    if (!data.codes) return dataMissing(lang);
    if (map) {
      var entry = codeEntry(map);
      if (!entry) return unknown(lang);
      var name = mapName(map, lang);
      return {
        intent: "code-map",
        text: (lang === "fa"
          ? "کد درِ " + name + " این است. "
          : "The door code for " + name + " is below. ") +
          codeFreshness(entry, lang),
        codes: [{ map: name, code: String(entry.code) }],
        sources: [
          { label: lang === "fa" ? "کدهای امروز" : "Today's codes",
            href: "codes.html" },
          { label: name, href: map.page }
        ],
        suggestions: suggestions(lang)
      };
    }
    var codes = [];
    ASSISTANT_MAPS.forEach(function (m) {
      var e = codeEntry(m);
      if (e) codes.push({ map: mapName(m, lang), code: String(e.code),
                          entry: e });
    });
    if (!codes.length) return unknown(lang);
    var note = codeFreshness(codes[0].entry, lang);
    return {
      intent: "code-all",
      text: (lang === "fa"
        ? "کدهای درِ هر شش نقشه این‌هاست. "
        : "Here are the door codes for all six maps. ") + note,
      codes: codes.map(function (c) { return { map: c.map, code: c.code }; }),
      sources: [{ label: lang === "fa" ? "کدهای امروز" : "Today's codes",
                  href: "codes.html" }],
      suggestions: suggestions(lang)
    };
  }

  function answerOperator(op, lang) {
    var L = lang === "fa" ? "fa" : "en";
    var lines = [];
    var classLabel = tr("operators.classes." + op.class);
    if (classLabel === "operators.classes." + op.class) {
      classLabel = op.class;
    }
    lines.push(op.name.en + " — " + (lang === "fa" ? "کلاس " : "class ") +
               classLabel +
               (op.real_name && op.real_name[L]
                 ? (lang === "fa" ? "، اسم واقعی: " : ", real name: ") +
                   op.real_name[L]
                 : "") + ".");
    if (op.description && op.description[L]) lines.push(op.description[L]);
    (op.abilities || []).forEach(function (ab) {
      var kindKeys = { trait: "operators.kind_trait",
        gadget: "operators.kind_gadget",
        tactical: "operators.kind_tactical",
        passive: "operators.kind_passive" };
      var kind = kindKeys[ab.kind] ? tr(kindKeys[ab.kind]) : ab.kind;
      var line = "• " + ab.name.en + " (" + kind + ")";
      if (ab.description && ab.description[L]) {
        line += ": " + ab.description[L];
      }
      if (ab.cooldown_s != null) {
        line += (lang === "fa" ? " کول‌داون: " : " Cooldown: ") +
                ab.cooldown_s + (lang === "fa" ? " ثانیه." : "s.");
      }
      lines.push(line);
    });
    if (!op.abilities || !op.abilities.length) {
      lines.push(lang === "fa"
        ? "برای این اپراتور در داده‌های سایت توانایی‌ای ثبت نشده است."
        : "No abilities are recorded for this operator in the site data.");
    }
    return {
      intent: "operator",
      text: lines.join("\n"),
      codes: [],
      sources: [{ label: lang === "fa" ? "بخش اپراتورها" : "Operators",
                  href: "operators.html" }],
      suggestions: suggestions(lang)
    };
  }

  function answerClassList(cls, lang) {
    var list = operators().filter(function (op) { return op.class === cls; });
    if (!list.length) return unknown(lang);
    var classLabel = tr("operators.classes." + cls);
    if (classLabel === "operators.classes." + cls) classLabel = cls;
    return {
      intent: "operator-class",
      text: (lang === "fa"
        ? "اپراتورهای کلاس " + classLabel + " در داده‌های سایت " +
          list.length + " نفرند: "
        : "The site data lists " + list.length + " " + classLabel +
          " operators: ") +
        list.map(function (op) { return op.name.en; })
          .join(lang === "fa" ? "، " : ", ") + ".",
      codes: [],
      sources: [{ label: lang === "fa" ? "بخش اپراتورها" : "Operators",
                  href: "operators.html" }],
      suggestions: suggestions(lang)
    };
  }

  function answerBoss(map, lang) {
    var lines = map.bossKeys.map(function (key) { return tr(key); })
      .filter(function (v, i) {
        return v && v !== map.bossKeys[i];
      });
    if (!lines.length) return unknown(lang);
    return {
      intent: "boss",
      text: lines.join("\n"),
      codes: [],
      sources: [{ label: mapName(map, lang), href: map.page },
                { label: lang === "fa" ? "بازار و باس" : "Market & boss",
                  href: "market.html" }],
      suggestions: suggestions(lang)
    };
  }

  function answerMapInfo(map, lang) {
    var lines = [];
    var overview = tr(map.overviewKey);
    if (overview && overview !== map.overviewKey) lines.push(overview);
    var areas = tr(map.areasKey);
    if (areas && areas !== map.areasKey) {
      var label = tr("hub.areas_label");
      lines.push((label !== "hub.areas_label" ? label + ": " : "") + areas);
    }
    var cards = ((data.keycards && data.keycards.cards) || [])
      .filter(function (c) { return c.map === map.slug; });
    if (cards.length) {
      lines.push(lang === "fa"
        ? "در داده‌های سایت برای این نقشه " + cards.length +
          " کی‌کارت ثبت شده است."
        : "The site data lists " + cards.length +
          " keycards for this map.");
    }
    var entry = data.codes ? codeEntry(map) : null;
    if (!lines.length && !entry) return unknown(lang);
    return {
      intent: "map-info",
      text: lines.join("\n"),
      codes: entry ? [{ map: mapName(map, lang), code: String(entry.code) }]
                   : [],
      sources: [{ label: mapName(map, lang), href: map.page }],
      suggestions: suggestions(lang)
    };
  }

  function answerKeycards(q, lang, map) {
    if (!data.keycards) return dataMissing(lang);
    var cards = data.keycards.cards || [];
    /* A named card (substring match on the FA/EN name) wins. */
    var named = cards.filter(function (c) {
      return (c.name.en && q.indexOf(normalizeText(c.name.en)) !== -1) ||
             (c.name.fa && q.indexOf(normalizeText(c.name.fa)) !== -1);
    });
    if (named.length) {
      var lines = named.slice(0, 5).map(function (c) {
        var m = ASSISTANT_MAPS.filter(function (x) {
          return x.slug === c.map;
        })[0];
        var parts = [lang === "fa" ? c.name.fa : c.name.en];
        if (m) parts.push(mapName(m, lang));
        if (c.area && c.area[lang === "fa" ? "fa" : "en"]) {
          parts.push(c.area[lang === "fa" ? "fa" : "en"]);
        }
        if (c.rarity) parts.push(c.rarity);
        if (c.uses != null) {
          parts.push(lang === "fa" ? c.uses + " بار استفاده"
                                   : c.uses + " uses");
        }
        if (c.guide_price != null) {
          parts.push((lang === "fa" ? "قیمت راهنما: " : "guide price: ") +
                     c.guide_price);
        }
        return "• " + parts.join(" — ");
      });
      return {
        intent: "keycard-lookup",
        text: lines.join("\n") + "\n" + (lang === "fa"
          ? "قیمت‌ها مقدار راهنمای منبع‌اند، نه قیمت زنده‌ی بازار."
          : "Prices are the source's guide values, not live market prices."),
        codes: [],
        sources: [{ label: lang === "fa" ? "کی‌کارت‌ها" : "Keycards",
                    href: "keycards.html" }],
        suggestions: suggestions(lang)
      };
    }
    var scoped = map
      ? cards.filter(function (c) { return c.map === map.slug; })
      : cards;
    if (!scoped.length) return unknown(lang);
    var byRarity = {};
    scoped.forEach(function (c) {
      if (c.rarity) byRarity[c.rarity] = (byRarity[c.rarity] || 0) + 1;
    });
    var rarityText = Object.keys(byRarity).sort().map(function (r) {
      return r + ": " + byRarity[r];
    }).join(lang === "fa" ? "، " : ", ");
    return {
      intent: "keycard-count",
      text: (lang === "fa"
        ? (map ? "برای " + mapName(map, lang) + " در داده‌های سایت "
               : "در داده‌های سایت در مجموع ") +
          scoped.length + " کی‌کارت ثبت شده است"
        : "The site data lists " + scoped.length + " keycards" +
          (map ? " for " + mapName(map, lang) : " in total")) +
        (rarityText ? " (" + rarityText + ")" : "") + ". " +
        (lang === "fa"
          ? "اسم یک کی‌کارت را بگو تا جزئیاتش را از داده‌ها بیاورم."
          : "Name a keycard and I will pull its details from the data."),
      codes: [],
      sources: [{ label: lang === "fa" ? "کی‌کارت‌ها" : "Keycards",
                  href: "keycards.html" }]
        .concat(map ? [{ label: mapName(map, lang), href: map.page }] : []),
      suggestions: suggestions(lang)
    };
  }

  function answerNavigation(q, lang) {
    var found = null;
    ASSISTANT_SECTIONS.forEach(function (sec) {
      if (hasAny(q, sec.aliases)) found = sec;
    });
    if (!found) return null;
    var label = tr(found.labelKey);
    if (label === found.labelKey) label = found.page;
    return {
      intent: "navigation",
      text: lang === "fa"
        ? "بخش «" + label + "» اینجاست؛ روی لینک زیر بزن."
        : "The \"" + label + "\" section is here — tap the link below.",
      codes: [],
      sources: [{ label: label, href: found.page }],
      suggestions: suggestions(lang)
    };
  }

  function answerHelp(lang) {
    return {
      intent: "help",
      text: lang === "fa"
        ? "این‌ها را می‌توانم از داده‌های سایت جواب بدهم:\n" +
          "• کد درِ امروزِ یک نقشه یا همه‌ی نقشه‌ها\n" +
          "• اطلاعات و توانایی‌های هر اپراتور و فهرست هر کلاس\n" +
          "• باس و مکان‌های مهم هر نقشه\n" +
          "• تعداد و جزئیات کی‌کارت‌ها\n" +
          "• پیدا کردن بخش‌های سایت\n" +
          "چیزی که در داده‌ها نباشد را حدس نمی‌زنم."
        : "I can answer these from the site data:\n" +
          "• Today's door code for one map or all maps\n" +
          "• Any operator's info and abilities, and each class list\n" +
          "• Each map's boss and key areas\n" +
          "• Keycard counts and details\n" +
          "• Finding sections of the site\n" +
          "Anything not in the data, I will not guess.",
      codes: [],
      sources: [],
      suggestions: suggestions(lang)
    };
  }

  /* ---------- router ---------- */

  function answer(query, lang) {
    lang = lang === "en" ? "en" : "fa";
    var q = normalizeText(query);
    if (!q) return Promise.resolve(unknown(lang));
    if (isOffTopic(query)) {
      return Promise.resolve(offTopicAnswer(lang, tr));
    }

    var map = findMap(q);
    var op = findOperator(q);
    var wantsCode = hasAny(q, ["کد", "code", "رمز در", "door code"]);
    var wantsBoss = hasAny(q, ["باس", "boss"]);
    var wantsKeycard = hasAny(q, ["کی کارت", "کیکارت", "keycard", "key card"]);
    var wantsHelp = hasAny(q, ["کمک", "help", "چه سؤال", "چه سوال",
                               "what can i ask", "چی میتونی", "چه چیزهایی"]);

    var result;
    if (wantsHelp) {
      result = answerHelp(lang);
    } else if (wantsCode && !wantsKeycard) {
      result = answerCodes(q, lang, map);
    } else if (op) {
      result = answerOperator(op, lang);
    } else if (wantsBoss || findBossMap(q)) {
      var bossMap = map || findBossMap(q);
      result = bossMap ? answerBoss(bossMap, lang) : unknown(lang);
    } else if (wantsKeycard) {
      result = answerKeycards(q, lang, map);
    } else if (hasAny(q, CLASS_WORDS.assault) ||
               hasAny(q, CLASS_WORDS.recon) ||
               hasAny(q, CLASS_WORDS.support) ||
               hasAny(q, CLASS_WORDS.engineer)) {
      var cls = Object.keys(CLASS_WORDS).filter(function (c) {
        return hasAny(q, CLASS_WORDS[c]);
      })[0];
      result = answerClassList(cls, lang);
    } else if (map) {
      result = answerMapInfo(map, lang);
    } else {
      result = answerNavigation(q, lang) || unknown(lang);
    }
    return Promise.resolve(result);
  }

  return { answer: answer, kind: "local" };
}

/* ==================================================================
   Hybrid model mode (big-move 2026-12-12) — OFF by default.

   Chosen model: GLM-4.7-Flash via Cloudflare Workers AI behind the
   Worker proxy in docs/ai-proxy/ (decision + Iran-eligibility caveat
   there). web/assets/js/assistant-config.js ships enabled:false and
   proxyUrl:"", so the page is LocalEngine-only and makes NO external
   call. When Spider confirms eligibility, deploys the Worker and
   fills the config, only questions LocalEngine returns
   intent:"unknown" for go to the model, grounded in slices of the
   site's own data; any proxy/model failure falls back to the
   LocalEngine answer. Door codes are never model-generated.

   GAME-ONLY scope, enforced twice: the client guard below refuses
   clearly off-topic questions without any network call, and the
   Worker system prompt refuses anything not about the Delta Force
   game / this site. No API key exists in this file or the repo.
   ================================================================== */

var OFF_TOPIC_WORDS = [
  "بیت کوین", "bitcoin", "crypto", "بورس", "stock market", "قیمت دلار",
  "هوا چطور", "weather", "تکلیف مدرسه", "homework", "دستور پخت", "recipe",
  "سیاست", "politics", "election", "انتخابات", "پزشک", "doctor",
  "دارو", "medicine", "فال", "horoscope", "شعر بگو", "write a poem",
  "ترجمه کن", "translate this", "برنامه نویسی", "write code",
  "رابطه عاشقانه", "love advice"
];
var GAME_WORDS = [
  "دلتا", "delta", "کد", "code", "نقشه", "map", "باس", "boss",
  "اپراتور", "operator", "کی کارت", "کیکارت", "keycard", "سلاح",
  "weapon", "بیلد", "build", "وارفر", "warfare", "عملیات", "operations"
];

function isOffTopic(query) {
  var q = normalizeText(query);
  if (!hasAny(q, OFF_TOPIC_WORDS)) return false;
  return !hasAny(q, GAME_WORDS);
}

function offTopicAnswer(lang, translate) {
  var v = typeof translate === "function"
    ? translate("assistant.off_topic") : null;
  var text = v && v !== "assistant.off_topic" ? v
    : (ASSISTANT_STRINGS[lang] || ASSISTANT_STRINGS.fa)["assistant.off_topic"];
  return { intent: "off-topic", text: text, sources: [], codes: [],
           suggestions: [] };
}

/* Grounded context: score slices of the already-loaded site data by
   token overlap with the question; keep the best few, capped. If no
   slice is relevant, the model is not called at all. */
function buildContextSlices(query, data, translate, config) {
  var q = normalizeText(query);
  var tokens = q.split(" ").filter(function (t) { return t.length > 2; });
  var slices = [];
  function add(label, href, text) {
    if (!text) return;
    var hay = normalizeText(label + " " + text);
    var score = 0;
    tokens.forEach(function (t) { if (hay.indexOf(t) !== -1) score++; });
    if (score > 0) slices.push({ label: label, href: href,
                                 text: String(text), score: score });
  }
  ASSISTANT_MAPS.forEach(function (map) {
    var parts = [map.overviewKey, map.areasKey].concat(map.bossKeys)
      .map(function (k) { return translate(k); })
      .filter(function (v, i, a) {
        return v && v.indexOf(".") !== -1 ? a.indexOf(v) === i && v.length > 20
                                         : !!v;
      });
    add(map.en + " " + map.fa, map.page, parts.join("\n"));
  });
  ((data.operators && data.operators.operators) || []).forEach(function (op) {
    var lines = [op.name.en, op.class];
    if (op.description) lines.push(op.description.fa || "", op.description.en || "");
    (op.abilities || []).forEach(function (ab) {
      lines.push(ab.name.en);
      if (ab.description) lines.push(ab.description.fa || "", ab.description.en || "");
    });
    add(op.name.en, "operators.html", lines.join("\n"));
  });
  ((data.keycards && data.keycards.cards) || []).forEach(function (c) {
    add((c.name.en || "") + " " + (c.name.fa || ""), "keycards.html",
        [c.name.en, c.name.fa, c.map, c.rarity,
         c.area && c.area.fa, c.area && c.area.en].filter(Boolean).join(" — "));
  });
  slices.sort(function (a, b) { return b.score - a.score; });
  var maxItems = (config && config.maxContextItems) || 8;
  var maxChars = (config && config.maxContextChars) || 6000;
  var out = [], total = 0;
  for (var i = 0; i < slices.length && out.length < maxItems; i++) {
    var text = slices[i].text.slice(0, 1200);
    if (total + text.length > maxChars) break;
    total += text.length;
    out.push({ label: slices[i].label.slice(0, 80),
               href: slices[i].href, text: text });
  }
  return out;
}

function createHybridEngine(local, data, translate, config, fetchFn) {
  var doFetch = fetchFn ||
    (typeof fetch !== "undefined" ? fetch : null);
  return {
    kind: "hybrid",
    answer: function (query, lang) {
      lang = lang === "en" ? "en" : "fa";
      if (isOffTopic(query)) return Promise.resolve(offTopicAnswer(lang, translate));
      return local.answer(query, lang).then(function (result) {
        if (result.intent !== "unknown" || !doFetch) return result;
        var context = buildContextSlices(query, data, translate, config);
        if (!context.length) return result;
        var url = String(config.proxyUrl).replace(/\/+$/, "") + "/ask";
        var controller = typeof AbortController !== "undefined"
          ? new AbortController() : null;
        var timer = controller ? setTimeout(function () {
          controller.abort();
        }, config.timeoutMs || 15000) : null;
        return doFetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: String(query).slice(0, 300),
                                 lang: lang, context: context }),
          signal: controller ? controller.signal : undefined
        }).then(function (r) {
          if (timer) clearTimeout(timer);
          if (!r.ok) throw new Error("proxy " + r.status);
          return r.json();
        }).then(function (body) {
          if (!body || typeof body.text !== "string" || !body.text.trim()) {
            return result;
          }
          var sources = (Array.isArray(body.sources) ? body.sources : [])
            .filter(function (s) {
              return s && typeof s.label === "string" &&
                /^[a-z0-9][a-z0-9-]*\.html(#[a-z0-9-]+)?$/i.test(s.href || "");
            })
            .map(function (s) { return { label: s.label, href: s.href }; });
          return { intent: "model", text: body.text.trim().slice(0, 2000),
                   sources: sources, codes: [],
                   suggestions: result.suggestions || [] };
        }).catch(function () {
          if (timer) clearTimeout(timer);
          return result; /* fail-safe: LocalEngine answer */
        });
      });
    }
  };
}

/* The engine the page uses. LocalEngine unless the config explicitly
   enables model mode with a proxy URL (see assistant-config.js). */
function createAssistantEngine(data, translate, config, fetchFn) {
  var local = createLocalEngine(data, translate);
  var cfg = config ||
    (typeof DFT_ASSISTANT_CONFIG !== "undefined" ? DFT_ASSISTANT_CONFIG : null);
  if (!cfg || cfg.enabled !== true || !cfg.proxyUrl) {
    return {
      kind: "local",
      answer: function (query, lang) {
        lang = lang === "en" ? "en" : "fa";
        if (isOffTopic(query)) {
          return Promise.resolve(offTopicAnswer(lang, translate));
        }
        return local.answer(query, lang);
      }
    };
  }
  return createHybridEngine(local, data, translate, cfg, fetchFn);
}

/* Node export for tests (tests/test_assistant.py drives this). */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    createLocalEngine: createLocalEngine,
    createAssistantEngine: createAssistantEngine,
    createHybridEngine: createHybridEngine,
    buildContextSlices: buildContextSlices,
    isOffTopic: isOffTopic,
    normalizeText: normalizeText,
    ASSISTANT_MAPS: ASSISTANT_MAPS,
    ASSISTANT_STRINGS: ASSISTANT_STRINGS
  };
}

/* ==================================================================
   Browser UI. Guarded so the engine above stays testable in Node.
   ================================================================== */

if (typeof document !== "undefined" && typeof window !== "undefined" &&
    window.DFT) {
  (function () {
    var DFT = window.DFT;
    var engine = null;
    var busy = false;

    function str(key) {
      var v = DFT.t(key);
      if (v && v !== key) return v;
      var table = ASSISTANT_STRINGS[DFT.lang] || ASSISTANT_STRINGS.fa;
      return table[key] || key;
    }

    function scrollToEnd() {
      var log = document.getElementById("chat-log");
      if (log) log.scrollTop = log.scrollHeight;
    }

    function addMessage(role, build) {
      var log = document.getElementById("chat-log");
      var row = DFT.el("div", "msg " + role);
      if (role === "bot") {
        var ava = DFT.el("span", "ava");
        ava.setAttribute("aria-hidden", "true");
        ava.appendChild(DFT.el("i", null, "D"));
        row.appendChild(ava);
      }
      var bubble = DFT.el("div", "bubble");
      if (role === "bot") {
        bubble.appendChild(DFT.el("span", "who", str("assistant.title")));
      }
      build(bubble);
      row.appendChild(bubble);
      log.appendChild(row);
      scrollToEnd();
      return row;
    }

    function addUserMessage(text) {
      addMessage("user", function (bubble) {
        bubble.appendChild(document.createTextNode(text));
      });
    }

    function addBotAnswer(result) {
      addMessage("bot", function (bubble) {
        String(result.text || "").split("\n").forEach(function (line) {
          if (line) bubble.appendChild(DFT.el("p", "bubble-line", line));
        });
        (result.codes || []).forEach(function (c) {
          var wrap = DFT.el("div", "codeans");
          var badge = DFT.el("span", "codebadge");
          badge.appendChild(document.createTextNode(c.map + " "));
          var num = DFT.el("span", "num", c.code);
          num.setAttribute("dir", "ltr");
          badge.appendChild(num);
          wrap.appendChild(badge);
          var copy = DFT.el("button", "copybtn", str("assistant.copy"));
          copy.type = "button";
          copy.addEventListener("click", function () {
            DFT.copyText(c.code, str("assistant.copied"));
          });
          wrap.appendChild(copy);
          bubble.appendChild(wrap);
        });
        if (result.sources && result.sources.length) {
          var src = DFT.el("div", "src");
          result.sources.forEach(function (s) {
            var a = DFT.el("a", null, s.label +
              (DFT.lang === "fa" ? " ←" : " →"));
            a.href = s.href;
            src.appendChild(a);
          });
          bubble.appendChild(src);
        }
      });
      renderChips(result.suggestions || []);
    }

    function renderChips(questions) {
      var box = document.getElementById("suggest");
      box.textContent = "";
      questions.forEach(function (q) {
        var chip = DFT.el("button", "suggest-chip", q);
        chip.type = "button";
        chip.addEventListener("click", function () { ask(q); });
        box.appendChild(chip);
      });
    }

    function showTyping() {
      var log = document.getElementById("chat-log");
      var row = DFT.el("div", "msg bot");
      row.id = "typing-row";
      var ava = DFT.el("span", "ava");
      ava.setAttribute("aria-hidden", "true");
      ava.appendChild(DFT.el("i", null, "D"));
      row.appendChild(ava);
      var typing = DFT.el("div", "typing");
      typing.setAttribute("role", "status");
      typing.setAttribute("aria-label", str("assistant.typing"));
      for (var i = 0; i < 3; i++) typing.appendChild(DFT.el("span"));
      row.appendChild(typing);
      log.appendChild(row);
      scrollToEnd();
    }

    function hideTyping() {
      var row = document.getElementById("typing-row");
      if (row) row.remove();
    }

    function ask(question) {
      var text = String(question || "").trim();
      if (!text || busy) return;
      busy = true;
      addUserMessage(text);
      var input = document.getElementById("chat-input");
      if (input) input.value = "";
      showTyping();
      var reduce = window.matchMedia(
        "(prefers-reduced-motion: reduce)").matches;
      var delay = reduce ? 60 : 450;
      var answerPromise = engine
        ? engine.answer(text, DFT.lang)
        : Promise.resolve({
            text: (ASSISTANT_STRINGS[DFT.lang] ||
                   ASSISTANT_STRINGS.fa)["assistant.data_missing"],
            sources: [], codes: [], suggestions: []
          });
      Promise.all([
        answerPromise,
        new Promise(function (r) { setTimeout(r, delay); })
      ]).then(function (results) {
        hideTyping();
        addBotAnswer(results[0]);
        busy = false;
        if (input) input.focus();
      }).catch(function () {
        hideTyping();
        addBotAnswer({
          text: (ASSISTANT_STRINGS[DFT.lang] ||
                 ASSISTANT_STRINGS.fa)["assistant.unknown"],
          sources: [], codes: [], suggestions: []
        });
        busy = false;
      });
    }

    function applyStaticStrings() {
      document.querySelectorAll("[data-assistant-i18n]")
        .forEach(function (node) {
          node.textContent = str(node.getAttribute("data-assistant-i18n"));
        });
      var input = document.getElementById("chat-input");
      if (input) {
        input.setAttribute("placeholder", str("assistant.placeholder"));
        input.setAttribute("aria-label", str("assistant.input_label"));
      }
      var send = document.getElementById("chat-send");
      if (send) send.setAttribute("aria-label", str("assistant.send"));
    }

    function greet() {
      var log = document.getElementById("chat-log");
      log.textContent = "";
      addMessage("bot", function (bubble) {
        bubble.appendChild(DFT.el("p", "bubble-line",
                                   str("assistant.greeting")));
      });
      renderChips([
        str("assistant.chip_all_codes"), str("assistant.chip_space_city"),
        str("assistant.chip_luna"), str("assistant.chip_boss"),
        str("assistant.chip_keycards"), str("assistant.chip_help")
      ]);
    }

    document.addEventListener("DOMContentLoaded", function () {
      var form = document.getElementById("chat-form");
      if (!form) return;
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        ask(document.getElementById("chat-input").value);
      });
      DFT.ready.then(function () {
        applyStaticStrings();
        greet();
        return Promise.all([
          DFT.fetchFeed("room-codes"),
          DFT.fetchFeed("operators"),
          DFT.fetchFeed("keycards")
        ]);
      }).then(function (feeds) {
        engine = createAssistantEngine({
          codes: feeds[0].data,
          operators: feeds[1].data,
          keycards: feeds[2].data
        }, DFT.t);
        /* Deep link: assistant.html?q=… asks that question on load. */
        var q = new URLSearchParams(window.location.search).get("q");
        if (q) ask(q.slice(0, 300));
      });
      DFT.onLanguageChange = function () {
        applyStaticStrings();
        greet();
      };
    });
  })();
}
