/*
 * i18n.js — English / Spanish (Latin America) / Danish for the Atlas (v5.2).
 *
 * English is the source text everywhere; i18n/strings.js maps each English string to its
 * translations. Three ways text gets translated:
 *   - static HTML: AtlasI18n.apply(root) walks the page. An element whose whole (normalised)
 *     innerHTML is a known string is replaced at once — that keeps <b>, <a> and <em> inside a
 *     paragraph in the right place; otherwise each text node and the title / placeholder /
 *     aria-label attributes are looked up on their own;
 *   - code: T("English with {n} placeholders", {n: 3});
 *   - engine messages (built in English by the pure modules, which the Node tests check):
 *     tw(msg) tries an exact match, then the regex patterns in strings.js.
 * Data objects (event names, lever texts, tutorial steps) are translated in place at load
 * with localize(obj, fields).
 *
 * Language: ?lang=es|da|en, else the saved choice, else the browser language, else English.
 * Numbers follow the language (Danish 1.234,5; Latin American Spanish 1,234.5).
 */
(function (root) {
  "use strict";
  var LANGS = { en: { locale: "en-US", name: "English" }, es: { locale: "es-419", name: "Español" }, da: { locale: "da-DK", name: "Dansk" } };
  var KEY = "atlas-lang";

  function detect() {
    var q = /[?&]lang=(en|es|da)\b/.exec(root.location ? root.location.search : "");
    if (q) { try { root.localStorage.setItem(KEY, q[1]); } catch (e) { /* storage blocked */ } return q[1]; }
    try { var s = root.localStorage.getItem(KEY); if (LANGS[s]) return s; } catch (e) { /* storage blocked */ }
    var nav = (root.navigator && (root.navigator.language || "")).toLowerCase();
    if (/^es\b/.test(nav)) return "es";
    if (/^(da|nb|no|nn)\b/.test(nav)) return "da";
    return "en";
  }
  var lang = typeof window !== "undefined" ? detect() : "en";
  var locale = LANGS[lang].locale;

  // ---- dictionary
  var MAP = {}, PATTERNS = [];
  var norm = function (s) { return String(s).replace(/\s+/g, " ").trim(); };
  function load() {
    var src = root.ATLAS_STRINGS;
    if (!src || lang === "en") return;
    var col = lang === "es" ? 1 : 2;
    (src.strings || []).forEach(function (row) { if (row[col]) MAP[norm(row[0])] = row[col]; });
    (src.patterns || []).forEach(function (row) { if (row[col]) PATTERNS.push([row[0], row[col]]); });
  }
  load();

  function fill(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
  }
  function T(en, vars) {
    var hit = lang === "en" ? null : MAP[norm(en)];
    if (hit != null) { var m = /^(\s*)[\s\S]*?(\s*)$/.exec(String(en)); hit = m[1] + hit + m[2]; }
    return fill(hit != null ? hit : en, vars);
  }
  function has(en) { return lang !== "en" && MAP[norm(en)] != null; }
  // engine messages: exact, then every matching pattern in order (regex source, replacement
  // with $1…; a captured group that is itself a known string is translated too)
  function tw(msg) {
    if (msg == null || lang === "en") return msg;
    var s = String(msg), k = norm(s);
    if (MAP[k] != null) return MAP[k];
    for (var i = 0; i < PATTERNS.length; i++) {
      var re = new RegExp(PATTERNS[i][0]);
      if (re.test(s)) {
        var rep = PATTERNS[i][1];
        s = s.replace(re, function () {
          var g = arguments;
          return rep.replace(/\$(\d)/g, function (m, n) { var v = g[+n]; return v == null ? "" : (MAP[norm(v)] != null ? MAP[norm(v)] : v); });
        });
      }
    }
    return s;
  }

  // ---- static page
  var SKIP = { SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, TEXTAREA: 1, SVG: 1, svg: 1, NOSCRIPT: 1 };
  var ATTRS = ["title", "placeholder", "aria-label", "alt"];
  function apply(rootEl) {
    if (lang === "en" || typeof document === "undefined") return;
    rootEl = rootEl || document.body;
    (function walk(node) {
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          var raw = c.nodeValue, k = norm(raw);
          if (k && MAP[k] != null) c.nodeValue = raw.match(/^\s*/)[0] + MAP[k] + raw.match(/\s*$/)[0];
          continue;
        }
        if (c.nodeType !== 1 || SKIP[c.tagName] || c.hasAttribute("data-no-i18n")) continue;
        ATTRS.forEach(function (a) { var v = c.getAttribute(a); if (v && MAP[norm(v)] != null) c.setAttribute(a, MAP[norm(v)]); });
        if (c.children.length && !c.querySelector("input,select,textarea,button,canvas,svg,[id]")) {
          var key = norm(c.innerHTML);
          if (MAP[key] != null) { c.innerHTML = MAP[key]; continue; }
        }
        walk(c);
      }
    })(rootEl);
  }
  function applyHead() {
    if (lang === "en" || typeof document === "undefined") return;
    document.documentElement.setAttribute("lang", lang === "es" ? "es-419" : "da");
    document.title = T(document.title);
    var md = document.querySelector('meta[name="description"]');
    if (md) md.setAttribute("content", T(md.getAttribute("content")));
  }

  // ---- data objects in place
  function localize(obj, fields) {
    if (lang === "en" || !obj) return obj;
    (function go(o) {
      if (Array.isArray(o)) { o.forEach(function (x, i) { if (typeof x === "string") { if (has(x)) o[i] = T(x); } else go(x); }); return; }
      if (!o || typeof o !== "object") return;
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (typeof v === "string") { if (fields.indexOf(k) >= 0 && has(v)) o[k] = T(v); }
        else if (typeof v === "object") go(v);
      });
    })(obj);
    return obj;
  }

  // ---- numbers
  var nfCache = {};
  function num(x, d) {
    if (x == null || !isFinite(x)) return "—";
    d = d == null ? 0 : d;
    var k = d, f = nfCache[k] || (nfCache[k] = new Intl.NumberFormat(locale, { minimumFractionDigits: d, maximumFractionDigits: d }));
    return f.format(x);
  }
  function int(x) { return num(Math.round(x), 0); }
  function pct(x, d) { return x == null || !isFinite(x) ? "—" : num(x * 100, d || 0) + (lang === "da" ? " %" : "%"); }
  // compact money: $194M / US$194 M / 194 mio. $
  function money(n, signed) {
    if (n == null || !isFinite(n)) return "—";
    var s = n < 0 ? "−" : signed ? "+" : "", a = Math.abs(n), v, u, d;
    if (a >= 1e9) { v = a / 1e9; d = 2; u = { en: "B", es: " mil M", da: " mia." }[lang]; }
    else if (a >= 1e6) { v = a / 1e6; d = a >= 1e8 ? 0 : 1; u = { en: "M", es: " M", da: " mio." }[lang]; }
    else if (a >= 1e3) { v = a / 1e3; d = 0; u = { en: "k", es: " mil", da: " t." }[lang]; }
    else { v = Math.round(a); d = 0; u = ""; }
    var body = num(v, d) + u;
    return lang === "da" ? s + body + " $" : lang === "es" ? s + "US$" + body : s + "$" + body;
  }

  // ---- language picker (a <select> wherever an element with id lang-pick exists)
  function picker(el) {
    if (!el) return;
    el.innerHTML = Object.keys(LANGS).map(function (k) { return '<option value="' + k + '"' + (k === lang ? " selected" : "") + ">" + LANGS[k].name + "</option>"; }).join("");
    el.addEventListener("change", function () {
      try { root.localStorage.setItem(KEY, el.value); } catch (e) { /* storage blocked */ }
      var u = new URL(root.location.href); u.searchParams.set("lang", el.value);
      root.location.href = u.toString();
    });
  }

  var api = { lang: lang, locale: locale, LANGS: LANGS, T: T, tw: tw, has: has, apply: apply, applyHead: applyHead, localize: localize, num: num, int: int, pct: pct, money: money, picker: picker, _map: MAP };
  root.AtlasI18n = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
