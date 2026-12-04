import { describe, it, expect } from "vitest";
import { snapHoursPerYear, hoursForPeriod, dailyRateToHoursPerYear } from "./usageSlider";

describe("usage slider", () => {
  it("rounds to 5-hour steps", () => {
    expect(snapHoursPerYear(122)).toBe(120);
    expect(snapHoursPerYear(123)).toBe(125);
  });
  it("clamps to 5..500", () => {
    expect(snapHoursPerYear(1)).toBe(5);
    expect(snapHoursPerYear(0)).toBe(5);
    expect(snapHoursPerYear(900)).toBe(500);
  });
  it("converts daily rate to yearly hours", () => {
    expect(dailyRateToHoursPerYear(0.5)).toBeCloseTo(182.5);
  });
  it("scales annual hours to the forecast period", () => {
    expect(hoursForPeriod(120, 6)).toBe(60);
    expect(hoursForPeriod(120, 12)).toBe(120);
  });
});
