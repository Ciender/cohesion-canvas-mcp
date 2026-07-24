import { toolResult } from "../core/result.mjs";

const SETTERS = [
  { field: "input_spectrum", method: "setInputSpectrum", state: "inputSpectrum" },
  { field: "temperature_c", method: "setTemperature", state: "temperatureC" },
  { field: "humidity_percent", method: "setHumidity", state: "humidityPercent" },
  { field: "drive_level_dbu", method: "simulation.setDriveLevel", state: "driveLevelDbu" },
];

function sameValue(expected, actual) {
  if (typeof expected === "number" && typeof actual === "number") {
    return Math.abs(expected - actual) < 1e-9;
  }
  return expected === actual;
}

function scalarValue(value) {
  if (value && typeof value === "object" && "value" in value) return value.value;
  return value;
}

function orientationValue(orientation, index, ...keys) {
  if (Array.isArray(orientation)) return orientation[index];
  for (const key of keys) {
    if (orientation?.[key] !== undefined) return orientation[key];
  }
  return 0;
}

function verificationItem(requested, actual) {
  return { requested, actual, matches: sameValue(requested, actual) };
}

export class MaceAdapter {
  constructor(session) {
    this.session = session;
  }

  async call(method, args = []) {
    const page = await this.session.ensurePage();
    return page.evaluate(async ({ methodPath, methodArgs }) => {
      let target = window.mace;
      if (!target) throw new Error("CANVAS has not exposed window.mace.");
      const parts = methodPath.split(".");
      for (const part of parts.slice(0, -1)) {
        target = target?.[part];
        if (!target) throw new Error(`MACE path is unavailable: ${methodPath}`);
      }
      const name = parts.at(-1);
      const operation = target?.[name];
      if (typeof operation !== "function") throw new Error(`MACE method is unavailable: ${methodPath}`);
      const value = await operation.apply(target, methodArgs);
      return value === undefined ? null : value;
    }, { methodPath: method, methodArgs: args });
  }

  async getCapabilities() {
    const page = await this.session.ensurePage();
    return page.evaluate(() => {
      const collect = (value, depth = 4) => {
        const methods = new Set();
        let current = value;
        for (let index = 0; current && index < depth; index += 1) {
          for (const name of Object.getOwnPropertyNames(current)) {
            if (name === "constructor") continue;
            try {
              if (typeof current[name] === "function") methods.add(name);
            } catch {}
          }
          current = Object.getPrototypeOf(current);
        }
        return [...methods].sort();
      };
      return {
        available: Boolean(window.mace),
        interfaces: {
          mace: window.mace ? collect(window.mace, 8) : [],
          simulation: window.mace?.simulation ? collect(window.mace.simulation, 6) : [],
          cluster: window.mace?.cluster ? collect(window.mace.cluster, 6) : [],
          surface: window.mace?.surface ? collect(window.mace.surface, 6) : [],
          electronAPI: window.electronAPI ? Object.keys(window.electronAPI).sort() : [],
          maceAPI: window.maceAPI ? Object.keys(window.maceAPI).sort() : [],
        },
      };
    });
  }

  async getState() {
    const page = await this.session.ensurePage();
    return page.evaluate(async () => {
      if (!window.mace) return { available: false, errors: ["window.mace is not initialized"] };
      const errors = [];
      const read = async (name, operation) => {
        try {
          return await operation();
        } catch (error) {
          errors.push(`${name}: ${String(error?.message ?? error)}`);
          return null;
        }
      };
      return {
        available: true,
        version: await read("version", () => window.mace.general.getVersion()),
        temperatureC: await read("temperature", () => window.mace.environment.getTemperature()),
        humidityPercent: await read("humidity", () => window.mace.environment.getHumidity()),
        airLoss: await read("airLoss", () => window.mace.environment.getAirLoss()),
        speedOfSound: await read("speedOfSound", () => window.mace.environment.getSpeedOfSound()),
        driveLevelDbu: await read("driveLevel", () => window.mace.simulation.getDriveLevel()),
        inputSpectrum: await read("inputSpectrum", () => window.mace.simulation.getStimulus()),
        bandwidths: await read("bandwidths", () => window.mace.simulation.listBandwidths()),
        weightings: await read("weightings", () => window.mace.simulation.listWeightings()),
        errors,
      };
    });
  }

