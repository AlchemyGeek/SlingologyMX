import { defineTool } from "@lovable.dev/mcp-js";
import { logAccess, openSession, reply, requireAircraft } from "../access";
import { nextOffset } from "../catalog";
import { fetchAcrossTypes } from "../records";
import { aircraftIdArg, dateFromArg, dateToArg, limitArg, offsetArg, parsePaging, parseRange } from "./shared";

export default defineTool({
  name: "timeline",
  title: "Timeline",
  description: "Every record of every type for one aircraft within a date range, newest first, with the type on each record. Use it for what changed between two dates.",
  inputSchema: {
    aircraft_id: aircraftIdArg,
    date_from: dateFromArg,
    date_to: dateToArg,
    limit: limitArg,
    offset: offsetArg,
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ aircraft_id, date_from, date_to, limit, offset }, ctx) => {
    const session = await openSession(ctx);
    const aircraft = await requireAircraft(session, aircraft_id);
    const range = parseRange(date_from, date_to);
    const page = parsePaging(limit, offset, true);
    const { records, total } = await fetchAcrossTypes(session, { aircraftId: aircraft.id, ...range }, page.offset, page.limit);
    await logAccess(session, "timeline", aircraft.id);
    return reply({
      aircraft_id: aircraft.id,
      date_from: range.from,
      date_to: range.to,
      total,
      offset: page.offset,
      limit: page.limit,
      next_offset: nextOffset(page.offset, records.length, total),
      records,
    });
  },
});
