// Translations (v5.2): every string the code asks for exists in Spanish and Danish, and
// translations keep their {placeholders} and HTML tags.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const A = path.join(__dirname, "..");
const S = require("../i18n/strings.js");
const norm = s => String(s).replace(/\s+/g, " ").trim();
const keys = new Map(S.strings.map(r => [norm(r[0]), r]));

// string literals in the first argument of every T(...) call (balanced brackets)
function tKeys(src) {
  const out = [], re = /(?<![\w.$])T\(/g; let m;
  while ((m = re.exec(src))) {
    let i = m.index + 2, depth = 0, q = null; const start = i;
    for (; i < src.length; i++) {
      const c = src[i];
      if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === "`") { q = c; continue; }
      if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) { if (depth === 0) break; depth--; }
      else if (c === "," && depth === 0) break;
    }
    (src.slice(start, i).match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g) || []).forEach(l => {
      const v = norm(JSON.parse(l[0] === "'" ? '"' + l.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"') + '"' : l));
      if (v && /[A-Za-z]{2}/.test(v)) out.push(v);
    });
  }
  return out;
}

test("every T() string in the app has a Spanish and a Danish translation", () => {
  const missing = [];
  for (const f of ["app.js", "validation-page.js", "tutorial.js"]) {
    tKeys(fs.readFileSync(path.join(A, f), "utf8")).forEach(k => {
      const r = keys.get(k);
      if (!r || !r[1] || !r[2]) missing.push(f + ": " + k);
    });
  }
  assert.deepStrictEqual(missing, []);
});

test("translations keep placeholders and HTML tags", () => {
  const ph = s => (s.match(/\{\w+\}/g) || []).sort().join(",");
  const tags = s => (s.match(/<\/?[a-z]+/g) || []).length;
  const bad = [];
  S.strings.forEach(([en, es, da]) => {
    [["es", es], ["da", da]].forEach(([l, t]) => {
      if (ph(t) !== ph(en)) bad.push(l + " placeholders: " + en.slice(0, 60));
      if (tags(t) !== tags(en)) bad.push(l + " tags: " + en.slice(0, 60));
    });
  });
  assert.deepStrictEqual(bad, []);
});

test("event library, levers and tutorial text are all translated", () => {
  const D = require("../data.js");
  const need = [];
  D.events.forEach(e => need.push(e.name, e.description, e.period));
  Object.values(D.levers).forEach(l => need.push(l.name, l.text));
  Object.values(D.trades).forEach(t => need.push(t));
  const W = { location: { search: "" } };
  new Function("window", fs.readFileSync(path.join(A, "tutorial.js"), "utf8"))(W);
  W.AtlasTutorial.LEVELS.forEach(L => { need.push(L.name, L.tagline); L.learn.forEach(x => need.push(x)); L.steps.forEach(s => need.push(s.title, s.body, s.task)); });
  const missing = need.filter(x => x && !keys.has(norm(x)));
  assert.deepStrictEqual(missing, []);
});

test("engine messages are translated by the patterns", () => {
  const run = (msg, col) => {
    let s = msg;
    const MAP = new Map(S.strings.map(r => [norm(r[0]), r[col]]));
    if (MAP.has(norm(s))) return MAP.get(norm(s));
    S.patterns.forEach(p => {
      const re = new RegExp(p[0]);
      if (re.test(s)) s = s.replace(re, (...g) => p[col].replace(/\$(\d)/g, (m, n) => { const v = g[+n]; return v == null ? "" : (MAP.get(norm(v)) || v); }));
    });
    return s;
  };
  S.patterns.forEach(p => { new RegExp(p[0]); assert.ok(p[1] && p[2], "pattern has es and da: " + p[0]); });
  assert.strictEqual(run("Strait of Hormuz is avoided (4% of normal container traffic) — 3% of your volume passes here.", 1),
    "Estrecho de Ormuz: evitado (4% del tráfico normal de contenedores) — el 3% de su volumen pasa por aquí.");
  assert.strictEqual(run("Suez Canal at 80% capacity", 2), "Suezkanalen på 80 % kapacitet");
  assert.strictEqual(run("Rotterdam port at 50% capacity", 1), "Puerto de Rotterdam al 50% de capacidad");
  assert.strictEqual(run("+9.8 days at 16 kn", 2), "+9.8 dage ved 16 knob");
});
