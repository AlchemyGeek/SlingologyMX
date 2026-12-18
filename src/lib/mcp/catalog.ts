// Record catalog for the read-only MCP server. Pure data and helpers: no I/O,
// no environment reads. Adding a record type is one entry in RECORD_TYPES.

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export type FieldType =
  | "string"
  | "text"
  | "number"
  | "boolean"
  | "date"
  | "datetime"
  | "string[]"
  | "json"
  | "names"
  | "ref";

export interface FieldDef {
  /** Name returned to the caller. */
  name: string;
  /** Database column (dotted path for embedded rows); defaults to `name`. */
  column?: string;
  type: FieldType;
  description: string;
  /** Free-text column that `text` filters search. Only text/varchar columns. */
  search?: boolean;
  /** Returned by record_get only, not in lists. */
  detail?: boolean;
  /** For `ref` fields: the record type the id points to. */
  ref?: string;
}

export interface RecordTypeDef {
  key: string;
  label: string;
  description: string;
  table: string;
  /** Date columns in order of preference; the first non-empty one is the record's date. */
  dateColumns: string[];
  dateKind: "date" | "datetime";
  /** Extra embedded select, appended to "*". */
  embed?: string;
  fields: FieldDef[];
}

export const MAX_LIMIT = 100;
export const DEFAULT_LIMIT = 25;
/** Largest offset + limit for cross-type calls (search, timeline). */
export const MAX_WINDOW = 500;
/** Longest text returned in lists; record_get returns the full text. */
export const LIST_TEXT_LIMIT = 300;

const s = (name: string, description: string, column?: string): FieldDef => ({ name, column, type: "string", description, search: true });
const e = (name: string, description: string, column?: string): FieldDef => ({ name, column, type: "string", description });
const t = (name: string, description: string, column?: string): FieldDef => ({ name, column, type: "text", description, search: true });
const n = (name: string, description: string, column?: string): FieldDef => ({ name, column, type: "number", description });
const b = (name: string, description: string, column?: string): FieldDef => ({ name, column, type: "boolean", description });
const d = (name: string, description: string, column?: string): FieldDef => ({ name, column, type: "date", description });
const dt = (name: string, description: string, column?: string): FieldDef => ({ name, column, type: "datetime", description });
const list = (name: string, description: string, column?: string): FieldDef => ({ name, column, type: "string[]", description });
const json = (name: string, description: string, column?: string): FieldDef => ({ name, column, type: "json", description, detail: true });
const names = (name: string, description: string, column: string): FieldDef => ({ name, column, type: "names", description });
const ref = (name: string, refType: string, description: string, column: string): FieldDef => ({ name, column, type: "ref", ref: refType, description });

const OIL_METALS = [
  "aluminum", "chromium", "iron", "copper", "lead", "tin", "molybdenum", "nickel", "manganese",
  "silver", "titanium", "potassium", "boron", "silicon", "sodium", "calcium", "magnesium",
  "phosphorus", "zinc", "barium",
];

