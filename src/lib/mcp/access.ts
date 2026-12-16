import { ToolError, type ToolContext } from "@lovable.dev/mcp-js";
import { isUuid } from "./catalog";
import { supabaseForUser } from "./supabase";

export interface McpSession {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  userId: string;
}

export const MESSAGES = {
  notSignedIn: "Not signed in. Connect to SlingologyMX and sign in first.",
  notActive: "Your MX account is not active.",
  turnedOff: "The Claude connector is turned off in MX. Turn it on in Profile, Integrations.",
  noAircraft: "No aircraft with that id.",
  noRecord: "No record with that id.",
  unavailable: "MX could not read these records right now. Try again in a moment.",
};

/**
 * Verifies the caller before any tool reads data: signed in, Approved member,
 * connector turned on. Returns a client that acts as that caller.
 */
export async function openSession(ctx: ToolContext): Promise<McpSession> {
  if (!ctx.isAuthenticated()) throw new ToolError(MESSAGES.notSignedIn);
  const userId = ctx.getUserId();
  if (!userId) throw new ToolError(MESSAGES.notSignedIn);
  const supabase = supabaseForUser(ctx);

  const [profile, settings] = await Promise.all([
    supabase.from("profiles").select("membership_status").eq("id", userId).maybeSingle(),
    supabase.from("mcp_connector_settings").select("enabled").eq("user_id", userId).maybeSingle(),
  ]);
  if (profile.error || settings.error) {
    console.error("mcp access check failed", profile.error?.message ?? settings.error?.message);
    throw new ToolError(MESSAGES.unavailable);
  }
  if (profile.data?.membership_status !== "Approved") throw new ToolError(MESSAGES.notActive);
  if (settings.data?.enabled !== true) throw new ToolError(MESSAGES.turnedOff);
  return { supabase, userId };
}

/** Confirms the aircraft belongs to the caller, even when the caller is an administrator. */
export async function requireAircraft(session: McpSession, aircraftId: unknown) {
  if (!isUuid(aircraftId)) throw new ToolError(MESSAGES.noAircraft);
  const { data, error } = await session.supabase
    .from("aircraft")
    .select("id, registration")
    .eq("id", aircraftId)
    .eq("user_id", session.userId)
    .maybeSingle();
  if (error) {
    console.error("mcp aircraft check failed", error.message);
    throw new ToolError(MESSAGES.unavailable);
  }
  if (!data) throw new ToolError(MESSAGES.noAircraft);
  return data as { id: string; registration: string };
}

/** Records the call (tool, aircraft, time; never arguments or record contents). Fails closed. */
export async function logAccess(session: McpSession, tool: string, aircraftId: string | null) {
  const now = new Date().toISOString();
  const [log, touch] = await Promise.all([
    session.supabase.from("mcp_access_log").insert({ user_id: session.userId, aircraft_id: aircraftId, tool }),
    session.supabase
      .from("mcp_connector_settings")
      .update({ last_accessed_at: now, updated_at: now })
      .eq("user_id", session.userId),
  ]);
  if (log.error || touch.error) {
    console.error("mcp access log failed", log.error?.message ?? touch.error?.message);
    throw new ToolError("MX could not record this access, so nothing was returned. Try again in a moment.");
  }
}

export function reply(result: { [key: string]: unknown }) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(result) }],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    structuredContent: result as any,
  };
}
