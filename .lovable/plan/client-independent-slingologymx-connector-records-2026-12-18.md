# Client-independent SlingologyMX connector records

## Goal
Make the existing read-only connector easy for any assistant to discover from its descriptions, while keeping its tools, arguments, identifiers and access protections stable.

## Confirmed choices
- Missing airframe and engine hours remain present as `null`; never estimate them.
- When no event date was entered, use the date added to SlingologyMX and explicitly label it as an added date.
- Every record’s main `date` becomes `YYYY-MM-DD`. Preserve exact timestamps in a separate field and use them to order same-day timestamped records.

## Changes in build order

### 1. Descriptions and identity
Use these descriptions, without requiring prior knowledge of MX:
- `record_types`: Describes every type of record held for an aircraft, with its fields and count.
- `records_list`: Lists records of one type, newest first, optionally by date range or text; paginated.
- `record_get`: Fetches one record in full by its id, with the names of its attachments.
- `records_search`: Searches records of every type for text, optionally within a date range; paginated.
- `timeline`: Lists every record of every type in a date range, newest first; paginated.
- `aircraft_list`: Lists the signed-in owner's aircraft.
- `guide`: Describes this server: read-only aircraft records, the tools, the field conventions.

Keep the platform-required server identifier `slingologymx` and display title `SlingologyMX`. The brief’s requested mixed-case protocol name differs from that required identifier; do not promise a protocol name change. Verify and report the generated identity as clients receive it.

Keep all seven tool names, input arguments and existing record fields. The date metadata below is additive, apart from the explicitly approved normalization of `date`.

### 2. One date convention for every record tool
Update the shared catalog and record shaping:
- Prefer the existing event-date columns in their existing order; use `created_at` only when those dates are missing.
- Return `date_source` as the selected source column, and `date_is_fallback` as true only when the added date substitutes for a missing event date.
- Return `date_timestamp` as the full normalized UTC timestamp when the selected source is timestamped, including an added-date fallback; otherwise return null. Do not invent midnight as an event time.
- Return `date` as the corresponding ISO calendar date; use UTC for timestamp-derived dates, without changing date-only event values.
- If neither an event date nor an added date exists, return null and explain the limitation rather than fabricate a date.
- Keep missing numeric values null, including zero as a genuine distinct value.

Apply the same effective-date rule to date-range filtering and newest-first ordering in lists, search and timeline. Date ranges stay inclusive. Same-day timestamped records sort by their exact timestamps, with a stable identifier tie-breaker; date-only records use a deterministic same-day placement, without claiming an exact time.

### 3. Software-version and guide conventions
Begin the equipment software field description with “Current version, not a history”. Explain that dated maintenance records provide historical installation evidence.

Update `guide` and `record_types` to describe ISO dates, timestamp preservation, added-date fallback, null hours, stable `type:uuid` identifiers and the actual paging limits. Preserve attachments as names only.

### 4. Verification and client-facing examples
Add small tests beside the existing connector tests for:
- Identical record identifiers and date metadata across list, search, timeline and get.
- Missing hours remaining null and actual zero remaining zero.
- Event-date precedence, added-date fallback and its explicit labeling.
- Exact timestamp preservation and same-day ordering.
- Inclusive date filtering for timestamped events and fallback dates.
- Unchanged read-only record access, explicit owner filters and paging limits.

Run the relevant existing tests and check the latest application checks. Extract the MCP manifest after the final edit and verify that the SDK-generated function contains the updated descriptions and record conventions; never hand-edit the generated function.

Read a real service-bulletin record and a month containing it, and produce the requested `record_get` and `timeline` examples through the connector’s shared code. Paste the seven names and descriptions plus those two responses back to the user. Label code-generated examples accurately: they are not proof of an authenticated call from Claude. If authorized client access is available, verify actual tool responses without pasting session tokens or bypassing OAuth.

## Technical details and boundaries
- Implementation belongs in `src/lib/mcp/`, primarily the tool definitions, `catalog.ts`, `records.ts`, guide and existing tests.
- All eleven catalog tables have `created_at`, confirmed by a schema query in this turn; no new database fields or stored dates are needed.
- Keep OAuth-only access, Approved-member and connector-enabled checks, caller-scoped access and explicit owner filters. Administrators receive no extra aircraft access.
- Keep the current stable record-id format. A restored record is a newly created record with a new identifier; deleted identifiers must not be reassigned.
- Existing multi-date queries sort at most 1,000 rows in memory, while their count can describe more rows. Adding fallback dates must not silently present a truncated set as complete: detect overflow and return a plain request to narrow the dates before returning an unreliable page. Test this boundary with mixed event dates and fallback dates above the cap. Keep the existing maximum page size of 100 and cross-type window of 500, and explain these limits in the guide.
- No version bump, new tools, write operations, UI redesign or new services are included.

## Optional idea, not included
Move effective-date ordering and pagination into the database to remove the 1,000-row in-memory boundary and support complete traversal of larger date windows. This is a separate, larger change requiring the owner’s approval; this plan instead makes the limit explicit and prevents misleading pages.

## Release
The authorization service and connector already exist; this work enables no new service. Manifest extraction confirms generated configuration, not hosted availability. The existing published revision remains unchanged until republishing. After successful checks, provide the publish action so the user can release the updated connector.
