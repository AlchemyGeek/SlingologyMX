import { describe, expect, it } from "vitest";
import {
  MAX_LIMIT,
  RECORD_TYPES,
  attachmentNames,
  clampLimit,
  fallbackDateFilter,
  getRecordType,
  ilikePattern,
  isIsoDate,
  nextOffset,
  parseRecordId,
  recordDate,
  sortNewestFirst,
  textFilter,
  toRecord,
} from "./catalog";

const maintenance = getRecordType("maintenance")!;
const oil = getRecordType("oil_analysis")!;
const equipment = getRecordType("equipment")!;
const UUID = "11111111-2222-3333-4444-555555555555";

describe("record catalog", () => {
  it("covers every aircraft-owned record type with a unique key", () => {
    expect(RECORD_TYPES.map((def) => def.key)).toEqual([
      "maintenance", "directive", "compliance_event", "directive_history", "equipment", "oil_analysis",
      "counter_reading", "reminder", "commitment", "transaction", "reserve",
    ]);
  });

  it("uses the completed date for maintenance, else the start date", () => {
    expect(recordDate(maintenance, { date_completed: "2026-11-04", date_started: "2026-10-30" })).toBe("2026-11-04");
    expect(recordDate(maintenance, { date_completed: null, date_started: "2026-10-30" })).toBe("2026-10-30");
    expect(recordDate(equipment, { installed_date: null, purchase_date: null })).toBeNull();
  });

  it("keeps missing hours and metrics null, never zero", () => {
    const record = toRecord(maintenance, { id: UUID, date_started: "2026-10-30", entry_title: "Annual", tach_at_event: null, engine_total_time: 0 }, "full");
    expect(record.tach).toBeNull();
    expect(record.hours_airframe).toBeNull();
    expect(record.hours_engine).toBe(0);
    const sample = toRecord(oil, { id: UUID, sample_date: "2026-09-01", iron: null, copper: "4.5" }, "full");
    expect(sample.iron).toBeNull();
    expect(sample.copper).toBe(4.5);
  });

  it("returns attachment names only, never the address", () => {
    const record = toRecord(maintenance, {
      id: UUID,
      date_started: "2026-10-30",
      attachment_urls: [{ url: "https://example.com/secret.pdf", description: "Invoice" }, { url: "https://example.com/x" }],
    }, "full");
    expect(record.attachments).toEqual(["Invoice", "Untitled attachment"]);
    expect(JSON.stringify(record)).not.toContain("example.com");
    expect(attachmentNames(null)).toEqual([]);
  });

  it("cuts long text in lists and returns it whole in record_get", () => {
    const notes = "x".repeat(400);
    const row = { id: UUID, date_started: "2026-10-30", internal_notes: notes, cylinder_compressions: [78, 76] };
    const inList = toRecord(maintenance, row, "list");
    expect((inList.notes as string).length).toBe(301);
    expect(inList.truncated_fields).toEqual(["notes"]);
    expect("cylinder_compressions" in inList).toBe(false);
    const full = toRecord(maintenance, row, "full");
    expect(full.notes).toBe(notes);
    expect(full.cylinder_compressions).toEqual([78, 76]);
  });

  it("builds and parses type:uuid record ids", () => {
    expect(toRecord(maintenance, { id: UUID }, "list").id).toBe(`maintenance:${UUID}`);
    expect(parseRecordId(`maintenance:${UUID}`)?.def.key).toBe("maintenance");
    expect(parseRecordId(`squawk:${UUID}`)).toBeNull();
    expect(parseRecordId("maintenance:not-a-uuid")).toBeNull();
    expect(parseRecordId(UUID)).toBeNull();
  });

  it("caps page size at 100 and reports the next offset", () => {
    expect(clampLimit(500)).toBe(MAX_LIMIT);
    expect(clampLimit(undefined)).toBe(25);
    expect(clampLimit(0)).toBe(1);
    expect(nextOffset(0, 25, 60)).toBe(25);
    expect(nextOffset(50, 10, 60)).toBeNull();
    expect(nextOffset(0, 0, 0)).toBeNull();
  });

  it("orders mixed types newest first with undated records last", () => {
    const sorted = sortNewestFirst([
      { id: "a", type: "equipment", date: null },
      { id: "b", type: "maintenance", date: "2026-10-01" },
      { id: "c", type: "counter_reading", date: "2026-11-04T10:00:00.000Z" },
      { id: "d", type: "oil_analysis", date: "2026-11-04" },
    ]);
    expect(sorted.map((r) => r.id)).toEqual(["c", "d", "b", "a"]);
  });

  it("accepts only real ISO dates", () => {
    expect(isIsoDate("2026-11-04")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("11/4/26")).toBe(false);
  });

  it("escapes search text so it matches literally", () => {
    expect(ilikePattern("50%_a")).toBe('"%50\\\\%\\\\_a%"');
    expect(ilikePattern('a,b)"c')).toBe('"%a,b)\\"c%"');
    expect(textFilter(maintenance, "governor")).toContain('entry_title.ilike."%governor%"');
  });

  it("filters fallback-date types on the second column only when the first is empty", () => {
    expect(fallbackDateFilter(maintenance, "2026-10-01", "2026-10-31")).toBe(
      "and(date_completed.gte.2026-10-01,date_completed.lte.2026-10-31),and(date_completed.is.null,date_started.gte.2026-10-01,date_started.lte.2026-10-31)",
    );
    expect(fallbackDateFilter(oil, "2026-10-01", "2026-10-31")).toBeNull();
  });
});