  async listObjects() {
    const page = await this.session.ensurePage();
    return page.evaluate(() => {
      if (!window.mace) return { available: false, maps: {} };
      const maps = {};
      for (const [name, value] of Object.entries(window.mace)) {
        if (!(value instanceof Map)) continue;
        maps[name] = Array.from(value.entries()).map(([id, item]) => ({
          id: typeof id === "bigint" ? String(id) : id,
          idType: typeof id,
          value: JSON.parse(JSON.stringify(item, (_, child) => typeof child === "bigint" ? String(child) : child)),
        }));
      }
      return { available: true, maps };
    });
  }

  async getSourceState(id) {
    return this.call("getCluster", [id]);
  }

  async setSourceParameters(args) {
    const requestedFields = ["x", "y", "z", "roll", "pitch", "yaw", "gain_db", "delay_ms", "mute"]
      .filter((field) => args[field] !== undefined);
    if (requestedFields.length === 0) throw new Error("No direct source parameter was supplied.");
    const before = await this.getSourceState(args.id);
    const calls = [];
    if ([args.x, args.y, args.z].some((value) => value !== undefined)) {
      const current = before.origin ?? { x: 0, y: 0, z: 0 };
      const origin = {
        x: args.x ?? current.x,
        y: args.y ?? current.y,
        z: args.z ?? current.z,
      };
      calls.push({ method: "setClusterOrigin", returned: await this.call("setClusterOrigin", [args.id, origin]) });
    }
    if ([args.roll, args.pitch, args.yaw].some((value) => value !== undefined)) {
      const orientation = {
        roll: args.roll ?? orientationValue(before.orientation, 0, "roll", "x"),
        pitch: args.pitch ?? orientationValue(before.orientation, 1, "pitch", "y"),
        yaw: args.yaw ?? orientationValue(before.orientation, 2, "yaw", "z"),
      };
      calls.push({ method: "setClusterOrientation", returned: await this.call("setClusterOrientation", [args.id, orientation]) });
    }
    for (const [field, method] of [
      ["gain_db", "setClusterGain"],
      ["delay_ms", "setClusterDelay"],
      ["mute", "setClusterMute"],
    ]) {
      if (args[field] === undefined) continue;
      calls.push({ method, returned: await this.call(method, [args.id, args[field]]) });
    }
    const after = await this.getSourceState(args.id);
    const actualByField = {
      x: after?.origin?.x,
      y: after?.origin?.y,
      z: after?.origin?.z,
      roll: orientationValue(after?.orientation, 0, "roll", "x"),
      pitch: orientationValue(after?.orientation, 1, "pitch", "y"),
      yaw: orientationValue(after?.orientation, 2, "yaw", "z"),
      gain_db: scalarValue(after?.gain),
      delay_ms: scalarValue(after?.delay),
      mute: scalarValue(after?.mute),
    };
    const verification = Object.fromEntries(requestedFields.map((field) => [
      field,
      verificationItem(args[field], actualByField[field]),
    ]));
    const verified = Object.values(verification).every((item) => item.matches);
    return toolResult({
      tool: "canvas_set_source_engine_parameters",
      mode: "direct",
      interfaceName: "window.mace high-level cluster API",
      requested: args,
      actual: { before, after, calls, verification },
      verified,
      persisted: "engine-session",
      warnings: [
        "Direct source changes affect MACE immediately but are not guaranteed to persist in the CANVAS .can project.",
        ...(!verified ? ["One or more getCluster readbacks did not match the requested value."] : []),
      ],
    });
  }

  async getSurfaceState(id) {
    return this.call("getSurface", [id]);
  }

