import { number, objectSchema, string } from "./schema.mjs";
import { legacyHandler } from "./execution.mjs";

export const viewTools = [
  {
    name: "canvas_select_view",
    description: "Select a CANVAS model, mechanical, or analysis view and return renderer-state readback.",
    inputSchema: objectSchema({ view: string("Visible view name."), pane: number("One-based pane index.", 1, 3) }, ["view"]),
    handler: legacyHandler("canvas_select_view", "selectView", { persisted: "not-applicable" }),
  },
];
