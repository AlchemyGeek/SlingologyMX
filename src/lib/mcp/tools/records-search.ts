import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { logAccess, openSession, reply, requireAircraft } from "../access";
import { nextOffset } from "../catalog";
import { fetchAcrossTypes } from "../records";
import { aircraftIdArg, dateFromArg, dateToArg, limitArg, offsetArg, parsePaging, parseRange, parseText } from "./shared";

export default defineTool({
  name: "records_search",
  title: "Search all records",
  description: "Free-text search across every record type for one aircraft, newest first, with the type on each record.",
  inputSchema: {
    aircraft_id: aircraftIdArg,
    text: z.string().describe("Words to find, for example governor."),
    date_from: dateFromArg.optional(),
    date_to: dateToArg.optional(),
    limit: limitArg,
    offset: offsetArg,
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ aircraft_id, text, date_from, date_to, limit, offset }, ctx) => {
    const session = await openSession(ctx);
    const aircraft = await requireAircraft(session, aircraft_id);
    const search = parseText(text, true);
    const range = parseRange(date_from, date_to);
    const page = parsePaging(limit, offset, true);
    const { records, total } = await fetchAcrossTypes(
      session,
      { aircraftId: aircraft.id, ...range, text: search },
      page.offset,
      page.limit,
    );
    await logAccess(session, "records_search", aircraft.id);
    return reply({
      aircraft_id: aircraft.id,
      text: search,
      total,
      offset: page.offset,
      limit: page.limit,
      next_offset: nextOffset(page.offset, records.length, total),
      records,
    });
  },
});