export const RECORD_TYPES: RecordTypeDef[] = [
  {
    key: "maintenance",
    label: "Maintenance records",
    description: "Work done or scheduled on the aircraft, including inspections, repairs, oil changes, software updates and shop visits.",
    table: "maintenance_logs",
    dateColumns: ["date_completed", "date_started"],
    dateKind: "date",
    fields: [
      s("title", "Entry title as the owner wrote it.", "entry_title"),
      e("category", "Area of the aircraft (Airframe, Engine, Propeller, Avionics, ...)."),
      e("subcategory", "Kind of work (Inspection, Repair, Replacement, Software Update, ...)."),
      list("tags", "Owner's tags."),
      d("date_started", "Date the work started."),
      d("date_completed", "Date the work was completed; null while in progress or scheduled."),
      n("tach", "Tach reading at the event.", "tach_at_event"),
      n("hobbs", "Hobbs reading at the event.", "hobbs_at_event"),
      n("hours_airframe", "Airframe total time at the event.", "airframe_total_time"),
      n("hours_engine", "Engine total time at the event.", "engine_total_time"),
      n("hours_prop", "Propeller total time at the event.", "prop_total_time"),
      e("performed_by_type", "Who performed the work (Owner, A&P, Shop, ...)."),
      s("performed_by_name", "Name of the person who performed the work."),
      s("organization", "Shop or organization."),
      b("has_compliance_item", "Whether this entry records compliance with a directive or bulletin."),
      e("compliance_type", "Type of compliance item (AD, SB, ...)."),
      s("compliance_reference", "Reference of the directive or bulletin complied with."),
      b("is_recurring_task", "Whether this is a repeating task."),
      e("interval_type", "Repeat basis (Hours, Calendar, Mixed, None)."),
      n("interval_hours", "Repeat interval in hours."),
      n("interval_months", "Repeat interval in months."),
      e("recurrence_counter_type", "Counter the repeat interval is measured on."),
      n("next_due_hours", "Counter reading at which the task is next due."),
      d("next_due_date", "Date the task is next due."),
      n("parts_cost", "Parts cost."),
      n("labor_cost", "Labor cost."),
      n("other_cost", "Other cost."),
      n("total_cost", "Total cost."),
      json("cylinder_compressions", "Cylinder compression readings out of 80, as recorded."),
      t("notes", "Owner's notes for the entry.", "internal_notes"),
      names("attachments", "Names of attached documents (names only, no contents).", "attachment_urls"),
      dt("created_at", "When the entry was created in MX."),
      dt("updated_at", "When the entry was last edited in MX."),
    ],
  },
  {
    key: "directive",
    label: "Directives and service bulletins",
    description: "Airworthiness directives, service bulletins and similar notices tracked for the aircraft, with their applicability and compliance status.",
    table: "directives",
    dateColumns: ["effective_date", "issue_date"],
    dateKind: "date",
    embed: "aircraft_directive_status(compliance_status,first_compliance_date,last_compliance_date,last_compliance_tach,next_due_date,next_due_tach,owner_notes)",
    fields: [
      s("code", "Directive or bulletin code.", "directive_code"),
      s("title", "Title."),
      e("directive_type", "Kind of notice (FAA Airworthiness Directive, Service Bulletin, ...)."),
      e("severity", "Severity (Emergency, Mandatory, Recommended, ...)."),
      e("directive_status", "Status of the notice itself (Active, Superseded, Resolved, ...)."),
      e("category", "Area of the aircraft."),
      s("issuing_authority", "Issuing authority or manufacturer."),
      d("issue_date", "Date issued."),
      d("effective_date", "Date effective."),
      s("revision", "Revision."),
      t("applicable_serial_range", "Serial range the notice applies to."),
      t("applicability_notes", "Owner's applicability notes."),
      s("applicability_status", "Whether it applies to this aircraft (Applies, Does Not Apply, Unsure)."),
      t("applicability_reason", "Owner's reason for the applicability decision."),
      e("compliance_scope", "One-Time, Recurring, Conditional or Informational Only."),
      list("action_types", "Required action types."),
      e("initial_due_type", "How the first compliance is due."),
      n("initial_due_hours", "First compliance due at this many hours."),
      n("initial_due_months", "First compliance due within this many months."),
      d("initial_due_date", "First compliance due date."),
      n("repeat_hours", "Repeat interval in hours."),
      n("repeat_months", "Repeat interval in months."),
      s("counter_type", "Counter the hours are measured on."),
      b("terminating_action_exists", "Whether a terminating action exists."),
      s("terminating_action_summary", "Terminating action summary."),
      b("requires_log_entry", "Whether a logbook entry is required."),
      s("equipment_name", "Equipment the notice concerns."),
      s("equipment_model", "Equipment model."),
      s("equipment_serial_number", "Equipment serial number."),
      s("software_version", "Software version named by the notice."),
      s("database_version", "Database version named by the notice."),
      names("source_documents", "Names of linked source documents (names only).", "source_links"),
      b("archived", "Whether the owner archived the notice."),
      e("compliance_status", "Current compliance status for this aircraft.", "aircraft_directive_status.0.compliance_status"),
      d("first_compliance_date", "First compliance date.", "aircraft_directive_status.0.first_compliance_date"),
      d("last_compliance_date", "Most recent compliance date.", "aircraft_directive_status.0.last_compliance_date"),
      n("last_compliance_tach", "Tach at the most recent compliance.", "aircraft_directive_status.0.last_compliance_tach"),
      d("next_due_date", "Next due date.", "aircraft_directive_status.0.next_due_date"),
      n("next_due_tach", "Tach at which it is next due.", "aircraft_directive_status.0.next_due_tach"),
      { name: "status_notes", column: "aircraft_directive_status.0.owner_notes", type: "text", description: "Owner's compliance notes." },
    ],
  },
  {
    key: "compliance_event",
    label: "Compliance events",
    description: "Each time a directive or bulletin was complied with, with the date and counter reading.",
    table: "maintenance_directive_compliance",
    dateColumns: ["compliance_date"],
    dateKind: "date",
    embed: "directives(directive_code,title)",
    fields: [
      ref("directive_id", "directive", "The directive or bulletin complied with.", "directive_id"),
      { name: "directive_code", column: "directives.directive_code", type: "string", description: "Code of the directive or bulletin." },
      { name: "directive_title", column: "directives.title", type: "string", description: "Title of the directive or bulletin." },
      ref("maintenance_id", "maintenance", "Maintenance record the compliance was logged in, if any.", "maintenance_log_id"),
      s("compliance_status", "Compliance status recorded for the event."),
      d("compliance_date", "Date of compliance."),
      s("counter_type", "Counter the reading was taken on."),
      n("counter_value", "Counter reading at compliance."),
      t("notes", "Owner's notes.", "owner_notes"),
      names("documents", "Names of linked documents (names only).", "compliance_links"),
    ],
  },
  {
    key: "directive_history",
    label: "Directive change history",
    description: "Log of when directives and bulletins were created, changed or complied with in MX.",
    table: "directive_history",
    dateColumns: ["created_at"],
    dateKind: "datetime",
    fields: [
      ref("directive_id", "directive", "The directive, if it still exists.", "directive_id"),
      s("directive_code", "Directive or bulletin code at the time."),
      s("directive_title", "Title at the time."),
      s("action_type", "What happened (Create, Update, Compliance, Delete, ...)."),
      s("compliance_status", "Compliance status at the time."),
      d("first_compliance_date", "First compliance date at the time."),
      d("last_compliance_date", "Last compliance date at the time."),
      t("notes", "Notes recorded with the change."),
    ],
  },
  {
    key: "equipment",
    label: "Equipment and components",
    description: "Installed and portable equipment with serial numbers and the software version currently on file.",
    table: "equipment",
    dateColumns: ["installed_date", "purchase_date"],
    dateKind: "date",
    fields: [
      s("name", "Equipment name."),
      e("category", "Area of the aircraft."),
      s("manufacturer", "Manufacturer."),
      s("model_or_part_number", "Model or part number."),
      s("serial_number", "Serial number."),
      s("software_version_current", "Current version, not a history. Software or firmware version currently on file: this is not evidence of the version installed on an earlier date; use dated maintenance records for that.", "software_version"),
      e("install_context", "Installed, Portable, Tool or Other."),
      list("tags", "Owner's tags."),
      d("purchase_date", "Purchase date."),
      d("installed_date", "Installed date."),
      d("warranty_start_date", "Warranty start date."),
      d("warranty_expiration_date", "Warranty expiration date."),
      s("vendor", "Vendor."),
      t("notes", "Owner's notes."),
      names("documents", "Names of linked documents (names only).", "links"),
      b("archived", "True when the equipment is no longer in use on the aircraft."),
      dt("updated_at", "When the record was last edited in MX."),
    ],
  },
  {
    key: "oil_analysis",
    label: "Oil analyses",
    description: "Laboratory oil analysis reports with wear metals, physical properties and lab comments.",
    table: "oil_analysis_samples",
    dateColumns: ["sample_date"],
    dateKind: "date",
    fields: [
      ref("maintenance_id", "maintenance", "Maintenance record the sample is linked to, if any.", "maintenance_log_id"),
      d("sample_date", "Date the sample was taken."),
      d("report_date", "Date of the lab report."),
      s("lab_name", "Laboratory."),
      s("lab_number", "Lab report number."),
      s("engine_model", "Engine model on the report."),
      s("engine_serial", "Engine serial on the report."),
      n("hours_engine", "Engine hours when sampled.", "hours_on_engine"),
      n("hours_on_oil", "Hours on the oil when sampled."),
      n("makeup_oil", "Make-up oil added."),
      s("oil_brand_grade", "Oil brand and grade."),
      s("fuel_type", "Fuel type."),
      b("oil_changed", "Whether the oil was changed at sampling."),
      ...OIL_METALS.map((m) => n(m, `${m[0].toUpperCase()}${m.slice(1)} in ppm; null when not reported or below the detection limit (see qualifiers).`)),
      n("sus_viscosity_210f", "SUS viscosity at 210 F."),
      n("cst_viscosity_100c", "cSt viscosity at 100 C."),
      n("flashpoint_f", "Flashpoint in F."),
      n("fuel_percent", "Fuel dilution percent."),
      n("antifreeze_percent", "Antifreeze percent."),
      n("water_percent", "Water percent."),
      n("insolubles_percent", "Insolubles percent."),
      n("tbn", "Total base number."),
      n("tan", "Total acid number."),
      t("lab_comments", "The laboratory's comments, verbatim."),
      t("notes", "Owner's notes."),
      json("qualifiers", "Detection-limit qualifiers per metric (for example \"<\" for below the limit), as stored."),
      json("lab_ranges", "The laboratory's own limits per metric, as stored."),
      json("universal_averages", "The laboratory's fleet averages per metric, as stored."),
      json("extra_results", "Other results on the report, as stored."),
      s("source", "How the sample was entered (manual or scanned report)."),
    ],
  },
  {
    key: "counter_reading",
    label: "Counter readings",
    description: "History of the aircraft's Tach, Hobbs and component hour readings.",
    table: "aircraft_counter_history",
    dateColumns: ["change_date"],
    dateKind: "datetime",
    fields: [
      n("tach", "Tach reading."),
      n("hobbs", "Hobbs reading."),
      n("hours_airframe", "Airframe total time.", "airframe_total_time"),
      n("hours_engine", "Engine total time.", "engine_total_time"),
      n("hours_prop", "Propeller total time.", "prop_total_time"),
      s("source", "Where the reading came from."),
    ],
  },
  {
    key: "reminder",
    label: "Reminders",
    description: "Reminders due by date or by counter reading, including those generated from maintenance, directives, equipment and commitments.",
    table: "notifications",
    dateColumns: ["initial_date"],
    dateKind: "date",
    fields: [
      s("description", "Reminder text."),
      e("type", "Maintenance, Subscription, Directives or Other."),
      t("notes", "Owner's notes."),
      d("due_date", "Due date.", "initial_date"),
      e("notification_basis", "Date or Counter."),
      e("counter_type", "Counter the reminder is measured on."),
      n("due_counter_value", "Counter reading at which it is due.", "initial_counter_value"),
      n("counter_step", "Repeat interval in hours."),
      e("recurrence", "Repeat pattern."),
      n("recurrence_interval", "Custom repeat interval."),
      s("recurrence_unit", "Custom repeat unit."),
      n("alert_days", "Days before due at which MX alerts."),
      n("alert_hours", "Hours before due at which MX alerts."),
      b("is_completed", "Whether the reminder was completed."),
      dt("completed_at", "When it was completed."),
      ref("maintenance_id", "maintenance", "Linked maintenance record.", "maintenance_log_id"),
      ref("directive_id", "directive", "Linked directive.", "directive_id"),
      ref("equipment_id", "equipment", "Linked equipment.", "equipment_id"),
      ref("commitment_id", "commitment", "Linked commitment.", "subscription_id"),
    ],
  },
  {
    key: "commitment",
    label: "Commitments",
    description: "Recurring costs such as insurance, hangar, data subscriptions and memberships.",
    table: "subscriptions",
    dateColumns: ["initial_date"],
    dateKind: "date",
    fields: [
      s("name", "Commitment name.", "subscription_name"),
      e("type", "Commitment category."),
      n("cost", "Cost per occurrence."),
      e("recurrence", "How often it recurs."),
      d("start_date", "Start date.", "initial_date"),
      d("final_date", "End date, if any."),
      d("last_transaction_date", "Date of the last generated transaction."),
      t("notes", "Owner's notes."),
    ],
  },
  {
    key: "transaction",
    label: "Transactions",
    description: "Money spent or received for the aircraft, including fuel, maintenance, insurance and upgrades.",
    table: "transactions",
    dateColumns: ["transaction_date"],
    dateKind: "date",
    fields: [
      s("title", "Transaction title."),
      n("amount", "Amount."),
      e("currency", "Currency code."),
      e("direction", "Debit or Credit."),
      e("intent", "Purpose (Ownership, Operation, Maintenance, ...)."),
      e("category", "Category (Fuel, Insurance, Maintenance Parts, ...)."),
      list("tags", "Owner's tags."),
      e("status", "Pending, Posted, Skipped or Voided."),
      e("source", "Manual, Commitment, Imported or Maintenance."),
      e("reference_type", "Kind of record this transaction came from."),
      e("reference_id", "Id of the record this transaction came from."),
      t("notes", "Owner's notes."),
      names("attachments", "Names of attached documents (names only).", "attachment_urls"),
      b("include_in_cash_flow", "Counted in cash flow."),
      b("include_in_ownership_total", "Counted in total cost of ownership."),
      b("include_in_cost_per_hour", "Counted in cost per flight hour."),
      b("allocate_over_time", "Whether the cost is spread over a period."),
      e("allocation_method", "How the cost is spread."),
      d("allocation_start_date", "Start of the spread period."),
      d("allocation_end_date", "End of the spread period."),
      s("external_id", "Id from the system the transaction was imported from."),
    ],
  },
  {
    key: "reserve",
    label: "Reserves",
    description: "Money set aside for future overhauls and replacements such as engine, propeller or parachute.",
    table: "reserves",
    dateColumns: ["start_date"],
    dateKind: "date",
    fields: [
      s("title", "Reserve title."),
      e("reserve_type", "Engine, Propeller, Gearbox, Parachute, Battery, Avionics or Other."),
      e("basis_type", "Calendar, Hours or Cycles."),
      n("interval_value", "Calendar interval."),
      e("interval_unit", "Months or Years."),
      d("start_date", "Start date."),
      n("limit_hours", "Hour limit."),
      s("counter_type", "Counter the hours are measured on."),
      n("start_counter_value", "Counter reading at the start."),
      n("limit_cycles", "Cycle limit."),
      n("start_cycle_count", "Cycle count at the start."),
      n("expected_cost", "Expected cost."),
      e("currency", "Currency code."),
      d("cost_estimate_date", "Date of the cost estimate."),
      t("cost_source_notes", "Where the cost estimate came from."),
      e("accrual_method", "How the reserve accrues."),
      e("status", "Active, Paused or Retired."),
      ref("equipment_id", "equipment", "Linked equipment.", "equipment_id"),
      ref("maintenance_id", "maintenance", "Linked maintenance record.", "maintenance_log_id"),
      t("notes", "Owner's notes."),
      names("documents", "Names of linked documents (names only).", "links"),
    ],
  },
];

