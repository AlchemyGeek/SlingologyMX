import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { MESSAGES, logAccess, openSession, reply } from "../access";

const num = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export default defineTool({
  name: "aircraft_list",
  title: "List aircraft",
  description: "The signed-in owner's aircraft with registration, make and model, engine model and serial where known, and the latest counter readings.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    const session = await openSession(ctx);
    const { supabase, userId } = session;
    const [aircraft, counters, engines, oil] = await Promise.all([
      supabase
        .from("aircraft")
        .select("id, registration, model_make, serial_number, is_primary, link_hobbs_to_tach")
        .eq("user_id", userId)
        .order("is_primary", { ascending: false })
        .order("registration", { ascending: true }),
      supabase
        .from("aircraft_counters")
        .select("aircraft_id, tach, hobbs, airframe_total_time, engine_total_time, prop_total_time, updated_at")
        .eq("user_id", userId),
      supabase
        .from("equipment")
        .select("aircraft_id, model_or_part_number, serial_number")
        .eq("user_id", userId)
        .eq("category", "Engine")
        .eq("archived", false),
      supabase
        .from("oil_analysis_samples")
        .select("aircraft_id, engine_model, engine_serial, sample_date")
        .eq("user_id", userId)
        .order("sample_date", { ascending: false })
        .limit(200),
    ]);
    const failed = aircraft.error ?? counters.error ?? engines.error ?? oil.error;
    if (failed) {
      console.error("mcp aircraft_list failed", failed.message);
      throw new ToolError(MESSAGES.unavailable);
    }
    await logAccess(session, "aircraft_list", null);

    const rows = (aircraft.data ?? []).map((plane: any) => {
      const counter = (counters.data ?? []).find((c: any) => c.aircraft_id === plane.id);
      const installed = (engines.data ?? []).filter((item: any) => item.aircraft_id === plane.id);
      const sample = (oil.data ?? []).find((item: any) => item.aircraft_id === plane.id);
      // Only an unambiguous installed engine counts; otherwise fall back to the latest oil report.
      const engine = installed.length === 1 ? installed[0] : null;
      const engineModel = engine?.model_or_part_number || sample?.engine_model || null;
      const engineSerial = engine?.serial_number || sample?.engine_serial || null;
      return {
        id: plane.id as string,
        registration: plane.registration as string,
        make_model: (plane.model_make as string | null) ?? null,
        serial_number: (plane.serial_number as string | null) ?? null,
        is_primary: Boolean(plane.is_primary),
        engine_model: engineModel as string | null,
        engine_serial: engineSerial as string | null,
        engine_source: engine ? "equipment list" : engineModel || engineSerial ? "latest oil analysis report" : null,
        tach: num(counter?.tach),
        hobbs: plane.link_hobbs_to_tach ? null : num(counter?.hobbs),
        hours_airframe: num(counter?.airframe_total_time),
        hours_engine: num(counter?.engine_total_time),
        hours_prop: num(counter?.prop_total_time),
        counters_updated_at: counter?.updated_at ? new Date(counter.updated_at).toISOString() : null,
      };
    });
    return reply({ total: rows.length, aircraft: rows });
  },
});
