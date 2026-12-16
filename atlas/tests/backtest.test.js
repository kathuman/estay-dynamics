// Blind backtests (v6.0). Run: node --test atlas/tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../engine/backtest.js");
const D = require("../data.js");
const S = require("../data/signals.js");

test("recovery detector: needs a dip, then eight steady weeks", () => {
  assert.deepEqual(B.recoveryIndex([1, 1, 0.98, 1.02, 1, 1, 1, 1, 1, 1, 1]), { dip: false, index: null });
  const rs = [0.4, 0.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  const r = B.recoveryIndex(rs);
  assert.equal(r.dip, true);
  assert.equal(r.index, 2, "first two-week mean back within ±10% from week 2");
  // a relapse inside the eight weeks pushes recovery later
  assert.equal(B.recoveryIndex([0.4, 0.5, 1, 1, 0.5, 0.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]).index, 6);
  // never back: null
  assert.equal(B.recoveryIndex([0.2, 0.2, 0.3, 0.2, 0.25, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2]).index, null);
});

test("delay error: zero inside the cited range, relative distance outside", () => {
  assert.equal(B.delayError(12, [10, 14]), 0);
  assert.equal(B.delayError(8, [10, 14]), -0.2);
  assert.ok(Math.abs(B.delayError(21, [10, 14]) - 0.5) < 1e-9);
});

test("blind backtests: four cases, scored from the headline alone", () => {
  const rows = B.run(S, D);
  assert.equal(rows.length, 4);
  rows.forEach(r => {
    assert.ok(!r.error, r.id + ": " + r.error);
    // blind duration is the phrase rule's default for the type, not the event's known duration
    assert.ok(r.assumed.days > 0);
    const lib = D.events.find(e => e.id === B.CASES.find(c => c.id === r.id).eventId);
    assert.equal(r.assumed.actualDays, lib.duration.actual, r.id + " hindsight uses the actual duration");
    ["blind", "hindsight"].forEach(k => {
      const s = r[k];
      assert.ok(s.lost.model >= -0.5 && s.lost.model <= 1, r.id + " lost share in range");
      assert.ok(s.lost.observed > -0.5 && s.lost.observed <= 1);
      assert.equal(typeof s.lost.ok, "boolean");
      assert.ok(Number.isFinite(s.delay.model));
      assert.ok(s.weekly.model.length === s.weekly.observed.length && s.weekly.ends.length === s.weekly.model.length);
    });
    // normal traffic comes only from the 26 weeks before the start
    r.normal.forEach(n => assert.ok(n > 0));
  });
  const by = id => rows.find(r => r.id === id);
  assert.equal(by("redsea").assumed.type, "geopolitical");
  assert.equal(by("evergiven").assumed.type, "accident");
  assert.equal(by("panama").assumed.type, "weather");
  assert.equal(by("strike").assumed.type, "strike");
});

test("blind backtests: what the record says (historical windows are fixed)", () => {
  const rows = B.run(S, D), by = id => rows.find(r => r.id === id);
  // traffic lost over the first weeks is within 15 points for every case
  rows.forEach(r => assert.ok(r.blind.lost.ok, `${r.id}: ${r.blind.lost.model} vs ${r.blind.lost.observed}`));
  // the Cape detour is geometry, so blind = hindsight and it matches the cited 10–14 days within 20%
  assert.ok(by("redsea").blind.delay.ok);
  // Ever Given: with the real 6-day closure the queue clears in the cited 5–6 days
  assert.ok(by("evergiven").hindsight.delay.ok);
  // the strike's backlog took ~2 weeks in reality: observed recovery mid-October 2024
  assert.ok(by("strike").blind.recovery.observed >= "2024-10-05" && by("strike").blind.recovery.observed <= "2024-10-31");
  const s = B.summary(rows);
  assert.equal(s.of, 12);
  assert.ok(s.pass >= 1 && s.pass <= 12);
});
