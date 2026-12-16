# Read-only Claude connector for SlingologyMX

## Goal

Let an owner's own Claude (Claude Desktop) read that owner's MX records during an investigation and cite each record by date and id. Claude can never create, edit or delete anything in MX.

## What the owner gets

- A connection address to add in Claude Desktop. Claude opens MX, the owner signs in and approves the connection on a consent screen.
- A "Claude connector" section in Profile -> Integrations: on/off switch (off by default), the connection address with a copy button, last accessed time, and an activity list (tool, aircraft, time).
- Turning the switch off blocks every call immediately, whatever Claude still holds.

## Changes from the brief

- OAuth only. The personal-token fallback is not supported by the connector setup, and pasting sign-in tokens is unsafe. The existing import keys stay separate and cannot read records.
- Owner only, even for administrators. Admin accounts can see every user's records inside the app; the connector additionally filters every query to the signed-in owner, so an admin's Claude sees only the admin's own aircraft.
- Only Approved members can use it; Applied and Suspended accounts get "your MX account is not active".
- Record types are limited to what MX stores. No squawks, flight logs, fuel-consumption logs, weight and balance or document library are invented. Inspections and oil changes are returned as maintenance records with their category.
- Equipment shows its current software version only. The field description says so, so Claude does not present it as the version installed on a past date; dated evidence comes from maintenance records.

## Tools (all read-only)

- `guide` - short text: what the server is, read-only, tool list, field conventions.
- `aircraft_list` - id, registration, make_model, serial_number, engine_model and engine_serial (from the installed engine in the equipment list or latest oil report, null when unknown), tach, hobbs, hours_airframe, hours_engine, hours_prop.
- `record_types(aircraft_id)` - type key, label, one-sentence description, fields (name, type, description), count.
- `records_list(aircraft_id, type, date_from?, date_to?, text?, limit?, offset?)` - newest first, limit up to 100 (default 25), returns total and next_offset.
- `record_get(id)` - one full record, including long text and attachment names (never contents or links).
- `records_search(aircraft_id, text, date_from?, date_to?, limit?, offset?)` - across all types.
- `timeline(aircraft_id, date_from, date_to, limit?, offset?)` - every type in the range, newest first, with `type` on each.

Record ids are returned as `type:uuid` so `record_get` needs no extra argument.

## Record types

| Key | Source | Date used | Hours |
|---|---|---|---|
| maintenance | maintenance records, incl. cylinder compressions and costs | completed date, else start date | tach, hobbs, airframe, engine, prop at event |
| directive | directives and bulletins with the aircraft's applicability and compliance status | effective date, else issue date | next due tach |
| compliance_event | compliance events | compliance date | counter type and value |
| directive_history | directive change history | entry time | - |
| equipment | equipment, incl. serial, current software version, archived flag | installed date, else purchase date | - |
| oil_analysis | oil samples with all metrics, qualifiers and lab comments | sample date | hours on engine, hours on oil |
| counter_reading | counter history | change date | all five counters |
| reminder | notifications | due date | counter value when counter-based |
| commitment | commitments | start date | - |
| transaction | transactions (all statuses, status shown) | transaction date | - |
| reserve | reserves | start date | start counter value |

Rules: ISO 8601 dates; hours as numbers; missing values are null, never zero; oil detection-limit qualifiers are returned as stored; text is returned verbatim.

## Build steps

1. Database: two new owner-only tables.
   - Connector settings: one row per user with enabled flag and last accessed time.
   - Access log: user, aircraft, tool, time. No arguments or record contents. Owner can read and add own rows only; no edit.
2. Turn on the sign-in authorization service for external apps, and check that sign-in tokens use the key type external apps can verify (switch it if not; existing sessions keep working).
3. Consent screen at `/.lovable/oauth/consent`: shows the app name, signed-in account, "read-only access to your aircraft records", Approve and Cancel, plus expired/invalid/error states.
4. Sign-in flow: carry the consent address through password sign-in, sign-up confirmation, Google sign-in and the disclaimer page, so the owner returns to the consent screen instead of the dashboard. Only same-site addresses are accepted.
5. Server: one file per tool, a shared record catalog (type -> table, date column, hours columns, text columns, field descriptions) driving `record_types`, list, get, search and timeline, so adding a type later is one catalog entry.
6. Every tool: verify the token, check Approved membership, check the connector is on, check the aircraft belongs to the caller, query as the caller with an explicit owner filter, then write one access-log row and update last accessed.
7. Profile -> Integrations: the "Claude connector" section described above.
8. Tests, then publish. The connector only becomes reachable after publishing.

## Tests

- Unit: catalog mapping for each type (date choice, null hours, attachment names only), pagination (limit cap, next_offset, total), timeline merge order across types, text filter, id parsing, plain-word errors.
- Access: with two test owners, owner A's queries return nothing for owner B's aircraft and `record_get` on B's id returns "no record with that id"; same for an admin caller.
- Read-only: the server registers no tool that writes records; the only writes are the access log and last-accessed time.
- After publishing: connect a real Claude Desktop and run `aircraft_list`, `record_types` and a one-month `timeline`. This last step needs you, since it uses your sign-in.

## Technical details

- `@lovable.dev/mcp-js` with `mcpPlugin()` in `vite.config.ts`; entry `src/lib/mcp/index.ts`, tools in `src/lib/mcp/tools/`, catalog in `src/lib/mcp/catalog.ts`, client factory in `src/lib/mcp/supabase.ts` (`supabaseForUser` only; no service-role or anonymous client).
- `defineMcp`: name `slingologymx`, title `SlingologyMX`, version from the app, `auth.oauth.issuer` with the direct project issuer, `requireOAuthClientClaim` kept on so copied session tokens are rejected.
- All tools annotated `readOnlyHint: true`; `supabase/functions/mcp/index.ts` is generated, not hand-written, and deployed only by publish.
- Search and timeline query each type with a bounded window (offset + limit rows per type), merge by date in memory, then slice; totals from count queries.
- Text search uses case-insensitive matching on each type's free-text columns with the input escaped.
- New route in `src/App.tsx` for the consent page; `oauthReturnPath` helper validates `next`.
- Manifest extracted after the last MCP edit.

## Optional ideas

- "Connected apps" list with per-app disconnect, if the sign-in service exposes grant listing to the app; otherwise the on/off switch is the revoke.
- Automatic clean-up of access-log rows older than 90 days.
- A dated software-version history on equipment, so "what firmware was installed on Nov 4" has a direct answer in future.
- In-browser tools for assistants running inside the MX page; left out because the brief targets Claude Desktop.
