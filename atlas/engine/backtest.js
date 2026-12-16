/*
 * backtest.js — blind backtests (v6.0): what would the Atlas have said on the first day?
 *
 * For each past disruption the model gets only what was knowable on its start date:
 *   - the headline of the day, typed into "Describe a disruption" (engine/describe.js), so
 *     the event's type, place and severity come from the generic phrase rules, and its
 *     duration from the type's default — no event-specific numbers;
 *   - "normal" traffic = the average of the 26 PortWatch weeks before the start.
 * It then runs the time-phased simulation on the sample network and predicts
 *   1. traffic lost: the share of normal container traffic through the chokepoint or ports
 *      that goes missing over the first 4 weeks (short events) or 13 weeks (long ones);
 *   2. a delay in days, defined per event and compared with a cited public figure;
 *   3. the date traffic is back to normal.
 * Each prediction is scored against what PortWatch recorded afterwards. A second run with
 * the duration that actually happened ("hindsight") separates a wrong duration guess from a
 * wrong mechanism.
 *
 * Honesty notes: the phrase rules and the simulation's surge capacities were written after
 * these events (the surge capacities were calibrated on two of them), so this is a
 * pseudo-out-of-sample test. Misses are published as misses.
 *
 * Pure. Browser global window.AtlasBacktest; CommonJS for node --test.
 */
