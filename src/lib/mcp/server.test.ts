import { describe, expect, it, vi } from "vitest";
import { RECORD_TYPES } from "./catalog";
import { fetchAcrossTypes, fetchPage, fetchRecord } from "./records";
import { tools } from "./tools";
import type { McpSession } from "./access";

const OWNER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const AIRCRAFT = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

/** A stand-in database client that records every call made on each query. */
function recordingClient(rows: Record<string, unknown[]> = {}, apiCap = Infinity) {
  const queries: { table: string; calls: [string, unknown[]][] }[] = [];
  const client = {
    from(table: string) {
      const entry = { table, calls: [] as [string, unknown[]][] };
      queries.push(entry);
      let start = 0, end = Infinity;
      const result = () => ({ data: (rows[table] ?? []).slice(start, Math.min(end + 1, start + apiCap)), count: (rows[table] ?? []).length, error: null });
      const builder: any = new Proxy({}, {
        get(_target, prop: string) {
          if (prop === "then") return (resolve: (value: unknown) => void) => resolve(result());
          if (prop === "maybeSingle") {
            return () => {
              entry.calls.push(["maybeSingle", []]);
              return Promise.resolve({ data: (rows[table] ?? [])[0] ?? null, error: null });
            };
          }
          return (...args: unknown[]) => {
            entry.calls.push([prop, args]);
            if (prop === "range") { start = Number(args[0]); end = Number(args[1]); }
            return builder;
          };
        },
      });
      return builder;
    },
  };
  return { client, queries };
}

const hasEq = (calls: [string, unknown[]][], column: string, value: string) =>
  calls.some(([name, args]) => name === "eq" && args[0] === column && args[1] === value);

describe("connector server", () => {
  it("exposes only the seven read-only tools", () => {
    expect(tools.map((tool) => tool.name)).toEqual([
      "guide", "aircraft_list", "record_types", "records_list", "record_get", "records_search", "timeline",
    ]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.annotations?.destructiveHint).not.toBe(true);
    }
  });

  it("scopes every record query to the caller and the caller's aircraft, and never writes", async () => {
    const { client, queries } = recordingClient();
    const session: McpSession = { supabase: client, userId: OWNER };
    await fetchAcrossTypes(session, { aircraftId: AIRCRAFT, from: "2026-10-01", to: "2026-10-31" }, 0, 25);

    expect(queries.map((q) => q.table).sort()).toEqual(RECORD_TYPES.map((def) => def.table).sort());
    for (const query of queries) {
      expect(hasEq(query.calls, "user_id", OWNER)).toBe(true);
      expect(hasEq(query.calls, "aircraft_id", AIRCRAFT)).toBe(true);
      const names = query.calls.map(([name]) => name);
      for (const write of ["insert", "update", "upsert", "delete", "rpc"]) expect(names).not.toContain(write);
    }
  });

  it("returns nothing for a record id owned by someone else", async () => {
    // Row-level rules plus the owner filter leave no row for another owner's id.
    const { client, queries } = recordingClient({ maintenance_logs: [] });
    const session: McpSession = { supabase: client, userId: OWNER };
    const found = await fetchRecord(session, RECORD_TYPES[0], "cccccccc-cccc-cccc-cccc-cccccccccccc");
    expect(found).toBeNull();
    expect(hasEq(queries[0].calls, "user_id", OWNER)).toBe(true);
  });

  it("merges a timeline of mixed types newest first", async () => {
    const { client } = recordingClient({
      maintenance_logs: [{ id: "11111111-1111-1111-1111-111111111111", date_completed: "2026-10-10", date_started: "2026-10-08" }],
      oil_analysis_samples: [{ id: "22222222-2222-2222-2222-222222222222", sample_date: "2026-10-20" }],
      transactions: [{ id: "33333333-3333-3333-3333-333333333333", transaction_date: "2026-10-15" }],
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { records, total } = await fetchAcrossTypes(
      { supabase: client, userId: OWNER },
      { aircraftId: AIRCRAFT, from: "2026-10-01", to: "2026-10-31" },
      0,
      25,
    );
    expect(total).toBe(3);
    expect(records.map((r) => [r.type, r.date])).toEqual([
      ["oil_analysis", "2026-10-20"],
      ["transaction", "2026-10-15"],
      ["maintenance", "2026-10-10"],
    ]);
  });
});


describe("bounded effective-date pages", () => {
  it("returns the same identity and date metadata through list, search, timeline and get", async () => {
    const row = { id: "11111111-1111-1111-1111-111111111111", aircraft_id: AIRCRAFT, created_at: "2026-10-20T11:00:00.123456Z" };
    const { client } = recordingClient({ equipment: [row] });
    const session = { supabase: client, userId: OWNER };
    const def = RECORD_TYPES.find((item) => item.key === "equipment")!;
    const list = await fetchPage(session, def, { aircraftId: AIRCRAFT }, 0, 25);
    const search = await fetchAcrossTypes(session, { aircraftId: AIRCRAFT, text: "radio" }, 0, 25);
    const timeline = await fetchAcrossTypes(session, { aircraftId: AIRCRAFT, from: "2026-10-01", to: "2026-10-31" }, 0, 25);
    const full = await fetchRecord(session, def, row.id);
    for (const record of [list.records[0], search.records[0], timeline.records[0], full!.record]) {
      expect(record).toMatchObject({ id: `equipment:${row.id}`, date: "2026-10-20", date_source: "created_at", date_is_fallback: true, date_timestamp: "2026-10-20T11:00:00.123456Z" });
    }
  });

  it("sorts the complete bounded set before selecting a page", async () => {
    const rows = Array.from({ length: 501 }, (_, index) => ({ id: String(index), created_at: index === 500 ? "2026-11-05T12:00:00Z" : "2026-10-01T00:00:00Z" }));
    const { client, queries } = recordingClient({ equipment: rows });
    const def = RECORD_TYPES.find((item) => item.key === "equipment")!;
    const page = await fetchPage({ supabase: client, userId: OWNER }, def, { aircraftId: AIRCRAFT }, 0, 1);
    expect(page.total).toBe(501);
    expect(page.records[0].id).toBe("equipment:500");
    expect(queries).toHaveLength(3);
  });

  it("rejects mixed preferred and fallback dates above the cap instead of returning misleading pages", async () => {
    const rows = Array.from({ length: 1001 }, (_, index) => ({ id: String(index), installed_date: index % 2 ? "2026-10-01" : null, created_at: "2026-11-05T12:00:00Z" }));
    const { client } = recordingClient({ equipment: rows });
    await expect(fetchPage({ supabase: client, userId: OWNER }, RECORD_TYPES.find((item) => item.key === "equipment")!, { aircraftId: AIRCRAFT }, 0, 25)).rejects.toThrow("Narrow the dates");
  });
});


it("continues from the actual rows received when the Data API cap is smaller", async () => {
  const rows = Array.from({ length: 6 }, (_, index) => ({ id: String(index), created_at: `2026-10-0${index + 1}T12:00:00Z` }));
  const { client, queries } = recordingClient({ equipment: rows }, 2);
  const page = await fetchPage({ supabase: client, userId: OWNER }, RECORD_TYPES.find((item) => item.key === "equipment")!, { aircraftId: AIRCRAFT }, 0, 6);
  expect(page.records.map((row) => row.id)).toEqual(["equipment:5", "equipment:4", "equipment:3", "equipment:2", "equipment:1", "equipment:0"]);
  expect(queries.map((q) => q.calls.find(([name]) => name === "range")?.[1][0])).toEqual([0, 2, 4]);
});
