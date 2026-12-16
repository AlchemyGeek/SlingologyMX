import { defineTool } from "@lovable.dev/mcp-js";
import { logAccess, openSession } from "../access";
import { DEFAULT_LIMIT, MAX_LIMIT, MAX_WINDOW } from "../catalog";

export const GUIDE_TEXT = `SlingologyMX is the owner's aircraft maintenance tracker. This server gives read-only access to the signed-in owner's own aircraft and records. Nothing can be created, edited or deleted through it.

Tools
- guide: this text. Call it once per conversation.
- aircraft_list: the owner's aircraft with latest counters. Start here to get an aircraft_id.
- record_types(aircraft_id): every kind of record MX holds for that aircraft, with fields and counts.
- records_list(aircraft_id, type, date_from?, date_to?, text?, limit?, offset?): records of one type, newest first.
- record_get(id): one record in full.
- records_search(aircraft_id, text, date_from?, date_to?, limit?, offset?): text search across all types.
- timeline(aircraft_id, date_from, date_to, limit?, offset?): every record of every type in a date range, newest first.

Conventions
- Record ids look like "type:uuid" (for example "maintenance:1b2c..."). Cite records by date and id.
- Dates are ISO 8601: YYYY-MM-DD, or a full UTC timestamp for counter readings and directive history. Date filters take YYYY-MM-DD and are inclusive.
- "date" is the record's own date (for maintenance: completed date, else start date). It is null when none is recorded.
- Hours are numbers. tach and hobbs are the instrument readings; hours_airframe, hours_engine and hours_prop are component total times at the event.
- A missing value is null. Null never means zero. In oil analyses, "qualifiers" marks readings below the lab's detection limit.
- Text is returned in the owner's words. In lists, long text is cut at 300 characters and named in "truncated_fields"; record_get returns it in full along with detail-only fields.
- Attachments and linked documents are returned as names only.
- Lists return "total" and "next_offset" (null on the last page). limit defaults to ${DEFAULT_LIMIT}, maximum ${MAX_LIMIT}. For records_search and timeline, offset + limit cannot exceed ${MAX_WINDOW}; narrow the dates instead.
- Equipment holds only the software version currently on file, with no dated history. Do not present it as the version installed on an earlier date; use dated maintenance records as evidence.
- MX has no flight log, squawk list, fuel-consumption log, weight and balance or document library. Inspections and oil changes are maintenance records.`;

export default defineTool({
  name: "guide",
  title: "Guide",
  description: "What this server is, that it is read-only, the tool list and the field conventions. Call once per conversation.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    const session = await openSession(ctx);
    await logAccess(session, "guide", null);
    return { content: [{ type: "text", text: GUIDE_TEXT }] };
  },
});
