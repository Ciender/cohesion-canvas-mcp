import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "../../../node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js";
import { StdioClientTransport } from "../../../node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const demoDir = path.resolve(scriptDir, "..");
const repoDir = path.resolve(demoDir, "..", "..");
const serverPath = path.join(repoDir, "src", "server.mjs");
const pointsPath = path.join(demoDir, "data", "sample-points.json");
const stem = process.argv[2] ?? "baseline";
const resultPath = path.join(demoDir, "data", `${stem}-results.json`);
const summaryPath = path.join(demoDir, "data", `${stem}-summary.json`);

const clusterIds = {
  leftSolo: "HtXSR4AVrv0xg7TkRRBQM",
  rightSolo: "_goQzWkjNWhVIlUIxNVDH",
};
const frequencies = ["500 Hz", "1 kHz", "2 kHz", "4 kHz"];
const pointsDocument = JSON.parse(await readFile(pointsPath, "utf8"));
const points = pointsDocument.samples.map(({ x, y, z }) => ({ x, y, z }));

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
  cwd: path.dirname(serverPath),
  stderr: "pipe",
});
const client = new Client({ name: "stadium-stage-analysis", version: "1.0.0" });

try {
  await client.connect(transport);
  await call("canvas_connect", { timeout_ms: 15_000 });
  const state = await call("canvas_get_project_state", {});
  const engine = await call("canvas_get_engine_state", {});
  const leftSource = await call("canvas_get_source_engine_state", { id: clusterIds.leftSolo });
  const rightSource = await call("canvas_get_source_engine_state", { id: clusterIds.rightSolo });

  const scenarios = {};
  for (const [name, clusterId] of [
    ["leftSolo", clusterIds.leftSolo],
    ["rightSolo", clusterIds.rightSolo],
    ["bothActive", undefined],
  ]) {
    process.stderr.write(`scenario=${name} points=${points.length}\n`);
    scenarios[name] = await call("canvas_calculate_spl_map", {
      ...(clusterId ? { cluster_id: clusterId } : {}),
      points,
      frequencies,
      bandwidth: "1/3 Octave",
      weighting: "Z",
      include_samples: true,
    });
    const payload = scenarios[name];
    if (!payload.execution?.verified || !payload.actual?.engineObjects?.cleanupMatches) {
      throw new Error(`Scenario verification failed: ${name}`);
    }
  }

  const raw = {
    generatedAt: new Date().toISOString(),
    stem,
    projectState: state.actual,
    engine: engine.actual,
    sources: { left: leftSource.actual, right: rightSource.actual },
    pointMetadata: pointsDocument.samples,
    scenarios,
  };
  const summary = buildSummary(raw);
  await writeFile(resultPath, `${JSON.stringify(raw, null, 2)}\n`, "utf8");
  await writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  process.stdout.write(JSON.stringify({ resultPath, summaryPath, summary }, null, 2));
} finally {
  await client.close();
}

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) throw new Error(`${name} failed: ${JSON.stringify(result.content)}`);
  const text = result.content.find((item) => item.type === "text")?.text;
  if (!text) throw new Error(`${name} returned no text payload.`);
  const payload = JSON.parse(text);
  if (payload.error) throw new Error(`${name} returned an error: ${payload.error}`);
  return payload;
}

function buildSummary(raw) {
  const scenarios = {};
  for (const [scenarioName, payload] of Object.entries(raw.scenarios)) {
    const frequencyStats = {};
    for (const frequency of frequencies) {
      const samples = payload.actual.samples[frequency];
      const values = samples.map((sample) => sample.spl);
      const zones = {};
      for (const zone of [...new Set(pointsDocument.samples.map((point) => point.zone))]) {
        const zoneValues = values.filter((_value, index) => pointsDocument.samples[index].zone === zone);
        zones[zone] = statistics(zoneValues);
      }
      frequencyStats[frequency] = {
        global: statistics(values),
        zones,
      };
    }
    scenarios[scenarioName] = {
      executionVerified: payload.execution.verified,
      cleanupMatches: payload.actual.engineObjects.cleanupMatches,
      frequencyStats,
    };
  }

  const active2k = scenarios.bothActive.frequencyStats["2 kHz"].global;
  const zoneFrequencyDeltas = {};
  let maxZoneBandDelta = 0;
  for (const zone of Object.keys(scenarios.bothActive.frequencyStats["2 kHz"].zones)) {
    const reference = scenarios.bothActive.frequencyStats["2 kHz"].zones[zone].mean;
    zoneFrequencyDeltas[zone] = {};
    for (const frequency of frequencies) {
      const value = scenarios.bothActive.frequencyStats[frequency].zones[zone].mean;
      const delta = value - reference;
      zoneFrequencyDeltas[zone][frequency] = round(delta);
      maxZoneBandDelta = Math.max(maxZoneBandDelta, Math.abs(delta));
    }
  }
  const headrooms = [raw.sources.left, raw.sources.right].map(
    (source) => Math.min(...source.loudspeakers.map((speaker) => speaker.headroom)),
  );
  const acceptance = {
    activeMean2k: {
      value: active2k.mean,
      limits: [82, 86],
      pass: active2k.mean >= 82 && active2k.mean <= 86,
    },
    robustSpread2k: {
      value: active2k.robustSpread,
      max: 10,
      pass: active2k.robustSpread <= 10,
    },
    fullSpread2k: {
      value: active2k.spread,
      max: 16,
      pass: active2k.spread <= 16,
    },
    zoneBandMeanDelta: {
      value: round(maxZoneBandDelta),
      max: 5,
      pass: maxZoneBandDelta <= 5,
    },
    sourceHeadroom: {
      values: headrooms.map(round),
      min: 6,
      pass: headrooms.every((value) => value >= 6),
    },
  };
  return {
    generatedAt: raw.generatedAt,
    stem,
    project: raw.projectState.projectLabel,
    pointCount: points.length,
    frequencies,
    sourceIds: clusterIds,
    sourceParameters: {
      left: sourceSummary(raw.sources.left),
      right: sourceSummary(raw.sources.right),
    },
    scenarios,
    zoneFrequencyDeltas,
    acceptance,
    overallPass: Object.values(acceptance).every((item) => item.pass),
  };
}

function sourceSummary(source) {
  return {
    id: source.id,
    origin: source.origin,
    orientation: source.orientation,
    gainDb: source.gain.value,
    delayMs: source.delay.value,
    mute: source.mute,
    headroomDb: Math.min(...source.loudspeakers.map((speaker) => speaker.headroom)),
  };
}

function statistics(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  const p10 = percentile(sorted, 0.1);
  const median = percentile(sorted, 0.5);
  const p90 = percentile(sorted, 0.9);
  return {
    count: sorted.length,
    min: round(sorted[0]),
    max: round(sorted.at(-1)),
    mean: round(mean),
    median: round(median),
    p10: round(p10),
    p90: round(p90),
    robustSpread: round(p90 - p10),
    spread: round(sorted.at(-1) - sorted[0]),
  };
}

function percentile(sorted, fraction) {
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const weight = position - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
