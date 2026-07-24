import { toolResult } from "../core/result.mjs";
import { boolean, number, objectSchema, string } from "./schema.mjs";
import { directSessionHandler } from "./execution.mjs";

export const diagnosticTools = [
  {
    name: "canvas_status",
    description: "Inspect CANVAS, MACERunner, the MACE port, and the Electron debugging connection without changing application state.",
    inputSchema: objectSchema(),
    handler: directSessionHandler("canvas_status", "status"),
  },
  {
    name: "canvas_launch_controlled",
    description: "Launch CANVAS with a loopback-only Electron CDP endpoint. This establishes the transport used to call CANVAS internal interfaces.",
    inputSchema: objectSchema({ timeout_ms: number("Startup timeout in milliseconds.", 1000, 120000) }),
    handler: directSessionHandler("canvas_launch_controlled", "launchControlled"),
  },
  {
    name: "canvas_connect",
    description: "Attach to an already controlled CANVAS Electron instance without changing the project.",
    inputSchema: objectSchema({ timeout_ms: number("Connection timeout in milliseconds.", 1000, 60000) }),
    handler: directSessionHandler("canvas_connect", "connect"),
  },
  {
    name: "canvas_get_capabilities",
    description: "Report live CANVAS interfaces and the control mode for each MCP domain: direct, renderer-state readback, or semantic UI fallback.",
    inputSchema: objectSchema(),
    handler: async (context) => {
      const status = await context.ui.status();
      const mace = status.controlled
        ? await context.mace.getCapabilities().catch((error) => ({ available: false, error: String(error?.message ?? error) }))
        : { available: false, reason: "CANVAS CDP is not running." };
      const files = status.controlled
        ? await context.files.getCapabilities().catch((error) => ({ available: false, error: String(error?.message ?? error) }))
        : { available: false, reason: "CANVAS CDP is not running." };
      const actual = {
        status,
        mace,
        files,
        domains: {
          simulationEnvironment: { mode: "direct", interface: "window.mace", readback: "MACE getters" },
          engineState: { mode: "direct", interface: "window.mace", readback: "MACE getters" },
          projectState: { mode: "renderer-readback", interface: "CANVAS DOM + window.mace maps" },
          projectFiles: { mode: "direct-renderer", interface: "window.e2e.openProjectFile + window.electronAPI.file" },
          cadImport: { mode: "hybrid", directInterface: "window.electronAPI.file.importDXF/convert2DXF", persistenceFallback: "CANVAS Angular import workflow" },
          venueEditing: { mode: "hybrid", directInterface: "window.e2e NgRx actions when exposed", persistenceFallback: "CANVAS Angular UI" },
          soundSources: { mode: "hybrid", directInterface: "window.mace", persistenceFallback: "CANVAS Angular UI" },
          measurements: { mode: "hybrid", directInterface: "window.mace", persistenceFallback: "CANVAS Angular UI" },
          screenshots: { mode: "explicit-only", usedForVerification: false },
        },
      };
      return toolResult({
        tool: "canvas_get_capabilities",
        mode: "direct",
        interfaceName: "CANVAS runtime introspection",
        actual,
        verified: Boolean(status.controlled),
        persisted: "not-applicable",
      });
    },
  },
  {
    name: "canvas_get_runtime_logs",
    description: "Return buffered CANVAS renderer console output and page errors. Logs are diagnostic and never replace getter/state verification.",
    inputSchema: objectSchema({
      limit: number("Maximum recent log entries.", 1, 500),
      level: string("Optional exact console level filter."),
      clear: boolean("Clear the in-memory buffer after reading."),
    }),
    handler: async (context, args) => toolResult({
      tool: "canvas_get_runtime_logs",
      mode: "direct",
      interfaceName: "Electron renderer console",
      requested: args,
      actual: await context.logs.get(args),
      verified: true,
      persisted: "read-only",
    }),
  },
  {
    name: "canvas_get_project_state",
    description: "Read the current CANVAS activity, visible project tree, dirty state, tabs, and MACE object maps without taking a screenshot.",
    inputSchema: objectSchema(),
    handler: async (context) => toolResult({
      tool: "canvas_get_project_state",
      mode: "renderer-readback",
      interfaceName: "CANVAS renderer state",
      actual: await context.project.getState(),
      verified: true,
      persisted: "read-only",
    }),
  },
  {
    name: "canvas_inspect_ui",
    description: "Diagnostic fallback that lists visible semantic controls. It is not used to verify normal tool success.",
    inputSchema: objectSchema({ limit: number("Maximum interactive elements to return.", 1, 500) }),
    handler: async (context, args) => toolResult({
      tool: "canvas_inspect_ui",
      mode: "renderer-readback",
      interfaceName: "CANVAS DOM",
      requested: args,
      actual: await context.ui.inspectUi(args),
      verified: true,
      persisted: "read-only",
    }),
  },
  {
    name: "canvas_screenshot",
    description: "Explicitly capture the visible CANVAS window. Screenshots are never used as parameter or project-state verification.",
    inputSchema: objectSchema({
      path: string("Optional absolute PNG output path."),
      full_page: boolean("Request a complete visible-window capture."),
    }),
    handler: async (context, args) => toolResult({
      tool: "canvas_screenshot",
      mode: "explicit-only",
      interfaceName: "native CANVAS window capture",
      requested: args,
      actual: await context.ui.screenshot(args),
      verified: true,
      persisted: "output-file",
      warnings: ["This image is a diagnostic artifact and is never used to verify another tool."],
    }),
  },
];
