import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOOL_CATALOG, TOOL_MODULES, TOOL_REGISTRY } from "../src/tool-catalog.mjs";
import { CanvasController } from "../src/canvas-controller.mjs";

assert.equal(TOOL_CATALOG.length, 53);
assert.equal(TOOL_REGISTRY.size, TOOL_CATALOG.length);
assert.deepEqual(Object.keys(TOOL_MODULES), [
  "diagnostics",
  "project",
  "venue",
  "system",
  "measurement",
  "simulation",
  "view",
  "fallback",
]);

for (const definition of TOOL_CATALOG) {
  assert.equal("handler" in definition, false, `${definition.name} leaked its handler into the MCP schema`);
  assert.equal(typeof TOOL_REGISTRY.get(definition.name)?.handler, "function", `${definition.name} has no handler`);
}

const controller = new CanvasController();
assert.ok(controller.ui);
assert.ok(controller.mace);
assert.ok(controller.project);
assert.ok(controller.files);
assert.ok(controller.logs);
assert.equal(typeof controller.invoke, "function");

const testDir = path.dirname(fileURLToPath(import.meta.url));
const controllerSource = await readFile(path.join(testDir, "..", "src", "canvas-controller.mjs"), "utf8");
const legacyDir = path.join(testDir, "..", "src", "legacy");
const legacyFiles = (await readdir(legacyDir)).filter((name) => name.endsWith(".mjs")).sort();
const legacySources = Object.fromEntries(await Promise.all(legacyFiles.map(async (name) => [
  name,
  await readFile(path.join(legacyDir, name), "utf8"),
])));
const legacySource = legacySources["ui-controller.mjs"];
assert.doesNotMatch(controllerSource, /clickByNames|page\.locator|switch\s*\(toolName\)/);
assert.ok(Buffer.byteLength(legacySource) < 2_000, "legacy facade became a new monolith");
assert.doesNotMatch(legacySource, /playwright|\.click\(|\.locator\(|async callMace\(|async getEngineState\(|async invoke\(toolName/);

const expectedCompatibilityModules = {
  "session.mjs": ["status", "connect", "ensurePage", "setField", "selectOption", "inspectUi", "screenshot"],
  "project.mjs": ["newProject", "openProject", "saveProject", "saveProjectAs", "exportFile"],
  "navigation.mjs": ["switchActivity", "selectView", "viewportClick"],
  "component.mjs": ["selectComponent", "configureComponent", "setComponentState", "deleteComponent"],
  "venue.mjs": ["addAudienceArea", "addSection", "addProductionElement"],
  "system.mjs": ["addSourceGroup", "listSpeakerModels", "addSoundSource", "configureSoundSource"],
  "measurement.mjs": ["addMeasurementPoint", "addMeasurementLine", "configureMeasurement"],
  "simulation.mjs": ["syncSimulationParametersUi", "setMappingSettings", "calculateMap", "setMapDisplay"],
  "cad.mjs": ["openCadImportWizard", "importCad"],
  "automation.mjs": ["runSteps"],
};
for (const [file, methods] of Object.entries(expectedCompatibilityModules)) {
  assert.ok(legacySources[file], `Missing compatibility component: ${file}`);
  assert.ok(Buffer.byteLength(legacySources[file]) < 25_000, `${file} is too large and should be split again`);
  for (const method of methods) assert.equal(typeof controller.ui[method], "function", `${file} did not compose ${method}`);
}
const combinedLegacy = Object.values(legacySources).join("\n");
assert.doesNotMatch(combinedLegacy, /window\.mace|async callMace\(|async getEngineState\(/);
assert.deepEqual(
  Object.entries(legacySources).filter(([, source]) => source.includes("playwright-core")).map(([name]) => name),
  ["session.mjs"],
);

const toolsDir = path.join(testDir, "..", "src", "tools");
const toolFiles = (await readdir(toolsDir)).filter((name) => name.endsWith(".mjs"));
const screenshotUsers = [];
for (const name of toolFiles) {
  const source = await readFile(path.join(toolsDir, name), "utf8");
  if (/context\.ui\.screenshot\(/.test(source)) screenshotUsers.push(name);
}
assert.deepEqual(screenshotUsers, ["diagnostics.mjs"]);

for (const required of [
  "canvas_get_capabilities",
  "canvas_inspect_project_file",
  "canvas_update_project_sources",
  "canvas_get_runtime_logs",
  "canvas_get_project_state",
  "canvas_get_engine_state",
  "canvas_set_simulation_parameters",
  "canvas_list_engine_objects",
  "canvas_get_source_engine_state",
  "canvas_set_source_engine_parameters",
  "canvas_get_surface_engine_state",
  "canvas_set_surface_engine_transform",
  "canvas_calculate_spl_map",
]) {
  assert.ok(TOOL_REGISTRY.has(required), `Missing modular tool: ${required}`);
}

for (const toolName of ["canvas_get_source_engine_state", "canvas_set_source_engine_parameters", "canvas_get_surface_engine_state", "canvas_set_surface_engine_transform"]) {
  assert.deepEqual(
    TOOL_REGISTRY.get(toolName).inputSchema.properties.id.oneOf.map(({ type }) => type),
    ["string", "number"],
    `${toolName} does not preserve numeric CANVAS application IDs`,
  );
}

process.stdout.write(JSON.stringify({
  ok: true,
  toolCount: TOOL_CATALOG.length,
  modules: Object.fromEntries(Object.entries(TOOL_MODULES).map(([name, tools]) => [name, tools.length])),
  compatibilityModules: Object.keys(expectedCompatibilityModules),
}, null, 2));
