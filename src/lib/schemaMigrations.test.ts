import { describe, it, expect } from "vitest";
import { CURRENT_SCHEMA_VERSION, migrateToCurrentVersion } from "./schemaMigrations";

const base = (version: string, aircraft: any, logs: any[]) => ({
  version, exportDate: "2026-11-01", aircraft,
  tables: { aircraft_counters: [], aircraft_counter_history: [], subscriptions: [], notifications: [], maintenance_logs: logs,
    directives: [], aircraft_directive_status: [], directive_history: [], maintenance_directive_compliance: [], equipment: [], transactions: [], reserves: [], oil_analysis_samples: [] },
});

describe("2.2 compression fields", () => {
  it("upgrades 2.1 backups with 4 cylinders, 60 threshold, no readings", () => {
    const r = migrateToCurrentVersion(base("2.1", { registration: "N1", model_make: null, serial_number: null }, [{ id: "a" }]));
    expect(r.data!.version).toBe(CURRENT_SCHEMA_VERSION);
    expect(r.data!.aircraft!.cylinder_count).toBe(4);
    expect(r.data!.aircraft!.compression_warning_threshold).toBe(60);
    expect(r.data!.tables.maintenance_logs[0].cylinder_compressions).toBeNull();
  });
  it("keeps 2.2 values unchanged", () => {
    const r = migrateToCurrentVersion(base("2.2", { registration: "N1", model_make: null, serial_number: null, cylinder_count: 6, compression_warning_threshold: 55 }, [{ id: "a", cylinder_compressions: [72, 74] }]));
    expect(r.data!.aircraft!.cylinder_count).toBe(6);
    expect(r.data!.aircraft!.compression_warning_threshold).toBe(55);
    expect(r.data!.tables.maintenance_logs[0].cylinder_compressions).toEqual([72, 74]);
  });
});

describe("2.3 shop documents", () => {
  it("upgrades a 2.2 backup with no shop documents and keeps the ones a 2.3 backup holds", () => {
    const old = migrateToCurrentVersion(base("2.2", null, []));
    expect(old.data!.version).toBe("2.3");
    expect(old.data!.tables.maintenance_documents).toEqual([]);
    expect(old.data!.tables.maintenance_document_comments).toEqual([]);
    const current: any = base("2.3", null, []);
    current.tables.maintenance_documents = [{ id: "d1", title: "Work list" }];
    current.tables.maintenance_document_comments = [{ id: "c1", document_id: "d1" }];
    const r = migrateToCurrentVersion(current);
    expect(r.data!.tables.maintenance_documents).toHaveLength(1);
    expect(r.data!.tables.maintenance_document_comments).toHaveLength(1);
    expect(r.unrecognizedTables).toEqual([]);
  });
});
