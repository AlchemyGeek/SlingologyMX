import { ToolError } from "@lovable.dev/mcp-js";
import {
  RECORD_TYPES,
  type Json,
  type RecordTypeDef,
  dateBounds,
  fallbackDateFilter,
  recordDate,
  sortNewestFirst,
  textFilter,
  toRecord,
} from "./catalog";
import { MESSAGES, type McpSession } from "./access";

export interface RecordFilter {
  aircraftId: string;
  from?: string;
  to?: string;
  text?: string;
}

/** Most rows read for a type whose date falls back to a second column and is sorted in memory. */
export const MEMORY_CAP = 1000;

function fail(error: { message?: string }): never {
  console.error("mcp query failed", error?.message);
  throw new ToolError(MESSAGES.unavailable);
}

/** Every record query starts here: always scoped to the caller and one of the caller's aircraft. */
function scoped(session: McpSession, def: RecordTypeDef, filter: RecordFilter, columns: string, head = false) {
  let query = session.supabase
    .from(def.table)
    .select(columns, { count: "exact", head })
    .eq("user_id", session.userId)
    .eq("aircraft_id", filter.aircraftId);

  if (def.dateColumns.length === 1) {
    const { gte, lte } = dateBounds(def, filter.from, filter.to);
    if (gte) query = query.gte(def.dateColumns[0], gte);
    if (lte) query = query.lte(def.dateColumns[0], lte);
  } else {
    const range = fallbackDateFilter(def, filter.from, filter.to);
    if (range) query = query.or(range);
  }
  return query;
}

function selectColumns(def: RecordTypeDef): string {
  return def.embed ? `*, ${def.embed}` : "*";
}

export async function countRecords(session: McpSession, def: RecordTypeDef, aircraftId: string): Promise<number> {
  const { count, error } = await scoped(session, def, { aircraftId }, "id", true);
  if (error) fail(error);
  return count ?? 0;
}

/** One page of one type, newest first. */
export async function fetchPage(
  session: McpSession,
  def: RecordTypeDef,
  filter: RecordFilter,
  offset: number,
  limit: number,
): Promise<{ records: { [key: string]: Json }[]; total: number }> {
  let query = scoped(session, def, filter, selectColumns(def));
  if (filter.text) {
    const search = textFilter(def, filter.text);
    if (!search) return { records: [], total: 0 };
    query = query.or(search);
  }
  query = query.order(def.dateColumns[0], { ascending: false, nullsFirst: false }).order("id", { ascending: true });

  if (def.dateColumns.length === 1) {
    const { data, count, error } = await query.range(offset, offset + limit - 1);
    if (error) fail(error);
    return { records: (data ?? []).map((row: unknown) => toRecord(def, row, "list")), total: count ?? 0 };
  }

  // The date falls back to a second column, so order in memory.
  const { data, count, error } = await query.limit(MEMORY_CAP);
  if (error) fail(error);
  const rows = [...(data ?? [])].sort((a: any, b: any) => {
    const da = recordDate(def, a) ?? "";
    const db = recordDate(def, b) ?? "";
    if (da !== db) return da < db ? 1 : -1;
    return String(a.id) < String(b.id) ? -1 : 1;
  });
  return {
    records: rows.slice(offset, offset + limit).map((row) => toRecord(def, row, "list")),
    total: count ?? rows.length,
  };
}

/** Records of every type merged newest first: the first offset + limit of each type, then one slice. */
export async function fetchAcrossTypes(session: McpSession, filter: RecordFilter, offset: number, limit: number) {
  const pages = await Promise.all(RECORD_TYPES.map((def) => fetchPage(session, def, filter, 0, offset + limit)));
  const merged = sortNewestFirst(pages.flatMap((page) => page.records));
  return {
    records: merged.slice(offset, offset + limit),
    total: pages.reduce((sum, page) => sum + page.total, 0),
  };
}

/** One record in full, only if it belongs to the caller. */
export async function fetchRecord(session: McpSession, def: RecordTypeDef, uuid: string) {
  const { data, error } = await session.supabase
    .from(def.table)
    .select(selectColumns(def))
    .eq("id", uuid)
    .eq("user_id", session.userId)
    .maybeSingle();
  if (error) fail(error);
  if (!data) return null;
  return { record: toRecord(def, data, "full"), aircraftId: (data.aircraft_id as string | null) ?? null };
}
