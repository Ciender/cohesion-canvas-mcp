import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CanvasFileAdapter } from "../src/adapters/canvas-file-adapter.mjs";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const projectPath = path.join(testDir, "fixtures", "direct-project.can");
const fileState = await stat(projectPath);
const state = { loaded: false };
let savedProject = {
  version: "1",
  data: {
    entities: [
      { id: "surface-1", type: "Surface", name: "Floor" },
      {
        id: "cluster-1",
        type: "Cluster",
        name: "Main",
        object3D: { position: { x: 0, y: 1, z: 2 }, rotation: { x: 0, y: 0, z: 0 } },
        gain: { value: 0, computed: 0 },
        delay: { value: 0, computed: 0 },
        mute: { value: false, computed: false },
      },
    ],
    simulationSettings: { environment: { temperature: 22, humidity: 50 } },
  },
  meta: { versions: { canvas: "2025.1.0", mace: "8.3.4+0" } },
  assets: { geometry: {} },
};
const fakeWindow = {
  electronAPI: {
    file: {
      getFileMeta: async (filePath) => ({ name: path.basename(filePath), path: filePath, size: fileState.size }),
      readSaveFile: async () => savedProject,
      writeSaveFile: async (_filePath, value) => { savedProject = value; },
      importDXF: async () => [],
      convert2DXF: async () => true,
    },
  },
  e2e: {
    openProjectFile: async () => { state.loaded = true; },
    importProjectElements: async () => {},
  },
  mace: {
    clusters: new Map([["cluster-1", {}]]),
    surfaces: new Map([["surface-1", {}]]),
    getCluster: async (id) => {
      const entity = savedProject.data.entities.find((item) => item.id === id);
      return {
        origin: entity.object3D.position,
        orientation: [entity.object3D.rotation.x, entity.object3D.rotation.y, entity.object3D.rotation.z],
        gain: entity.gain,
        delay: entity.delay,
        mute: entity.mute.value,
      };
    },
  },
};
const page = {
  evaluate: async (operation, args) => {
    const previous = globalThis.window;
    globalThis.window = fakeWindow;
    try {
      return await operation(args);
    } finally {
      globalThis.window = previous;
    }
  },
  waitForFunction: async () => assert.equal(state.loaded, true),
};
const stateBefore = {
  projectLabel: "Unsaved Project",
  unsaved: true,
  engineMaps: { clusters: { ids: [] }, surfaces: { ids: [] } },
};
const stateAfter = {
  projectLabel: path.basename(projectPath),
  unsaved: false,
  engineMaps: { clusters: { ids: ["cluster-1"] }, surfaces: { ids: ["surface-1"] } },
};
let reads = 0;
const project = { getState: async () => (++reads === 1 ? stateBefore : stateAfter) };
const adapter = new CanvasFileAdapter({ ensurePage: async () => page }, project);

const capabilities = await adapter.getCapabilities();
assert.equal(capabilities.operations.openProject, true);
assert.equal(capabilities.operations.readProject, true);
assert.equal(capabilities.operations.writeProject, true);
assert.equal(capabilities.operations.updateProjectSources, true);

const inspection = await adapter.inspectProject({ path: projectPath });
assert.equal(inspection.execution.mode, "direct-renderer");
assert.equal(inspection.execution.verified, true);
assert.equal(inspection.actual.entityCount, 2);
assert.equal(inspection.actual.entities.find((entity) => entity.id === "cluster-1").object3D.position.z, 2);

const result = await adapter.openProject({ path: projectPath, confirm_discard_unsaved: true });
assert.equal(result.execution.mode, "direct-renderer");
assert.equal(result.execution.verified, true);
assert.equal(result.actual.interface.renderer, "window.e2e.openProjectFile");
assert.equal(result.actual.project.entityCount, 2);
assert.equal(result.actual.project.entitiesByType.Surface, 1);
assert.equal(result.actual.project.entitiesByType.Cluster, 1);
assert.equal(result.actual.verification.fileSize.matches, true);
assert.equal(result.actual.verification.clusters.matches, true);
assert.equal(result.actual.verification.surfaces.matches, true);

const updated = await adapter.updateProjectSources({
  path: projectPath,
  names: ["Main"],
  x: 3,
  y: 4,
  z: 5,
  roll: 1,
  pitch: 2,
  yaw: 3,
  gain_db: -6,
  delay_ms: 2,
  mute: true,
});
assert.equal(updated.execution.mode, "direct-renderer");
assert.equal(updated.execution.verified, true);
assert.deepEqual(updated.actual.matchedIds, ["cluster-1"]);
assert.deepEqual(updated.actual.after[0].object3D.position, { x: 3, y: 4, z: 5 });
assert.deepEqual(updated.actual.after[0].object3D.rotation, { x: 1, y: 2, z: 3 });
assert.deepEqual(updated.actual.after[0].gain, { value: -6, computed: -6 });
assert.deepEqual(updated.actual.after[0].delay, { value: 2, computed: 2 });
assert.deepEqual(updated.actual.after[0].mute, { value: true, computed: true });

process.stdout.write(JSON.stringify({
  ok: true,
  mode: result.execution.mode,
  verified: result.execution.verified,
  inspectVerified: inspection.execution.verified,
  updateVerified: updated.execution.verified,
}, null, 2));
