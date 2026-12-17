import { describe, it, expect } from "vitest";
import { applyCounterReading, changedCounters, componentTimeFromTach, deriveFromTach, visibleCounterTypes } from "./aircraftCounters";

const current = { hobbs: 120, tach: 100, airframe_total_time: 1100, engine_total_time: 300, prop_total_time: 50 };

describe("tach-driven counters", () => {
  it("advances airframe, engine and prop by the Tach delta", () => {
    const r = deriveFromTach(current, 110.5, { linkHobbsToTach: false, newHobbs: 131 });
    expect(r.airframe_total_time).toBe(1110.5);
    expect(r.engine_total_time).toBe(310.5);
    expect(r.prop_total_time).toBe(60.5);
    expect(r.hobbs).toBe(131);
  });

  it("mirrors Hobbs to Tach when linked", () => {
    expect(deriveFromTach(current, 105, { linkHobbsToTach: true }).hobbs).toBe(105);
  });

  it("overhaul with custom starting hours counts up from install Tach", () => {
    expect(componentTimeFromTach(120, 100, 0)).toBe(20);
    expect(componentTimeFromTach(120, 100, 150)).toBe(170);
  });

  it("hides Hobbs from pickers when linked", () => {
    expect(visibleCounterTypes(["Hobbs", "Tach", "Engine TT"], true)).toEqual(["Tach", "Engine TT"]);
    expect(visibleCounterTypes(["Hobbs", "Tach"], false)).toEqual(["Hobbs", "Tach"]);
  });
});

describe("one calculation for typed and connected-app Tach readings", () => {
  const start = { hobbs: 120, tach: 100, airframe_total_time: 1100, engine_total_time: 300, prop_total_time: 50 };

  it("the same Tach reading gives the same hours through the dialog path and the connected-app path", () => {
    // Edit All Counters types Tach (and Hobbs when shown); a connected app may also send totals.
    const typed = applyCounterReading(start, { tach: 112.3, hobbs: 120 }, { linkHobbsToTach: false });
    const sent = applyCounterReading(
      start,
      { tach: 112.3, airframe_total_time: 9999, engine_total_time: 9999, prop_total_time: 9999 },
      { linkHobbsToTach: false },
    );
    expect(sent).toEqual(typed);
    expect(typed.airframe_total_time).toBe(1112.3);
    expect(typed.engine_total_time).toBe(312.3);
    expect(typed.prop_total_time).toBe(62.3);
  });

  it("leaves hours alone when Tach is omitted or unchanged", () => {
    expect(applyCounterReading(start, { hobbs: 125 }, { linkHobbsToTach: false })).toEqual({ ...start, hobbs: 125 });
    expect(applyCounterReading(start, { tach: 100 }, { linkHobbsToTach: false })).toEqual(start);
    expect(changedCounters(start, applyCounterReading(start, { tach: 100 }, { linkHobbsToTach: false }))).toEqual({});
  });

  it("mirrors Hobbs to Tach when the aircraft tracks Tach only", () => {
    const r = applyCounterReading(start, { tach: 104.5, hobbs: 999 }, { linkHobbsToTach: true });
    expect(r.hobbs).toBe(104.5);
    expect(changedCounters(start, r)).toEqual({
      hobbs: 104.5, tach: 104.5, airframe_total_time: 1104.5, engine_total_time: 304.5, prop_total_time: 54.5,
    });
  });

  it("starts empty counters from zero and rounds to one decimal", () => {
    const empty = { hobbs: null, tach: null, airframe_total_time: null, engine_total_time: null, prop_total_time: null };
    const r = applyCounterReading(empty, { tach: 12.34 }, { linkHobbsToTach: false });
    expect(r).toEqual({ hobbs: null, tach: 12.3, airframe_total_time: 12.3, engine_total_time: 12.3, prop_total_time: 12.3 });
  });
});
