import { describe, it, expect } from "vitest";
import { format } from "date-fns";
import {
  commitmentOccurrencesBetween,
  isCommitmentDueOn,
  nextCommitmentOccurrence,
} from "./commitmentSchedule";

const d = (s: string) => {
  const [y, m, day] = s.split("-").map(Number);
  return new Date(y, m - 1, day);
};
const fmt = (dates: (Date | null)[]) => dates.map((x) => (x ? format(x, "yyyy-MM-dd") : null));

describe("one Commitment schedule", () => {
  it("a monthly Commitment starting on the 31st falls on the last day of short months and is never skipped", () => {
    const dates = commitmentOccurrencesBetween(d("2026-01-31"), "Monthly", { from: d("2026-01-01"), to: d("2026-06-30") });
    expect(fmt(dates)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31", "2026-06-30"]);
    expect(isCommitmentDueOn(d("2026-01-31"), "Monthly", d("2026-02-28"))).toBe(true);
    expect(isCommitmentDueOn(d("2026-01-31"), "Monthly", d("2026-03-28"))).toBe(false);
  });

  it("Bi-Monthly means every two weeks everywhere", () => {
    const dates = commitmentOccurrencesBetween(d("2026-01-27"), "Bi-Monthly", { from: d("2026-01-27"), to: d("2026-03-01") });
    expect(fmt(dates)).toEqual(["2026-01-27", "2026-02-10", "2026-02-24"]);
    // completing the 10 Feb reminder moves it to 24 Feb, not two months later
    expect(fmt([nextCommitmentOccurrence(d("2026-01-27"), "Bi-Monthly", d("2026-02-11"))])).toEqual(["2026-02-24"]);
  });

  it("the reminder date is always one of the transaction dates", () => {
    for (const rec of ["Weekly", "Bi-Monthly", "Monthly", "Quarterly", "Semi-Annual", "Yearly"]) {
      const next = nextCommitmentOccurrence(d("2024-08-31"), rec, d("2026-12-17"))!;
      expect(isCommitmentDueOn(d("2024-08-31"), rec, next)).toBe(true);
      expect(next >= d("2026-12-17")).toBe(true);
    }
  });

  it("a yearly Commitment from 29 Feb lands on 28 Feb in other years and returns to the 29th", () => {
    const dates = commitmentOccurrencesBetween(d("2024-02-29"), "Yearly", { from: d("2024-01-01"), to: d("2028-12-31") });
    expect(fmt(dates)).toEqual(["2024-02-29", "2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]);
  });

  it("stops at the final date", () => {
    expect(nextCommitmentOccurrence(d("2026-01-15"), "Monthly", d("2026-06-16"), d("2026-07-01"))).toBeNull();
    expect(fmt([nextCommitmentOccurrence(d("2026-01-15"), "Monthly", d("2026-06-15"), d("2026-07-01"))])).toEqual(["2026-06-15"]);
    const dates = commitmentOccurrencesBetween(d("2026-01-15"), "Monthly", { from: d("2026-01-01"), to: d("2026-12-31"), finalDate: d("2026-03-20") });
    expect(fmt(dates)).toEqual(["2026-01-15", "2026-02-15", "2026-03-15"]);
  });

  it("a future first date is the next occurrence, and a one-off happens once", () => {
    expect(fmt([nextCommitmentOccurrence(d("2027-05-01"), "Yearly", d("2026-12-17"))])).toEqual(["2027-05-01"]);
    expect(fmt(commitmentOccurrencesBetween(d("2026-05-01"), "None", { from: d("2026-01-01"), to: d("2027-12-31") }))).toEqual(["2026-05-01"]);
  });

  it("a yearly Commitment counts once in a twelve month forecast", () => {
    // forecast runs from today up to, not including, the same day next year
    const dates = commitmentOccurrencesBetween(d("2025-03-10"), "Yearly", { from: d("2026-12-17"), to: d("2027-12-16") });
    expect(fmt(dates)).toEqual(["2027-03-10"]);
  });
});
