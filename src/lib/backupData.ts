import { supabase } from "@/integrations/supabase/client";
import { BACKUP_TABLE_KEYS, type BackupTableKey, type BackupTables } from "./backupTables";

const PAGE_SIZE = 1000;

async function fetchAllRows(table: BackupTableKey, userId: string, aircraftId: string): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .eq("user_id", userId)
      .eq("aircraft_id", aircraftId)
      .order("id")
      .range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
  }
  return rows;
}

/** Every record of every backup kind for one aircraft; fails rather than returning a partial set. */
export async function fetchBackupTables(userId: string, aircraftId: string): Promise<BackupTables> {
  const results = await Promise.all(BACKUP_TABLE_KEYS.map((key) => fetchAllRows(key, userId, aircraftId)));
  return Object.fromEntries(BACKUP_TABLE_KEYS.map((key, i) => [key, results[i]])) as BackupTables;
}