export function getRecordType(key: string): RecordTypeDef | undefined {
  return RECORD_TYPES.find((def) => def.key === key);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export function makeRecordId(typeKey: string, uuid: string): string {
  return `${typeKey}:${uuid}`;
}

export function parseRecordId(id: unknown): { def: RecordTypeDef; uuid: string } | null {
  if (typeof id !== "string") return null;
  const at = id.indexOf(":");
  if (at < 1) return null;
  const def = getRecordType(id.slice(0, at));
  const uuid = id.slice(at + 1);
  if (!def || !isUuid(uuid)) return null;
  return { def, uuid };
}

/** Accepts YYYY-MM-DD and rejects impossible calendar dates. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function clampLimit(limit: unknown): number {
  const value = typeof limit === "number" && Number.isFinite(limit) ? Math.floor(limit) : DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, value));
}

export function clampOffset(offset: unknown): number {
  return typeof offset === "number" && Number.isFinite(offset) && offset > 0 ? Math.floor(offset) : 0;
}

export function nextOffset(offset: number, returned: number, total: number): number | null {
  const next = offset + returned;
  return returned > 0 && next < total ? next : null;
}

function getPath(row: any, path: string): unknown {
  let value = row;
  for (const part of path.split(".")) {
    if (value == null) return null;
    value = Array.isArray(value) ? value[Number(part)] : value[part];
  }
  return value ?? null;
}

function normalizeDate(value: unknown, kind: "date" | "datetime"): string | null {
  if (typeof value !== "string" || !value) return null;
  if (kind === "date") return isIsoDate(value) ? value : null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  const iso = parsed.toISOString();
  // PostgreSQL can carry microseconds; Date alone would discard them.
  const fraction = value.match(/\.(\d+)(?:Z|[+-]\d{2}(?::?\d{2})?)$/)?.[1];
  return fraction && fraction.length > 3 ? iso.replace(/\.\d{3}Z$/, `.${fraction}Z`) : iso;
}

/** Date columns used by both filtering and shaping, with added date last. */
export function effectiveDateColumns(def: RecordTypeDef): string[] {
  return [...new Set([...def.dateColumns, "created_at"])];
}

export function recordDateMetadata(def: RecordTypeDef, row: any) {
  for (const column of effectiveDateColumns(def)) {
    const timestamped = column === "created_at" || def.dateKind === "datetime";
    const value = normalizeDate(row?.[column], timestamped ? "datetime" : "date");
    if (value) return {
      date: value.slice(0, 10),
      date_source: column,
      date_is_fallback: column === "created_at" && !def.dateColumns.includes(column),
      date_timestamp: timestamped ? value : null,
    };
  }
  return { date: null, date_source: null, date_is_fallback: false, date_timestamp: null };
}

/** Calendar date of the selected event, or explicitly identified added date. */
export function recordDate(def: RecordTypeDef, row: any): string | null {
  return recordDateMetadata(def, row).date;
}

/** Names of attachments or links: descriptions only, never the address. */
export function attachmentNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item === "string") return "Untitled attachment";
    const label = item?.description ?? item?.name ?? item?.label;
    return typeof label === "string" && label.trim() ? label.trim() : "Untitled attachment";
  });
}