(function (root) {
  "use strict";
  function req(g, f) { return root[g] || (typeof require === "function" ? require(f) : null); }
  var Sea = req("AtlasSea", "./seagraph.js");
  function Dy() { return req("AtlasDynamics", "./dynamics.js"); }
  function Desc() { return req("AtlasDescribe", "./describe.js"); }

  var DAY = 864e5;
  var TOL = { lostPts: 0.15, delayPct: 0.2, recoveryDays: 14 };
  var SHORT_TYPES = { accident: 1, strike: 1, cyber: 1 };

  var CASES = [
    { id: "redsea", eventId: "redsea-2023", name: "Red Sea / Bab-el-Mandeb", start: "2023-12-18",
      headline: "Houthi attacks on ships in the Red Sea close Bab-el-Mandeb to container lines",
      where: { choke: "BAM", pw: "chokepoint4", label: "Bab-el-Mandeb container transits" },
      delay: { kind: "reroute", what: "Extra sailing days, Asia → North Europe round the Cape", observed: [10, 14],
        source: { label: "S&P Global: rerouting via the Cape adds 10–14 days", url: "https://www.spglobal.com/market-intelligence/en/news-insights/articles/2021/3/suez-blockage-removed-supply-chain-effects-could-last-for-months-63407653" } } },
    { id: "evergiven", eventId: "evergiven-2021", name: "Ever Given, Suez Canal", start: "2021-03-23",
      headline: "Grounded container ship fully blocks the Suez Canal",
      where: { choke: "SUEZ", pw: "chokepoint1", label: "Suez Canal container transits" },
      delay: { kind: "queue", what: "Days for the queue to clear after the canal reopens", observed: [5, 6],
        source: { label: "Wikipedia: freed 29 March, backlog cleared by 3 April", url: "https://en.wikipedia.org/wiki/2021_Suez_Canal_obstruction" } } },
    { id: "panama", eventId: "panama-2023", name: "Panama Canal drought", start: "2023-11-01",
      headline: "Drought at the Panama Canal: low water, daily transits cut",
      where: { choke: "PANAMA", pw: "chokepoint2", label: "Panama Canal container transits" },
      delay: { kind: "wait", what: "Average wait to transit, November 2023", observed: [9, 11.4],
        source: { label: "FreightWaves: average waits 9–11.4 days (ships without reservations)", url: "https://www.freightwaves.com/news/no-reservation-at-panama-canal-prepare-for-a-long-wait" },
        caveat: "Ships without a reservation; container lines mostly held bookings and waited less." } },
    { id: "strike", eventId: "ila-2024", name: "US East & Gulf Coast port strike", start: "2024-10-01",
      headline: "Dockworkers strike at New York, Savannah, Charleston, Norfolk, Baltimore and Houston ports",
      where: { ports: ["USSAV", "USNYC"], label: "Savannah + New York container calls" },
      delay: { kind: "backlog", what: "Days to clear the backlog after work resumes", observed: [9, 15],
        source: { label: "Supply Chain Dive: each day of closure takes 3–5 days to clear (3-day strike)", url: "https://www.supplychaindive.com/news/ila-port-strike-ends-what-shippers-should-know/729282/" } } }
  ];

  function iso(t) { return new Date(t).toISOString().slice(0, 10); }
  function t(d) { return Date.parse(d + "T00:00:00Z"); }
  function mean(xs) { return xs.length ? xs.reduce(function (a, b) { return a + b; }, 0) / xs.length : null; }

  // Weekly observed series [{end: ms, v}] for a case's chokepoint or ports (ports averaged as ratios later).
  function weeklyChoke(ch) { return ch.weekly.map(function (w) { return { end: t(w[0]), v: w[1] }; }); }
  function weeklyPort(p) {
    var t0 = t(p.weekStart);
    return p.weekly.map(function (v, i) { return { end: t0 + (i * 7 + 6) * DAY, v: v }; }).filter(function (x) { return x.v != null; });
  }
  // Ratio-to-pre-event-normal series, one entry per week ending on or after the start.
  function observedRatios(c, signals) {
    var start = t(c.start), series = [];
    if (c.where.pw) series = [weeklyChoke(signals.chokepoints[c.where.pw])];
    else series = c.where.ports.map(function (code) { return weeklyPort(signals.ports[code]); });
    var per = series.map(function (s) {
      var pre = s.filter(function (x) { return x.end < start && x.end >= start - 26 * 7 * DAY; }), base = mean(pre.map(function (x) { return x.v; }));
      return { base: base, after: s.filter(function (x) { return x.end >= start; }).map(function (x) { return { end: x.end, r: x.v / base }; }) };
    });
    // align ports by week end
    var out = per[0].after.map(function (w) {
      var rs = per.map(function (p) { var m = p.after.filter(function (x) { return x.end === w.end; })[0]; return m ? m.r : null; }).filter(function (r) { return r != null; });
      return { end: w.end, r: mean(rs) };
    });
    return { weeks: out, base: per.map(function (p) { return p.base; }) };
  }

  // PortWatch: first week back to normal after a dip. Smoothed over two weeks (single
  // weeks are noisy); a dip is a two-week mean below 90% of normal; recovery is the first
  // week from which the two-week mean stays within ±10% of normal for eight weeks.
  // Returns {dip, index} (index null = not yet).
  function recoveryIndex(rs) {
    var r2 = rs.slice(0, -1).map(function (r, i) { return (r + rs[i + 1]) / 2; }), dip = -1;
    for (var i = 0; i < r2.length; i++) if (r2[i] < 0.9) { dip = i; break; }
    if (dip < 0) return { dip: false, index: null };
    for (var k = dip + 1; k + 7 < r2.length; k++) {
      var ok = true;
      for (var j = k; j < k + 8 && ok; j++) ok = r2[j] >= 0.9 && r2[j] <= 1.1;
      if (ok) return { dip: true, index: k };
    }
    return { dip: true, index: null };
  }
  // Model: the day its event has ended and the flow has stayed within ±10% of normal for four
  // weeks (any queue or backlog cleared).
  function modelRecoveryDay(sim) {
    for (var d = Math.ceil(sim.end); d + 28 < sim.daily.length; d++) {
      var ok = true;
      for (var j = d; j < d + 28 && ok; j++) ok = sim.daily[j] >= 0.9 && sim.daily[j] <= 1.1;
      if (ok) return d;
    }
    return null;
  }

  // Run the simulation for a case's event with a given duration; daily ratio to normal (800 days; after the simulated window, normal).
  function simulate(c, ev, durationDays, data, net, ctx0) {
    var res = Dy().analyse(data, net, [ev], {}, { duration: durationDays });
    var pass, base;
    if (c.where.choke) { pass = [res.chokePass[c.where.choke] || {}]; base = ctx0.chokeFlow[c.where.choke] / 7; }
    else { pass = c.where.ports.map(function (p) { return res.portPass[p] || {}; }); base = c.where.ports.reduce(function (a, p) { return a + ctx0.portIn[p]; }, 0) / 7; }
    var n = res.series.served.length, daily = [];
    for (var d = 0; d < 800; d++) {
      if (d >= n) { daily.push(1); continue; }
      daily.push(pass.reduce(function (a, p) { return a + (p[d] || 0); }, 0) / base);
    }
    var pr = Dy().profileOf(ev);
    return { daily: daily, ev: ev, end: pr.onset + durationDays, over: pr.onset + durationDays + pr.recovery };
  }
  function modelDelay(c, sim, data) {
    var k = c.delay.kind;
    if (k === "reroute") {
      var speed = data.defaults.speedKn;
      var a = Sea.route("CNSHA", "NLRTM", { avoid: { PANAMA: true } }), b = Sea.route("CNSHA", "NLRTM", { closed: { BAM: true }, avoid: { PANAMA: true } });
      return (b.nm - a.nm) / (speed * 24);
    }
    if (k === "wait") { var ch = (sim.ev.effects.choke || {})[c.where.choke]; return ch ? ch.delay : 0; }
    // queue / backlog: days after the event ends with traffic above normal (+5%)
    var n = 0;
    for (var d = Math.round(sim.end); d < sim.end + 120 && d < sim.daily.length; d++) { if (sim.daily[d] > 1.05) n++; else if (n) break; }
    return n;
  }
  function weeklyModel(daily, weeksN) {
    var out = [];
    for (var k = 0; k < weeksN; k++) out.push(mean(daily.slice(k * 7, k * 7 + 7)));
    return out;
  }
  function delayError(v, obs) {
    if (v >= obs[0] && v <= obs[1]) return 0;
    return v < obs[0] ? (v - obs[0]) / obs[0] : (v - obs[1]) / obs[1];
  }

  function score(c, sim, obs, horizon, data) {
    var start = t(c.start), weeksN = Math.min(obs.weeks.length, 57);
    var mw = weeklyModel(sim.daily, weeksN), ow = obs.weeks.slice(0, weeksN).map(function (w) { return w.r; });
    var lostModel = 1 - mean(mw.slice(0, horizon)), lostObs = 1 - mean(ow.slice(0, horizon));
    var delay = modelDelay(c, sim, data), dErr = delayError(delay, c.delay.observed);
    var recD = modelRecoveryDay(sim), recO = recoveryIndex(ow);
    var recModelDate = recD == null ? null : start + recD * DAY;
    var recObsDate = recO.index == null ? null : obs.weeks[recO.index].end;
    var lastObs = obs.weeks.length ? obs.weeks[obs.weeks.length - 1].end : start;
    var recErr = null, recOk = false, recNote = "";
    if (!recO.dip) { recNote = "nodip"; }
    else if (recObsDate == null && recModelDate == null) { recOk = true; recNote = "neither"; }
    else if (recObsDate == null) { recErr = (recModelDate - lastObs) / DAY; recNote = "obs-pending"; recOk = false; }
    else if (recModelDate == null) { recErr = null; recNote = "model-never"; }
    else { recErr = Math.round((recModelDate - recObsDate) / DAY); recOk = Math.abs(recErr) <= TOL.recoveryDays; }
    return {
      lost: { model: lostModel, observed: lostObs, error: lostModel - lostObs, ok: Math.abs(lostModel - lostObs) <= TOL.lostPts, weeks: horizon },
      delay: { model: delay, observed: c.delay.observed, error: dErr, ok: Math.abs(dErr) <= TOL.delayPct },
      recovery: { model: recModelDate == null ? null : iso(recModelDate), observed: recObsDate == null ? null : iso(recObsDate), dataTo: iso(lastObs), errorDays: recErr, ok: recOk, note: recNote },
      weekly: { model: mw, observed: ow, ends: obs.weeks.slice(0, weeksN).map(function (w) { return iso(w.end); }) }
    };
  }

  function runCase(c, signals, data, ctx0) {
    var net = data.network, parsed = Desc().parse(c.headline, data, net), ev = parsed.event;
    if (!ev) return { id: c.id, error: "headline not understood" };
    var obs = observedRatios(c, signals);
    var horizon = SHORT_TYPES[ev.type] ? 4 : 13;
    var libEv = data.events.filter(function (e) { return e.id === c.eventId; })[0];
    var blindDays = ev.duration.mode, actualDays = libEv ? libEv.duration.actual : blindDays;
    var blind = score(c, simulate(c, ev, blindDays, data, net, ctx0), obs, horizon, data);
    var hind = score(c, simulate(c, ev, actualDays, data, net, ctx0), obs, horizon, data);
    return {
      id: c.id, name: c.name, start: c.start, headline: c.headline, where: c.where.label,
      assumed: { type: ev.type, effects: parsed.matched, days: blindDays, actualDays: actualDays, notes: parsed.notes },
      normal: obs.base, delayDef: c.delay, blind: blind, hindsight: hind,
      passes: [blind.lost.ok, blind.delay.ok, blind.recovery.ok].filter(Boolean).length
    };
  }

  function run(signals, data) {
    if (!signals || !signals.chokepoints || !Dy() || !Desc() || !data.network) return [];
    var ctx0 = Dy().prepare(data, data.network, [], {});
    return CASES.map(function (c) {
      try { return runCase(c, signals, data, ctx0); } catch (e) { return { id: c.id, name: c.name, error: e.message }; }
    });
  }
  function summary(rows) {
    var ok = 0, n = 0, lostErr = [], recErr = [];
    rows.forEach(function (r) {
      if (r.error) return;
      [r.blind.lost, r.blind.delay, r.blind.recovery].forEach(function (m) { n++; if (m.ok) ok++; });
      lostErr.push(Math.abs(r.blind.lost.error));
      if (r.blind.recovery.errorDays != null) recErr.push(Math.abs(r.blind.recovery.errorDays));
    });
    return { pass: ok, of: n, meanLostErr: mean(lostErr), medianRecErr: recErr.length ? recErr.sort(function (a, b) { return a - b; })[Math.floor(recErr.length / 2)] : null };
  }

  var api = { CASES: CASES, TOL: TOL, run: run, summary: summary, recoveryIndex: recoveryIndex, delayError: delayError, observedRatios: observedRatios };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AtlasBacktest = api;
})(typeof window !== "undefined" ? window : globalThis);
