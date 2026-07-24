import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "../../../node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js";
import { StdioClientTransport } from "../../../node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const demoDir = path.resolve(scriptDir, "..");
const repoDir = path.resolve(demoDir, "..", "..");
const serverPath = path.join(repoDir, "src", "server.mjs");
const sampleDocument = JSON.parse(
  await readFile(path.join(demoDir, "data", "sample-points.json"), "utf8"),
);
const outputPath = path.join(demoDir, "data", "measurement-diagnostics.json");
const frequencies = ["500 Hz", "1 kHz", "2 kHz", "4 kHz"];
const sourceIds = {
  left: "HtXSR4AVrv0xg7TkRRBQM",
  right: "_goQzWkjNWhVIlUIxNVDH",
};
const measurementPoints = [
  { name: "MP_NEAR_CENTER", x: -5, y: 0, z: 1.2 },
  { name: "MP_FOH_CENTER", x: 10, y: 0, z: 1.2 },
  { name: "MP_FAR_CENTER", x: 28, y: 0, z: 1.2 },
  { name: "MP_LEFT_STAND", x: 10, y: -23, z: 6 },
  { name: "MP_RIGHT_STAND", x: 10, y: 23, z: 6 },
  { name: "MP_REAR_STAND", x: 38, y: 0, z: 7.2571 },
];

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
  cwd: path.dirname(serverPath),
  stderr: "pipe",
});
const client = new Client({ name: "stadium-measurement-diagnostics", version: "1.0.0" });

try {
  await client.connect(transport);
  await call("canvas_connect", { timeout_ms: 15_000 });
  const engine = (await call("canvas_get_engine_state", {})).actual;
  const left = (await call("canvas_get_source_engine_state", { id: sourceIds.left })).actual;
  const right = (await call("canvas_get_source_engine_state", { id: sourceIds.right })).actual;

  const lineResults = {};
  for (const [name, samples] of Object.entries(sampleDocument.measurementLines)) {
    const payload = await calculate(samples);
    lineResults[name] = {
      pointMetadata: samples,
      samples: payload.actual.samples,
      statistics: payload.actual.statistics,
      executionVerified: payload.execution.verified,
      cleanupMatches: payload.actual.engineObjects.cleanupMatches,
    };
  }

  const pointPayload = await calculate(measurementPoints);
  const pointResults = measurementPoints.map((point, index) => {
    const leftDistance = distance(point, left.origin);
    const rightDistance = distance(point, right.origin);
    const deltaMs = ((leftDistance - rightDistance) / engine.speedOfSound) * 1000;
    return {
      ...point,
      spl: Object.fromEntries(frequencies.map((frequency) => [
        frequency,
        round(pointPayload.actual.samples[frequency][index].spl),
      ])),
      directArrival: {
        leftDistanceM: round(leftDistance),
        rightDistanceM: round(rightDistance),
        leftMs: round((leftDistance / engine.speedOfSound) * 1000),
        rightMs: round((rightDistance / engine.speedOfSound) * 1000),
        leftMinusRightMs: round(deltaMs),
      },
    };
  });

  const output = {
    generatedAt: new Date().toISOString(),
    frequencies,
    engine: {
      version: engine.version,
      temperatureC: engine.temperatureC,
      humidityPercent: engine.humidityPercent,
      speedOfSoundMps: engine.speedOfSound,
      driveLevelDbu: engine.driveLevelDbu,
      inputSpectrum: engine.inputSpectrum,
    },
    sources: {
      left: sourceSummary(left),
      right: sourceSummary(right),
    },
    measurementPoints: {
      executionVerified: pointPayload.execution.verified,
      cleanupMatches: pointPayload.actual.engineObjects.cleanupMatches,
      points: pointResults,
    },
    measurementLines: lineResults,
    alignmentConclusion: "Zero relative delay preserves equal arrival on the longitudinal centerline. Off-center path differences change sign across the venue, so no single global delay can align both mains at every seat.",
  };
  await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  process.stdout.write(`${JSON.stringify({ outputPath, output }, null, 2)}\n`);
} finally {
  await client.close();
}

async function calculate(pointMetadata) {
  const payload = await call("canvas_calculate_spl_map", {
    points: pointMetadata.map(({ x, y, z }) => ({ x, y, z })),
    frequencies,
    bandwidth: "1/3 Octave",
    weighting: "Z",
    include_samples: true,
  });
  if (!payload.execution?.verified || !payload.actual?.engineObjects?.cleanupMatches) {
    throw new Error("MACE calculation or temporary-object cleanup verification failed.");
  }
  return payload;
}

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) throw new Error(`${name} failed: ${JSON.stringify(result.content)}`);
  const item = result.content.find((content) => content.type === "text");
  if (!item) throw new Error(`${name} returned no text payload.`);
  const payload = JSON.parse(item.text);
  if (payload.error) throw new Error(`${name} returned an error: ${payload.error}`);
  return payload;
}

function sourceSummary(source) {
  return {
    id: source.id,
    origin: source.origin,
    orientation: source.orientation,
    gainDb: source.gain.value,
    delayMs: source.delay.value,
    polarity: source.polarity ? "Inverted" : "Normal",
    headroomDb: Math.min(...source.loudspeakers.map((speaker) => speaker.headroom)),
  };
}

function distance(left, right) {
  return Math.hypot(left.x - right.x, left.y - right.y, left.z - right.z);
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