  async calculateSplMap(args = {}) {
    const page = await this.session.ensurePage();
    const normalized = {
      ...args,
      bandwidth: args.bandwidth ?? "1/3 Octave",
      weighting: String(args.weighting ?? "A").replace(/^dB-/i, "").toUpperCase(),
      sum: args.sum ?? !(args.frequencies?.length > 0),
      sample_height_m: args.sample_height_m ?? 1.2,
      sample_mode: args.sample_mode ?? "centroids",
      include_samples: args.include_samples ?? true,
    };
    const actual = await page.evaluate(async (request) => {
      const mace = window.mace;
      if (!mace || typeof mace.getSplMap !== "function") {
        throw new Error("CANVAS has not exposed the high-level MACE getSplMap interface.");
      }

      const clean = (value) => JSON.parse(JSON.stringify(
        value,
        (_, child) => typeof child === "bigint"
          ? String(child)
          : (typeof child === "number" && !Number.isFinite(child) ? String(child) : child),
      ));
      const lists = async () => ({
        fieldPoints: await mace.simulation.listFieldPoints(),
        measurements: await mace.simulation.listMeasurements(),
        groups: await mace.simulation.listGroups(),
      });
      const sameLists = (left, right) => ["fieldPoints", "measurements", "groups"].every((name) => (
        JSON.stringify([...left[name]].sort()) === JSON.stringify([...right[name]].sort())
      ));
      const rotate = (point, orientation) => {
        const xAngle = Number(orientation?.x ?? orientation?.[0] ?? 0) * Math.PI / 180;
        const yAngle = Number(orientation?.y ?? orientation?.[1] ?? 0) * Math.PI / 180;
        const zAngle = Number(orientation?.z ?? orientation?.[2] ?? 0) * Math.PI / 180;
        const afterX = {
          x: point.x,
          y: point.y * Math.cos(xAngle) - point.z * Math.sin(xAngle),
          z: point.y * Math.sin(xAngle) + point.z * Math.cos(xAngle),
        };
        const afterY = {
          x: afterX.x * Math.cos(yAngle) + afterX.z * Math.sin(yAngle),
          y: afterX.y,
          z: -afterX.x * Math.sin(yAngle) + afterX.z * Math.cos(yAngle),
        };
        return {
          x: afterY.x * Math.cos(zAngle) - afterY.y * Math.sin(zAngle),
          y: afterY.x * Math.sin(zAngle) + afterY.y * Math.cos(zAngle),
          z: afterY.z,
        };
      };
      const transform = (point, surface) => {
        const rotated = rotate(point, surface.orientation);
        return {
          x: rotated.x + Number(surface.origin?.x ?? 0),
          y: rotated.y + Number(surface.origin?.y ?? 0),
          z: rotated.z + Number(surface.origin?.z ?? 0),
        };
      };
      const centroid = (points) => ({
        x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
        y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
        z: points.reduce((sum, point) => sum + point.z, 0) / points.length,
      });
      const deduplicate = (points) => {
        const unique = new Map();
        for (const point of points) {
          const key = [point.x, point.y, point.z].map((value) => Number(value).toFixed(6)).join(":");
          if (!unique.has(key)) unique.set(key, point);
        }
        return [...unique.values()];
      };
      const stats = (samples) => {
        const finite = samples.filter((item) => Number.isFinite(item?.spl));
        if (finite.length === 0) return { count: 0 };
        const sorted = finite.map((item) => item.spl).sort((left, right) => left - right);
        const quantile = (value) => sorted[Math.round((sorted.length - 1) * value)];
        const min = finite.reduce((left, right) => right.spl < left.spl ? right : left);
        const max = finite.reduce((left, right) => right.spl > left.spl ? right : left);
        return {
          count: finite.length,
          min,
          max,
          mean: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
          median: quantile(0.5),
          p10: quantile(0.1),
          p90: quantile(0.9),
          spread: max.spl - min.spl,
        };
      };

      let points = Array.isArray(request.points) ? request.points.map((point) => ({
        x: Number(point.x),
        y: Number(point.y),
        z: Number(point.z),
      })) : [];
      const surfacesUsed = [];
      if (points.length === 0) {
        const surfaceIds = request.surface_ids?.length
          ? request.surface_ids
          : Array.from(mace.surfaces?.keys() ?? []);
        if (surfaceIds.length === 0) {
          throw new Error("No MACE Surface is registered. Supply points or surface_ids before calculating an SPL map.");
        }
        for (const surfaceId of surfaceIds) {
          const surface = await mace.getSurface(surfaceId);
          const triangles = surface.surfaces ?? [];
          surfacesUsed.push({ id: surfaceId, triangles: triangles.length });
          for (const triangle of triangles) {
            const world = triangle.map((point) => transform(point, surface));
            const samples = request.sample_mode === "vertices" ? world : [centroid(world)];
            for (const point of samples) {
              points.push({ ...point, z: point.z + request.sample_height_m });
            }
          }
        }
        points = deduplicate(points);
      }
      if (points.length === 0) throw new Error("The requested SPL map contains no sample points.");
      if (points.length > 5000) throw new Error(`SPL map point limit exceeded: ${points.length} > 5000.`);
      if (points.some((point) => ![point.x, point.y, point.z].every(Number.isFinite))) {
        throw new Error("Every SPL map point must contain finite x, y, and z coordinates.");
      }

      const before = await lists();
      const started = Date.now();
      const measurementId = request.measurement_id ?? `canvas-mcp-spl-${started}`;
      let result;
      let calculationError;
      try {
        result = await mace.getSplMap(measurementId, points, {
          bandwidth: request.bandwidth,
          weighting: request.weighting,
          sum: request.sum,
          clusterId: request.cluster_id,
          frequencies: request.frequencies,
        });
      } catch (error) {
        calculationError = error;
      }

      const observedAfterCalculation = await lists();
      const added = Object.fromEntries(["fieldPoints", "measurements", "groups"].map((name) => {
        const existing = new Set(before[name]);
        return [name, observedAfterCalculation[name].filter((id) => !existing.has(id))];
      }));
      const cleanupCalls = [];
      for (const [name, method] of [
        ["measurements", "removeMeasurements"],
        ["groups", "removeGroups"],
        ["fieldPoints", "removeFieldPoints"],
      ]) {
        if (added[name].length > 0) {
          if (typeof mace.simulation[method] !== "function") {
            throw new Error(`MACE simulation cleanup method is unavailable: ${method}.`);
          }
          await mace.simulation[method](added[name]);
          cleanupCalls.push({ method, ids: added[name] });
        }
      }
      const after = await lists();
      if (calculationError) throw calculationError;
      const bands = Object.fromEntries(Object.entries(result).map(([name, samples]) => [name, stats(samples)]));
      const sampleCountsMatch = Object.values(bands).length > 0
        && Object.values(bands).every((band) => band.count === points.length);
      return clean({
        completed: true,
        elapsedMs: Date.now() - started,
        measurementId,
        pointCount: points.length,
        points,
        surfacesUsed,
        options: {
          bandwidth: request.bandwidth,
          weighting: request.weighting,
          sum: request.sum,
          frequencies: request.frequencies ?? null,
          clusterId: request.cluster_id ?? null,
        },
        bands,
        samples: request.include_samples ? result : undefined,
        engineObjects: {
          before,
          observedAfterCalculation,
          after,
          cleanupCalls,
          cleanupMatches: sameLists(before, after),
        },
        sampleCountsMatch,
      });
    }, normalized);
    const verified = actual.completed
      && actual.sampleCountsMatch
      && actual.engineObjects.cleanupMatches;
    return toolResult({
      tool: "canvas_calculate_spl_map",
      mode: "direct",
      interfaceName: "window.mace.getSplMap",
      requested: args,
      actual,
      verified,
      persisted: "not-applicable",
      warnings: [
        ...(!actual.sampleCountsMatch ? ["One or more result bands did not contain one finite SPL value per sample point."] : []),
        ...(!actual.engineObjects.cleanupMatches ? ["Temporary MACE field points, measurements, or groups were not fully restored after calculation."] : []),
      ],
    });
  }

