import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(testDir, "..");
const serverPath = path.join(projectDir, "src", "server.mjs");

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
  cwd: projectDir,
  stderr: "pipe",
});
const client = new Client({ name: "canvas-mcp-smoke", version: "0.2.0" });

try {
  await client.connect(transport);
  const listed = await client.listTools();
  if (listed.tools.length !== 53) throw new Error(`Expected 53 tools, received ${listed.tools.length}`);
  const names = new Set(listed.tools.map((tool) => tool.name));
  for (const required of [
    "canvas_status",
    "canvas_import_cad",
    "canvas_add_production_element",
    "canvas_add_sound_source",
    "canvas_add_measurement_point",
    "canvas_get_capabilities",
    "canvas_inspect_project_file",
    "canvas_update_project_sources",
    "canvas_get_runtime_logs",
    "canvas_get_project_state",
    "canvas_get_engine_state",
    "canvas_set_simulation_parameters",
    "canvas_calculate_spl_map",
  ]) {
    if (!names.has(required)) throw new Error(`Required tool missing: ${required}`);
  }
  const importTool = listed.tools.find((tool) => tool.name === "canvas_import_cad");
  assertImportContract(importTool);
  const status = await client.callTool({ name: "canvas_status", arguments: {} });
  if (status.isError) throw new Error(`canvas_status returned an MCP error: ${JSON.stringify(status.content)}`);
  const statusPayload = JSON.parse(status.content.find((item) => item.type === "text").text);
  const capabilities = await client.callTool({ name: "canvas_get_capabilities", arguments: {} });
  if (capabilities.isError) throw new Error(`canvas_get_capabilities returned an MCP error: ${JSON.stringify(capabilities.content)}`);
  const speakers = await client.callTool({ name: "canvas_list_speaker_models", arguments: {} });
  if (speakers.isError) throw new Error(`canvas_list_speaker_models returned an MCP error: ${JSON.stringify(speakers.content)}`);
  const speakerPayload = JSON.parse(speakers.content.find((item) => item.type === "text").text);
  if (speakerPayload.actual.count < 1) throw new Error("No local CANVAS speaker models were discovered.");
  let engineVersion = null;
  let isolatedSplVerified = null;
  if (statusPayload.actual.controlled) {
    const engine = await client.callTool({ name: "canvas_get_engine_state", arguments: {} });
    if (engine.isError) throw new Error(`canvas_get_engine_state returned an MCP error: ${JSON.stringify(engine.content)}`);
    const enginePayload = JSON.parse(engine.content.find((item) => item.type === "text").text);
    if (!enginePayload.actual.available) throw new Error(`MACE direct API is unavailable: ${JSON.stringify(enginePayload)}`);
    engineVersion = enginePayload.actual.version;

    const objects = await client.callTool({ name: "canvas_list_engine_objects", arguments: {} });
    if (objects.isError) throw new Error(`canvas_list_engine_objects returned an MCP error: ${JSON.stringify(objects.content)}`);
    const objectsPayload = JSON.parse(objects.content.find((item) => item.type === "text").text);
    const clusterId = objectsPayload.actual.maps.clusters[0]?.id;
    if (clusterId !== undefined) {
      const isolatedSpl = await client.callTool({
        name: "canvas_calculate_spl_map",
        arguments: {
          cluster_id: clusterId,
          points: [{ x: 0, y: 0, z: 1.2 }],
          frequencies: ["2 kHz"],
          bandwidth: "1/3 Octave",
          weighting: "Z",
        },
      });
      if (isolatedSpl.isError) throw new Error(`canvas_calculate_spl_map returned an MCP error: ${JSON.stringify(isolatedSpl.content)}`);
      const isolatedPayload = JSON.parse(isolatedSpl.content.find((item) => item.type === "text").text);
      isolatedSplVerified = isolatedPayload.execution.verified === true
        && isolatedPayload.actual.engineObjects.cleanupMatches === true;
      if (!isolatedSplVerified) throw new Error(`Single-source SPL cleanup failed: ${JSON.stringify(isolatedPayload)}`);
    }
  }
  process.stdout.write(JSON.stringify({
    ok: true,
    toolCount: listed.tools.length,
    speakerModelCount: speakerPayload.actual.count,
    engineVersion,
    controlled: statusPayload.actual.controlled,
    isolatedSplVerified,
  }, null, 2));
} finally {
  await client.close();
}

function assertImportContract(tool) {
  if (!tool?.inputSchema?.properties?.group_types) {
    throw new Error("canvas_import_cad does not expose group_types.");
  }
  if (!tool.inputSchema.properties.preserve_groups) {
    throw new Error("canvas_import_cad does not expose preserve_groups.");
  }
  if (!/Per-group type overrides/i.test(tool.inputSchema.properties.group_types.description ?? "")) {
    throw new Error("canvas_import_cad group_types is not documented as a per-group override map.");
  }
  if (/Use separate passes/i.test(tool.description ?? "")) {
    throw new Error("canvas_import_cad still exposes the obsolete manual multi-pass contract.");
  }
}