function convert(field: FieldDef, value: unknown, full: boolean, truncated: string[]): Json {
  if (value === null || value === undefined) return field.type === "names" ? [] : null;
  switch (field.type) {
    case "number": {
      const num = typeof value === "number" ? value : Number(value);
      return Number.isFinite(num) ? num : null;
    }
    case "boolean":
      return Boolean(value);
    case "date":
      return normalizeDate(value, "date");
    case "datetime":
      return normalizeDate(value, "datetime");
    case "string[]":
      return Array.isArray(value) ? value.map((item) => String(item)) : [];
    case "names":
      return attachmentNames(value);
    case "ref":
      return field.ref ? makeRecordId(field.ref, String(value)) : String(value);
    case "json":
      return value as Json;
    case "text": {
      const text = String(value);
      if (!full && text.length > LIST_TEXT_LIMIT) {
        truncated.push(field.name);
        return `${text.slice(0, LIST_TEXT_LIMIT)}…`;
      }
      return text;
    }
    default:
      return String(value);
  }
}

/** Shapes a database row for the caller. Missing values stay null, never zero. */
export function toRecord(def: RecordTypeDef, row: any, mode: "list" | "full"): { [key: string]: Json } {
  const full = mode === "full";
  const truncated: string[] = [];
  const out: { [key: string]: Json } = {
    id: makeRecordId(def.key, String(row.id)),
    type: def.key,
    ...recordDateMetadata(def, row),
  };
  for (const field of def.fields) {
    if (!full && field.detail) continue;
    out[field.name] = convert(field, getPath(row, field.column ?? field.name), full, truncated);
  }
  if (truncated.length) out.truncated_fields = truncated;
  return out;
}

