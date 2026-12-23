/**
 * The one list of record kinds a backup holds. Export, the file check, the
 * restore preview, the restore itself and its results all read this list, so a
 * kind of record cannot be downloaded without also being restorable.
 *
 * Order is the restore order: a kind comes after the kinds it links to.
 * Adding a table here makes TypeScript require its restore step in
 * src/pages/DataManagement.tsx.
 */
export const BACKUP_TABLES = [
  { key: "equipment", label: "Equipment" },
  { key: "aircraft_counters", label: "Aircraft Counters" },
  { key: "aircraft_counter_history", label: "Counter History" },
  { key: "subscriptions", label: "Commitments" },
  { key: "directives", label: "Directives" },
  { key: "maintenance_logs", label: "Maintenance Logs" },
  { key: "notifications", label: "Notifications" },
  { key: "aircraft_directive_status", label: "Directive Status" },
  { key: "directive_history", label: "Directive History" },
  { key: "maintenance_directive_compliance", label: "Compliance Records" },
  { key: "transactions", label: "Transactions" },
  { key: "reserves", label: "Reserves" },
  { key: "oil_analysis_samples", label: "Oil Analysis Samples" },
  { key: "maintenance_documents", label: "Shop Documents" },
  { key: "maintenance_document_reviewers", label: "Shop Document Reviewers" },
  { key: "maintenance_document_comments", label: "Shop Document Comments" },
] as const;

/**
 * Fields that never leave the account in a backup: the owner id (replaced on restore),
 * and the secrets behind a shop document's share link, so a backup file cannot be used
 * to open or impersonate anyone on a shared document.
 */
export const BACKUP_OMITTED_FIELDS = ["user_id", "share_token", "device_token_hashes"] as const;

export function sanitizeBackupRecords(records: any[]): any[] {
  return records.map((record) => {
    const copy = { ...record };
    BACKUP_OMITTED_FIELDS.forEach((field) => delete copy[field]);
    return copy;
  });
}

export type BackupTableKey = (typeof BACKUP_TABLES)[number]["key"];
export type BackupTables = Record<BackupTableKey, any[]>;
export type RecordCounts = Record<BackupTableKey, number>;

export const BACKUP_TABLE_KEYS: BackupTableKey[] = BACKUP_TABLES.map((t) => t.key);

export const backupTableLabels: Record<string, string> = Object.fromEntries(
  BACKUP_TABLES.map((t) => [t.key, t.label]),
);

export function emptyRecordCounts(): RecordCounts {
  return Object.fromEntries(BACKUP_TABLE_KEYS.map((k) => [k, 0])) as RecordCounts;
}

/** Every known kind as an array, missing ones empty. */
export function normalizeBackupTables(tables: Record<string, any> | null | undefined): BackupTables {
  return Object.fromEntries(
    BACKUP_TABLE_KEYS.map((k) => [k, Array.isArray(tables?.[k]) ? tables[k] : []]),
  ) as BackupTables;
}

export function countBackupRecords(tables: Record<string, any> | null | undefined): RecordCounts {
  const normalized = normalizeBackupTables(tables);
  return Object.fromEntries(BACKUP_TABLE_KEYS.map((k) => [k, normalized[k].length])) as RecordCounts;
}

export function totalRecords(counts: Partial<Record<string, number>> | null | undefined): number {
  if (!counts) return 0;
  return Object.values(counts).reduce((sum: number, n) => sum + (n ?? 0), 0);
}

export interface UnrecognizedTable {
  name: string;
  records: number;
}

/** Kinds of record a file holds that this version does not know how to restore. */
export function unrecognizedBackupTables(tables: Record<string, any> | null | undefined): UnrecognizedTable[] {
  if (!tables || typeof tables !== "object") return [];
  return Object.keys(tables)
    .filter((name) => !(BACKUP_TABLE_KEYS as string[]).includes(name))
    .map((name) => ({ name, records: Array.isArray(tables[name]) ? tables[name].length : 0 }))
    .filter((t) => t.records > 0);
}

/** First known kind whose entry is present but not a list, if any. */
export function invalidBackupTable(tables: Record<string, any>): string | null {
  return BACKUP_TABLE_KEYS.find((k) => tables[k] !== undefined && !Array.isArray(tables[k])) ?? null;
}
