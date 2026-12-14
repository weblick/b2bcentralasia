/* b2bcentralasia — общий код сайта (этап 2: вход, кабинеты, товары, запросы) */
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
  var cache = null;
  function loadAll() {
    if (cache) return cache;
    if (!HAS_DB) { cache = Promise.resolve(DEMO); return cache; }
    cache = Promise.all([
      api("countries?select=code,name,sort&order=sort"),
      api("categories?select=id,slug,name,icon,sort&order=sort"),
      api("suppliers?select=id,slug,name,country_code,city,category_id,description,logo_url,phone,email,telegram,whatsapp,instagram,website,is_verified,is_test&status=eq.approved&order=is_verified.desc,name&limit=2000"),
      api("products?select=supplier_id,name,hs_code&is_active=eq.true&limit=10000").catch(function () { return []; })
    ]).then(function (r) { return { countries: r[0], categories: r[1], suppliers: r[2], products: r[3] }; })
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
  var LOGO_SVG = '<svg viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="lgG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1cd84"/><stop offset="1" stop-color="#c8963f"/></linearGradient></defs>' +
    '<path d="M20 3l14.5 8.4v17.2L20 37 5.5 28.6V11.4z" fill="none" stroke="url(#lgG)" stroke-width="2.4" stroke-linejoin="round"/>' +
    '<path d="M20 11l7.8 4.5v9L20 29l-7.8-4.5v-9z" fill="url(#lgG)"/><path d="M20 11v18M12.2 15.5l15.6 9M27.8 15.5l-15.6 9" stroke="#0b1a36" stroke-width="1.3" stroke-opacity=".55"/></svg>';
  var LOGO_TXT = '<span class="lg-t"><b>B2B</b><i>Central Asia</i></span>';

  // силуэты городов для карточек стран (без внешних фото)
  var SKY = '<defs><radialGradient id="sun{c}" cx="50%" cy="100%" r="70%"><stop offset="0" stop-color="#ffd98a" stop-opacity=".9"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient></defs><ellipse cx="100" cy="165" rx="140" ry="70" fill="url(#sun{c})"/>';
  var WIN = function (pts) { return '<g fill="#ffd98a" fill-opacity=".85">' + pts.map(function (q) { return '<rect x="' + q[0] + '" y="' + q[1] + '" width="3" height="2.4"/>'; }).join("") + '</g>'; };
  var COUNTRY_ART = {
    KZ: SKY.replace(/\{c\}/g, "KZ") +
      '<path d="M0 165v-34h18v-12h14v18h12v-26h16v40h10V120h22v45z" fill="#0d2148"/>' +
      '<path d="M130 165v-44h16v-16h14v26h14v-14h26v48z" fill="#0d2148"/>' +
      '<path d="M96 165l3-78h2l3 78z" fill="#0b1a36"/><path d="M92 92q8-14 16 0l-2 10h-12z" fill="#0b1a36"/>' +
      '<circle cx="100" cy="68" r="13" fill="#f1cd84"/><circle cx="100" cy="68" r="13" fill="none" stroke="#0b1a36" stroke-width="1.5"/>' +
      '<path d="M88 60q-8-10-4-22M112 60q8-10 4-22M92 58q-2-14 8-24M108 58q2-14-8-24" stroke="#0b1a36" stroke-width="2.2" fill="none"/>' +
      WIN([[22,128],[48,134],[64,126],[78,140],[136,130],[150,116],[178,140],[186,152]]),
    KG: SKY.replace(/\{c\}/g, "KG") +
      '<path d="M0 120l30-38 22 22 34-50 30 40 24-24 30 34 30-30v91H0z" fill="#20406f"/>' +
      '<path d="M52 104l34-50 13 17-10 8-8-6-9 12zM140 98l24-24 13 15-9 4-7-6z" fill="#e8eef8"/>' +
      '<path d="M0 165v-24h20v-8h18v14h16v-20h22v38zM120 165v-30h20v-10h16v18h14v-12h30v34z" fill="#0b1a36"/>' +
      '<path d="M98 165v-40h6v40z" fill="#0b1a36"/><path d="M104 127h18l-4 5 4 5h-18z" fill="#c8453a"/>' +
      WIN([[26,148],[44,152],[60,144],[128,142],[146,132],[176,150],[188,146]]),
    TJ: SKY.replace(/\{c\}/g, "TJ") +
      '<path d="M0 165v-26h24v-10h20v36zM150 165v-32h18v-8h32v40z" fill="#0d2148"/>' +
      '<path d="M62 165V96h76v69h-18v-34a20 20 0 0 0-40 0v34z" fill="#0b1a36"/>' +
      '<path d="M60 96h80v-8H60z" fill="#0b1a36"/><path d="M84 88l16-20 16 20z" fill="#f1cd84"/><path d="M95 70h10l-5-8z" fill="#f1cd84"/>' +
      '<path d="M97 165v-30h6v30z" fill="#f1cd84" fill-opacity=".8"/>' +
      '<path d="M170 165V40h2v125z" fill="#0b1a36"/><path d="M172 40h20v12h-20z" fill="#c8453a"/><path d="M172 46h20v2h-20z" fill="#fff"/>' +
      WIN([[8,146],[30,140],[156,140],[186,146],[70,110],[126,110]]),
    TM: SKY.replace(/\{c\}/g, "TM") +
      '<path d="M0 165v-28h30v-12h20v40zM140 165v-36h24v-8h36v44z" fill="#0d2148"/>' +
      '<path d="M60 165v-24q0-18 20-18t20 18v24zM110 165v-20q0-14 15-14t15 14v20z" fill="#e9edf5"/>' +
      '<path d="M94 165l4-112h4l4 112z" fill="#e9edf5"/><path d="M90 60q10-22 20 0z" fill="#f1cd84"/><path d="M99 38h2v16h-2z" fill="#f1cd84"/>' +
      '<path d="M60 165h80v-4H60z" fill="#0b1a36"/>' +
      WIN([[8,146],[36,134],[150,140],[176,136],[190,150]]),
    UZ: SKY.replace(/\{c\}/g, "UZ") +
      '<path d="M0 165v-30h16v-14h18v44z" fill="#0d2148"/><path d="M170 165v-40h30v40z" fill="#0d2148"/>' +
      '<path d="M40 165V82l12-6 12 6v83z" fill="#0b1a36"/>' +
      '<path d="M70 165V34l14-10 14 10v131z" fill="#0b1a36"/><path d="M84 24v-12" stroke="#0b1a36" stroke-width="2"/>' +
      '<path d="M104 165V60h22v105zM130 165V60h22v105z" fill="#0b1a36"/><path d="M104 74h48v6h-48z" fill="#0b1a36"/>' +
      '<path d="M156 165V96l10-8 10 8v69z" fill="#0b1a36"/>' +
      '<path d="M76 40v120M92 40v120" stroke="#f1cd84" stroke-opacity=".35" stroke-width="1"/>' +
      WIN([[44,92],[56,104],[46,124],[74,50],[88,64],[76,84],[90,102],[78,122],[86,140],[108,70],[116,92],[110,118],[134,68],[142,100],[136,130],[160,104],[168,128],[6,142],[24,132],[178,136]])
  };
  var COUNTRY_PHOTO = { KZ: "kz", KG: "kg", TJ: "tj", TM: "tm", UZ: "uz" };
  function countryArt(code) {
    if (COUNTRY_PHOTO[code]) return '<img src="country-' + COUNTRY_PHOTO[code] + '.webp" alt="" loading="lazy" decoding="async">';
    return '<svg viewBox="0 0 200 165" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' + (COUNTRY_ART[code] || "") + '</svg>';
  }

  var NAV = [
    ["catalog", "catalog.html", "nav_catalog"],
    ["requests", "requests.html", "nav_requests"],
    ["tenders", "soon.html?p=tenders", "nav_tenders"],
    ["plans", "soon.html?p=plans", "nav_plans"],
    ["prices", "soon.html?p=prices", "nav_prices"],
    ["tariffs", "soon.html?p=tariffs", "nav_tariffs"]
  ];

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
            NAV.map(function (n) {
              var on = page === n[0] || (page === "soon" && soonP === n[0]);
              return '<a href="' + n[1] + '"' + (on ? ' class="on"' : "") + '>' + t(n[2]) + '</a>';
            }).join("") +
            '<div class="m-auth">' + authHtml + '</div>' +
          '</nav>' +
          '<div class="head-right">' +
            '<div class="langs" role="group" aria-label="Language">' +
              LANGS.map(function (l) { return '<button data-lang="' + l + '"' + (l === lang ? ' class="on"' : "") + '>' + (l === "zh" ? "中文" : l.toUpperCase()) + '</button>'; }).join("") +
            '</div>' + authHtml +
            '<button class="burger" id="burger" aria-label="Menu"><i></i><i></i><i></i></button>' +
          '</div>' +
        '</div>';
      $$("[data-lang]", head).forEach(function (b) {
        b.onclick = function () {
          try { localStorage.setItem("lang", b.dataset.lang); } catch (e) {}
          var p = params(); p.delete("lang");
          var qs = p.toString();
          location.href = location.pathname + (qs ? "?" + qs : "") + location.hash;
        };
      });
      $$("[data-logout]", head).forEach(function (a) { a.onclick = function (e) { e.preventDefault(); signOut(); location.href = "index.html"; }; });
      $("#burger").onclick = function () { document.body.classList.toggle("menu-open"); };
      $("#nav").onclick = function (e) { if (e.target.tagName === "A") document.body.classList.remove("menu-open"); };
    }
    var foot = $("#site-footer");
    if (foot) {
      foot.innerHTML =
        '<div class="orn-line"></div>' +
        '<div class="wrap foot-row">' +
          '<a class="logo" href="index.html">' + LOGO_SVG + LOGO_TXT + '</a>' +
          '<div class="foot-links"><a href="catalog.html">' + t("nav_catalog") + '</a><a href="requests.html">' + t("nav_requests") + '</a>' +
            '<a href="' + (S ? "cabinet.html" : "login.html") + '">' + (S ? t("cabinet") : t("login")) + '</a></div>' +
          '<p>© ' + new Date().getFullYear() + ' b2bcentralasia. ' + t("footer_rights") + '</p>' +
        '</div>';
    }
    document.documentElement.lang = lang === "zh" ? "zh-CN" : lang;
    applyT(document);
  }
  function applyT(root) {
    $$("[data-t]", root).forEach(function (el) { el.innerHTML = t(el.dataset.t); });
    $$("[data-tph]", root).forEach(function (el) { el.placeholder = t(el.dataset.tph); });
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
    return '<a class="s-card" href="supplier.html?s=' + encodeURIComponent(s.slug) + '" style="--c:' + (COUNTRY_DOT[s.country_code] || "#d6a446") + '">' +
      '<div class="s-top">' + logoHtml(s) +
        '<div class="s-meta"><h3>' + esc(s.name) + '</h3>' +
        '<div class="s-loc">' + (COUNTRY_FLAG[s.country_code] || "") + ' ' + esc(ctry ? tr(ctry.name) : s.country_code) + (s.city ? " · " + esc(s.city) : "") + '</div></div>' +
      '</div>' +
      (extra ? '<div class="p-meta">' + extra + '</div>' : "") +
      '<p class="s-desc">' + esc(tr(s.description)) + '</p>' +
      '<div class="s-foot">' +
        (cat ? '<span class="chip">' + esc(cat.icon || "") + ' ' + esc(tr(cat.name)) + '</span>' : "") +
        (s.is_verified ? '<span class="ver">✓ ' + t("verified") + '</span>' : "") +
        (s.is_test ? '<span class="test">' + t("test_tag") + '</span>' : "") +
      '</div></a>';
  }
  function statusBadge(st) { return '<span class="badge-st ' + esc(st) + '">' + t("st_" + st) + '</span>'; }
  function rfqCard(r, m) {
    var cat = m && m.k[r.category_id], ctry = m && m.c[r.country_code];
    return '<a class="rfq" href="requests.html?id=' + r.id + '">' +
      '<div><h3>' + esc(r.title) + ' ' + (r.status !== "open" ? statusBadge(r.status) : "") + '</h3></div>' +
      '<div class="r-side"><b>' + (r.responses_count || 0) + '</b>' + t("rq_resp_n") + '</div>' +
      (r.description ? '<p class="r-desc">' + esc(r.description) + '</p>' : "") +
      '<div class="r-meta">' +
        (r.quantity ? '<span>' + t("rq_qty") + ': <b>' + esc(r.quantity) + '</b></span>' : "") +
        (r.budget ? '<span>' + t("rq_budget") + ': <b>' + esc(r.budget) + '</b></span>' : "") +
        (ctry ? '<span>' + (COUNTRY_FLAG[r.country_code] || "") + ' ' + esc(tr(ctry.name)) + '</span>' : "") +
        (cat ? '<span>' + esc(cat.icon || "") + ' ' + esc(tr(cat.name)) + '</span>' : "") +
        (r.deadline ? '<span>' + t("rq_until") + ': <b>' + fmtDate(r.deadline) + '</b></span>' : "") +
        '<span>' + fmtDate(r.created_at) + '</span>' +
      '</div></a>';
  }
  var RFQ_FIELDS = "id,title,description,category_id,country_code,quantity,budget,deadline,status,responses_count,buyer_company,created_at";

  function companiesWord(n) {
    if (lang === "ru") { var a = n % 10, b = n % 100; return a === 1 && b !== 11 ? "компания" : a >= 2 && a <= 4 && (b < 12 || b > 14) ? "компании" : "компаний"; }
    if (lang === "en") return n === 1 ? "company" : "companies";
    return t("companies");
  }

  // ========== ГЛАВНАЯ ==========
  function pageHome() {
    $("#hero-search").onsubmit = function (e) {
      e.preventDefault();
      var q = $("#hero-q").value.trim();
      location.href = "catalog.html" + (q ? "?q=" + encodeURIComponent(q) : "");
    };
    loadAll().then(function (d) {
      var m = maps(d), count = {};
      d.suppliers.forEach(function (s) { count[s.country_code] = (count[s.country_code] || 0) + 1; });
      $("#st-s").textContent = d.suppliers.length;
      $("#st-v").textContent = d.suppliers.filter(function (s) { return s.is_verified; }).length;
      var cities = t("cities");
      var sorted = d.countries.slice().sort(function (a, b) { return tr(a.name).localeCompare(tr(b.name), LOCALE); });
      $("#countries-grid").innerHTML = sorted.map(function (c) {
        return '<a class="cx" href="catalog.html?country=' + c.code + '" style="--c:' + (COUNTRY_COLOR[c.code] || "#d6a446") + '">' +
          '<div class="cx-art">' + countryArt(c.code) + '</div>' +
          '<div class="cx-body"><b>' + esc(tr(c.name)) + '</b><small>' + esc((cities && cities[c.code]) || "") + '</small>' +
          '<small>' + (count[c.code] || 0) + ' ' + companiesWord(count[c.code] || 0) + '</small>' +
          '<span class="cx-go">' + t("go") + ' →</span></div></a>';
      }).join("");
      var fl = $("#hx-flags");
      if (fl) fl.innerHTML = sorted.map(function (c) {
        return '<a href="catalog.html?country=' + c.code + '"><span>' + (COUNTRY_FLAG[c.code] || "") + '</span>' + esc(tr(c.name)) + '</a>';
      }).join("");
      $("#cats-grid").innerHTML = d.categories.map(function (k) {
        return '<a class="k-card" href="catalog.html?cat=' + encodeURIComponent(k.slug) + '"><span>' + esc(k.icon || "•") + '</span>' + esc(tr(k.name)) + '</a>';
      }).join("");
      var feat = d.suppliers.filter(function (s) { return s.is_verified; }).slice(0, 6);
      $("#feat-sec").hidden = !feat.length;
      $("#feat-grid").innerHTML = feat.map(function (s) { return card(s, m); }).join("");
      demoNotice();
      if (!HAS_DB) return;
      api("rfqs?select=" + RFQ_FIELDS + "&status=eq.open&order=created_at.desc&limit=4").then(function (rows) {
        $("#st-r").textContent = rows.length >= 4 ? "4+" : rows.length;
        if (!rows.length) return;
        $("#rfq-sec").hidden = false;
        $("#rfq-home").innerHTML = rows.map(function (r) { return rfqCard(r, m); }).join("");
      }).catch(function () {});
      api("rfqs?select=id&status=eq.open", { prefer: "count=exact" }).then(function (rows) { $("#st-r").textContent = rows.length; }).catch(function () {});
    });
  }

  // ========== КАТАЛОГ ==========
  function pageCatalog() {
    var p = params();
    var q = $("#f-q"), fc = $("#f-country"), fk = $("#f-cat"), fv = $("#f-ver");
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
        var cc = fc.value, kid = fk.value ? slugToId[fk.value] : null, ver = fv.checked;
        var list = [];
        d.suppliers.forEach(function (s) {
          if (cc && s.country_code !== cc) return;
          if (kid && s.category_id !== kid) return;
          if (ver && !s.is_verified) return;
          var all = s._h + " " + s._ph;
          if (!words.every(function (w) { return hit(all, w); })) return;
          var extra = "";
          if (words.length && !words.every(function (w) { return hit(s._h, w); })) {
            var pm = s._prods.filter(function (x) { var h = norm(x.name + " " + (x.hs_code || "")); return words.some(function (w) { return hit(h, w); }); })[0];
            if (pm) extra = t("match_product") + ': <b>' + esc(pm.name) + '</b>' + (pm.hs_code ? ' <span class="hs">' + esc(pm.hs_code) + '</span>' : "");
          }
          list.push(card(s, m, extra));
        });
        $("#count").textContent = t("found") + ": " + list.length;
        $("#results").innerHTML = list.length ? list.join("") : '<div class="empty">' + t("nothing") + '</div>';
        var np = new URLSearchParams();
        if (q.value.trim()) np.set("q", q.value.trim());
        if (cc) np.set("country", cc);
        if (fk.value) np.set("cat", fk.value);
        if (ver) np.set("verified", "1");
        var qs = np.toString();
        history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
      }
      var timer;
      q.oninput = function () { clearTimeout(timer); timer = setTimeout(apply, 200); };
      fc.onchange = fk.onchange = fv.onchange = apply;
      $("#f-form").onsubmit = function (e) { e.preventDefault(); q.blur(); apply(); };
      $("#f-reset").onclick = function () { q.value = ""; fc.value = ""; fk.value = ""; fv.checked = false; apply(); };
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
  function pageSupplier() {
    var slug = params().get("s");
    loadAll().then(function (d) {
      var m = maps(d);
      var s = d.suppliers.filter(function (x) { return x.slug === slug; })[0];
      var box = $("#sp");
      if (!s) { box.innerHTML = '<div class="empty">' + t("sp_notfound") + '<br><br><a class="btn" href="catalog.html">' + t("sp_back") + '</a></div>'; return; }
      var cat = m.k[s.category_id], ctry = m.c[s.country_code];
      document.title = s.name + " — b2bcentralasia";
      box.innerHTML =
        '<a class="back" href="catalog.html">' + t("sp_back") + '</a>' +
        '<div class="sp-head" style="--c:' + (COUNTRY_DOT[s.country_code] || "#d6a446") + '">' + logoHtml(s, true) +
          '<div><h1>' + esc(s.name) + '</h1><div class="sp-tags">' +
            (s.is_verified ? '<span class="ver">✓ ' + t("verified") + '</span>' : "") +
            (cat ? '<span class="chip">' + esc(cat.icon || "") + ' ' + esc(tr(cat.name)) + '</span>' : "") +
            (s.is_test ? '<span class="test">' + t("test_tag") + '</span>' : "") +
          '</div></div></div>' +
        '<div class="sp-grid">' +
          '<div class="panel"><h2>' + t("sp_about") + '</h2><p class="sp-desc">' + (esc(tr(s.description)) || t("sp_nodesc")) + '</p>' +
            '<dl class="facts"><dt>' + t("sp_country") + '</dt><dd>' + (COUNTRY_FLAG[s.country_code] || "") + ' ' + esc(ctry ? tr(ctry.name) : s.country_code) + '</dd>' +
              (s.city ? '<dt>' + t("sp_city") + '</dt><dd>' + esc(s.city) + '</dd>' : "") +
              (cat ? '<dt>' + t("sp_cat") + '</dt><dd>' + esc(tr(cat.name)) + '</dd>' : "") + '</dl></div>' +
          '<div class="panel"><h2>' + t("sp_contacts") + '</h2><div class="cbtns">' + contactBtns(s) + '</div></div>' +
        '</div><div id="sp-products"></div>';
      if (HAS_DB && s.id) {
        api("products?select=*&supplier_id=eq." + s.id + "&is_active=eq.true&order=sort,created_at").then(function (rows) {
          if (!rows || !rows.length) return;
          $("#sp-products").innerHTML = '<h2 class="h2" style="margin:34px 0 16px">' + t("sp_products") + '</h2><div class="products">' + rows.map(productCard).join("") + '</div>';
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
    var D, M, P, SUP = null;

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
      tabs.push(["rfqs", "tab_rfqs"], ["profile", "tab_profile"]);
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
      fromHash();
    }
    function fromHash() {
      var h = location.hash.replace("#", "");
      var valid = tabsFor().map(function (x) { return x[0]; });
      if (h === "new-rfq") { open("rfqs", true); return; }
      open(valid.indexOf(h) >= 0 ? h : valid[0]);
    }
    function go(tab) { if (location.hash !== "#" + tab) location.hash = tab; else open(tab); }
    function open(tab, newRfq) {
      $$("#ctabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === tab); });
      var body = $("#tab-body");
      body.innerHTML = '<div class="loading">' + t("loading") + '</div>';
      ({ company: tabCompany, products: tabProducts, responses: tabResponses, rfqs: tabRfqs, profile: tabProfile }[tab])(body, newRfq);
    }

    // ----- Компания -----
    function statusBox() {
      var st = SUP ? SUP.status : "none";
      var html = '<div class="status-box ' + st + '"><b>' + t("cs_" + st + "_t") + '</b>' + t("cs_" + st + "_d");
      if (st === "rejected" && SUP.reject_reason) html += '<div style="margin-top:6px"><b style="display:inline">' + t("cs_reason") + '</b> ' + esc(SUP.reject_reason) + '</div>';
      if (st === "approved") html += '<div style="margin-top:8px"><a style="font-weight:700;text-decoration:underline" href="supplier.html?s=' + encodeURIComponent(SUP.slug) + '">' + t("cs_view") + '</a></div>';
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

    // ----- Мои ответы (поставщик) -----
    function tabResponses(body) {
      api("rfq_responses?select=*,rfqs(id,title,status,buyer_company,quantity)&author_id=eq." + S.uid + "&order=created_at.desc").then(function (rows) {
        if (!rows.length) { body.innerHTML = '<div class="empty">' + t("rs_none") + '<br><br><a class="btn" href="requests.html">' + t("rs_go") + '</a></div>'; return; }
        body.innerHTML = '<div class="stack">' + rows.map(function (x) {
          var r = x.rfqs;
          return '<div class="resp"><div class="resp-head">' +
            (r ? '<a href="requests.html?id=' + r.id + '">' + esc(r.title) + '</a> ' + statusBadge(r.status) : '<span class="muted">' + t("rs_removed") + '</span>') +
            '<span class="muted" style="font-size:13px">' + fmtDate(x.created_at) + '</span></div>' +
            '<div class="r-meta">' + (x.price ? '<span>' + t("rq_r_price") + ': <b>' + esc(x.price) + '</b></span>' : "") +
              (x.delivery_time ? '<span>' + t("rq_r_time") + ': <b>' + esc(x.delivery_time) + '</b></span>' : "") +
              (r && r.buyer_company ? '<span>' + t("rq_from") + ': <b>' + esc(r.buyer_company) + '</b></span>' : "") + '</div>' +
            '<p>' + esc(x.message) + '</p></div>';
        }).join("") + '</div>';
      }).catch(function (err) { body.innerHTML = '<div class="msg err" style="display:block">' + esc(errText(err)) + '</div>'; });
    }

    // ----- Мои запросы -----
    function tabRfqs(body, openNew) {
      api("rfqs?select=" + RFQ_FIELDS + "&buyer_id=eq." + S.uid + "&order=created_at.desc").then(function (rows) {
        var ids = rows.map(function (r) { return r.id; });
        var respP = ids.length ? api("rfq_responses?select=*,suppliers(name,slug,phone,email,telegram,whatsapp,instagram,website,is_verified,country_code,city)&rfq_id=in.(" + ids.join(",") + ")&order=created_at.desc") : Promise.resolve([]);
        return respP.then(function (resp) {
          var by = {};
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
                      '<span>' + (COUNTRY_FLAG[s.country_code] || "") + ' ' + esc(s.city || "") + '</span><span>' + fmtDate(x.created_at) + '</span></div>' +
                    '<p>' + esc(x.message) + '</p><div class="cbtns">' + contactBtns(s) + '</div></div>';
                }).join("") : '<div class="muted" style="font-size:14px">' + t("rq_no_resp") + '</div>') + '</div>' +
                (r.status !== "hidden" ? '<div class="actions"><button class="btn ghost sm" data-toggle="' + r.id + '" data-st="' + r.status + '">' + t(r.status === "open" ? "rq_close" : "rq_reopen") + '</button>' +
                  '<button class="btn red sm" data-del="' + r.id + '">' + t("del") + '</button></div>' : "") +
              '</div>';
            }).join("") : '<div class="empty">' + t("rq_none") + '</div>') + '</div>';
          $("#rq-new").onclick = function () { rfqForm(); };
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
        '<div class="msg" id="m-pf"></div></form>';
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
            (ctry ? '<dt>' + t("rq_country") + '</dt><dd>' + (COUNTRY_FLAG[x.country_code] || "") + ' ' + esc(tr(ctry.name)) + '</dd>' : "") +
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
            '<span>' + fmtDate(mine.created_at) + '</span></div><p>' + esc(mine.message) + '</p></div>';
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

  // ========== «СКОРО» ==========
  function pageSoon() {
    var k = { tenders: "nav_tenders", plans: "nav_plans", prices: "nav_prices", tariffs: "nav_tariffs" }[params().get("p")];
    if (k) { $("#soon-title").textContent = t(k) + " — " + t("soon_tag").toLowerCase(); document.title = t(k) + " — b2bcentralasia"; }
  }

  // ---------- СТАРТ ----------
  document.addEventListener("DOMContentLoaded", function () {
    var page = document.body.dataset.page;
    renderChrome(page);
    ({ home: pageHome, catalog: pageCatalog, supplier: pageSupplier, login: pageLogin, cabinet: pageCabinet, requests: pageRequests, soon: pageSoon }[page] || function () {})();
  });
})();
