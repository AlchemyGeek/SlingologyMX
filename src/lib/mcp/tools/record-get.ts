import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { MESSAGES, logAccess, openSession, reply } from "../access";
import { parseRecordId } from "../catalog";
import { fetchRecord } from "../records";

export default defineTool({
  name: "record_get",
  title: "Get one record",
  description: "Fetches one record in full by its id, with the names of its attachments.",
  inputSchema: { id: z.string().describe("Record id as returned by the list tools, for example maintenance:1b2c...") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ id }, ctx) => {
    const session = await openSession(ctx);
    const parsed = parseRecordId(id);
    if (!parsed) throw new ToolError(MESSAGES.noRecord);
    const found = await fetchRecord(session, parsed.def, parsed.uuid);
    if (!found) throw new ToolError(MESSAGES.noRecord);
    await logAccess(session, "record_get", found.aircraftId);
    return reply({ aircraft_id: found.aircraftId, record: found.record });
  },
});
