import { toolResult } from "../core/result.mjs";
import { boolean, engineId, number, objectSchema, string } from "./schema.mjs";
import { legacyHandler } from "./execution.mjs";

const DIRECT_FIELDS = ["input_spectrum", "temperature_c", "humidity_percent", "drive_level_dbu"];
const PROJECT_ONLY_FIELDS = ["bandwidth", "frequency_hz", "weighting"];
const splPoint = objectSchema({
  x: number("Global X coordinate."),
  y: number("Global Y coordinate."),
  z: number("Global Z coordinate."),
}, ["x", "y", "z"]);

export const simulationTools = [
  {
    name: "canvas_get_engine_state",
    description: "Read MACE environment and simulation state directly with no dialogs, screenshots, or UI interaction.",
    inputSchema: objectSchema(),
    handler: async (context) => {
      const actual = await context.mace.getState();
      return toolResult({
        tool: "canvas_get_engine_state",
        mode: "direct",
        interfaceName: "window.mace getters",
        actual,
        verified: actual.available && actual.errors.length === 0,
        persisted: "read-only",
        warnings: actual.errors,
      });
    },
  },
  {
    name: "canvas_set_simulation_parameters",
    description: "Set MACE environment parameters directly and verify them with getters. Use persistence=project explicitly to synchronize CANVAS project fields through the compatibility layer.",
    inputSchema: objectSchema({
      input_spectrum: string("MACE stimulus, for example IEC268."),
      temperature_c: number("Ambient temperature in Celsius.", -40, 60),
      humidity_percent: number("Relative humidity percent.", 0, 100),
      drive_level_dbu: number("Electrical drive level in dBu.", -60, 24),
      bandwidth: string("CANVAS project/display bandwidth."),
      frequency_hz: number("CANVAS project/display center frequency.", 20, 20000),
      weighting: string("CANVAS project/display SPL weighting.", ["A", "C", "Z", "dB-A", "dB-C", "dB-Z"]),
      persistence: string("engine writes only to MACE; project explicitly synchronizes CANVAS UI/project state.", ["engine", "project"]),
      sync_ui: boolean("Deprecated compatibility alias: true equals persistence=project; false equals persistence=engine."),
    }),
    handler: async (context, args) => {
      const persistence = args.persistence ?? (args.sync_ui === true ? "project" : "engine");
      const directArgs = Object.fromEntries(DIRECT_FIELDS.filter((field) => args[field] !== undefined).map((field) => [field, args[field]]));
      const projectOnly = PROJECT_ONLY_FIELDS.filter((field) => args[field] !== undefined);
      if (projectOnly.length > 0 && persistence !== "project") {
        throw new Error(`These values have no MACE global setter and require persistence=project: ${projectOnly.join(", ")}`);
      }
      if (Object.keys(directArgs).length === 0 && persistence !== "project") {
        throw new Error("No direct MACE parameter was supplied.");
      }

      const direct = Object.keys(directArgs).length > 0
        ? await context.mace.setSimulationParameters(directArgs)
        : null;
      if (persistence === "engine") return direct;

      const ui = await context.ui.syncSimulationParametersUi(args);
      const projectState = await context.project.getState();
      return toolResult({
        tool: "canvas_set_simulation_parameters",
        mode: "direct+ui-fallback",
        interfaceName: "window.mace + CANVAS project settings UI",
        requested: args,
        actual: {
          direct,
          ui,
          projectState,
          verification: {
            engineValues: direct?.execution.verified ?? null,
            projectPersistence: false,
            reason: "CANVAS exposes no project-settings getter.",
          },
        },
        verified: false,
        persisted: "unknown",
        warnings: [
          "Project persistence required the CANVAS semantic UI because no supported project-settings API is exposed.",
          "MACE values may be getter-verified, but filling the CANVAS project form does not prove project persistence.",
        ],
      });
    },
  },
  {
    name: "canvas_set_mapping_settings",
    description: "Persist CANVAS mapping display settings. No global MACE setter exists, so this is an explicit project UI fallback.",
    inputSchema: objectSchema({
      auto_recalculate: boolean("Automatically recalculate."),
      iso_contour: boolean("Show iso-contour lines."),
      resolution: string("Map resolution.", ["Low", "Medium", "High"]),
      colormap: string("CANVAS colormap."),
      db_per_division: number("SPL dB per division."),
      scale_min_db: number("Scale minimum."),
      scale_max_db: number("Scale maximum."),
    }),
    handler: legacyHandler("canvas_set_mapping_settings", "setMappingSettings"),
  },
  {
    name: "canvas_calculate_spl_map",
    description: "Calculate and read back a real MACE SPL map. Supply explicit 3D points, or sample registered acoustic Surfaces at a height offset; returns per-band SPL values, statistics, and temporary-object cleanup readback.",
    inputSchema: objectSchema({
      points: {
        type: "array",
        description: "Explicit global 3D sample points. When omitted, registered Surfaces are sampled.",
        minItems: 1,
        maxItems: 5000,
        items: splPoint,
      },
      surface_ids: {
        type: "array",
        description: "CANVAS Surface application IDs to sample. Defaults to all registered Surfaces.",
        minItems: 1,
        items: engineId,
      },
      sample_height_m: number("Vertical offset in meters above each sampled Surface.", -100, 100),
      sample_mode: string("Surface sampling strategy.", ["centroids", "vertices"]),
      measurement_id: string("Optional temporary MACE measurement identifier."),
      bandwidth: string("MACE result bandwidth.", ["1/3 Octave", "Octave"]),
      weighting: string("MACE frequency weighting.", ["A", "C", "Z", "dB-A", "dB-C", "dB-Z"]),
      sum: boolean("Return a broadband sum instead of individual frequency bands."),
      frequencies: {
        type: "array",
        description: "Nominal MACE frequency labels, for example 2 kHz.",
        minItems: 1,
        items: { type: "string" },
      },
      cluster_id: engineId,
      include_samples: boolean("Include every vertex/SPL pair in addition to summary statistics."),
    }),
    handler: (context, args) => context.mace.calculateSplMap(args),
  },
  {
    name: "canvas_calculate_map",
    description: "Dispatch CANVAS's built-in FullMapping and RecalculateMap commands without locating or clicking controls, then verify the visible calculation lifecycle from renderer state and logs. Use canvas_calculate_spl_map for numerical SPL readback.",
    inputSchema: objectSchema({ timeout_ms: number("Calculation timeout in milliseconds.", 1000, 300000) }),
    handler: async (context, args) => {
      await context.logs.attach();
      const startedAt = new Date().toISOString();
      const command = await context.ui.calculateMap(args);
      const logs = await context.logs.get({ limit: 200 });
      const lifecycleEntries = logs.entries.filter((entry) => entry.timestamp >= startedAt);
      const calculationStarted = lifecycleEntries.some((entry) => /=== calculate spl ===|get spl map|create measurement/i.test(entry.text));
      const measurementCreated = lifecycleEntries.some((entry) => /create measurement/i.test(entry.text));
      const measurementRemoved = lifecycleEntries.some((entry) => /remove measurement/i.test(entry.text));
      const renderCompleted = lifecycleEntries.some((entry) => /SPL map rendered|=== calculate spl done ===/i.test(entry.text));
      const lifecycleCompleted = renderCompleted || (measurementCreated && measurementRemoved);
      const verified = command.completed
        && command.dispatched?.recalculateAccepted === true
        && (command.observedBusy || (calculationStarted && lifecycleCompleted));
      return toolResult({
        tool: "canvas_calculate_map",
        mode: "renderer-command",
        interfaceName: "CANVAS shortcut command map -> SplMapCalculationService",
        requested: args,
        actual: {
          command,
          lifecycle: {
            startedAt,
            calculationStarted,
            lifecycleCompleted,
            measurementCreated,
            measurementRemoved,
            renderCompleted,
            entries: lifecycleEntries,
          },
        },
        verified,
        persisted: "not-applicable",
        warnings: verified ? [] : ["CANVAS accepted RecalculateMap, but no complete busy-state, measurement, or cached-render lifecycle was observed."],
      });
    },
  },
  {
    name: "canvas_set_map_display",
    description: "Set Dot/Full map display and map visibility through CANVAS project state.",
    inputSchema: objectSchema({ map_type: string("Coverage map type.", ["Dot", "Full"]), visible: boolean("Map visibility.") }),
    handler: legacyHandler("canvas_set_map_display", "setMapDisplay"),
  },
];