/** Field list for record_types. */
export function describeFields(def: RecordTypeDef) {
  return [
    { name: "id", type: "string", description: "Record id; pass it to record_get.", in_lists: true },
    { name: "type", type: "string", description: "Record type key.", in_lists: true },
    { name: "date", type: "date", description: `YYYY-MM-DD from ${def.dateColumns.join(", else ")}, else date added; null if neither exists.`, in_lists: true },
    { name: "date_source", type: "string", description: "Column supplying the selected date; null if no date exists.", in_lists: true },
    { name: "date_is_fallback", type: "boolean", description: "True when date added substitutes for a missing event date.", in_lists: true },
    { name: "date_timestamp", type: "datetime", description: "Exact UTC timestamp of the selected date when available; null for date-only events.", in_lists: true },
    ...def.fields.map((field) => ({
      name: field.name,
      type: field.type === "names" ? "string[]" : field.type === "ref" ? "string" : field.type === "text" ? "string" : field.type,
      description: field.description,
      in_lists: !field.detail,
    })),
  ];
}

export function searchColumns(def: RecordTypeDef): string[] {
  return def.fields.filter((field) => field.search).map((field) => field.column ?? field.name);
}

/** Newest first; records without a date last; stable by type and id. */
export function sortNewestFirst<T extends { [key: string]: Json }>(records: T[]): T[] {
  return [...records].sort((a, b2) => {
    const da = typeof a.date === "string" ? a.date : "";
    const db = typeof b2.date === "string" ? b2.date : "";
    if (da !== db) return da < db ? 1 : -1;
    // Timestamped records precede date-only records on the same day.
    const ta = typeof a.date_timestamp === "string" ? a.date_timestamp.replace(/\.(\d+)Z$/, (_, digits: string) => `.${digits.padEnd(9, "0")}Z`) : "";
    const tb = typeof b2.date_timestamp === "string" ? b2.date_timestamp.replace(/\.(\d+)Z$/, (_, digits: string) => `.${digits.padEnd(9, "0")}Z`) : "";
    if (ta !== tb) return ta < tb ? 1 : -1;
    const ka = `${a.type}:${a.id}`;
    const kb = `${b2.type}:${b2.id}`;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

/** A quoted PostgREST ilike pattern that matches `text` literally. */
export function ilikePattern(text: string): string {
  const like = text.replace(/[\\%_]/g, (m) => `\\${m}`);
  const quoted = `%${like}%`.replace(/[\\"]/g, (m) => `\\${m}`);
  return `"${quoted}"`;
}

export function textFilter(def: RecordTypeDef, text: string): string | null {
  const columns = searchColumns(def);
  if (!columns.length) return null;
  const pattern = ilikePattern(text);
  return columns.map((column) => `${column}.ilike.${pattern}`).join(",");
}

function bound(def: RecordTypeDef, value: string, end: boolean, column = def.dateColumns[0]): string {
  if (column !== "created_at" && def.dateKind === "date") return value;
  // Exclusive next-day upper bound includes every timestamp precision.
  if (!end) return `${value}T00:00:00.000Z`;
  const next = new Date(`${value}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString();
}

/** Each later date is eligible only if every preferred source is null. */
export function fallbackDateFilter(def: RecordTypeDef, from?: string, to?: string): string | null {
  if (!from && !to) return null;
  const columns = effectiveDateColumns(def);
  return columns.map((column, index) => {
    const timestamped = column === "created_at" || def.dateKind === "datetime";
    const conditions = [
      ...columns.slice(0, index).map((prior) => `${prior}.is.null`),
      ...(from ? [`${column}.gte.${bound(def, from, false, column)}`] : []),
      ...(to ? [`${column}.${timestamped ? "lt" : "lte"}.${bound(def, to, true, column)}`] : []),
    ];
    return `and(${conditions.join(",")})`;
  }).join(",");
}