  async setSurfaceTransform(args) {
    const requestedFields = ["x", "y", "z", "roll", "pitch", "yaw"]
      .filter((field) => args[field] !== undefined);
    if (requestedFields.length === 0) throw new Error("No direct Surface transform was supplied.");
    const before = await this.getSurfaceState(args.id);
    const calls = [];
    if ([args.x, args.y, args.z].some((value) => value !== undefined)) {
      const current = before.origin ?? { x: 0, y: 0, z: 0 };
      const origin = { x: args.x ?? current.x, y: args.y ?? current.y, z: args.z ?? current.z };
      calls.push({ method: "moveSurface", returned: await this.call("moveSurface", [args.id, origin]) });
    }
    if ([args.roll, args.pitch, args.yaw].some((value) => value !== undefined)) {
      const current = before.orientation ?? { x: 0, y: 0, z: 0 };
      const orientation = Array.isArray(current)
        ? [args.roll ?? current[0], args.pitch ?? current[1], args.yaw ?? current[2]]
        : [args.roll ?? current.x, args.pitch ?? current.y, args.yaw ?? current.z];
      calls.push({ method: "rotateSurface", returned: await this.call("rotateSurface", [args.id, orientation]) });
    }
    const after = await this.getSurfaceState(args.id);
    const actualByField = {
      x: after?.origin?.x,
      y: after?.origin?.y,
      z: after?.origin?.z,
      roll: orientationValue(after?.orientation, 0, "roll", "x"),
      pitch: orientationValue(after?.orientation, 1, "pitch", "y"),
      yaw: orientationValue(after?.orientation, 2, "yaw", "z"),
    };
    const verification = Object.fromEntries(requestedFields.map((field) => [
      field,
      verificationItem(args[field], actualByField[field]),
    ]));
    const verified = Object.values(verification).every((item) => item.matches);
    return toolResult({
      tool: "canvas_set_surface_engine_transform",
      mode: "direct",
      interfaceName: "window.mace high-level surface API",
      requested: args,
      actual: { before, after, calls, verification },
      verified,
      persisted: "engine-session",
      warnings: [
        "Direct surface transforms affect MACE immediately but are not guaranteed to persist in the CANVAS .can project.",
        ...(!verified ? ["One or more getSurface readbacks did not match the requested value."] : []),
      ],
    });
  }

