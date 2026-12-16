import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { DEFAULT_LIMIT, MAX_LIMIT, MAX_WINDOW, clampLimit, clampOffset, isIsoDate } from "../catalog";

export const aircraftIdArg = z.string().describe("Aircraft id from aircraft_list.");
export const dateFromArg = z.string().describe("Earliest date, YYYY-MM-DD, inclusive.");
export const dateToArg = z.string().describe("Latest date, YYYY-MM-DD, inclusive.");
export const limitArg = z.number().optional().describe(`Records per page; default ${DEFAULT_LIMIT}, maximum ${MAX_LIMIT}.`);
export const offsetArg = z.number().optional().describe("Records to skip; use next_offset from the previous page.");

export function parseRange(from: string | undefined, to: string | undefined) {
  if (from !== undefined && !isIsoDate(from)) throw new ToolError("date_from must be a date like 2026-10-01.");
  if (to !== undefined && !isIsoDate(to)) throw new ToolError("date_to must be a date like 2026-10-31.");
  if (from && to && from > to) throw new ToolError("date_from is after date_to.");
  return { from, to };
}

export function parseText(text: string | undefined, required: boolean): string | undefined {
  const trimmed = text?.trim();
  if (!trimmed) {
    if (required) throw new ToolError("Give some text to search for.");
    return undefined;
  }
  if (trimmed.length > 200) throw new ToolError("Search text is too long; use 200 characters or fewer.");
  return trimmed;
}

export function parsePaging(limit: number | undefined, offset: number | undefined, windowed: boolean) {
  const page = { limit: clampLimit(limit), offset: clampOffset(offset) };
  if (windowed && page.offset + page.limit > MAX_WINDOW) {
    throw new ToolError(`This call returns at most the first ${MAX_WINDOW} records. Narrow the date range to see the rest.`);
  }
  return page;
}
