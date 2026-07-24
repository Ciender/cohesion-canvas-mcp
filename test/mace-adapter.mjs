import assert from "node:assert/strict";
import { MaceAdapter } from "../src/adapters/mace-adapter.mjs";

const state = {
  temperature: 22,
  humidity: 50,
  airLoss: true,
  speedOfSound: 344,
  driveLevel: -14,
  stimulus: "IEC268",
  lastSplPoints: [],
  simulationGroups: [],
  lastSourceId: null,
  source: {
    id: "source-1",
    origin: { x: 1, y: 2, z: 3 },
    orientation: [0, 0, 0],
    gain: { value: 0 },
    delay: { value: 0 },
    mute: false,
  },
  surface: {
    origin: { x: 0, y: 0, z: 0 },
    orientation: [0, 0, 0],
    surfaces: [[[0, 0, 0], [1, 0, 0], [0, 1, 0]]],
  },
};

const fakeWindow = {
  mace: {
    general: { getVersion: async () => "8.3.4+0" },
    environment: {
      getTemperature: async () => state.temperature,
      getHumidity: async () => state.humidity,
      getAirLoss: async () => state.airLoss,
      getSpeedOfSound: async () => state.speedOfSound,
    },
    simulation: {
      getDriveLevel: async () => state.driveLevel,
      getStimulus: async () => state.stimulus,
      listBandwidths: async () => ["1/3 Octave", "Octave"],
      listWeightings: async () => ["A", "C", "Z"],
      listFieldPoints: async () => [],
      listMeasurements: async () => [],
      listGroups: async () => [...state.simulationGroups],
      removeGroups: async (ids) => {
        state.simulationGroups = state.simulationGroups.filter((id) => !ids.includes(id));
      },
      setDriveLevel: async (value) => { state.driveLevel = value; },
    },
    setInputSpectrum: async (value) => { state.stimulus = value; },
    setTemperature: async (value) => { state.temperature = value; return value; },
    setHumidity: async (value) => { state.humidity = value; return value; },
    clusters: new Map([
      ["source-1", { uid: 101, type: "PointSource" }],
      [42, { uid: 102, type: "PointSource" }],
    ]),
    surfaces: new Map([["surface-1", [201]]]),
    getCluster: async (id) => {
      state.lastSourceId = id;
      return structuredClone(state.source);
    },
    setClusterOrigin: async (_id, value) => { state.source.origin = value; return value; },
    setClusterOrientation: async (_id, value) => {
      state.source.orientation = [value.roll, value.pitch, value.yaw];
      return state.source.orientation;
    },
    setClusterGain: async (_id, value) => { state.source.gain.value = value; return value; },
    setClusterDelay: async (_id, value) => { state.source.delay.value = value; return value; },
    setClusterMute: async (_id, value) => { state.source.mute = value; return value; },
    getSurface: async () => structuredClone(state.surface),
    getSplMap: async (_measurementId, points, options = {}) => {
      state.lastSplPoints = structuredClone(points);
      if (options.clusterId !== undefined) state.simulationGroups.push(501);
      return {
        broadband: points.map((vertex, index) => ({ vertex, spl: 90 + index })),
      };
    },
    moveSurface: async (_id, value) => { state.surface.origin = value; },
    rotateSurface: async (_id, value) => { state.surface.orientation = value; },
  },
  electronAPI: {},
  maceAPI: {},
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
};
const adapter = new MaceAdapter({ ensurePage: async () => page });

const before = await adapter.getState();
assert.equal(before.version, "8.3.4+0");
assert.equal(before.temperatureC, 22);

const result = await adapter.setSimulationParameters({
  input_spectrum: "AES2",
  temperature_c: 24,
  humidity_percent: 55,
  drive_level_dbu: -12,
});

assert.equal(result.execution.mode, "direct");
assert.equal(result.execution.interface, "window.mace");
assert.equal(result.execution.verified, true);
assert.equal(result.actual.after.inputSpectrum, "AES2");
assert.equal(result.actual.after.temperatureC, 24);
assert.equal(result.actual.after.humidityPercent, 55);
assert.equal(result.actual.after.driveLevelDbu, -12);
assert.ok(Object.values(result.actual.verification).every((item) => item.matches));

const objects = await adapter.listObjects();
assert.equal(objects.maps.clusters[0].id, "source-1");
assert.equal(objects.maps.clusters[0].idType, "string");
assert.equal(objects.maps.clusters[1].id, 42);
assert.equal(objects.maps.clusters[1].idType, "number");
assert.equal(objects.maps.surfaces[0].id, "surface-1");

await adapter.getSourceState(42);
assert.equal(state.lastSourceId, 42);
assert.equal(typeof state.lastSourceId, "number");

const sourceResult = await adapter.setSourceParameters({
  id: "source-1",
  x: 4,
  pitch: -15,
  gain_db: -3,
  delay_ms: 2.5,
  mute: true,
});
assert.equal(sourceResult.execution.mode, "direct");
assert.equal(sourceResult.actual.after.origin.x, 4);
assert.equal(sourceResult.actual.after.origin.y, 2);
assert.deepEqual(sourceResult.actual.after.orientation, [0, -15, 0]);
assert.equal(sourceResult.actual.after.gain.value, -3);
assert.equal(sourceResult.actual.after.delay.value, 2.5);
assert.equal(sourceResult.actual.after.mute, true);
assert.ok(Object.values(sourceResult.actual.verification).every((item) => item.matches));

const surfaceResult = await adapter.setSurfaceTransform({
  id: "surface-1",
  z: 1.2,
  yaw: 30,
});
assert.equal(surfaceResult.execution.mode, "direct");
assert.deepEqual(surfaceResult.actual.after.origin, { x: 0, y: 0, z: 1.2 });
assert.deepEqual(surfaceResult.actual.after.orientation, [0, 0, 30]);
assert.ok(Object.values(surfaceResult.actual.verification).every((item) => item.matches));

const splResult = await adapter.calculateSplMap({
  points: [
    { x: 0, y: 0, z: 1.2 },
    { x: 1, y: 0, z: 1.2 },
  ],
  weighting: "dB-A",
});
assert.equal(splResult.execution.verified, true);
assert.equal(splResult.execution.interface, "window.mace.getSplMap");
assert.equal(splResult.actual.pointCount, 2);
assert.equal(splResult.actual.bands.broadband.count, 2);
assert.equal(splResult.actual.samples.broadband[1].spl, 91);
assert.deepEqual(state.lastSplPoints, splResult.actual.points);

const isolatedSplResult = await adapter.calculateSplMap({
  cluster_id: "source-1",
  points: [{ x: 0, y: 0, z: 1.2 }],
  frequencies: ["2 kHz"],
  sum: false,
});
assert.equal(isolatedSplResult.execution.verified, true);
assert.deepEqual(isolatedSplResult.actual.engineObjects.observedAfterCalculation.groups, [501]);
assert.deepEqual(isolatedSplResult.actual.engineObjects.cleanupCalls, [{ method: "removeGroups", ids: [501] }]);
assert.deepEqual(isolatedSplResult.actual.engineObjects.after.groups, []);
assert.deepEqual(state.simulationGroups, []);

process.stdout.write(JSON.stringify({
  ok: true,
  simulationVerified: result.execution.verified,
  sourceVerified: sourceResult.execution.verified,
  surfaceVerified: surfaceResult.execution.verified,
  splVerified: splResult.execution.verified,
  isolatedSplVerified: isolatedSplResult.execution.verified,
}, null, 2));
