import { TOOL_ENTRIES, TOOL_MODULES, TOOL_REGISTRY } from "./tools/index.mjs";

export const TOOL_CATALOG = TOOL_ENTRIES.map(({ handler: _handler, ...definition }) => definition);
export const TOOL_NAMES = new Set(TOOL_CATALOG.map((tool) => tool.name));
export { TOOL_MODULES, TOOL_REGISTRY };
