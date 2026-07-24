import path from "node:path";
import { uiFallbackResult } from "../core/result.mjs";
import { boolean, engineId, number, objectSchema, string } from "./schema.mjs";
import { legacyHandler } from "./execution.mjs";

export const projectTools = [
  {
    name: "canvas_new_project",
    description: "Return to CANVAS Project Home, optionally discarding unsaved work. Uses the compatibility layer because no project lifecycle API is exposed.",
    inputSchema: objectSchema({ confirm_discard_unsaved: boolean("Must be true if the current project can contain unsaved work.") }),
    handler: legacyHandler("canvas_new_project", "newProject"),
  },
  {
    name: "canvas_open_project",
    description: "Open an existing .can project through CANVAS's renderer/NgRx injection and preload file APIs, then verify file metadata, project state, and MACE object registration without Project Home UI automation.",
    inputSchema: objectSchema({
      path: string("Absolute path to the .can project."),
      confirm_discard_unsaved: boolean("Must be true if the current project can contain unsaved work."),
    }, ["path"]),
    handler: (context, args) => context.files.openProject(args),
  },
  {
    name: "canvas_inspect_project_file",
    description: "Read and summarize a .can file through CANVAS's preload project parser without opening it or changing renderer state.",
    inputSchema: objectSchema({
      path: string("Absolute path to the .can project."),
    }, ["path"]),
    handler: (context, args) => context.files.inspectProject(args),
  },
  {
    name: "canvas_update_project_sources",
    description: "Update persisted Cluster position, orientation, gain, delay, and mute in a .can file through CANVAS's structured read/write APIs. This is a direct file operation; set reopen=true to reload the file through NgRx and verify MACE readback.",
    inputSchema: objectSchema({
      path: string("Absolute path to the existing .can project."),
      ids: {
        type: "array",
        description: "CANVAS Cluster application IDs to update.",
        items: engineId,
      },
      names: {
        type: "array",
        description: "Exact Cluster names to update.",
        items: { type: "string" },
      },
      x: number("Persisted global X position."),
      y: number("Persisted global Y position."),
      z: number("Persisted global Z position."),
      roll: number("Persisted roll in degrees.", -360, 360),
      pitch: number("Persisted pitch in degrees.", -360, 360),
      yaw: number("Persisted yaw/azimuth in degrees.", -360, 360),
      gain_db: number("Persisted Cluster gain in dB.", -80, 24),
      delay_ms: number("Persisted Cluster delay in milliseconds.", 0, 10000),
      mute: boolean("Persisted Cluster mute state."),
      reopen: boolean("Reload the updated file through CANVAS NgRx and verify MACE registration."),
      confirm_discard_unsaved: boolean("Must be true when reopen may discard unsaved in-memory work."),
    }, ["path"]),
    handler: (context, args) => context.files.updateProjectSources(args),
  },
  {
    name: "canvas_save_project",
    description: "Save the current CANVAS project and return project-state readback. Uses CANVAS's own save workflow.",
    inputSchema: objectSchema({ path: string("Optional absolute .can output path.") }),
    handler: legacyHandler("canvas_save_project", "saveProject"),
  },
  {
    name: "canvas_save_project_as",
    description: "Save the current CANVAS project to an absolute .can path and return project-state readback.",
    inputSchema: objectSchema({ path: string("Absolute .can output path.") }, ["path"]),
    handler: legacyHandler("canvas_save_project_as", "saveProjectAs", {
      persisted: "output-file",
      verify: ({ requested, raw, readback }) => ({
        matches: raw?.output?.size > 0
          && readback?.projectLabel?.replace(/\*$/, "") === path.basename(requested.path),
        output: raw?.output ?? null,
        expected: path.basename(requested.path),
        actual: readback?.projectLabel ?? null,
      }),
    }),
  },
  {
    name: "canvas_import_cad",
    description: "Import CAD with explicit group classifications. The tool returns the import plan, every executed pass, and renderer project-state readback; screenshots are not used.",
    inputSchema: objectSchema({
      path: string("Absolute CAD file path."),
      units: string("Source CAD units.", ["millimeter", "centimeter", "meter", "inch", "foot"]),
      import_type: string("Default type for included groups.", ["Surface", "Production Element"]),
      included_groups: { type: "array", description: "Inclusive CAD-group allowlist.", items: { type: "string" } },
      excluded_groups: { type: "array", description: "CAD groups to exclude.", items: { type: "string" } },
      group_types: {
        type: "object",
        description: "Per-group type overrides: classify each group as Surface or Production Element.",
        additionalProperties: { type: "string", enum: ["Surface", "Production Element"] },
      },
      preserve_groups: boolean("For COLLADA, import each selected top-level geometry group as an independent component."),
      finish: boolean("Complete the import after validation."),
    }, ["path"]),
    handler: legacyHandler("canvas_import_cad", "importCad"),
  },
  {
    name: "canvas_export",
    description: "Run a CANVAS export workflow and return the requested path plus project-state readback.",
    inputSchema: objectSchema({
      kind: string("Visible CANVAS export command."),
      path: string("Absolute output path."),
      options: { type: "object", description: "Export dialog fields.", additionalProperties: true },
    }, ["kind", "path"]),
    handler: legacyHandler("canvas_export", "exportFile", { readback: false, persisted: "output-file" }),
  },
  {
    name: "canvas_undo",
    description: "Undo the last CANVAS project edit and return project-state readback.",
    inputSchema: objectSchema(),
    handler: (context, args) => uiFallbackResult(
      context,
      "canvas_undo",
      args,
      async () => {
        await (await context.ui.ensurePage()).keyboard.press("Control+Z");
        return { dispatched: "Control+Z" };
      },
    ),
  },
  {
    name: "canvas_redo",
    description: "Redo the last undone CANVAS project edit and return project-state readback.",
    inputSchema: objectSchema(),
    handler: (context, args) => uiFallbackResult(
      context,
      "canvas_redo",
      args,
      async () => {
        await (await context.ui.ensurePage()).keyboard.press("Control+Y");
        return { dispatched: "Control+Y" };
      },
    ),
  },
];
