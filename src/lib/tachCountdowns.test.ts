import { describe, expect, it } from "vitest";
import { buildTachCountdowns, formatCountdownRemaining } from "./tachCountdowns";

const base = { aircraft_id: "a1", counter_type: "Tach", is_completed: false, alert_hours: null, counter_step: null };

describe("buildTachCountdowns", () => {
  it("keeps only active Tach reminders for the selected aircraft", () => {
    const rows = buildTachCountdowns(
      [
        { ...base, id: "1", description: "Oil change", initial_counter_value: 420 },
        { ...base, id: "2", description: "Hobbs item", counter_type: "Hobbs", initial_counter_value: 420 },
        { ...base, id: "3", description: "Engine item", counter_type: "Engine TT", initial_counter_value: 420 },
        { ...base, id: "4", description: "Done", is_completed: true, initial_counter_value: 420 },
        { ...base, id: "5", description: "Other plane", aircraft_id: "a2", initial_counter_value: 420 },
        { ...base, id: "6", description: "Date reminder", counter_type: null, initial_counter_value: null },
      ],
      400,
      "a1",
    );
    expect(rows.map((r) => r.id)).toEqual(["1"]);
  });

  it("sorts nearest first with overdue ahead of everything", () => {
    const rows = buildTachCountdowns(
      [
        { ...base, id: "far", description: "Far", initial_counter_value: 450 },
        { ...base, id: "late", description: "Late", initial_counter_value: 395 },
        { ...base, id: "near", description: "Near", initial_counter_value: 403.4 },
      ],
      400,
    );
    expect(rows.map((r) => r.id)).toEqual(["late", "near", "far"]);
    expect(rows.map((r) => r.remaining)).toEqual([-5, 3.4, 50]);
  });

  it("marks overdue, alert (own window, default 10 hrs) and ok", () => {
    const rows = buildTachCountdowns(
      [
        { ...base, id: "overdue", description: "a", initial_counter_value: 399 },
        { ...base, id: "default-alert", description: "b", initial_counter_value: 410 },
        { ...base, id: "default-ok", description: "c", initial_counter_value: 410.1 },
        { ...base, id: "custom-alert", description: "d", initial_counter_value: 425, alert_hours: 25 },
        { ...base, id: "custom-ok", description: "e", initial_counter_value: 406, alert_hours: 5 },
      ],
      400,
    );
    const status = Object.fromEntries(rows.map((r) => [r.id, r.status]));
    expect(status).toEqual({
      overdue: "overdue",
      "default-alert": "alert",
      "default-ok": "ok",
      "custom-alert": "alert",
      "custom-ok": "ok",
    });
  });

  it("fills over the repeat interval, a shared scale otherwise, clamped to 0..1", () => {
    const rows = buildTachCountdowns(
      [
        { ...base, id: "repeat", description: "a", initial_counter_value: 425, counter_step: 50 },
        { ...base, id: "oneoff", description: "b", initial_counter_value: 425 },
        { ...base, id: "furthest", description: "c", initial_counter_value: 500 },
        { ...base, id: "overdue", description: "d", initial_counter_value: 380, counter_step: 50 },
        { ...base, id: "beyond", description: "e", initial_counter_value: 480, counter_step: 50 },
      ],
      400,
    );
    const fill = Object.fromEntries(rows.map((r) => [r.id, r.fill]));
    expect(fill.repeat).toBeCloseTo(0.5);
    expect(fill.oneoff).toBeCloseTo(0.75);
    expect(fill.furthest).toBe(0);
    expect(fill.overdue).toBe(1);
    expect(fill.beyond).toBe(0);
  });

  it("returns nothing without a Tach reading", () => {
    expect(buildTachCountdowns([{ ...base, id: "1", description: "x", initial_counter_value: 420 }], null)).toEqual([]);
  });
});

describe("formatCountdownRemaining", () => {
  it("words hours left, due now and overdue", () => {
    expect(formatCountdownRemaining(3.4)).toBe("3.4 hrs left");
    expect(formatCountdownRemaining(0)).toBe("Due now");
    expect(formatCountdownRemaining(-2)).toBe("2.0 hrs overdue");
  });
});
