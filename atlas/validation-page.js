/*
 * Validation page (v6.0): runs the blind backtests and the history checks from the live
 * snapshot and shows them with charts. Everything is recomputed on load.
 */
(() => {
  "use strict";
  const I18 = window.AtlasI18n, T = I18.T, tw = I18.tw, nf = I18.num, LANG = I18.lang;
  const D = ATLAS_DATA, SIG = typeof ATLAS_SIGNALS !== "undefined" ? ATLAS_SIGNALS : null;
  const el = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (x, d) => I18.pct(x, d);
  I18.applyHead(); I18.apply(document.body); I18.picker(el("lang-pick"));
  I18.localize(D, ["name", "description", "period", "text", "label", "what", "short"]);
  if (LANG !== "en") el("open-atlas").href = "index.html?lang=" + LANG;
  el("theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("atlas-theme", next); } catch (e) { /* storage blocked */ }
  });
  if (!SIG) { el("bt-sum").textContent = T("Live data snapshot missing."); return; }

  const rows = AtlasBacktest.run(SIG, D).filter(r => !r.error), s = AtlasBacktest.summary(rows);
  const asOf = Object.values(SIG.chokepoints)[0].asOf;
  el("bt-sum").textContent = T("{a} of {b} blind predictions within tolerance", { a: s.pass, b: s.of });
  el("val-data").textContent = T("PortWatch data to {d}", { d: asOf });
  const count = (k, w) => rows.filter(r => r[w || "blind"][k].ok).length;
  el("bt-tiles").innerHTML = [
    [T("Traffic lost within ±15 points"), `${count("lost")} / ${rows.length}`],
    [T("Delay within 20% of the cited figure"), `${count("delay")} / ${rows.length}`],
    [T("Back to normal within ±14 days"), `${count("recovery")} / ${rows.length}`],
    [T("Mean error, traffic lost"), T("{n} points", { n: nf(s.meanLostErr * 100, 0) })],
    [T("With hindsight (real duration)"), `${["lost", "delay", "recovery"].reduce((a, k) => a + count(k, "hindsight"), 0)} / ${s.of}`]
  ].map(([a, b]) => `<div class="tile"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join("");

  const mark = ok => ok ? `<span class="v-pass">✓</span>` : `<span class="v-flag">✕</span>`;
  const delayRange = o => `${nf(o[0], 0)}–${nf(o[1], 1).replace(/[.,]0$/, "")}`;
  const recText = rec => esc(rec.model || T("not within 2 years")) + " · " + esc(rec.observed || (rec.note === "nodip" ? T("no clear dip") : T("not yet ({d})", { d: rec.dataTo })));
  const recErr = rec => rec.errorDays == null ? "" : ` <span class="mut small">(${rec.note === "obs-pending" ? T("≥ {n} days early", { n: Math.round(-rec.errorDays) }) : rec.errorDays > 0 ? T("{n} days late", { n: rec.errorDays }) : rec.errorDays < 0 ? T("{n} days early", { n: -rec.errorDays }) : T("on the day")})</span>`;
  el("bt-table").querySelector("tbody").innerHTML = rows.map(r => {
    const b = r.blind, h = r.hindsight, d = r.delayDef;
    return `<tr><td><b>${esc(T(r.name))}</b><div class="mut small">${esc(r.start)} · ${esc(T(r.where))}</div></td>
      <td><i>“${esc(T(r.headline))}”</i><div class="mut small">${esc(T(r.assumed.type))}: ${r.assumed.effects.map(x => esc(tw(x))).join(", ")} · ${T("{n} days assumed (actual {a})", { n: r.assumed.days, a: r.assumed.actualDays })}</div></td>
      <td class="num">${pct(b.lost.model)} · ${pct(b.lost.observed)} ${mark(b.lost.ok)}<div class="mut small">${T("first {n} weeks", { n: b.lost.weeks })} · ${T("hindsight")} ${pct(h.lost.model)} ${mark(h.lost.ok)}</div></td>
      <td class="num">${nf(b.delay.model, 1)} · ${delayRange(d.observed)} ${mark(b.delay.ok)}<div class="mut small">${esc(T(d.what))}<br><a href="${esc(d.source.url)}" target="_blank" rel="noopener">${esc(T(d.source.label))}</a>${d.caveat ? "<br>" + esc(T(d.caveat)) : ""}<br>${T("hindsight")} ${nf(h.delay.model, 1)} ${mark(h.delay.ok)}</div></td>
      <td>${recText(b.recovery)} ${mark(b.recovery.ok)}${recErr(b.recovery)}<div class="mut small">${T("hindsight")} ${recText(h.recovery)} ${mark(h.recovery.ok)}</div></td></tr>`;
  }).join("");

  // charts: observed vs blind vs hindsight, ratio to normal
  const css = getComputedStyle(document.documentElement);
  el("bt-charts").innerHTML = rows.map(r => {
    const W = 560, H = 220, pL = 40, pR = 92, pT = 12, pB = 28;
    const o = r.blind.weekly.observed, m = r.blind.weekly.model, hh = r.hindsight.weekly.model, ends = r.blind.weekly.ends, n = Math.min(o.length, 52);
    const ymax = Math.max(1.4, Math.min(2.6, Math.max(...o.slice(0, n), ...m.slice(0, n), ...hh.slice(0, n)) * 1.05));
    const X = i => pL + i / (n - 1) * (W - pL - pR), Y = v => pT + (1 - Math.min(v, ymax) / ymax) * (H - pT - pB);
    let g = "";
    [0, 0.5, 1, 1.5, 2, 2.5].filter(v => v <= ymax).forEach(v => { g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(v)}" y2="${Y(v)}" class="g-grid"/><text x="${pL - 6}" y="${Y(v) + 4}" text-anchor="end" class="ax">${pct(v)}</text>`; });
    g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(1)}" y2="${Y(1)}" class="g-ref" stroke-dasharray="4 4"/>`;
    [0, Math.floor((n - 1) / 2), n - 1].forEach(i => { g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" class="ax">${esc(ends[i])}</text>`; });
    const line = (vals, col, w, dash) => `<path d="${vals.slice(0, n).map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("")}" fill="none" style="stroke:${col}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
    g += line(hh, "var(--s3)", 1.6, "5 3") + line(m, "var(--s2)", 2) + line(o, "var(--s1)", 2.2);
    const lbl = [[o, T("Observed"), "var(--s1)"], [m, T("Blind"), "var(--s2)"], [hh, T("Hindsight"), "var(--s3)"]].map(([v, t]) => ({ y: Y(v[n - 1]) + 4, t }));
    lbl.sort((a, b) => a.y - b.y); for (let k = 1; k < lbl.length; k++) if (lbl[k].y - lbl[k - 1].y < 13) lbl[k].y = lbl[k - 1].y + 13;
    lbl.forEach(l => { g += `<text x="${W - pR + 6}" y="${l.y}" class="lbl">${esc(l.t)}</text>`; });
    const table = `<div class="chart-tools"><details><summary class="btn-link">${T("Show as table")}</summary><div class="chart-table"><table><thead><tr><th>${T("Week ending")}</th><th class="num">${T("Observed")}</th><th class="num">${T("Blind")}</th><th class="num">${T("Hindsight")}</th></tr></thead><tbody>${ends.slice(0, n).map((e, i) => `<tr><td>${e}</td><td class="num">${pct(o[i])}</td><td class="num">${pct(m[i])}</td><td class="num">${pct(hh[i])}</td></tr>`).join("")}</tbody></table></div></details></div>`;
    return `<figure class="chart-card"><figcaption><b>${esc(T(r.name))}</b><span>${esc(T(r.where))} · ${T("share of normal, weekly")}</span></figcaption>
      <div class="legend-row"><span><i style="background:var(--s1)"></i>${T("Observed (PortWatch)")}</span><span><i style="background:var(--s2)"></i>${T("Blind prediction")}</span><span><i style="background:var(--s3)"></i>${T("With hindsight")}</span></div>
      <div class="chart"><svg viewBox="0 0 ${W} ${H}" width="${W}" style="max-width:100%;height:auto" role="img" aria-label="${esc(T(r.name))}">${g}</svg></div>${table}</figure>`;
  }).join("");
  void css;

  // what the misses say — one line per failed blind prediction, worded per event
  const L = [], by = id => rows.find(r => r.id === id);
  const rs = by("redsea"), eg = by("evergiven"), pa = by("panama"), st = by("strike");
  if (rs && !rs.blind.recovery.ok) L.push(T("<b>Red Sea.</b> A conflict gets a 90-day default; container lines have avoided Bab-el-Mandeb for {m} months and counting. A closure by conflict needs a far longer default duration — the Monte Carlo's range (45–180 days) does not reach the truth either.", { m: Math.round((Date.parse(rs.blind.recovery.dataTo) - Date.parse(rs.start)) / (30.4 * 864e5)) }));
  if (rs && !rs.blind.lost.ok) L.push(T("<b>Red Sea.</b> The Atlas closes the strait to all modelled container services, but about a fifth of container traffic kept transiting (regional and non-mainline services)."));
  if (eg && !eg.blind.delay.ok && eg.hindsight.delay.ok) L.push(T("<b>Ever Given.</b> The mechanism is right — with the real six-day closure the queue clears in {n} days, as reported — but the 14-day default for a grounding is too long, so the blind prediction doubles the delay.", { n: nf(eg.hindsight.delay.model, 0) }));
  if (pa && !pa.blind.delay.ok) L.push(T("<b>Panama.</b> The drought rule adds a 4-day queue. Ships without a reservation waited 9–11 days; container lines, which mostly held bookings, waited less. The delay should depend on whether a service holds slots."));
  if (pa && !pa.hindsight.recovery.ok && pa.blind.recovery.ok) L.push(T("<b>Panama.</b> The blind date is right, but for the wrong reason: the library's 300-day “actual” duration covers the whole drought, while container traffic was back to normal by May 2024 as booked lines were protected."));
  if (st && !st.blind.delay.ok) L.push(T("<b>Port strike.</b> A strike gets a 7-day default (it lasted 3), and ports clear backlogs at only +15% above normal, so the Atlas expects {b} days to clear against 9–15 reported; even with the real 3 days it expects {h}. Real ports cleared the backlog faster than the calibrated +15% surge allows.", { b: nf(st.blind.delay.model, 0), h: nf(st.hindsight.delay.model, 0) }));
  if (!L.length) L.push(T("Every blind prediction is within tolerance."));
  el("bt-lessons").innerHTML = L.map(x => `<li>${x}</li>`).join("");

  // the history checks
  const v = AtlasValidation.run(SIG, D), ok = v.filter(r => r.ok).length;
  el("validation-summary").textContent = T("{a} of {b} checks pass", { a: ok, b: v.length });
  el("validation-table").querySelector("tbody").innerHTML = v.map(r => `<tr><td>${esc(tw(r.topic))}</td><td>${esc(tw(r.claim))}<div class="mut small">${esc(tw(r.note || ""))}</div></td><td>${esc(tw(r.model))}</td><td>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(tw(r.observed))}</a>` : esc(tw(r.observed))}</td><td>${r.ok ? `<span class="v-pass">${T("✓ Pass")}</span>` : `<span class="v-flag">${T("✕ Flag")}</span>`}</td></tr>`).join("");
  window.AtlasValidationPage = { rows, summary: s };
})();
