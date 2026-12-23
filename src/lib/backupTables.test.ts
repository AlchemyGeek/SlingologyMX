import { describe, it, expect } from "vitest";
import { BACKUP_TABLES, BACKUP_TABLE_KEYS, countBackupRecords, sanitizeBackupRecords, totalRecords } from "./backupTables";
import { CURRENT_SCHEMA_VERSION, migrateToCurrentVersion } from "./schemaMigrations";

const oneOfEach = () => Object.fromEntries(BACKUP_TABLE_KEYS.map((k) => [k, [{ id: `${k}-1` }]]));

describe("backup and restore share one record list", () => {
  it("every kind of record in a current backup is still there after the file check", () => {
    const r = migrateToCurrentVersion({ version: CURRENT_SCHEMA_VERSION, exportDate: "2026-12-01", aircraft: null, tables: oneOfEach() });
    expect(r.success).toBe(true);
    for (const t of BACKUP_TABLES) expect(r.data!.tables[t.key], t.label).toHaveLength(1);
    expect(totalRecords(countBackupRecords(r.data!.tables))).toBe(BACKUP_TABLES.length);
    expect(r.unrecognizedTables).toEqual([]);
  });

  it("no kind of record is lost when an older backup is upgraded", () => {
    for (const version of ["1.0", "1.4", "1.9", "2.1"]) {
      const r = migrateToCurrentVersion({ version, exportDate: "2026-01-01", tables: oneOfEach() });
      expect(r.success, version).toBe(true);
      expect(r.data!.version).toBe(CURRENT_SCHEMA_VERSION);
      for (const t of BACKUP_TABLES) expect(r.data!.tables[t.key], `${version} ${t.label}`).toHaveLength(1);
    }
  });

  it("reports records the file holds that cannot be restored instead of dropping them silently", () => {
    const r = migrateToCurrentVersion({
      version: CURRENT_SCHEMA_VERSION, exportDate: "2026-12-01", aircraft: null,
      tables: { ...oneOfEach(), flight_logs: [{ id: 1 }, { id: 2 }], empty_extra: [] },
    });
    expect(r.unrecognizedTables).toEqual([{ name: "flight_logs", records: 2 }]);
    expect((r.data!.tables as any).flight_logs).toBeUndefined();
  });

  it("treats a missing kind as empty and rejects one that is not a list", () => {
    const r = migrateToCurrentVersion({ version: CURRENT_SCHEMA_VERSION, exportDate: "x", tables: { equipment: [{ id: 1 }] } });
    expect(countBackupRecords(r.data!.tables).equipment).toBe(1);
    expect(countBackupRecords(r.data!.tables).transactions).toBe(0);
    expect(migrateToCurrentVersion({ version: CURRENT_SCHEMA_VERSION, exportDate: "x", tables: { reserves: {} } }).success).toBe(false);
  });

  it("backs up shop documents after the maintenance records they belong to, without link secrets", () => {
    const order = (k: string) => BACKUP_TABLE_KEYS.indexOf(k as any);
    expect(order("maintenance_documents")).toBeGreaterThan(order("maintenance_logs"));
    expect(order("maintenance_document_reviewers")).toBeGreaterThan(order("maintenance_documents"));
    expect(order("maintenance_document_comments")).toBeGreaterThan(order("maintenance_document_reviewers"));
    expect(sanitizeBackupRecords([{ id: "d", user_id: "u", title: "Work list", content: "# A", share_token: "secret", device_token_hashes: ["h"] }]))
      .toEqual([{ id: "d", title: "Work list", content: "# A" }]);
  });
});
