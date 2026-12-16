import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { logAccess, openSession, reply, requireAircraft } from "../access";
import { RECORD_TYPES, describeFields } from "../catalog";
import { countRecords } from "../records";

export default defineTool({
  name: "record_types",
  title: "List record types",
  description: "Every kind of record MX holds for one aircraft, each with a stable type key, label, description, fields and the number of records.",
  inputSchema: { aircraft_id: z.string().describe("Aircraft id from aircraft_list.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ aircraft_id }, ctx) => {
    const session = await openSession(ctx);
    const aircraft = await requireAircraft(session, aircraft_id);
    const counts = await Promise.all(RECORD_TYPES.map((def) => countRecords(session, def, aircraft.id)));
    await logAccess(session, "record_types", aircraft.id);
    return reply({
      aircraft_id: aircraft.id,
      registration: aircraft.registration,
      types: RECORD_TYPES.map((def, index) => ({
        type: def.key,
        label: def.label,
        description: def.description,
        count: counts[index],
        fields: describeFields(def),
      })),
    });
  },
});