  async setSimulationParameters(args) {
    const requested = Object.fromEntries(
      SETTERS.filter(({ field }) => args[field] !== undefined).map(({ field }) => [field, args[field]]),
    );
    if (Object.keys(requested).length === 0) {
      throw new Error("No direct MACE parameter was supplied.");
    }

    const before = await this.getState();
    const calls = [];
    for (const definition of SETTERS) {
      if (args[definition.field] === undefined) continue;
      try {
        const returned = await this.call(definition.method, [args[definition.field]]);
        calls.push({ field: definition.field, method: definition.method, ok: true, returned });
      } catch (error) {
        calls.push({ field: definition.field, method: definition.method, ok: false, error: String(error?.message ?? error) });
      }
    }
    const after = await this.getState();
    const verification = Object.fromEntries(SETTERS.filter(({ field }) => args[field] !== undefined).map((definition) => [
      definition.field,
      {
        requested: args[definition.field],
        actual: after[definition.state],
        matches: sameValue(args[definition.field], after[definition.state]),
      },
    ]));
    const verified = calls.every((call) => call.ok) && Object.values(verification).every((item) => item.matches);

    return toolResult({
      tool: "canvas_set_simulation_parameters",
      mode: "direct",
      interfaceName: "window.mace",
      requested,
      actual: { before, after, calls, verification },
      verified,
      persisted: "engine-session",
      warnings: verified ? [] : ["One or more MACE calls or getter readbacks did not match the requested value."],
    });
  }
}
