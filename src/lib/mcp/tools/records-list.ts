import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { logAccess, openSession, reply, requireAircraft } from "../access";
import { RECORD_TYPES, getRecordType, nextOffset } from "../catalog";
import { fetchPage } from "../records";
import { aircraftIdArg, dateFromArg, dateToArg, limitArg, offsetArg, parsePaging, parseRange, parseText } from "./shared";

export default defineTool({
  name: "records_list",
  title: "List records of one type",
  description: "Records of one type for one aircraft, newest first, optionally limited by date range and free text. Returns total and next_offset.",
  inputSchema: {
    aircraft_id: aircraftIdArg,
    type: z.string().describe("Record type key from record_types, for example maintenance."),
    date_from: dateFromArg.optional(),
    date_to: dateToArg.optional(),
    text: z.string().optional().describe("Words to find in the type's free-text fields."),
    limit: limitArg,
    offset: offsetArg,
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ aircraft_id, type, date_from, date_to, text, limit, offset }, ctx) => {
    const session = await openSession(ctx);
    const aircraft = await requireAircraft(session, aircraft_id);
    const def = getRecordType(type);
    if (!def) {
      throw new ToolError(`No record type "${type}". Types are: ${RECORD_TYPES.map((item) => item.key).join(", ")}.`);
    }
    const range = parseRange(date_from, date_to);
    const page = parsePaging(limit, offset, false);
    const { records, total } = await fetchPage(
      session,
      def,
      { aircraftId: aircraft.id, ...range, text: parseText(text, false) },
      page.offset,
      page.limit,
    );
    await logAccess(session, "records_list", aircraft.id);
    return reply({
      aircraft_id: aircraft.id,
      type: def.key,
      total,
      offset: page.offset,
      limit: page.limit,
      next_offset: nextOffset(page.offset, records.length, total),
      records,
    });
  },
});
