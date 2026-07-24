import { diagnosticTools } from "./diagnostics.mjs";
import { fallbackTools } from "./fallback.mjs";
import { measurementTools } from "./measurement.mjs";
import { projectTools } from "./project.mjs";
import { simulationTools } from "./simulation.mjs";
import { systemTools } from "./system.mjs";
import { venueTools } from "./venue.mjs";
import { viewTools } from "./view.mjs";

export const TOOL_MODULES = {
  diagnostics: diagnosticTools,
  project: projectTools,
  venue: venueTools,
  system: systemTools,
  measurement: measurementTools,
  simulation: simulationTools,
  view: viewTools,
  fallback: fallbackTools,
};

export const TOOL_ENTRIES = Object.values(TOOL_MODULES).flat();

const duplicateNames = TOOL_ENTRIES
  .map((entry) => entry.name)
  .filter((name, index, names) => names.indexOf(name) !== index);
if (duplicateNames.length > 0) {
  throw new Error(`Duplicate CANVAS tool names: ${[...new Set(duplicateNames)].join(", ")}`);
}

export const TOOL_REGISTRY = new Map(TOOL_ENTRIES.map((entry) => [entry.name, entry]));
