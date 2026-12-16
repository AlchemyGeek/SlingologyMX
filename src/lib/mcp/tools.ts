import guideTool from "./tools/guide";
import aircraftListTool from "./tools/aircraft-list";
import recordTypesTool from "./tools/record-types";
import recordsListTool from "./tools/records-list";
import recordGetTool from "./tools/record-get";
import recordsSearchTool from "./tools/records-search";
import timelineTool from "./tools/timeline";

/** Every tool this server exposes. All are read-only. */
export const tools = [
  guideTool,
  aircraftListTool,
  recordTypesTool,
  recordsListTool,
  recordGetTool,
  recordsSearchTool,
  timelineTool,
];
