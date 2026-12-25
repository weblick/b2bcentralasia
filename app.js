/* b2bcentralasia — общий код сайта (этап 3: сделки, чат, отзывы, тарифы, фильтры) */
(function () {
  "use strict";

  // ---------- ЯЗЫК ----------
  var T = window.I18N;
  var LANGS = ["ru", "en", "zh"];
  function params() { return new URLSearchParams(location.search); }
  var lang = (function () {
    var p = params().get("lang"), s = null;
    try { s = localStorage.getItem("lang"); } catch (e) {}
    var l = p || s || (window.CONFIG && CONFIG.defaultLang) || "ru";
    return LANGS.indexOf(l) >= 0 ? l : "ru";
  })();
  function t(k, vars) {
    var s = (T[lang] && T[lang][k]) || T.ru[k] || k;
    if (vars) Object.keys(vars).forEach(function (v) { s = s.replace("{" + v + "}", vars[v]); });
    return s;
  }
  function tr(obj) {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    return obj[lang] || obj.ru || obj.en || Object.values(obj)[0] || "";
  }
  var LOCALE = { ru: "ru-RU", en: "en-GB", zh: "zh-CN" }[lang];
  function fmtDate(d) {
    if (!d) return "";
    try { return new Date(d).toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return d; }
  }

  // ---------- УТИЛИТЫ ----------
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(u) { u = String(u || "").trim(); return /^https?:\/\//i.test(u) ? u : ""; }
  function clean(v) { v = String(v == null ? "" : v).trim(); return v || null; }
  function msg(el, text, kind) {
    if (typeof el === "string") el = $(el);
    if (!el) return;
    el.className = "msg " + (text ? (kind || "err") : "");
    el.textContent = text || "";
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.textContent = label || t("saving"); }
    else { btn.disabled = false; if (btn.dataset.label) btn.textContent = btn.dataset.label; }
  }

  // ---------- СТРАНЫ ----------
  var COUNTRY_COLOR = { KZ: "#d6a446", KG: "#c8453a", TJ: "#e3ddcf", TM: "#7d2a35", UZ: "#4f8f5a" };
  var COUNTRY_DOT = { KZ: "#d6a446", KG: "#c8453a", TJ: "#8a8473", TM: "#7d2a35", UZ: "#4f8f5a" };
  var COUNTRY_FLAG = { KZ: "🇰🇿", KG: "🇰🇬", TJ: "🇹🇯", TM: "🇹🇲", UZ: "🇺🇿" };

  // ---------- SUPABASE: сессия и запросы ----------
  var C = window.CONFIG || {};
  var URL_ = String(C.SUPABASE_URL || "").replace(/\/+$/, ""), KEY = C.SUPABASE_KEY || "";
  var HAS_DB = !!(URL_ && KEY);
  var SKEY = "b2b_session";
  var S = (function () { try { return JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) { return null; } })();
  function saveSession(s) { S = s; try { s ? localStorage.setItem(SKEY, JSON.stringify(s)) : localStorage.removeItem(SKEY); } catch (e) {} }
  function sessionFrom(j) {
    return { at: j.access_token, rt: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, uid: j.user && j.user.id, email: j.user && j.user.email };
  }
  function authErr(j, status) {
    var e = new Error(j.error_description || j.msg || j.message || j.error || ("HTTP " + status));
    e.code = j.error_code || j.code || j.error || ""; return e;
  }
  function authCall(path, body) {
    return fetch(URL_ + "/auth/v1/" + path, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.text().then(function (x) { var j = x ? JSON.parse(x) : {}; if (!r.ok) throw authErr(j, r.status); return j; }); });
  }
  var refreshing = null;
  function token() {
    if (!S) return Promise.resolve(null);
    if (S.exp - Date.now() > 60000) return Promise.resolve(S.at);
    if (!refreshing) {
      refreshing = authCall("token?grant_type=refresh_token", { refresh_token: S.rt })
        .then(function (j) { saveSession(sessionFrom(j)); refreshing = null; return S.at; })
        .catch(function (e) { refreshing = null; saveSession(null); throw new Error("SESSION_EXPIRED"); });
    }
    return refreshing;
  }
  function api(path, opt) {
    opt = opt || {};
    return token().then(function (tk) {
      var h = { apikey: KEY, Accept: "application/json" };
      if (tk) h.Authorization = "Bearer " + tk;
      if (opt.body) h["Content-Type"] = "application/json";
      if (opt.prefer) h.Prefer = opt.prefer;
      return fetch(URL_ + "/rest/v1/" + path, { method: opt.method || "GET", headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined });
    }).then(function (r) {
      return r.text().then(function (x) {
        var j = null; try { j = x ? JSON.parse(x) : null; } catch (e) {}
        if (!r.ok) { var e = new Error((j && (j.message || j.msg)) || ("HTTP " + r.status)); e.code = j && j.code; throw e; }
        return j;
      });
    });
  }
  function upload(file, prefix) {
    if (file.size > 3 * 1024 * 1024) return Promise.reject(new Error("FILE_TOO_BIG"));
    var ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    var path = "u/" + S.uid + "/" + prefix + "-" + Date.now() + "." + ext;
    return token().then(function (tk) {
      return fetch(URL_ + "/storage/v1/object/logos/" + path, { method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + tk, "Content-Type": file.type || "image/jpeg", "x-upsert": "true" }, body: file });
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (x) { throw new Error(x); });
      return URL_ + "/storage/v1/object/public/logos/" + path;
    });
  }
  function errText(e) {
    var m = (e && e.message) || String(e), c = (e && e.code) || "";
    if (/SESSION_EXPIRED|JWT expired|invalid JWT/i.test(m)) return t("e_session");
    if (/FILE_TOO_BIG/.test(m)) return t("e_file");
    if (/SUPPLIER_NOT_APPROVED/.test(m)) return t("rq_need_approve");
    if (/RFQ_CLOSED/.test(m)) return t("rq_closed_note");
    if (/OWN_RFQ/.test(m)) return t("rq_own");
    if (/rfq_responses_rfq_id_supplier_id_key/.test(m)) return t("rq_r_done");
    if (/DEAL_EXISTS/.test(m)) return t("dl_e_exists");
    if (/SUPPLIER_GONE/.test(m)) return t("dl_e_gone");
    if (/BAD_STEP|NOT_ALLOWED/.test(m)) return t("dl_e_step");
    if (/TOO_MANY_MESSAGES/.test(m)) return t("dl_e_many");
    if (/tariff_one_new/.test(m)) return t("tf_wait");
    if (/invalid_credentials|Invalid login/i.test(m + c)) return t("e_login");
    if (/user_already_exists|already registered/i.test(m + c)) return t("e_exists");
    if (/email_not_confirmed|Email not confirmed/i.test(m + c)) return t("e_email_conf");
    if (/weak_password|at least 6/i.test(m + c)) return t("e_pass");
    if (/rate_limit|too many|429/i.test(m + c)) return t("e_rate");
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return t("e_net");
    return t("e_generic") + m;
  }
  function signOut() {
    var tk = S && S.at;
    saveSession(null);
    if (tk) fetch(URL_ + "/auth/v1/logout", { method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + tk } }).catch(function () {});
  }
  var profileP = null;
  function myProfile() {
    if (!S) return Promise.resolve(null);
    if (!profileP) profileP = api("profiles?id=eq." + S.uid + "&select=*").then(function (r) { return r && r[0] || null; });
    return profileP;
  }

  // ---------- ТЕСТОВЫЕ ДАННЫЕ (если база не подключена) ----------
  var DEMO = {
    countries: [
      { code: "KZ", name: { ru: "Казахстан", en: "Kazakhstan", zh: "哈萨克斯坦" }, sort: 1 },
      { code: "KG", name: { ru: "Кыргызстан", en: "Kyrgyzstan", zh: "吉尔吉斯斯坦" }, sort: 2 },
      { code: "TJ", name: { ru: "Таджикистан", en: "Tajikistan", zh: "塔吉克斯坦" }, sort: 3 },
      { code: "TM", name: { ru: "Туркменистан", en: "Turkmenistan", zh: "土库曼斯坦" }, sort: 4 },
      { code: "UZ", name: { ru: "Узбекистан", en: "Uzbekistan", zh: "乌兹别克斯坦" }, sort: 5 }
    ],
    categories: [
      { id: 1, slug: "construction", icon: "🧱", name: { ru: "Строительные материалы", en: "Construction materials", zh: "建筑材料" } },
      { id: 2, slug: "food", icon: "🍞", name: { ru: "Продукты питания", en: "Food products", zh: "食品" } },
      { id: 3, slug: "textile", icon: "🧵", name: { ru: "Текстиль и одежда", en: "Textiles & apparel", zh: "纺织品和服装" } }
    ],
    suppliers: [], products: []
  };

  // ---------- ПУБЛИЧНЫЕ ДАННЫЕ ----------
  var SUP_FIELDS = "id,slug,name,country_code,city,category_id,description,logo_url,phone,email,telegram,whatsapp,instagram,website,is_verified,is_test";
  var SUP_NEW = ",premium_until,rating,reviews_count,deals_count,created_at";
  var settingsP = null;
  function siteSettings() {
    if (!settingsP) settingsP = !HAS_DB ? Promise.resolve({}) : api("site_settings?select=key,value").then(function (r) { var o = {}; r.forEach(function (x) { o[x.key] = x.value; }); return o; }).catch(function () { return {}; });
    return settingsP;
  }
  function isPrem(s) { return !!(s && s.premium_until && new Date(s.premium_until) > new Date()); }
  // порядок «рекомендуемые»: Premium → проверенные → рейтинг → название
  function byRank(a, b) {
    return (isPrem(b) - isPrem(a)) || (!!b.is_verified - !!a.is_verified) || ((+b.rating || 0) - (+a.rating || 0)) || String(a.name).localeCompare(String(b.name));
  }
  function starsHtml(s) {
    if (!s.reviews_count) return "";
    return '<span class="rate" title="' + esc(t("rv_title")) + '">★ ' + Number(s.rating).toFixed(1) + ' <small>(' + s.reviews_count + ')</small></span>';
  }
  function premHtml(s) { return isPrem(s) ? '<span class="prem">★ Premium</span>' : ""; }
  function starRow(n) { return '<span class="stars">' + "★★★★★".slice(0, n) + '<i>' + "★★★★★".slice(n) + '</i></span>'; }

  var cache = null;
  function loadAll() {
    if (cache) return cache;
    if (!HAS_DB) { cache = Promise.resolve(DEMO); return cache; }
    cache = Promise.all([
      api("countries?select=code,name,sort&order=sort"),
      api("categories?select=id,slug,name,icon,sort&order=sort"),
      api("suppliers?select=" + SUP_FIELDS + SUP_NEW + "&status=eq.approved&order=is_verified.desc,name&limit=2000")
        .catch(function (e) { if (!/premium_until|rating|created_at|42703/.test(e.message + e.code)) throw e; return api("suppliers?select=" + SUP_FIELDS + "&status=eq.approved&order=is_verified.desc,name&limit=2000"); }),
      api("products?select=supplier_id,name,hs_code&is_active=eq.true&limit=10000").catch(function () { return []; })
    ]).then(function (r) { return { countries: r[0], categories: r[1], suppliers: r[2].sort(byRank), products: r[3] }; })
      .catch(function (e) {
        console.error("Supabase error:", e);
        if (/SESSION_EXPIRED/.test(e.message)) { cache = null; return loadAll(); }
        HAS_DB = false; return DEMO;
      });
    return cache;
  }
  function maps(d) {
    var c = {}, k = {};
    d.countries.forEach(function (x) { c[x.code] = x; });
    d.categories.forEach(function (x) { k[x.id] = x; });
    return { c: c, k: k };
  }
  function countryOptions(d, sel, withEmpty) {
    return (withEmpty ? '<option value="">' + esc(withEmpty) + '</option>' : "") + d.countries.map(function (c) {
      return '<option value="' + c.code + '"' + (c.code === sel ? " selected" : "") + '>' + (COUNTRY_FLAG[c.code] || "") + " " + esc(tr(c.name)) + '</option>';
    }).join("");
  }
  function catOptions(d, sel, emptyLabel) {
    return '<option value="">' + esc(emptyLabel) + '</option>' + d.categories.map(function (k) {
      return '<option value="' + k.id + '"' + (String(k.id) === String(sel) ? " selected" : "") + '>' + esc(k.icon || "") + " " + esc(tr(k.name)) + '</option>';
    }).join("");
  }

  // ---------- ШАПКА И ПОДВАЛ ----------
  var LOGO_SVG = '<svg viewBox="0 0 100 100" aria-hidden="true"><g stroke="#cfd5de" stroke-width="7"><path d="M50 52V20M50 52L80.4 42.1M50 52L68.8 77.9M50 52L31.2 77.9M50 52L19.6 42.1"/></g><circle cx="50" cy="52" r="17.5" fill="#005add"/><circle cx="50" cy="18" r="13.2" fill="#fdbf01"/><circle cx="82.3" cy="41.5" r="13.2" fill="#fd8002"/><circle cx="70" cy="79.5" r="12.3" fill="#fff" stroke="#8f9bb0" stroke-width="2.4"/><circle cx="30" cy="79.5" r="13.2" fill="#95012e"/><circle cx="17.7" cy="41.5" r="13.2" fill="#1daa50"/></svg>';
  var LOGO_TXT = '<span>b2bcentralasia</span>';

  // флаги рисуем сами: на Windows эмодзи-флаги не показываются
  function star(x, y, q) { return '<circle cx="' + x + '" cy="' + y + '" r="' + q + '" fill="#fff"/>'; }
  var FLAG_ART = {
    KZ: '<path fill="#00afca" d="M0 0h30v20H0z"/><path fill="#fec50c" d="M2 1.5h1.6v17H2z"/><circle cx="16" cy="8.4" r="3.9" fill="#fec50c"/><path d="M8.6 10.6c2.6 4.6 12.2 4.6 14.8 0-1.6 5-4.6 6.2-7.4 7-2.8-.8-5.8-2-7.4-7z" fill="#fec50c"/>',
    KG: '<path fill="#e8112d" d="M0 0h30v20H0z"/><circle cx="15" cy="10" r="6" fill="none" stroke="#ffef00" stroke-width="2" stroke-dasharray="1.2 .7"/><circle cx="15" cy="10" r="4" fill="#ffef00"/><path d="M11.8 8.6q3.2 2 6.4 0M11.8 11.4q3.2-2 6.4 0" stroke="#e8112d" stroke-width=".7" fill="none"/>',
    TJ: '<path fill="#fff" d="M0 0h30v20H0z"/><path fill="#c00" d="M0 0h30v5.7H0z"/><path fill="#060" d="M0 14.3h30V20H0z"/><path d="M12.4 12.2l-.8-2.9 1.9 1.2L15 8.4l1.500 2.100 1.900-1.200-.8 2.900z" fill="#f8c300"/>',
    TM: '<path fill="#00843d" d="M0 0h30v20H0z"/><path fill="#c8102e" d="M4 0h5v20H4z"/><path d="M6.500 1.500l1.500 2-1.500 2-1.500-2zM6.500 8l1.500 2-1.500 2-1.500-2zM6.500 14.500l1.500 2-1.500 2-1.500-2z" fill="#fff"/><path d="M19 2.500a4 4 0 1 0 0 7.400 4.300 4.300 0 0 1 0-7.400z" fill="#fff"/>' + star(20.5, 4, .6) + star(22.5, 3.4, .6) + star(21, 6.2, .6) + star(23.2, 5.6, .6) + star(22, 8, .6),
    UZ: '<path fill="#fff" d="M0 0h30v20H0z"/><path fill="#0099b5" d="M0 0h30v6.400H0z"/><path fill="#1eb53a" d="M0 13.600h30V20H0z"/><path fill="#ce1126" d="M0 6.400h30v.6H0zM0 13h30v.6H0z"/><path d="M6 1.100a2.200 2.200 0 1 0 0 4.200 2.500 2.500 0 0 1 0-4.200z" fill="#fff"/>' + star(8, 4.8, .45) + star(10, 4.8, .45) + star(12, 4.8, .45) + star(14, 4.8, .45) + star(10, 3.2, .45) + star(12, 3.2, .45) + star(14, 3.2, .45) + star(12, 1.600, .45) + star(14, 1.600, .45)
  };
  function flag(c) { return FLAG_ART[c] ? '<svg class="fl" viewBox="0 0 30 20" aria-hidden="true">' + FLAG_ART[c] + '</svg>' : ""; }

  // линейные иконки
  var ICONS = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 9.500V21h5v-6h4v6h5V9.500"/>', grid: '<rect x="3" y="3" width="7" height="7" rx="1.500"/><rect x="14" y="3" width="7" height="7" rx="1.500"/><rect x="3" y="14" width="7" height="7" rx="1.500"/><rect x="14" y="14" width="7" height="7" rx="1.500"/>',
    doc: '<rect x="4" y="3" width="16" height="18" rx="2.500"/><path d="M8 8h8M8 12h5"/>', layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12l9 5 9-5M3 16l9 5 9-5"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.500-6.500 8-6.500s8 2.500 8 6.500"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M16.500 16.500L21 21"/>', plus: '<path d="M12 5v14M5 12h14"/>', arrow: '<path d="M4 12h16M14 6l6 6-6 6"/>', truck: '<path d="M2 6h12v11H2zM14 10h4.500L22 13.500V17h-8z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
    building: '<path d="M4 21V8h5v13M9 21V3h7v18M16 21v-11h4v11M2 21h20"/><path d="M12 7h1M12 11h1M12 15h1"/>', box: '<path d="M12 2.500l9 4.800v9.400l-9 4.800-9-4.800V7.300z"/><path d="M3 7.300l9 4.900 9-4.900M12 12.200v9.300"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.500"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 2.500V7M16 2.500V7"/>', check: '<path d="M4 12.500l5 5L20 6.500"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
    shield: '<path d="M12 3l8 3v6c0 4.500-3.500 7.500-8 9-4.500-1.500-8-4.500-8-9V6z"/><path d="M8.500 12l2.500 2.500 4.500-5"/>', bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', chart: '<path d="M4 20v-6h4v6zM10 20V9h4v11zM16 20V4h4v16z"/>', filter: '<path d="M3 7h10M19 7h2M3 17h2M11 17h10"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',
    gem: '<path d="M6 4h12l4 5.500L12 21 2 9.500z"/><path d="M2 9.500h20M9 9.500L12 21l3-11.500M9 9.500L12 4l3 5.500"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500v.1"/>',
    construction: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12l9 5 9-5M3 16l9 5 9-5"/>', furniture: '<path d="M7 11V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6M5 11h14v5H5zM7 16v5M17 16v5"/>', metals: '<path d="M12 2.500l8.500 4.800v9.400L12 21.500l-8.500-4.800V7.300z"/><circle cx="12" cy="12" r="3.500"/>',
    machinery: '<circle cx="12" cy="12" r="3.200"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100"/><circle cx="12" cy="12" r="6.500"/>', food: '<path d="M4 11a8 5.500 0 0 1 16 0v9H4zM9 11v4M15 11v4"/>', textile: '<path d="M8 3L2 7l2.500 4L7 9.500V21h10V9.500l2.500 1.500L22 7l-6-4c-1 2.500-7 2.500-8 0z"/>',
    agriculture: '<path d="M12 21V9M12 13c-5 0-7-3-7-7 5 0 7 3 7 7zM12 16c4.500 0 7-2.500 7-6.500-4.500 0-7 2.500-7 6.500z"/>', packaging: '<path d="M12 2.500l9 4.800v9.400l-9 4.800-9-4.800V7.300z"/><path d="M3 7.300l9 4.900 9-4.900M12 12.200v9.300M7.500 4.900l9 4.900"/>', chemicals: '<path d="M9 3h6M10 3v6L4 19a1.500 1.500 0 0 0 1.300 2h13.400a1.500 1.500 0 0 0 1.300-2L14 9V3M7 15h10"/>', logistics: '<path d="M2 6h12v11H2zM14 10h4.500L22 13.500V17h-8z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>'
  };
  function ico(n) { return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[n] || ICONS.box) + '</svg>'; }
  function drawIcons(root) { $$("[data-ico]", root).forEach(function (e) { e.innerHTML = ico(e.dataset.ico); }); }

  var NAV = [["catalog", "catalog.html", "nav_catalog"], ["requests", "requests.html", "nav_requests"], ["tariffs", "tariffs.html", "nav_tariffs"], ["about", "index.html#about", "nav_about"]];
  var NAV_MORE = [["faq", "faq.html", "faq_title"], ["tenders", "soon.html?p=tenders", "nav_tenders", 1], ["plans", "soon.html?p=plans", "nav_plans", 1], ["prices", "soon.html?p=prices", "nav_prices", 1]];
  function navLink(n, on, cls) { return '<a href="' + n[1] + '" class="' + (on ? "on " : "") + (cls || "") + '">' + t(n[2]) + (n[3] ? ' <small class="soon">' + t("soon_tag") + '</small>' : "") + '</a>'; }

  function renderChrome(page) {
    var head = $("#site-header");
    if (head) {
      var authHtml = S
        ? '<a class="h-login" href="#" data-logout>' + t("logout") + '</a><a class="h-reg" href="cabinet.html">' + t("cabinet") + '</a>'
        : '<a class="h-login" href="login.html">' + t("login") + '</a><a class="h-reg" href="login.html?mode=register">' + t("register") + '</a>';
      var soonP = params().get("p");
      head.innerHTML =
        '<div class="wrap head-row">' +
          '<a class="logo" href="index.html">' + LOGO_SVG + LOGO_TXT + '</a>' +
          '<nav class="nav" id="nav">' +
            NAV.concat(NAV_MORE).map(function (n) { return navLink(n, page === n[0] || (page === "soon" && soonP === n[0]), NAV.indexOf(n) < 0 ? "more" : ""); }).join("") +
            '<div class="m-auth">' + authHtml + '</div>' +
          '</nav>' +
          '<div class="head-right">' +
            '<div class="langs"><select aria-label="Language">' + LANGS.map(function (l) { return '<option value="' + l + '"' + (l === lang ? " selected" : "") + '>' + (l === "zh" ? "中文" : l.toUpperCase()) + '</option>'; }).join("") + '</select>' +
            '</div>' + authHtml +
            '<button class="burger" id="burger" aria-label="Menu"><i></i><i></i><i></i></button>' +
          '</div>' +
        '</div>';
      $(".langs select", head).onchange = function () {
        try { localStorage.setItem("lang", this.value); } catch (e) {}
        var p = params(); p.delete("lang");
        var qs = p.toString(); location.href = location.pathname + (qs ? "?" + qs : "") + location.hash;
        if (location.hash) location.reload();
      };
      $$("[data-logout]", head).forEach(function (a) { a.onclick = function (e) { e.preventDefault(); signOut(); location.href = "index.html"; }; });
      $("#burger").onclick = function () { document.body.classList.toggle("menu-open"); };
      $("#nav").onclick = function (e) { if (e.target.tagName === "A") document.body.classList.remove("menu-open"); };
    }
    var foot = $("#site-footer");
    if (foot) {
      foot.innerHTML =
        '<div class="wrap"><div class="foot-row"><a class="logo" href="index.html">' + LOGO_SVG + LOGO_TXT + '</a>' +
          '<div class="foot-links">' + NAV.map(function (n) { return navLink(n); }).join("") + navLink(["", "faq.html", "faq_title"]) + '</div><div class="foot-cont" id="foot-cont"></div></div>' +
          '<div class="foot-row low"><p>© ' + new Date().getFullYear() + ' b2bcentralasia. ' + t("footer_rights") + '</p><div class="foot-links">' + NAV_MORE.slice(1).map(function (n) { return navLink(n); }).join("") + '</div></div></div>';
      if (!$(".tabbar")) {
        var tb = document.createElement("nav"); tb.className = "tabbar";
        tb.innerHTML = [["home", "index.html", "tb_home", "home"], ["catalog", "catalog.html", "nav_catalog", "grid"], ["requests", "requests.html", "nav_requests", "doc"], ["tariffs", "tariffs.html", "nav_tariffs", "layers"], ["cabinet", S ? "cabinet.html" : "login.html", "cabinet", "user"]].map(function (x) {
          var on = page === x[0] || (x[0] === "cabinet" && page === "login") || (x[0] === "catalog" && page === "supplier");
          return '<a href="' + x[1] + '"' + (on ? ' class="on"' : "") + '>' + ico(x[3]) + '<span>' + t(x[2]) + '</span></a>';
        }).join("");
        document.body.appendChild(tb);
      }
      siteSettings().then(function (o) {
        var h = contactLinks(o); if (!h) return;
        $("#foot-cont").innerHTML = h;
      });
    }
    document.documentElement.lang = lang === "zh" ? "zh-CN" : lang;
    applyT(document); drawIcons(document);
  }
  function applyT(root) {
    $$("[data-t]", root).forEach(function (el) { el.innerHTML = t(el.dataset.t); });
    $$("[data-tph]", root).forEach(function (el) { el.placeholder = t(el.dataset.tph); });
  }
  function contactLinks(o) {
    var tg = String(o.contact_telegram || "").trim().replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, ""), em = String(o.contact_email || "").trim(), ph = String(o.contact_phone || "").trim();
    return (ph ? '<a href="tel:+' + ph.replace(/\D/g, "") + '">📞 ' + esc(ph) + '</a>' : "") + (em ? '<a href="mailto:' + esc(em) + '">✉️ ' + esc(em) + '</a>' : "") + (tg ? '<a target="_blank" rel="noopener" href="https://t.me/' + encodeURIComponent(tg) + '">✈️ @' + esc(tg) + '</a>' : "");
  }
  function demoNotice() {
    if (HAS_DB) return;
    var n = document.createElement("div");
    n.className = "demo-note"; n.textContent = t("demo");
    var h = $("#site-header"); h.parentNode.insertBefore(n, h.nextSibling);
  }

  // ---------- КАРТОЧКИ ----------
  function initials(name) {
    return String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase();
  }
  function logoHtml(s, big) {
    var u = safeUrl(s.logo_url), cls = big ? "s-logo big" : "s-logo";
    if (u) return '<div class="' + cls + '"><img src="' + esc(u) + '" alt="" loading="lazy"></div>';
    return '<div class="' + cls + '">' + esc(initials(s.name)) + '</div>';
  }
  function card(s, m, extra) {
    var cat = m.k[s.category_id], ctry = m.c[s.country_code];
    return '<a class="s-card' + (isPrem(s) ? " is-prem" : "") + '" href="supplier.html?s=' + encodeURIComponent(s.slug) + '" style="--c:' + (COUNTRY_DOT[s.country_code] || "#d6a446") + '">' +
      '<div class="s-top">' + logoHtml(s) +
        '<div class="s-meta"><h3>' + esc(s.name) + '</h3>' +
        '<div class="s-loc">' + flag(s.country_code) + ' ' + esc(ctry ? tr(ctry.name) : s.country_code) + (s.city ? " · " + esc(s.city) : "") + '</div></div>' +
      '</div>' +
      (extra ? '<div class="p-meta">' + extra + '</div>' : "") +
      '<p class="s-desc">' + esc(tr(s.description)) + '</p>' +
      '<div class="s-foot">' +
        (cat ? '<span class="chip">' + esc(cat.icon || "") + ' ' + esc(tr(cat.name)) + '</span>' : "") +
        premHtml(s) + (s.is_verified ? '<span class="ver">✓ ' + t("verified") + '</span>' : "") + starsHtml(s) +
        (s.is_test ? '<span class="test">' + t("test_tag") + '</span>' : "") +
      '</div></a>';
  }
  function statusBadge(st) { return '<span class="badge-st ' + esc(st) + '">' + t("st_" + st) + '</span>'; }
  function dealBadge(st) { return '<span class="badge-st d-' + esc(st) + '">' + t("ds_" + st) + '</span>'; }
  function fmtTime(d) { try { return new Date(d).toLocaleString(LOCALE, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); } catch (e) { return d || ""; } }
  function rfqCard(r, m) {
    var cat = m && m.k[r.category_id], ctry = m && m.c[r.country_code];
    return '<a class="rfq" href="requests.html?id=' + r.id + '">' +
      '<div><h3>' + esc(r.title) + ' ' + (r.status !== "open" ? statusBadge(r.status) : "") + '</h3></div>' +
      '<div class="r-side"><b>' + (r.responses_count || 0) + '</b>' + t("rq_resp_n") + '</div>' +
      (r.description ? '<p class="r-desc">' + esc(r.description) + '</p>' : "") +
      '<div class="r-meta">' +
        (r.quantity ? '<span>' + t("rq_qty") + ': <b>' + esc(r.quantity) + '</b></span>' : "") +
        (r.budget ? '<span>' + t("rq_budget") + ': <b>' + esc(r.budget) + '</b></span>' : "") +
        (ctry ? '<span>' + flag(r.country_code) + ' ' + esc(tr(ctry.name)) + '</span>' : "") +
        (cat ? '<span>' + esc(cat.icon || "") + ' ' + esc(tr(cat.name)) + '</span>' : "") +
        (r.deadline ? '<span>' + t("rq_until") + ': <b>' + fmtDate(r.deadline) + '</b></span>' : "") +
        '<span>' + fmtDate(r.created_at) + '</span>' +
      '</div></a>';
  }
  var RFQ_FIELDS = "id,title,description,category_id,country_code,quantity,budget,deadline,status,responses_count,buyer_company,created_at";

  // ========== ГЛАВНАЯ ==========
  function pageHome() {
    $("#hero-search").onsubmit = function (e) {
      e.preventDefault();
      var q = $("#hero-q").value.trim();
      location.href = "catalog.html" + (q ? "?" + ($("#hero-mode").value === "hs" ? "hs=" : "q=") + encodeURIComponent(q) : "");
    };
    $("#hero-mode").onchange = function () { var hs = this.value === "hs"; $("#hero-q").placeholder = t(hs ? "f_hs_ph" : "search_ph"); $("#hero-q").inputMode = hs ? "numeric" : "search"; };
    loadAll().then(function (d) {
      var m = maps(d), PH = ["construction", "furniture", "metals", "machinery"], n = {}, catOf = {};
      d.suppliers.forEach(function (s) { catOf[s.id] = s.category_id; });
      (d.products || []).forEach(function (x) { var c = catOf[x.supplier_id]; if (c) n[c] = (n[c] || 0) + 1; });
      var co = {}; d.suppliers.forEach(function (s) { if (s.category_id) co[s.category_id] = (co[s.category_id] || 0) + 1; });
      $("#st-s").textContent = d.suppliers.length;
      $("#st-p").textContent = (d.products || []).length;
      $("#hx-flags").innerHTML = d.countries.slice().sort(function (a, b) { return tr(a.name).localeCompare(tr(b.name), LOCALE); }).map(function (c) {
        return '<a href="catalog.html?country=' + c.code + '">' + flag(c.code) + '<span>' + esc(tr(c.name)) + '</span></a>';
      }).join("");
      var ph = PH.map(function (g) { return d.categories.filter(function (k) { return k.slug === g; })[0]; }).filter(Boolean);
      $("#cats-photo").innerHTML = ph.map(function (k) {
        return '<a class="pc" href="catalog.html?cat=' + encodeURIComponent(k.slug) + '"><div class="pc-i"><img src="cat-' + k.slug + '.webp" alt="" loading="lazy" decoding="async"></div><div class="pc-b">' + ico(k.slug) + '<b>' + esc(tr(k.name)) + '</b>' +
          '<small>' + (co[k.id] ? t("st_sup2") + ": " + co[k.id] + (n[k.id] ? " · " + t("st_prod2") + ": " + n[k.id] : "") : "") + '</small><i>' + ico("arrow") + '</i></div></a>';
      }).join("");
      $("#cats-grid").innerHTML = d.categories.filter(function (k) { return ph.indexOf(k) < 0; }).map(function (k) {
        return '<a class="k-card" href="catalog.html?cat=' + encodeURIComponent(k.slug) + '"><span>' + ico(k.slug) + '</span>' + esc(tr(k.name)) + '</a>';
      }).join("");
      var feat = d.suppliers.filter(function (s) { return s.is_verified || isPrem(s); }).slice(0, 6);
      $("#feat-sec").hidden = !feat.length;
      $("#feat-grid").innerHTML = feat.map(function (s) { return card(s, m); }).join("");
      demoNotice();
      if (!HAS_DB) return;
      api("rfqs?select=" + RFQ_FIELDS + "&status=eq.open&order=created_at.desc&limit=4").then(function (rows) {
        if (!rows.length) return;
        $("#rfq-sec").hidden = false;
        $("#rfq-home").innerHTML = rows.map(function (r) { return rfqCard(r, m); }).join("");
      }).catch(function () {});
    });
  }

  // ========== КАТАЛОГ ==========
  function pageCatalog() {
    var p = params();
    var q = $("#f-q"), fc = $("#f-country"), fk = $("#f-cat"), fv = $("#f-ver"), fh = $("#f-hs"), fr = $("#f-rate"), fs = $("#f-sort");
    fh.value = p.get("hs") || "";
    q.value = p.get("q") || "";
    fv.checked = p.get("verified") === "1";
    loadAll().then(function (d) {
      var m = maps(d);
      fc.innerHTML = countryOptions(d, "", t("f_all_c"));
      fk.innerHTML = '<option value="">' + t("f_all_cat") + '</option>' + d.categories.map(function (k) {
        return '<option value="' + esc(k.slug) + '">' + esc(k.icon || "") + ' ' + esc(tr(k.name)) + '</option>';
      }).join("");
      fc.value = p.get("country") || "";
      fk.value = p.get("cat") || "";
      fr.innerHTML = '<option value="">' + t("f_rate_any") + '</option><option value="4">★ 4+</option><option value="3">★ 3+</option>';
      fs.innerHTML = ["rec", "rate", "new", "name"].map(function (k) { return '<option value="' + k + '">' + t("sort_" + k) + '</option>'; }).join("");
      fr.value = p.get("rate") || ""; if (!fr.value) fr.value = "";
      fs.value = p.get("sort") || "rec"; if (!fs.value) fs.value = "rec";
      var slugToId = {};
      d.categories.forEach(function (k) { slugToId[k.slug] = k.id; });
      var prodBy = {};
      (d.products || []).forEach(function (x) { (prodBy[x.supplier_id] = prodBy[x.supplier_id] || []).push(x); });

      function norm(s) { return String(s || "").toLowerCase().replace(/ё/g, "е"); }
      d.suppliers.forEach(function (s) {
        var cat = m.k[s.category_id], ctry = m.c[s.country_code];
        var desc = s.description && typeof s.description === "object" ? Object.values(s.description).join(" ") : s.description;
        s._prods = prodBy[s.id] || [];
        s._h = norm([s.name, s.city, desc, cat && Object.values(cat.name || {}).join(" "), ctry && Object.values(ctry.name || {}).join(" ")].join(" "));
        s._ph = norm(s._prods.map(function (x) { return x.name + " " + (x.hs_code || ""); }).join(" | "));
      });
      function hit(h, w) { return h.indexOf(w) >= 0 || (w.length > 4 && h.indexOf(w.slice(0, w.length - 2)) >= 0); }

      function apply() {
        var words = norm(q.value).split(/\s+/).filter(Boolean);
        var cc = fc.value, kid = fk.value ? slugToId[fk.value] : null, ver = fv.checked, hs = fh.value.replace(/\D/g, ""), rate = Number(fr.value) || 0;
        var list = [], src = d.suppliers.slice();
        if (fs.value === "rate") src.sort(function (a, b) { return ((+b.rating || 0) - (+a.rating || 0)) || (b.reviews_count || 0) - (a.reviews_count || 0) || byRank(a, b); });
        if (fs.value === "new") src.sort(function (a, b) { return String(b.created_at || "").localeCompare(String(a.created_at || "")); });
        if (fs.value === "name") src.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), LOCALE); });
        src.forEach(function (s) {
          if (cc && s.country_code !== cc) return;
          if (kid && s.category_id !== kid) return;
          if (ver && !s.is_verified) return;
          if (rate && !(+s.rating >= rate)) return;
          var hp = hs ? s._prods.filter(function (x) { return String(x.hs_code || "").replace(/\D/g, "").indexOf(hs) === 0; })[0] : null;
          if (hs && !hp) return;
          var all = s._h + " " + s._ph;
          if (!words.every(function (w) { return hit(all, w); })) return;
          var extra = "";
          if (words.length && !words.every(function (w) { return hit(s._h, w); })) {
            var pm = s._prods.filter(function (x) { var h = norm(x.name + " " + (x.hs_code || "")); return words.some(function (w) { return hit(h, w); }); })[0];
            if (pm) extra = t("match_product") + ': <b>' + esc(pm.name) + '</b>' + (pm.hs_code ? ' <span class="hs">' + esc(pm.hs_code) + '</span>' : "");
          }
          if (hp) extra = t("match_product") + ': <b>' + esc(hp.name) + '</b> <span class="hs">' + esc(hp.hs_code) + '</span>';
          list.push(card(s, m, extra));
        });
        $("#count").textContent = t("found") + ": " + list.length;
        $("#results").innerHTML = list.length ? list.join("") : '<div class="empty">' + t("nothing") + '</div>';
        var np = new URLSearchParams();
        if (q.value.trim()) np.set("q", q.value.trim());
        if (cc) np.set("country", cc);
        if (fk.value) np.set("cat", fk.value);
        if (ver) np.set("verified", "1");
        if (hs) np.set("hs", hs);
        if (rate) np.set("rate", rate);
        if (fs.value !== "rec") np.set("sort", fs.value);
        var qs = np.toString();
        history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
      }
      var timer;
      q.oninput = fh.oninput = function () { clearTimeout(timer); timer = setTimeout(apply, 200); };
      fc.onchange = fk.onchange = fv.onchange = fr.onchange = fs.onchange = apply;
      $("#f-form").onsubmit = function (e) { e.preventDefault(); q.blur(); apply(); };
      $("#f-reset").onclick = function () { q.value = ""; fc.value = ""; fk.value = ""; fh.value = ""; fr.value = ""; fs.value = "rec"; fv.checked = false; apply(); };
      $("#f-more").onclick = function () { $("#f-form").classList.toggle("open"); };
      if (fc.value || fk.value || fh.value || fr.value || fv.checked) $("#f-form").classList.add("open");
      apply();
      demoNotice();
    });
  }

  // ========== СТРАНИЦА ПОСТАВЩИКА ==========
  function productCard(x) {
    var img = safeUrl(x.image_url);
    return '<div class="p-card"><div class="p-img">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : "📦") + '</div>' +
      '<div class="p-body"><h3>' + esc(x.name) + '</h3>' +
      '<div class="p-price">' + (x.price ? esc(x.price) + (x.unit ? " / " + esc(x.unit) : "") : '<span class="muted" style="font-weight:500;font-size:13px">' + t("p_price_req") + '</span>') + '</div>' +
      (x.description ? '<p>' + esc(x.description) + '</p>' : "") +
      '<div class="p-meta">' + (x.hs_code ? '<span>' + t("p_hs") + ' <span class="hs">' + esc(x.hs_code) + '</span></span>' : "") +
        (x.min_order ? '<span>' + t("p_min") + ': ' + esc(x.min_order) + '</span>' : "") + '</div>' +
      '</div></div>';
  }
  function contactBtns(s) {
    var digits = function (v) { return String(v || "").replace(/[^\d]/g, ""); };
    var tg = String(s.telegram || "").trim().replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, "");
    var ig = String(s.instagram || "").trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/$/, "");
    var b = [];
    if (s.phone) b.push('<a class="cbtn gold" href="tel:+' + digits(s.phone) + '">📞 ' + t("sp_call") + '<small>' + esc(s.phone) + '</small></a>');
    if (tg) b.push('<a class="cbtn" target="_blank" rel="noopener" href="https://t.me/' + encodeURIComponent(tg) + '">✈️ ' + t("sp_tg") + '<small>@' + esc(tg) + '</small></a>');
    if (s.whatsapp) b.push('<a class="cbtn" target="_blank" rel="noopener" href="https://wa.me/' + digits(s.whatsapp) + '">💬 ' + t("sp_wa") + '<small>' + esc(s.whatsapp) + '</small></a>');
    if (s.email) b.push('<a class="cbtn" href="mailto:' + esc(s.email) + '">✉️ ' + t("sp_mail") + '<small>' + esc(s.email) + '</small></a>');
    if (ig) b.push('<a class="cbtn" target="_blank" rel="noopener" href="https://instagram.com/' + encodeURIComponent(ig) + '">📷 ' + t("sp_ig") + '<small>@' + esc(ig) + '</small></a>');
    var web = safeUrl(s.website);
    if (web) b.push('<a class="cbtn" target="_blank" rel="noopener" href="' + esc(web) + '">🌐 ' + t("sp_web") + '<small>' + esc(web.replace(/^https?:\/\//, "")) + '</small></a>');
    return b.join("");
  }
  function reviewHtml(x) {
    return '<div class="resp"><div class="resp-head"><b>' + esc(x.author_company || t("role_buy")) + '</b>' + starRow(x.stars) + '</div>' + (x.body ? '<p>' + esc(x.body) + '</p>' : "") + '<div class="r-meta"><span>' + fmtDate(x.created_at) + '</span></div></div>';
  }
  function setDesc(v) { var e = $('meta[name="description"]'); if (e) e.content = String(v).replace(/\s+/g, " ").trim().slice(0, 160); }
  function pageSupplier() {
    var slug = params().get("s");
    loadAll().then(function (d) {
      var m = maps(d);
      var s = d.suppliers.filter(function (x) { return x.slug === slug; })[0];
      var box = $("#sp");
      if (!s) { box.innerHTML = '<div class="empty">' + t("sp_notfound") + '<br><br><a class="btn" href="catalog.html">' + t("sp_back") + '</a></div>'; return; }
      var cat = m.k[s.category_id], ctry = m.c[s.country_code];
      document.title = s.name + " — b2bcentralasia";
      setDesc(s.name + (ctry ? ", " + tr(ctry.name) : "") + ". " + (tr(s.description) || ""));
      box.innerHTML =
        '<a class="back" href="catalog.html">' + t("sp_back") + '</a>' +
        '<div class="sp-head" style="--c:' + (COUNTRY_DOT[s.country_code] || "#d6a446") + '">' + logoHtml(s, true) +
          '<div><h1>' + esc(s.name) + '</h1><div class="sp-tags">' +
            premHtml(s) + (s.is_verified ? '<span class="ver">✓ ' + t("verified") + '</span>' : "") + starsHtml(s) +
            (cat ? '<span class="chip">' + esc(cat.icon || "") + ' ' + esc(tr(cat.name)) + '</span>' : "") +
            (s.is_test ? '<span class="test">' + t("test_tag") + '</span>' : "") +
          '</div></div></div>' +
        '<div class="sp-grid">' +
          '<div class="panel"><h2>' + t("sp_about") + '</h2><p class="sp-desc">' + (esc(tr(s.description)) || t("sp_nodesc")) + '</p>' +
            '<dl class="facts"><dt>' + t("sp_country") + '</dt><dd>' + flag(s.country_code) + ' ' + esc(ctry ? tr(ctry.name) : s.country_code) + '</dd>' +
              (s.city ? '<dt>' + t("sp_city") + '</dt><dd>' + esc(s.city) + '</dd>' : "") +
              (cat ? '<dt>' + t("sp_cat") + '</dt><dd>' + esc(tr(cat.name)) + '</dd>' : "") +
              (s.deals_count ? '<dt>' + t("sp_deals") + '</dt><dd>' + s.deals_count + '</dd>' : "") + '</dl></div>' +
          '<div class="panel"><h2>' + t("sp_contacts") + '</h2><div class="cbtns">' + contactBtns(s) + '</div></div>' +
        '</div><div id="sp-products"></div><div id="sp-reviews"></div>';
      if (HAS_DB && s.id) {
        api("products?select=*&supplier_id=eq." + s.id + "&is_active=eq.true&order=sort,created_at").then(function (rows) {
          if (!rows || !rows.length) return;
          $("#sp-products").innerHTML = '<h2 class="h2" style="margin:34px 0 16px">' + t("sp_products") + '</h2><div class="products">' + rows.map(productCard).join("") + '</div>';
        }).catch(function () {});
      }
      if (HAS_DB && s.reviews_count) {
        api("reviews?select=stars,body,author_company,created_at&supplier_id=eq." + s.id + "&is_hidden=is.false&order=created_at.desc&limit=100").then(function (rows) {
          if (rows.length) $("#sp-reviews").innerHTML = '<h2 class="h2" style="margin:34px 0 16px">' + t("rv_title") + ' · ' + s.reviews_count + '</h2><div class="stack">' + rows.map(reviewHtml).join("") + '</div>';
        }).catch(function () {});
      }
      var sim = d.suppliers.filter(function (x) { return x.slug !== s.slug && x.category_id === s.category_id; });
      if (sim.length < 3) sim = sim.concat(d.suppliers.filter(function (x) { return x.slug !== s.slug && x.category_id !== s.category_id && x.country_code === s.country_code; }));
      sim = sim.slice(0, 3);
      if (sim.length) $("#similar").innerHTML = '<h2 class="h2" style="margin-bottom:16px">' + t("sp_similar") + '</h2><div class="grid3">' + sim.map(function (x) { return card(x, m); }).join("") + '</div>';
      demoNotice();
    });
  }

  // ========== ВХОД И РЕГИСТРАЦИЯ ==========
  function pageLogin() {
    var p = params();
    var next = p.get("next") || "cabinet.html";
    if (!/^[a-z]+\.html([?#].*)?$/i.test(next)) next = "cabinet.html";
    if (S) { location.replace(next); return; }
    var mode = p.get("mode") === "register" ? "register" : "login";
    var role = p.get("role") === "buyer" ? "buyer" : "supplier";

    function setMode(md) {
      mode = md;
      $$(".tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.mode === md); });
      $("#f-login").hidden = md !== "login"; $("#f-reg").hidden = md !== "register";
      msg("#m-auth", "");
    }
    function setRole(r) {
      role = r;
      $$(".role").forEach(function (b) { b.classList.toggle("on", b.dataset.role === r); });
    }
    $$(".tabs button").forEach(function (b) { b.onclick = function () { setMode(b.dataset.mode); }; });
    $$(".role").forEach(function (b) { b.onclick = function () { setRole(b.dataset.role); }; });
    setMode(mode); setRole(role);
    loadAll().then(function (d) { $("#r-country").innerHTML = countryOptions(d, "UZ"); });

    $("#f-login").onsubmit = function (e) {
      e.preventDefault(); msg("#m-auth", "");
      var btn = $("#b-login"); busy(btn, true, "…");
      authCall("token?grant_type=password", { email: $("#l-email").value.trim(), password: $("#l-pass").value })
        .then(function (j) { saveSession(sessionFrom(j)); location.href = next; })
        .catch(function (err) { msg("#m-auth", errText(err)); busy(btn, false); });
    };
    $("#forgot").onclick = function (e) {
      e.preventDefault();
      var em = $("#l-email").value.trim();
      if (!em) { msg("#m-auth", t("a_forgot_need"), "info"); $("#l-email").focus(); return; }
      authCall("recover", { email: em }).then(function () { msg("#m-auth", t("a_forgot_sent", { e: em }), "ok"); })
        .catch(function (err) { msg("#m-auth", errText(err)); });
    };
    $("#f-reg").onsubmit = function (e) {
      e.preventDefault(); msg("#m-auth", "");
      var email = $("#r-email").value.trim(), pass = $("#r-pass").value;
      if (pass.length < 6) { msg("#m-auth", t("e_pass")); return; }
      var data = { role: role, full_name: $("#r-name").value.trim(), company_name: $("#r-company").value.trim(), phone: $("#r-phone").value.trim(), country_code: $("#r-country").value };
      var btn = $("#b-reg"); busy(btn, true, "…");
      authCall("signup", { email: email, password: pass, data: data })
        .then(function (j) {
          if (j.access_token) { saveSession(sessionFrom(j)); location.href = role === "supplier" ? "cabinet.html#company" : next; return; }
          if (j.user && j.user.identities && !j.user.identities.length) { msg("#m-auth", t("e_exists")); busy(btn, false); return; }
          msg("#m-auth", t("a_check_mail", { e: email }), "ok"); busy(btn, false);
        })
        .catch(function (err) { msg("#m-auth", errText(err)); busy(btn, false); });
    };
  }

  // ========== КАБИНЕТ ==========
  function needLogin() { location.replace("login.html?next=" + encodeURIComponent("cabinet.html" + location.hash)); }

  function pageCabinet() {
    if (!S) { needLogin(); return; }
    var root = $("#cab");
    var D, M, P, SUP = null, chatTimer = null;

    Promise.all([loadAll(), myProfile()]).then(function (r) {
      D = r[0]; M = maps(D); P = r[1];
      if (!P) throw new Error("SESSION_EXPIRED");
      if (P.role === "supplier") return api("suppliers?owner_id=eq." + S.uid + "&select=*").then(function (x) { SUP = x && x[0] || null; });
    }).then(function () { draw(); }).catch(function (err) {
      if (/SESSION_EXPIRED|JWT/i.test(err.message)) { saveSession(null); needLogin(); return; }
      root.innerHTML = '<div class="msg err" style="display:block">' + esc(errText(err)) + '</div>';
    });

    function tabsFor() {
      var tabs = [];
      if (P.role === "supplier") tabs.push(["company", "tab_company"], ["products", "tab_products"], ["responses", "tab_responses"]);
      tabs.push(["rfqs", "tab_rfqs"], ["deals", "tab_deals"], ["profile", "tab_profile"]);
      return tabs;
    }
    function draw() {
      var name = P.company_name || P.full_name || S.email;
      root.innerHTML =
        '<div class="cab-head"><div><div class="muted" style="font-size:13px">' + t(P.role === "supplier" ? "role_sup" : "role_buy") + ' · ' + esc(S.email || "") + '</div>' +
        '<h1>' + esc(name) + '</h1></div>' +
        '<a class="btn ghost sm" href="requests.html">' + t("nav_requests") + ' →</a></div>' +
        '<div class="ctabs" id="ctabs">' + tabsFor().map(function (x) { return '<button data-tab="' + x[0] + '">' + t(x[1]) + '</button>'; }).join("") + '</div>' +
        '<div id="tab-body"></div>';
      $$("#ctabs button").forEach(function (b) { b.onclick = function () { go(b.dataset.tab); }; });
      window.addEventListener("hashchange", fromHash);
      fromHash(); unread();
    }
    function unread() {
      api("deal_messages?select=deal_id&read_at=is.null&sender_id=neq." + S.uid + "&limit=200").then(function (r) {
        var b = $('#ctabs [data-tab="deals"]');
        if (b) b.innerHTML = t("tab_deals") + (r.length ? ' <span class="n">' + r.length + '</span>' : "");
      }).catch(function () {});
    }
    function fromHash() {
      var h = location.hash.replace("#", "");
      var valid = tabsFor().map(function (x) { return x[0]; });
      if (h === "new-rfq") { open("rfqs", true); return; }
      if (/^deal-[0-9a-f-]{36}$/.test(h)) { open("deals", h.slice(5)); return; }
      open(valid.indexOf(h) >= 0 ? h : valid[0]);
    }
    function go(tab) { if (location.hash !== "#" + tab) location.hash = tab; else open(tab); }
    function open(tab, newRfq) {
      clearInterval(chatTimer);
      $$("#ctabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === tab); });
      // новый контейнер на каждое открытие: опоздавший ответ прошлой вкладки не затрёт текущую
      var old = $("#tab-body"), body = document.createElement("div");
      body.id = "tab-body"; old.parentNode.replaceChild(body, old);
      body.innerHTML = '<div class="loading">' + t("loading") + '</div>';
      ({ company: tabCompany, products: tabProducts, responses: tabResponses, rfqs: tabRfqs, deals: tabDeals, profile: tabProfile }[tab])(body, newRfq);
    }

    // ----- Компания -----
    function statusBox() {
      var st = SUP ? SUP.status : "none";
      var html = '<div class="status-box ' + st + '"><b>' + t("cs_" + st + "_t") + '</b>' + t("cs_" + st + "_d");
      if (st === "rejected" && SUP.reject_reason) html += '<div style="margin-top:6px"><b style="display:inline">' + t("cs_reason") + '</b> ' + esc(SUP.reject_reason) + '</div>';
      if (st === "approved") html += '<div style="margin-top:8px"><a style="font-weight:700;text-decoration:underline" href="supplier.html?s=' + encodeURIComponent(SUP.slug) + '">' + t("cs_view") + '</a></div>' +
        '<div style="margin-top:6px">' + t("tf_now") + ': <b style="display:inline">' + (isPrem(SUP) ? "★ Premium " + t("tf_till") + " " + fmtDate(SUP.premium_until) : "Free") + '</b> · <a style="font-weight:700;text-decoration:underline" href="tariffs.html">' + t(isPrem(SUP) ? "tf_extend" : "tf_get") + '</a></div>';
      return html + '</div>';
    }
    function tabCompany(body) {
      var s = SUP || {}, dsc = s.description || {};
      body.innerHTML = statusBox() +
        '<form class="box" id="f-co">' +
          '<label class="f">' + t("cf_name") + '</label><input class="inp" id="co-name" required maxlength="160" value="' + esc(s.name || P.company_name || "") + '">' +
          '<div class="row2"><div><label class="f">' + t("cf_country") + '</label><select class="inp" id="co-country" required>' + countryOptions(D, s.country_code || P.country_code || "UZ") + '</select></div>' +
          '<div><label class="f">' + t("cf_city") + '</label><input class="inp" id="co-city" maxlength="80" value="' + esc(s.city || "") + '"></div></div>' +
          '<label class="f">' + t("cf_cat") + '</label><select class="inp" id="co-cat">' + catOptions(D, s.category_id, t("cf_cat_none")) + '</select>' +
          '<label class="f">' + t("cf_logo") + '</label><div class="img-prev">' + (s.logo_url ? '<img src="' + esc(s.logo_url) + '" alt="">' : "") +
            '<input class="inp" id="co-logo" type="file" accept="image/png,image/jpeg,image/webp"></div><div class="hint">' + t("cf_img_hint") + '</div>' +
          '<div class="sec-t">' + t("cf_desc") + '</div><div class="hint">' + t("cf_desc_hint") + '</div>' +
          ["ru", "en", "zh"].map(function (l) { return '<label class="f">' + t("lang_" + l) + '</label><textarea class="inp" id="co-d-' + l + '" maxlength="3000">' + esc(dsc[l] || "") + '</textarea>'; }).join("") +
          '<div class="sec-t">' + t("cf_contacts") + '</div>' +
          '<div class="row2">' +
            '<div><label class="f">' + t("a_phone") + '</label><input class="inp" id="co-phone" type="tel" value="' + esc(s.phone || P.phone || "") + '"></div>' +
            '<div><label class="f">E-mail</label><input class="inp" id="co-email" type="email" value="' + esc(s.email || S.email || "") + '"></div>' +
            '<div><label class="f">' + t("cf_tg") + '</label><input class="inp" id="co-tg" value="' + esc(s.telegram || "") + '"></div>' +
            '<div><label class="f">' + t("cf_wa") + '</label><input class="inp" id="co-wa" type="tel" value="' + esc(s.whatsapp || "") + '"></div>' +
            '<div><label class="f">' + t("cf_ig") + '</label><input class="inp" id="co-ig" value="' + esc(s.instagram || "") + '"></div>' +
            '<div><label class="f">' + t("cf_web") + '</label><input class="inp" id="co-web" type="url" placeholder="https://" value="' + esc(s.website || "") + '"></div>' +
          '</div>' +
          '<div class="actions"><button class="btn gold" id="co-save" type="submit">' + (SUP && SUP.status !== "rejected" ? t("save") : t("cf_submit")) + '</button></div>' +
          '<div class="msg" id="m-co"></div>' +
        '</form>';
      $("#f-co").onsubmit = function (e) {
        e.preventDefault(); msg("#m-co", "");
        var desc = {};
        ["ru", "en", "zh"].forEach(function (l) { var v = $("#co-d-" + l).value.trim(); if (v) desc[l] = v; });
        var web = clean($("#co-web").value);
        if (web && !/^https?:\/\//i.test(web)) web = "https://" + web;
        var row = {
          name: $("#co-name").value.trim(), country_code: $("#co-country").value, city: clean($("#co-city").value),
          category_id: $("#co-cat").value ? Number($("#co-cat").value) : null, description: desc,
          phone: clean($("#co-phone").value), email: clean($("#co-email").value),
          telegram: clean($("#co-tg").value.replace(/^@/, "")), whatsapp: clean($("#co-wa").value),
          instagram: clean($("#co-ig").value.replace(/^@/, "")), website: web
        };
        if (!SUP) row.slug = "new"; // настоящий адрес страницы задаёт база
        var btn = $("#co-save"); busy(btn, true);
        var wasNew = !SUP, wasRejected = SUP && SUP.status === "rejected";
        var file = $("#co-logo").files[0];
        (file ? upload(file, "logo").then(function (u) { row.logo_url = u; }) : Promise.resolve())
          .then(function () {
            return SUP ? api("suppliers?id=eq." + SUP.id, { method: "PATCH", body: row, prefer: "return=representation" })
                       : api("suppliers", { method: "POST", body: row, prefer: "return=representation" });
          })
          .then(function (r) {
            SUP = r && r[0] || SUP; cache = null;
            tabCompany(body);
            msg("#m-co", (wasNew || wasRejected) ? t("cf_sent") : t("saved"), "ok");
          })
          .catch(function (err) { msg("#m-co", errText(err)); busy(btn, false); });
      };
    }

    // ----- Товары -----
    function tabProducts(body) {
      if (!SUP) { body.innerHTML = '<div class="status-box none">' + t("pr_need_company") + '</div><button class="btn" onclick="location.hash=\'company\'">' + t("tab_company") + ' →</button>'; return; }
      api("products?select=*&supplier_id=eq." + SUP.id + "&order=sort,created_at").then(function (rows) {
        body.innerHTML =
          (SUP.status !== "approved" ? '<div class="msg info" style="margin:0 0 14px">' + t("pr_after_approve") + '</div>' : "") +
          '<div class="actions" style="margin:0 0 14px"><button class="btn gold" id="pr-add">' + t("pr_add") + '</button></div>' +
          '<div id="pr-form"></div>' +
          '<div class="stack" id="pr-list">' + (rows.length ? rows.map(function (x) {
            var img = safeUrl(x.image_url);
            return '<div class="row-item"><div class="ri-img">' + (img ? '<img src="' + esc(img) + '" alt="">' : "📦") + '</div>' +
              '<div class="ri-info"><b>' + esc(x.name) + '</b><small>' + [x.price ? esc(x.price) + (x.unit ? " / " + esc(x.unit) : "") : "", x.hs_code ? t("p_hs") + " " + esc(x.hs_code) : "", !x.is_active ? t("pr_hidden") : ""].filter(Boolean).join(" · ") + '</small></div>' +
              '<button class="btn ghost sm" data-edit="' + x.id + '">' + t("edit") + '</button></div>';
          }).join("") : '<div class="empty">' + t("pr_none") + '</div>') + '</div>';
        $("#pr-add").onclick = function () { productForm(null); };
        $$("[data-edit]", body).forEach(function (b) { b.onclick = function () { productForm(rows.filter(function (x) { return x.id === b.dataset.edit; })[0]); }; });
      }).catch(function (err) { body.innerHTML = '<div class="msg err" style="display:block">' + esc(errText(err)) + '</div>'; });

      function productForm(x) {
        var f = $("#pr-form"); x = x || null; var v = x || {};
        f.innerHTML = '<form class="box" id="f-pr" style="margin-bottom:16px">' +
          '<h3 style="color:var(--navy);margin-bottom:6px">' + t(x ? "pr_edit" : "pr_new") + '</h3>' +
          '<label class="f">' + t("pr_name") + '</label><input class="inp" id="pr-name" required minlength="2" maxlength="200" value="' + esc(v.name || "") + '">' +
          '<div class="row3"><div><label class="f">' + t("pr_price") + '</label><input class="inp" id="pr-price" maxlength="60" placeholder="' + esc(t("pr_price_ph")) + '" value="' + esc(v.price || "") + '"></div>' +
          '<div><label class="f">' + t("pr_unit") + '</label><input class="inp" id="pr-unit" maxlength="30" placeholder="' + esc(t("pr_unit_ph")) + '" value="' + esc(v.unit || "") + '"></div>' +
          '<div><label class="f">' + t("pr_min") + '</label><input class="inp" id="pr-min" maxlength="60" value="' + esc(v.min_order || "") + '"></div></div>' +
          '<label class="f">' + t("pr_hs") + '</label><input class="inp" id="pr-hs" maxlength="14" inputmode="numeric" value="' + esc(v.hs_code || "") + '"><div class="hint">' + t("pr_hs_hint") + '</div>' +
          '<label class="f">' + t("pr_desc") + '</label><textarea class="inp" id="pr-desc" maxlength="2000">' + esc(v.description || "") + '</textarea>' +
          '<label class="f">' + t("pr_img") + '</label><div class="img-prev">' + (v.image_url ? '<img src="' + esc(v.image_url) + '" alt="">' : "") + '<input class="inp" id="pr-img" type="file" accept="image/png,image/jpeg,image/webp"></div><div class="hint">' + t("cf_img_hint") + '</div>' +
          '<label class="check" style="margin-top:14px"><input type="checkbox" id="pr-active"' + (x && !x.is_active ? "" : " checked") + '> ' + t("pr_active") + '</label>' +
          '<div class="actions"><button class="btn gold" type="submit" id="pr-save">' + t("save") + '</button><button class="btn ghost" type="button" id="pr-cancel">' + t("cancel") + '</button>' +
          (x ? '<button class="btn red" type="button" id="pr-del" style="margin-left:auto">' + t("del") + '</button>' : "") + '</div>' +
          '<div class="msg" id="m-pr"></div></form>';
        f.scrollIntoView({ behavior: "smooth", block: "start" });
        $("#pr-cancel").onclick = function () { f.innerHTML = ""; };
        if (x) $("#pr-del").onclick = function () {
          if (!confirm(t("confirm_del"))) return;
          api("products?id=eq." + x.id, { method: "DELETE" }).then(function () { cache = null; tabProducts(body); }).catch(function (err) { msg("#m-pr", errText(err)); });
        };
        $("#f-pr").onsubmit = function (e) {
          e.preventDefault(); msg("#m-pr", "");
          var row = { name: $("#pr-name").value.trim(), price: clean($("#pr-price").value), unit: clean($("#pr-unit").value), min_order: clean($("#pr-min").value),
            hs_code: clean($("#pr-hs").value.replace(/[^\d. ]/g, "")), description: clean($("#pr-desc").value), is_active: $("#pr-active").checked };
          if (!x) row.supplier_id = SUP.id;
          var btn = $("#pr-save"); busy(btn, true);
          var file = $("#pr-img").files[0];
          (file ? upload(file, "p").then(function (u) { row.image_url = u; }) : Promise.resolve())
            .then(function () { return x ? api("products?id=eq." + x.id, { method: "PATCH", body: row }) : api("products", { method: "POST", body: row }); })
            .then(function () { cache = null; tabProducts(body); })
            .catch(function (err) { msg("#m-pr", errText(err)); busy(btn, false); });
        };
      }
    }

    function myDeals() { return api("deals?select=id,num,status,rfq_id,response_id&or=(buyer_id.eq." + S.uid + ",supplier_user.eq." + S.uid + ")").catch(function () { return []; }); }
    function dealLink(dl, respId) {
      var x = dl.filter(function (y) { return y.response_id === respId; }).sort(function (a, b) { return b.num - a.num; })[0];
      return x ? '<div class="actions" style="margin-top:12px"><a class="btn sm" href="#deal-' + x.id + '">🤝 ' + t("dl_one") + ' №' + x.num + '</a>' + dealBadge(x.status) + '</div>' : "";
    }

    // ----- Мои ответы (поставщик) -----
    function tabResponses(body) {
      Promise.all([api("rfq_responses?select=*,rfqs!rfq_responses_rfq_id_fkey(id,title,status,buyer_company,quantity)&author_id=eq." + S.uid + "&order=created_at.desc"), myDeals()]).then(function (rr) {
        var rows = rr[0], dl = rr[1];
        if (!rows.length) { body.innerHTML = '<div class="empty">' + t("rs_none") + '<br><br><a class="btn" href="requests.html">' + t("rs_go") + '</a></div>'; return; }
        body.innerHTML = '<div class="stack">' + rows.map(function (x) {
          var r = x.rfqs;
          return '<div class="resp"><div class="resp-head">' +
            (r ? '<a href="requests.html?id=' + r.id + '">' + esc(r.title) + '</a> ' + statusBadge(r.status) : '<span class="muted">' + t("rs_removed") + '</span>') +
            '<span class="muted" style="font-size:13px">' + fmtDate(x.created_at) + '</span></div>' +
            '<div class="r-meta">' + (x.price ? '<span>' + t("rq_r_price") + ': <b>' + esc(x.price) + '</b></span>' : "") +
              (x.delivery_time ? '<span>' + t("rq_r_time") + ': <b>' + esc(x.delivery_time) + '</b></span>' : "") +
              (r && r.buyer_company ? '<span>' + t("rq_from") + ': <b>' + esc(r.buyer_company) + '</b></span>' : "") + '</div>' +
            '<p>' + esc(x.message) + '</p>' + dealLink(dl, x.id) + '</div>';
        }).join("") + '</div>';
      }).catch(function (err) { body.innerHTML = '<div class="msg err" style="display:block">' + esc(errText(err)) + '</div>'; });
    }

    // ----- Мои запросы -----
    function tabRfqs(body, openNew) {
      api("rfqs?select=" + RFQ_FIELDS + "&buyer_id=eq." + S.uid + "&order=created_at.desc").then(function (rows) {
        var ids = rows.map(function (r) { return r.id; });
        var respP = ids.length ? api("rfq_responses?select=*,suppliers!rfq_responses_supplier_id_fkey(name,slug,phone,email,telegram,whatsapp,instagram,website,is_verified,country_code,city)&rfq_id=in.(" + ids.join(",") + ")&order=created_at.desc") : Promise.resolve([]);
        return Promise.all([respP, myDeals()]).then(function (rr) {
          var resp = rr[0], dl = rr[1], by = {}, live = {};
          dl.forEach(function (x) { if (x.status !== "cancelled" && x.rfq_id) live[x.rfq_id] = x; });
          resp.forEach(function (x) { (by[x.rfq_id] = by[x.rfq_id] || []).push(x); });
          body.innerHTML =
            '<div class="actions" style="margin:0 0 14px"><button class="btn gold" id="rq-new">' + t("rq_new") + '</button></div>' +
            '<div id="rq-form"></div>' +
            '<div class="stack">' + (rows.length ? rows.map(function (r) {
              var list = by[r.id] || [];
              return '<div class="box" style="padding:18px">' +
                '<div class="resp-head"><a href="requests.html?id=' + r.id + '" style="font-size:17px">' + esc(r.title) + '</a>' + statusBadge(r.status) + '</div>' +
                '<div class="r-meta" style="margin-top:6px">' + (r.quantity ? '<span>' + t("rq_qty") + ': <b>' + esc(r.quantity) + '</b></span>' : "") +
                  (r.budget ? '<span>' + t("rq_budget") + ': <b>' + esc(r.budget) + '</b></span>' : "") +
                  '<span>' + t("rq_posted") + ': ' + fmtDate(r.created_at) + '</span></div>' +
                '<div class="sec-t" style="margin-top:16px">' + t("rq_responses") + ' · ' + list.length + '</div>' +
                '<div class="stack" style="margin-top:10px">' + (list.length ? list.map(function (x) {
                  var s = x.suppliers || {};
                  return '<div class="resp"><div class="resp-head"><a href="supplier.html?s=' + encodeURIComponent(s.slug || "") + '">' + esc(s.name || "—") + '</a>' +
                    (s.is_verified ? '<span class="ver">✓ ' + t("verified") + '</span>' : "") + '</div>' +
                    '<div class="r-meta">' + (x.price ? '<span>' + t("rq_r_price") + ': <b>' + esc(x.price) + '</b></span>' : "") +
                      (x.delivery_time ? '<span>' + t("rq_r_time") + ': <b>' + esc(x.delivery_time) + '</b></span>' : "") +
                      '<span>' + flag(s.country_code) + ' ' + esc(s.city || "") + '</span><span>' + fmtDate(x.created_at) + '</span></div>' +
                    '<p>' + esc(x.message) + '</p>' + dealLink(dl, x.id) +
                    (!live[r.id] && r.status !== "hidden" && s.name ? '<div class="actions" style="margin-top:12px"><button class="btn gold sm" data-accept="' + x.id + '">✓ ' + t("dl_accept") + '</button></div>' : "") +
                    '<div class="cbtns">' + contactBtns(s) + '</div></div>';
                }).join("") : '<div class="muted" style="font-size:14px">' + t("rq_no_resp") + '</div>') + '</div>' +
                (r.status !== "hidden" && !live[r.id] ? '<div class="actions"><button class="btn ghost sm" data-toggle="' + r.id + '" data-st="' + r.status + '">' + t(r.status === "open" ? "rq_close" : "rq_reopen") + '</button>' +
                  '<button class="btn red sm" data-del="' + r.id + '">' + t("del") + '</button></div>' : "") +
              '</div>';
            }).join("") : '<div class="empty">' + t("rq_none") + '</div>') + '</div>';
          $("#rq-new").onclick = function () { rfqForm(); };
          $$("[data-accept]", body).forEach(function (b) {
            b.onclick = function () {
              if (!confirm(t("dl_accept_q"))) return;
              busy(b, true, "…");
              api("rpc/accept_response", { method: "POST", body: { p_response: b.dataset.accept } })
                .then(function (id) { location.hash = "deal-" + id; }).catch(function (err) { alert(errText(err)); busy(b, false); });
            };
          });
          $$("[data-toggle]", body).forEach(function (b) {
            b.onclick = function () {
              api("rfqs?id=eq." + b.dataset.toggle, { method: "PATCH", body: { status: b.dataset.st === "open" ? "closed" : "open" } })
                .then(function () { tabRfqs(body); }).catch(function (err) { alert(errText(err)); });
            };
          });
          $$("[data-del]", body).forEach(function (b) {
            b.onclick = function () {
              if (!confirm(t("confirm_del"))) return;
              api("rfqs?id=eq." + b.dataset.del, { method: "DELETE" }).then(function () { tabRfqs(body); }).catch(function (err) { alert(errText(err)); });
            };
          });
          if (openNew) rfqForm();
        });
      }).catch(function (err) { body.innerHTML = '<div class="msg err" style="display:block">' + esc(errText(err)) + '</div>'; });

      function rfqForm() {
        var f = $("#rq-form");
        f.innerHTML = '<form class="box" id="f-rq" style="margin-bottom:16px"><h3 style="color:var(--navy);margin-bottom:6px">' + t("rq_form_t") + '</h3>' +
          '<label class="f">' + t("rq_title") + '</label><input class="inp" id="rq-title" required minlength="3" maxlength="200" placeholder="' + esc(t("rq_title_ph")) + '">' +
          '<label class="f">' + t("rq_desc") + '</label><textarea class="inp" id="rq-desc" maxlength="3000" placeholder="' + esc(t("rq_desc_ph")) + '"></textarea>' +
          '<div class="row2"><div><label class="f">' + t("rq_cat") + '</label><select class="inp" id="rq-cat">' + catOptions(D, "", t("cf_cat_none")) + '</select></div>' +
          '<div><label class="f">' + t("rq_country") + '</label><select class="inp" id="rq-country">' + countryOptions(D, P.country_code || "", "—") + '</select></div></div>' +
          '<div class="row3"><div><label class="f">' + t("rq_qty") + '</label><input class="inp" id="rq-qty" maxlength="80" placeholder="' + esc(t("rq_qty_ph")) + '"></div>' +
          '<div><label class="f">' + t("rq_budget") + '</label><input class="inp" id="rq-budget" maxlength="80" placeholder="' + esc(t("rq_budget_ph")) + '"></div>' +
          '<div><label class="f">' + t("rq_deadline") + '</label><input class="inp" id="rq-deadline" type="date"></div></div>' +
          '<div class="actions"><button class="btn gold" type="submit" id="rq-save">' + t("rq_publish") + '</button><button class="btn ghost" type="button" id="rq-cancel">' + t("cancel") + '</button></div>' +
          '<div class="msg" id="m-rq"></div></form>';
        f.scrollIntoView({ behavior: "smooth", block: "start" });
        $("#rq-title").focus();
        $("#rq-cancel").onclick = function () { f.innerHTML = ""; if (location.hash === "#new-rfq") history.replaceState(null, "", "#rfqs"); };
        $("#f-rq").onsubmit = function (e) {
          e.preventDefault(); msg("#m-rq", "");
          var row = { title: $("#rq-title").value.trim(), description: clean($("#rq-desc").value),
            category_id: $("#rq-cat").value ? Number($("#rq-cat").value) : null, country_code: $("#rq-country").value || null,
            quantity: clean($("#rq-qty").value), budget: clean($("#rq-budget").value), deadline: $("#rq-deadline").value || null };
          var btn = $("#rq-save"); busy(btn, true, "…");
          api("rfqs", { method: "POST", body: row }).then(function () {
            if (location.hash === "#new-rfq") history.replaceState(null, "", "#rfqs");
            tabRfqs(body);
          }).catch(function (err) { msg("#m-rq", errText(err)); busy(btn, false); });
        };
      }
    }

    // ----- Сделки -----
    function tabDeals(body, id) {
      if (id) { dealView(body, id); return; }
      Promise.all([api("deals?select=*&or=(buyer_id.eq." + S.uid + ",supplier_user.eq." + S.uid + ")&order=updated_at.desc"),
        api("deal_messages?select=deal_id&read_at=is.null&sender_id=neq." + S.uid)]).then(function (r) {
        var rows = r[0], un = {};
        r[1].forEach(function (x) { un[x.deal_id] = (un[x.deal_id] || 0) + 1; });
        unread();
        body.innerHTML = rows.length ? '<div class="stack">' + rows.map(function (x) {
          var buy = x.buyer_id === S.uid;
          return '<a class="deal-row" href="#deal-' + x.id + '"><div class="resp-head"><b>№' + x.num + ' · ' + esc(x.title) + '</b>' + dealBadge(x.status) + '</div>' +
            '<div class="r-meta"><span>' + t(buy ? "dl_i_buy" : "dl_i_sell") + '</span><span>' + t(buy ? "role_sup" : "role_buy") + ': <b>' + esc((buy ? x.supplier_name : x.buyer_company) || "—") + '</b></span>' +
            (x.price ? '<span>' + t("rq_r_price") + ': <b>' + esc(x.price) + '</b></span>' : "") + '<span>' + fmtDate(x.created_at) + '</span>' +
            (un[x.id] ? '<span class="un">✉️ ' + t("dl_new_msg") + ': ' + un[x.id] + '</span>' : "") + '</div></a>';
        }).join("") + '</div>' : '<div class="empty">' + t(P.role === "supplier" ? "dl_none_s" : "dl_none_b") + '</div>';
      }).catch(function (err) { body.innerHTML = '<div class="msg err" style="display:block">' + esc(errText(err)) + '</div>'; });
    }
    function dealView(body, id) {
      var x, buy, rev = null, last = 0, stamp = "", day = "";
      function load() {
        return Promise.all([api("deals?select=*&id=eq." + id), api("reviews?select=stars,body,author_company,created_at&deal_id=eq." + id)]).then(function (r) {
          x = r[0] && r[0][0]; rev = r[1] && r[1][0] || null;
        });
      }
      function alive() { return document.body.contains(body) && location.hash === "#deal-" + id; }
      load().then(function () {
        if (!alive()) return;
        if (!x || (x.buyer_id !== S.uid && x.supplier_user !== S.uid)) { body.innerHTML = '<a class="back" href="#deals">' + t("dl_back") + '</a><div class="empty">' + t("dl_notfound") + '</div>'; return; }
        buy = x.buyer_id === S.uid;
        body.innerHTML = '<a class="back" href="#deals">' + t("dl_back") + '</a><div class="deal-grid"><div id="dl-top"></div>' +
          '<div class="box chat"><div class="sec-t" style="margin-top:0">' + t("dl_chat") + ' · ' + esc((buy ? x.supplier_name : x.buyer_company) || "—") + '</div>' +
          '<div class="chat-log" id="ch-log"><div class="muted" id="ch-empty">' + t("dl_chat_empty") + '</div></div>' +
          '<form class="chat-form" id="ch-form"><textarea class="inp" id="ch-in" rows="1" maxlength="2000" required placeholder="' + esc(t("dl_chat_ph")) + '"></textarea><button class="btn gold" id="ch-send" aria-label="' + esc(t("dl_send")) + '">' + ico("send") + '</button></form><div class="msg" id="m-ch"></div></div></div>';
        top();
        var inp = $("#ch-in");
        $("#ch-form").onsubmit = function (e) {
          e.preventDefault(); var v = inp.value.trim(); if (!v) return;
          msg("#m-ch", ""); var b = $("#ch-send"); b.disabled = true;
          api("deal_messages", { method: "POST", body: { deal_id: id, sender_id: S.uid, body: v } })
            .then(function () { inp.value = ""; return pull(); }).catch(function (err) { msg("#m-ch", errText(err)); }).then(function () { b.disabled = false; });
        };
        pull();
        chatTimer = setInterval(function () {
          if (!alive()) { clearInterval(chatTimer); return; }
          if (document.hidden) return;
          pull();
          if ($(".bub.me:not(.read)")) api("deal_messages?select=id&deal_id=eq." + id + "&sender_id=eq." + S.uid + "&read_at=not.is.null&order=id.desc&limit=1").then(function (r) {
            if (r[0]) $$(".bub.me").forEach(function (b) { if (+b.dataset.id <= r[0].id) b.classList.add("read"); });
          }).catch(function () {});
          api("deals?select=updated_at&id=eq." + id).then(function (r) { if (r[0] && r[0].updated_at !== stamp) return load().then(top); }).catch(function () {});
        }, 6000);
      }).catch(function (err) { body.innerHTML = '<div class="msg err" style="display:block">' + esc(errText(err)) + '</div>'; });

      var pulling = null;
      function pull() {
        if (pulling) return pulling.then(pull);
        pulling = api("deal_messages?select=id,sender_id,body,created_at,read_at&deal_id=eq." + id + "&id=gt." + last + "&order=id").then(function (rows) {
          var log = $("#ch-log"); if (!alive() || !log || !rows.length) return;
          var em = $("#ch-empty"); if (em) em.remove();
          log.insertAdjacentHTML("beforeend", rows.map(function (m) {
            var dd = new Date(m.created_at), ds = dd.toLocaleDateString(LOCALE, { day: "numeric", month: "long" }), sep = ds !== day ? '<div class="day">' + ds + '</div>' : ""; day = ds;
            var me = m.sender_id === S.uid;
            return sep + '<div class="bub' + (me ? " me" + (m.read_at ? " read" : "") : "") + '" data-id="' + m.id + '">' + esc(m.body) + '<small>' + dd.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" }) + '</small></div>';
          }).join(""));
          last = rows[rows.length - 1].id; log.scrollTop = log.scrollHeight;
          if (rows.some(function (m) { return m.sender_id !== S.uid && !m.read_at; })) return api("rpc/deal_read", { method: "POST", body: { p_deal: id } }).then(unread);
        }).catch(function () {}).then(function () { pulling = null; });
        return pulling;
      }
      function top() {
        var el = $("#dl-top"); if (!el || !alive()) return;
        stamp = x.updated_at;
        var steps = ["agreement", "paid", "shipped", "completed"], cur = steps.indexOf(x.status), off = x.status === "cancelled";
        var at = { agreement: x.created_at, paid: x.paid_at, shipped: x.shipped_at, completed: x.completed_at };
        var next = off ? null : { agreement: buy ? "paid" : null, paid: buy ? null : "shipped", shipped: buy ? "completed" : null }[x.status];
        el.innerHTML = '<div class="box"><div class="resp-head"><h2 class="deal-t">№' + x.num + ' · ' + esc(x.title) + '</h2>' + dealBadge(x.status) + '</div>' +
          '<dl class="facts fi"><dt>' + ico("building") + t("role_sup") + '</dt><dd>' + esc(x.supplier_name || "—") + '</dd><dt>' + ico("user") + t("role_buy") + '</dt><dd>' + esc(x.buyer_company || "—") + '</dd>' +
            (x.quantity ? '<dt>' + ico("box") + t("rq_qty") + '</dt><dd>' + esc(x.quantity) + '</dd>' : "") + (x.price ? '<dt>' + ico("tag") + t("rq_r_price") + '</dt><dd>' + esc(x.price) + '</dd>' : "") +
            (x.delivery_time ? '<dt>' + ico("cal") + t("rq_r_time") + '</dt><dd>' + esc(x.delivery_time) + '</dd>' : "") + '</dl>' +
          '<ol class="steps">' + steps.map(function (k, i) {
            return '<li class="' + (at[k] ? "done" : "") + (!off && i === cur ? " cur" : "") + '"><b>' + t("ds_" + k) + '</b><small>' + (at[k] ? fmtTime(at[k]) : "") + '</small></li>';
          }).join("") + (off ? '<li class="bad"><b>' + t("ds_cancelled") + '</b><small>' + fmtTime(x.cancelled_at) + '</small></li>' : "") + '</ol>' +
          (off ? "" : '<p class="note">' + ico("info") + '<span>' + t("dh_" + x.status + (buy ? "_b" : "_s")) + '</span></p>') +
          '<div class="actions">' + (next ? '<button class="btn gold" data-next="' + next + '">' + ico({ paid: "check", shipped: "truck", completed: "box" }[next]) + t("da_" + next) + '</button>' : "") +
            (x.status === "agreement" ? '<button class="btn red" data-next="cancelled">' + t("da_cancelled") + '</button>' : "") + '</div>' +
          '<div class="hint">' + t("dl_nomoney") + '</div><div class="msg" id="m-dl"></div></div><div id="dl-rev"></div>';
        $$("[data-next]", el).forEach(function (b) {
          b.onclick = function () {
            if (!confirm(t("dq_" + b.dataset.next))) return;
            busy(b, true, "…");
            api("rpc/deal_set_status", { method: "POST", body: { p_deal: id, p_status: b.dataset.next } }).then(load).then(top)
              .catch(function (err) { busy(b, false); msg("#m-dl", errText(err)); });
          };
        });
        var rv = $("#dl-rev");
        if (rev) rv.innerHTML = '<div class="box" style="margin-top:14px"><div class="sec-t" style="margin:0 0 10px">' + t("rv_one") + '</div>' + reviewHtml(rev) + '</div>';
        else if (buy && x.status === "completed" && x.supplier_id) {
          rv.innerHTML = '<form class="box" id="f-rv" style="margin-top:14px"><div class="sec-t" style="margin:0 0 10px">' + t("rv_leave") + '</div>' +
            '<div class="star-in" id="rv-stars">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-n="' + n + '" aria-label="' + n + '">★</button>'; }).join("") + '</div>' +
            '<textarea class="inp" id="rv-body" maxlength="1500" placeholder="' + esc(t("rv_ph")) + '"></textarea><div class="actions"><button class="btn gold" id="rv-save">' + t("rv_send") + '</button></div><div class="msg" id="m-rv"></div></form>';
          var n = 0;
          $$("#rv-stars button").forEach(function (b) { b.onclick = function () { n = +b.dataset.n; $$("#rv-stars button").forEach(function (c) { c.classList.toggle("on", +c.dataset.n <= n); }); }; });
          $("#f-rv").onsubmit = function (e) {
            e.preventDefault();
            if (!n) { msg("#m-rv", t("rv_need")); return; }
            var b = $("#rv-save"); busy(b, true, "…");
            api("reviews", { method: "POST", body: { deal_id: id, supplier_id: x.supplier_id, author_id: S.uid, stars: n, body: clean($("#rv-body").value) } })
              .then(load).then(top).catch(function (err) { msg("#m-rv", errText(err)); busy(b, false); });
          };
        }
      }
    }

    // ----- Telegram -----
    function tgBox() {
      var el = $("#tg-st"); if (!el) return;
      function off() {
        el.innerHTML = '<div class="actions"><button class="btn gold" type="button" id="tg-on">' + t("tg_on") + '</button></div>';
        $("#tg-on").onclick = function () {
          busy(this, true, "…");
          api("rpc/tg_link_begin", { method: "POST", body: {} }).then(function (url) {
            el.innerHTML = '<div class="msg info">' + t("tg_step") + '</div><div class="actions"><a class="btn gold" target="_blank" rel="noopener" href="' + esc(url) + '">' + t("tg_open") + '</a><span class="muted" id="tg-w"></span></div>';
            var n = 0;
            $("#tg-st a").onclick = function () { $("#tg-w").textContent = t("tg_wait"); };
            (function poll() {
              if (!document.body.contains(el)) return;
              if (n++ > 200) { off(); return; }
              (document.hidden ? Promise.resolve(false) : api("rpc/tg_link_check", { method: "POST", body: { p_poll: true } })).catch(function () { return false; })
                .then(function (ok) { if (ok) on(); else setTimeout(poll, 3000); });
            })();
          }).catch(function (err) { el.innerHTML = '<div class="msg err">' + esc(errText(err)) + '</div>'; });
        };
      }
      function on() {
        el.innerHTML = '<div class="msg ok">' + t("tg_done") + '</div><div class="actions"><button class="btn red sm" type="button" id="tg-off">' + t("tg_off") + '</button></div>';
        $("#tg-off").onclick = function () { api("rpc/tg_unlink", { method: "POST", body: {} }).then(off).catch(function (err) { alert(errText(err)); }); };
      }
      api("rpc/tg_link_check", { method: "POST", body: {} }).then(function (ok) { ok ? on() : off(); }).catch(function () { el.innerHTML = ""; });
    }

    // ----- Профиль -----
    function tabProfile(body) {
      body.innerHTML = '<form class="box" id="f-pf" style="max-width:640px">' +
        '<label class="f">' + t("pf_email") + '</label><input class="inp" value="' + esc(S.email || P.email || "") + '" disabled>' +
        '<label class="f">' + t("pf_role") + '</label><input class="inp" value="' + t(P.role === "supplier" ? "role_sup" : "role_buy") + '" disabled>' +
        '<div class="row2"><div><label class="f">' + t("a_name") + '</label><input class="inp" id="pf-name" maxlength="120" value="' + esc(P.full_name || "") + '"></div>' +
        '<div><label class="f">' + t("a_company") + '</label><input class="inp" id="pf-company" maxlength="160" value="' + esc(P.company_name || "") + '"></div>' +
        '<div><label class="f">' + t("a_phone") + '</label><input class="inp" id="pf-phone" type="tel" maxlength="40" value="' + esc(P.phone || "") + '"></div>' +
        '<div><label class="f">' + t("a_country") + '</label><select class="inp" id="pf-country">' + countryOptions(D, P.country_code || "", "—") + '</select></div></div>' +
        '<div class="actions"><button class="btn gold" type="submit" id="pf-save">' + t("save") + '</button>' +
        '<button class="btn red" type="button" id="pf-out" style="margin-left:auto">' + t("logout") + '</button></div>' +
        '<div class="msg" id="m-pf"></div></form>' +
        '<div class="box" id="tg-box" style="max-width:640px;margin-top:14px"><div class="sec-t" style="margin-top:0">' + t("tg_t") + '</div><p class="muted" style="margin-top:6px">' + t("tg_d") + '</p><div id="tg-st"></div></div>';
      tgBox();
      $("#pf-out").onclick = function () { signOut(); location.href = "index.html"; };
      $("#f-pf").onsubmit = function (e) {
        e.preventDefault();
        var row = { full_name: clean($("#pf-name").value), company_name: clean($("#pf-company").value), phone: clean($("#pf-phone").value), country_code: $("#pf-country").value || null };
        var btn = $("#pf-save"); busy(btn, true);
        api("profiles?id=eq." + S.uid, { method: "PATCH", body: row, prefer: "return=representation" })
          .then(function (r) { P = r && r[0] || P; profileP = null; msg("#m-pf", t("saved"), "ok"); busy(btn, false); })
          .catch(function (err) { msg("#m-pf", errText(err)); busy(btn, false); });
      };
    }
  }

  // ========== ЗАПРОСЫ НА ЗАКУПКУ ==========
  function pageRequests() {
    var id = params().get("id");
    $("#rq-post").href = S ? "cabinet.html#new-rfq" : "login.html?mode=register&role=buyer&next=" + encodeURIComponent("cabinet.html#new-rfq");
    if (id) { $("#rq-feed").hidden = true; detail(id); return; }

    var q = $("#f-q"), fc = $("#f-country"), fk = $("#f-cat"), fo = $("#f-open");
    loadAll().then(function (d) {
      var m = maps(d);
      fc.innerHTML = countryOptions(d, "", t("f_all_c"));
      fk.innerHTML = catOptions(d, "", t("f_all_cat"));
      if (!HAS_DB) { $("#results").innerHTML = '<div class="empty">' + t("rq_none") + '</div>'; $("#count").textContent = ""; return; }
      api("rfqs?select=" + RFQ_FIELDS + "&status=in.(open,closed)&order=created_at.desc&limit=500").then(function (rows) {
        function norm(s) { return String(s || "").toLowerCase().replace(/ё/g, "е"); }
        rows.forEach(function (r) { r._h = norm([r.title, r.description, r.quantity, r.buyer_company].join(" ")); });
        function apply() {
          var words = norm(q.value).split(/\s+/).filter(Boolean);
          var list = rows.filter(function (r) {
            if (fo.checked && r.status !== "open") return false;
            if (fc.value && r.country_code !== fc.value) return false;
            if (fk.value && String(r.category_id) !== fk.value) return false;
            return words.every(function (w) { return r._h.indexOf(w) >= 0; });
          });
          $("#count").textContent = t("found") + ": " + list.length;
          $("#results").innerHTML = list.length ? list.map(function (r) { return rfqCard(r, m); }).join("") : '<div class="empty">' + t("nothing") + '</div>';
        }
        var timer;
        q.oninput = function () { clearTimeout(timer); timer = setTimeout(apply, 200); };
        fc.onchange = fk.onchange = fo.onchange = apply;
        $("#f-form").onsubmit = function (e) { e.preventDefault(); q.blur(); apply(); };
        $("#f-reset").onclick = function () { q.value = ""; fc.value = ""; fk.value = ""; fo.checked = true; apply(); };
        apply();
      }).catch(function (err) { $("#results").innerHTML = '<div class="msg err" style="display:block">' + esc(errText(err)) + '</div>'; });
    });
  }

  function detail(id) {
    var box = $("#rq-detail"); box.hidden = false;
    Promise.all([loadAll(), api("rfqs?select=" + RFQ_FIELDS + ",buyer_id&id=eq." + encodeURIComponent(id))]).then(function (r) {
      var d = r[0], m = maps(d), x = r[1] && r[1][0];
      if (!x) { box.innerHTML = '<a class="back" href="requests.html">' + t("rq_back") + '</a><div class="empty">' + t("rq_notfound") + '</div>'; return; }
      document.title = x.title + " — b2bcentralasia";
      var cat = m.k[x.category_id], ctry = m.c[x.country_code];
      box.innerHTML = '<a class="back" href="requests.html">' + t("rq_back") + '</a>' +
        '<div class="rfq-detail"><div class="panel">' +
          '<h1 class="h2" style="font-size:clamp(22px,4vw,30px)">' + esc(x.title) + ' ' + statusBadge(x.status) + '</h1>' +
          (x.description ? '<p class="sp-desc" style="margin-top:14px">' + esc(x.description) + '</p>' : "") +
          '<dl class="facts">' +
            (x.quantity ? '<dt>' + t("rq_qty") + '</dt><dd>' + esc(x.quantity) + '</dd>' : "") +
            (x.budget ? '<dt>' + t("rq_budget") + '</dt><dd>' + esc(x.budget) + '</dd>' : "") +
            (ctry ? '<dt>' + t("rq_country") + '</dt><dd>' + flag(x.country_code) + ' ' + esc(tr(ctry.name)) + '</dd>' : "") +
            (cat ? '<dt>' + t("rq_cat") + '</dt><dd>' + esc(cat.icon || "") + ' ' + esc(tr(cat.name)) + '</dd>' : "") +
            (x.deadline ? '<dt>' + t("rq_deadline") + '</dt><dd>' + fmtDate(x.deadline) + '</dd>' : "") +
            (x.buyer_company ? '<dt>' + t("rq_from") + '</dt><dd>' + esc(x.buyer_company) + '</dd>' : "") +
            '<dt>' + t("rq_posted") + '</dt><dd>' + fmtDate(x.created_at) + '</dd>' +
            '<dt>' + t("rq_responses") + '</dt><dd>' + (x.responses_count || 0) + '</dd>' +
          '</dl></div>' +
          '<div class="panel" id="respond"><h2>' + t("rq_respond_t") + '</h2><div class="loading">' + t("loading") + '</div></div>' +
        '</div>';
      respondBlock(x);
    }).catch(function (err) { box.innerHTML = '<div class="msg err" style="display:block">' + esc(errText(err)) + '</div>'; });
  }

  function respondBlock(x) {
    var el = $("#respond");
    function note(text, btnHref, btnText) {
      el.innerHTML = '<h2>' + t("rq_respond_t") + '</h2><p style="color:#3d4a5c">' + text + '</p>' +
        (btnHref ? '<div class="actions"><a class="btn gold" href="' + btnHref + '">' + btnText + '</a></div>' : "");
    }
    if (!S) { note(t("rq_need_login"), "login.html?next=" + encodeURIComponent("requests.html?id=" + x.id), t("login")); return; }
    if (x.buyer_id === S.uid) { note(t("rq_own"), "cabinet.html#rfqs", t("rq_goto_cab")); return; }
    myProfile().then(function (P) {
      if (!P || P.role !== "supplier") { note(t("rq_is_buyer")); return; }
      return Promise.all([
        api("suppliers?owner_id=eq." + S.uid + "&select=id,status"),
        api("rfq_responses?rfq_id=eq." + x.id + "&author_id=eq." + S.uid + "&select=*")
      ]).then(function (r) {
        var sup = r[0] && r[0][0], mine = r[1] && r[1][0];
        if (mine) {
          el.innerHTML = '<h2>' + t("rq_resp_your") + '</h2><div class="resp"><div class="r-meta">' +
            (mine.price ? '<span>' + t("rq_r_price") + ': <b>' + esc(mine.price) + '</b></span>' : "") +
            (mine.delivery_time ? '<span>' + t("rq_r_time") + ': <b>' + esc(mine.delivery_time) + '</b></span>' : "") +
            '<span>' + fmtDate(mine.created_at) + '</span></div><p>' + esc(mine.message) + '</p></div><div id="rs-deal"></div>';
          api("deals?select=id,num,status&response_id=eq." + mine.id + "&order=num.desc&limit=1").then(function (d) {
            if (d[0]) $("#rs-deal").innerHTML = '<div class="actions"><a class="btn gold" href="cabinet.html#deal-' + d[0].id + '">🤝 ' + t("dl_one") + ' №' + d[0].num + ' →</a>' + dealBadge(d[0].status) + '</div>';
          }).catch(function () {});
          return;
        }
        if (x.status !== "open") { note(t("rq_closed_note")); return; }
        if (!sup) { note(t("rq_need_company"), "cabinet.html#company", t("rq_goto_cab")); return; }
        if (sup.status !== "approved") { note(t("rq_need_approve"), "cabinet.html#company", t("rq_goto_cab")); return; }
        el.innerHTML = '<h2>' + t("rq_respond_t") + '</h2><form id="f-resp">' +
          '<div class="row2"><div><label class="f">' + t("rq_r_price") + '</label><input class="inp" id="rs-price" maxlength="80" placeholder="' + esc(t("rq_r_price_ph")) + '"></div>' +
          '<div><label class="f">' + t("rq_r_time") + '</label><input class="inp" id="rs-time" maxlength="80" placeholder="' + esc(t("rq_r_time_ph")) + '"></div></div>' +
          '<label class="f">' + t("rq_r_msg") + '</label><textarea class="inp" id="rs-msg" required minlength="2" maxlength="3000" placeholder="' + esc(t("rq_r_msg_ph")) + '"></textarea>' +
          '<div class="actions"><button class="btn gold block" type="submit" id="rs-send">' + t("rq_r_send") + '</button></div><div class="msg" id="m-rs"></div></form>';
        $("#f-resp").onsubmit = function (e) {
          e.preventDefault(); msg("#m-rs", "");
          var btn = $("#rs-send"); busy(btn, true, "…");
          api("rfq_responses", { method: "POST", body: { rfq_id: x.id, supplier_id: sup.id, price: clean($("#rs-price").value), delivery_time: clean($("#rs-time").value), message: $("#rs-msg").value.trim() } })
            .then(function () { el.innerHTML = '<h2>' + t("rq_respond_t") + '</h2><div class="msg ok">' + t("rq_r_sent") + '</div>'; })
            .catch(function (err) { msg("#m-rs", errText(err)); busy(btn, false); });
        };
      });
    }).catch(function (err) { el.innerHTML = '<div class="msg err" style="display:block">' + esc(errText(err)) + '</div>'; });
  }

  // ========== ТАРИФЫ ==========
  function pageTariffs() {
    siteSettings().then(function (o) { 
      $("#tf-price").innerHTML = (String(o.premium_price || "").trim() || t("tf_price_req")).split("·").map(function (v, i) { return '<' + (i ? "small" : "b") + '>' + esc(v.trim()) + '</' + (i ? "small" : "b") + '>'; }).join("");
    });
    var box = $("#tf-act");
    function note(text, href, label) { box.innerHTML = '<p>' + text + '</p>' + (href ? '<a class="btn gold block" href="' + href + '">' + label + '</a>' : ""); }
    if (!S) { note(t("tf_need_login"), "login.html?mode=register&role=supplier&next=tariffs.html", t("cta_sup2")); return; }
    myProfile().then(function (P) {
      if (!P || P.role !== "supplier") { note(t("tf_only_sup")); return; }
      return api("suppliers?owner_id=eq." + S.uid + "&select=*").then(function (r) {
        var s = r[0];
        if (!s || s.status !== "approved") { note(t("tf_need_company"), "cabinet.html#company", t("tab_company")); return; }
        return api("tariff_requests?select=id,months&status=eq.new&supplier_id=eq." + s.id).then(function (q) {
          var cur = isPrem(s) ? '<p class="msg ok">' + t("tf_active") + ' ' + fmtDate(s.premium_until) + '</p>' : "";
          if (q.length) { box.innerHTML = cur + '<p class="msg info">' + t("tf_wait") + '</p>'; siteSettings().then(function (o) { box.insertAdjacentHTML("beforeend", '<div class="foot-cont dark">' + contactLinks(o) + '</div>'); }); return; }
          box.innerHTML = cur + '<label class="f">' + t("tf_term") + '</label><select class="inp" id="tf-m"><option value="1">' + t("tf_m1") + '</option><option value="3">' + t("tf_m3") + '</option><option value="12">' + t("tf_m12") + '</option></select>' +
            '<div class="actions"><button class="btn gold block" id="tf-go">' + t(isPrem(s) ? "tf_extend" : "tf_get") + '</button></div><div class="hint">' + t("tf_how") + '</div><div class="msg" id="m-tf"></div>';
          $("#tf-go").onclick = function () {
            var b = this; busy(b, true, "…");
            api("tariff_requests", { method: "POST", body: { supplier_id: s.id, months: +$("#tf-m").value } }).then(pageTariffs).catch(function (err) { msg("#m-tf", errText(err)); busy(b, false); });
          };
        });
      });
    }).catch(function (err) { box.innerHTML = '<div class="msg err">' + esc(errText(err)) + '</div>'; });
  }

  // ========== ЧАСТЫЕ ВОПРОСЫ ==========
  function pageFaq() {
    $("#faq").innerHTML = (T[lang].faq || T.ru.faq).map(function (x) { return '<details class="box faq"><summary>' + esc(x[0]) + '</summary><p>' + esc(x[1]) + '</p></details>'; }).join("");
    siteSettings().then(function (o) { var h = contactLinks(o); if (h) $("#faq").insertAdjacentHTML("beforeend", '<div class="box"><b style="color:var(--navy)">' + t("faq_more") + '</b><div class="foot-cont dark">' + h + '</div></div>'); });
  }

  // ========== «СКОРО» ==========
  function pageSoon() {
    if (params().get("p") === "tariffs") { location.replace("tariffs.html"); return; }
    var k = { tenders: "nav_tenders", plans: "nav_plans", prices: "nav_prices", tariffs: "nav_tariffs" }[params().get("p")];
    if (k) { $("#soon-title").textContent = t(k) + " — " + t("soon_tag").toLowerCase(); document.title = t(k) + " — b2bcentralasia"; }
  }

  // ---------- СТАРТ ----------
  document.addEventListener("DOMContentLoaded", function () {
    var page = document.body.dataset.page;
    renderChrome(page);
    ({ home: pageHome, catalog: pageCatalog, supplier: pageSupplier, login: pageLogin, cabinet: pageCabinet, requests: pageRequests, tariffs: pageTariffs, faq: pageFaq, soon: pageSoon }[page] || function () {})();
  });
})();
