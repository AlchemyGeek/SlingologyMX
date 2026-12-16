import { auth, defineMcp } from "@lovable.dev/mcp-js";
import { tools } from "./tools";

// Vite inlines the stable ref; the published SUPABASE_URL may be a proxy.
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "slingologymx",
  title: "SlingologyMX",
  // Keep in step with the app version in package.json.
  version: "26.11.03",
  instructions:
    "Read-only access to the signed-in owner's aircraft maintenance records in SlingologyMX. Call guide first, then aircraft_list. Cite records by date and id. Nothing can be changed through this server.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools,
});
