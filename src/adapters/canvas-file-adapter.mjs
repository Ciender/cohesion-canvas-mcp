import { stat } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { toolResult } from "../core/result.mjs";

const PROJECT_LOAD_TIMEOUT_MS = 30_000;
const FILE_WRITE_TIMEOUT_MS = 10_000;

function sameIds(expected, actual) {
  const values = new Set((actual ?? []).map(String));
  return expected.every((id) => values.has(String(id)));
}

function summarizeEntity(entity) {
  return {
    id: entity?.id ?? null,
    type: entity?.type ?? null,
    name: entity?.name ?? null,
    parent: entity?.parent ?? null,
    object3D: entity?.object3D
      ? {
          position: entity.object3D.position ?? null,
          rotation: entity.object3D.rotation ?? null,
          scale: entity.object3D.scale ?? null,
          visible: entity.object3D.visible ?? null,
        }
      : null,
    clusterType: entity?.clusterType ?? null,
    family: entity?.family ?? null,
    configuration: entity?.configuration ?? null,
    models: Array.isArray(entity?.loudspeakersConfigurations)
      ? entity.loudspeakersConfigurations.map((item) => item?.model ?? null)
      : [],
    gain: entity?.gain ?? null,
    delay: entity?.delay ?? null,
    mute: entity?.mute ?? null,
  };
}

function summarizeProject(saved, file = null) {
  const entities = Array.isArray(saved?.data?.entities) ? saved.data.entities : [];
  const entitiesByType = {};
  for (const entity of entities) entitiesByType[entity.type] = (entitiesByType[entity.type] ?? 0) + 1;
  return {
    file,
    formatVersion: saved?.version ?? null,
    canvasVersion: saved?.meta?.versions?.canvas ?? null,
    maceVersion: saved?.meta?.versions?.mace ?? null,
    createdAt: saved?.meta?.createdAt ?? null,
    entityCount: entities.length,
    entitiesByType,
    entities: entities.map(summarizeEntity),
    simulationSettings: saved?.data?.simulationSettings ?? null,
    assetCount: Object.keys(saved?.assets ?? {}).length,
  };
}

export class CanvasFileAdapter {
  constructor(session, project) {
    this.session = session;
    this.project = project;
  }

  async getCapabilities() {
    const page = await this.session.ensurePage();
    return page.evaluate(() => {
      const file = window.electronAPI?.file;
      const e2e = window.e2e;
      const fileMethods = file ? Object.keys(file).sort() : [];
      const rendererMethods = e2e ? Object.keys(e2e).sort() : [];
      return {
        available: Boolean(file && e2e),
        preload: {
          interface: "window.electronAPI.file",
          methods: fileMethods,
        },
        rendererInjection: {
          interface: "window.e2e",
          methods: rendererMethods,
        },
        operations: {
          readProject: fileMethods.includes("readSaveFile") && fileMethods.includes("getFileMeta"),
          writeProject: fileMethods.includes("writeSaveFile"),
          openProject: rendererMethods.includes("openProjectFile"),
          updateProjectSources: fileMethods.includes("readSaveFile") && fileMethods.includes("writeSaveFile"),
          importProjectElements: rendererMethods.includes("importProjectElements"),
          convertDxf: fileMethods.includes("importDXF") && fileMethods.includes("convert2DXF"),
        },
      };
    });
  }

  async validateProjectPath(requestedPath) {
    if (!path.isAbsolute(requestedPath)) throw new Error(`Project path must be absolute: ${requestedPath}`);
    if (path.extname(requestedPath).toLowerCase() !== ".can") {
      throw new Error(`CANVAS project files must use the .can extension: ${requestedPath}`);
    }
    const fileState = await stat(requestedPath).catch((error) => {
      if (error?.code === "ENOENT") throw new Error(`Project file not found: ${requestedPath}`);
      throw error;
    });
    if (!fileState.isFile() || fileState.size === 0) throw new Error(`Project file is empty or invalid: ${requestedPath}`);
    return fileState;
  }

  async inspectProject({ path: requestedPath }) {
    const fileState = await this.validateProjectPath(requestedPath);
    const page = await this.session.ensurePage();
    const readback = await page.evaluate(async (filePath) => {
      const file = window.electronAPI?.file;
      if (typeof file?.getFileMeta !== "function" || typeof file?.readSaveFile !== "function") {
        throw new Error("CANVAS preload project-file read APIs are unavailable.");
      }
      const [meta, saved] = await Promise.all([file.getFileMeta(filePath), file.readSaveFile(filePath)]);
      return { meta, saved };
    }, requestedPath);
    const actual = summarizeProject(readback.saved, readback.meta);
    const verified = actual.file?.size === fileState.size
      && actual.formatVersion !== null
      && Array.isArray(actual.entities);
    return toolResult({
      tool: "canvas_inspect_project_file",
      mode: "direct-renderer",
      interfaceName: "window.electronAPI.file.getFileMeta/readSaveFile",
      requested: { path: requestedPath },
      actual,
      verified,
      persisted: "read-only",
      warnings: verified ? [] : ["The project was readable, but its metadata or structured data was incomplete."],
    });
  }

  async waitForStableFile(requestedPath) {
    const deadline = Date.now() + FILE_WRITE_TIMEOUT_MS;
    let previous = null;
    let stableReads = 0;
    while (Date.now() < deadline) {
      const current = await stat(requestedPath).catch(() => null);
      const signature = current && current.size > 0 ? `${current.size}:${current.mtimeMs}` : null;
      stableReads = signature && signature === previous ? stableReads + 1 : 0;
      if (stableReads >= 2) return current;
      previous = signature;
      await sleep(100);
    }
    throw new Error(`CANVAS project file did not become stable after writing: ${requestedPath}`);
  }

  async updateProjectSources({
    path: requestedPath,
    ids = [],
    names = [],
    x,
    y,
    z,
    roll,
    pitch,
    yaw,
    gain_db,
    delay_ms,
    mute,
    reopen = false,
    confirm_discard_unsaved = false,
  }) {
    await this.validateProjectPath(requestedPath);
    if (ids.length === 0 && names.length === 0) throw new Error("Supply at least one Cluster id or exact name.");
    if ([x, y, z, roll, pitch, yaw, gain_db, delay_ms, mute].every((value) => value === undefined)) {
      throw new Error("Supply at least one source position, orientation, gain, delay, or mute parameter.");
    }

    const page = await this.session.ensurePage();
    const requested = { requestedPath, ids, names, x, y, z, roll, pitch, yaw, gain_db, delay_ms, mute };
    const write = await page.evaluate(async (input) => {
      const file = window.electronAPI?.file;
      if (typeof file?.readSaveFile !== "function" || typeof file?.writeSaveFile !== "function") {
        throw new Error("CANVAS preload project-file write APIs are unavailable.");
      }
      const saved = await file.readSaveFile(input.requestedPath);
      const entities = Array.isArray(saved?.data?.entities) ? saved.data.entities : [];
      const ids = new Set(input.ids.map(String));
      const names = new Set(input.names);
      const matched = entities.filter((entity) => entity.type === "Cluster"
        && (ids.has(String(entity.id)) || names.has(entity.name)));
      if (matched.length === 0) throw new Error("No Cluster matched the requested ids or names.");

      const before = matched.map((entity) => ({
        id: entity.id,
        name: entity.name,
        object3D: entity.object3D ?? null,
        gain: entity.gain ?? null,
        delay: entity.delay ?? null,
        mute: entity.mute ?? null,
      }));
      for (const entity of matched) {
        if ([input.x, input.y, input.z].some((value) => value !== undefined)) {
          entity.object3D ??= {};
          const position = entity.object3D.position ?? { x: 0, y: 0, z: 0 };
          entity.object3D.position = {
            ...position,
            x: input.x ?? position.x,
            y: input.y ?? position.y,
            z: input.z ?? position.z,
          };
        }
        if ([input.roll, input.pitch, input.yaw].some((value) => value !== undefined)) {
          entity.object3D ??= {};
          const rotation = entity.object3D.rotation ?? { x: 0, y: 0, z: 0 };
          entity.object3D.rotation = {
            ...rotation,
            x: input.roll ?? rotation.x,
            y: input.pitch ?? rotation.y,
            z: input.yaw ?? rotation.z,
          };
        }
        if (input.gain_db !== undefined) {
          entity.gain = { ...(entity.gain ?? {}), value: input.gain_db, computed: input.gain_db };
        }
        if (input.delay_ms !== undefined) {
          entity.delay = { ...(entity.delay ?? {}), value: input.delay_ms, computed: input.delay_ms };
        }
        if (input.mute !== undefined) {
          entity.mute = { ...(entity.mute ?? {}), value: input.mute, computed: input.mute };
        }
      }
      await file.writeSaveFile(input.requestedPath, saved);
      return { before, matchedIds: matched.map((entity) => entity.id) };
    }, requested);

    const fileState = await this.waitForStableFile(requestedPath);
    const after = await page.evaluate(async ({ filePath, matchedIds }) => {
      const saved = await window.electronAPI.file.readSaveFile(filePath);
      const ids = new Set(matchedIds.map(String));
      return (saved?.data?.entities ?? [])
        .filter((entity) => entity.type === "Cluster" && ids.has(String(entity.id)))
        .map((entity) => ({
          id: entity.id,
          name: entity.name,
          object3D: entity.object3D ?? null,
          gain: entity.gain ?? null,
          delay: entity.delay ?? null,
          mute: entity.mute ?? null,
        }));
    }, { filePath: requestedPath, matchedIds: write.matchedIds });

    const matches = after.length === write.matchedIds.length && after.every((entity) => (
      (x === undefined || entity.object3D?.position?.x === x)
      && (y === undefined || entity.object3D?.position?.y === y)
      && (z === undefined || entity.object3D?.position?.z === z)
      && (roll === undefined || entity.object3D?.rotation?.x === roll)
      && (pitch === undefined || entity.object3D?.rotation?.y === pitch)
      && (yaw === undefined || entity.object3D?.rotation?.z === yaw)
      && (gain_db === undefined || (entity.gain?.value === gain_db && entity.gain?.computed === gain_db))
      && (delay_ms === undefined || (entity.delay?.value === delay_ms && entity.delay?.computed === delay_ms))
      && (mute === undefined || (entity.mute?.value === mute && entity.mute?.computed === mute))
    ));
    let reopened = null;
    if (reopen) reopened = await this.openProject({ path: requestedPath, confirm_discard_unsaved });
    const engineAfterReopen = reopen ? await page.evaluate(async (matchedIds) => Promise.all(matchedIds.map(async (id) => {
      const cluster = await window.mace.getCluster(id);
      return {
        id,
        origin: cluster.origin,
        orientation: cluster.orientation,
        gain: cluster.gain?.value,
        delay: cluster.delay?.value,
        mute: cluster.mute,
      };
    })), write.matchedIds) : null;
    const engineMatches = !reopen || (engineAfterReopen.length === write.matchedIds.length && engineAfterReopen.every((entity) => (
      (x === undefined || entity.origin?.x === x)
      && (y === undefined || entity.origin?.y === y)
      && (z === undefined || entity.origin?.z === z)
      && (roll === undefined || entity.orientation?.[0] === roll)
      && (pitch === undefined || entity.orientation?.[1] === pitch)
      && (yaw === undefined || entity.orientation?.[2] === yaw)
      && (gain_db === undefined || Math.abs(entity.gain - gain_db) < 1e-9)
      && (delay_ms === undefined || Math.abs(entity.delay - delay_ms) < 1e-9)
      && (mute === undefined || entity.mute === mute)
    )));
    const verified = matches && engineMatches && (!reopen || reopened?.execution?.verified === true);

    return toolResult({
      tool: "canvas_update_project_sources",
      mode: "direct-renderer",
      interfaceName: reopen
        ? "window.electronAPI.file.readSaveFile/writeSaveFile -> window.e2e.openProjectFile"
        : "window.electronAPI.file.readSaveFile/writeSaveFile",
      requested: {
        path: requestedPath,
        ids,
        names,
        x,
        y,
        z,
        roll,
        pitch,
        yaw,
        gain_db,
        delay_ms,
        mute,
        reopen,
        confirm_discard_unsaved,
      },
      actual: {
        file: { size: fileState.size, mtimeMs: fileState.mtimeMs },
        matchedIds: write.matchedIds,
        before: write.before,
        after,
        reopened,
        engineAfterReopen,
        engineMatches,
      },
      verified,
      persisted: reopen ? "project-state" : "output-file",
      warnings: [
        "This direct file operation bypasses the CANVAS undo stack.",
        ...(!reopen ? ["The in-memory project was not reloaded; use reopen=true to synchronize CANVAS and MACE."] : []),
      ],
    });
  }

  async openProject({ path: requestedPath, confirm_discard_unsaved = false }) {
    const fileState = await this.validateProjectPath(requestedPath);

    const before = await this.project.getState();
    if (before.unsaved && !confirm_discard_unsaved) {
      throw new Error("The current project appears unsaved. Save it or set confirm_discard_unsaved=true.");
    }

    const page = await this.session.ensurePage();
    const startedAt = Date.now();
    const dispatched = await page.evaluate(async (filePath) => {
      const file = window.electronAPI?.file;
      if (typeof file?.getFileMeta !== "function" || typeof file?.readSaveFile !== "function") {
        throw new Error("CANVAS preload project-file APIs are unavailable.");
      }
      if (typeof window.e2e?.openProjectFile !== "function") {
        throw new Error("CANVAS renderer injection API window.e2e.openProjectFile is unavailable.");
      }

      const [meta, saved] = await Promise.all([
        file.getFileMeta(filePath),
        file.readSaveFile(filePath),
      ]);
      const entities = Array.isArray(saved?.data?.entities) ? saved.data.entities : [];
      const byType = {};
      for (const entity of entities) byType[entity.type] = (byType[entity.type] ?? 0) + 1;
      const expectedEngineIds = {
        clusters: entities.filter((entity) => entity.type === "Cluster").map((entity) => entity.id),
        surfaces: entities.filter((entity) => entity.type === "Surface").map((entity) => entity.id),
      };
      await window.e2e.openProjectFile(filePath);
      return {
        dispatch: "window.e2e.openProjectFile",
        preload: ["window.electronAPI.file.getFileMeta", "window.electronAPI.file.readSaveFile"],
        file: meta,
        project: {
          formatVersion: saved?.version ?? null,
          canvasVersion: saved?.meta?.versions?.canvas ?? null,
          maceVersion: saved?.meta?.versions?.mace ?? null,
          createdAt: saved?.meta?.createdAt ?? null,
          entityCount: entities.length,
          entitiesByType: byType,
          assetCount: Object.keys(saved?.assets ?? {}).length,
          expectedEngineIds,
          simulationSettings: saved?.data?.simulationSettings ?? null,
        },
      };
    }, requestedPath);

    const expectedName = path.basename(requestedPath);
    await page.waitForFunction(
      ({ projectName, expectedEngineIds }) => {
        const bodyText = document.body?.innerText ?? "";
        const loadedLabel = bodyText.split("\n").some((line) => line.trim() === projectName);
        const loading = /\bLoading Files\b/i.test(bodyText);
        const containsIds = (mapName, expected) => {
          const map = window.mace?.[mapName];
          if (!(map instanceof Map)) return expected.length === 0;
          const actual = new Set(Array.from(map.keys(), String));
          return expected.every((id) => actual.has(String(id)));
        };
        return loadedLabel
          && !loading
          && containsIds("clusters", expectedEngineIds.clusters)
          && containsIds("surfaces", expectedEngineIds.surfaces);
      },
      { projectName: expectedName, expectedEngineIds: dispatched.project.expectedEngineIds },
      { timeout: PROJECT_LOAD_TIMEOUT_MS },
    );

    const after = await this.project.getState();
    const verification = {
      projectLabel: {
        requested: expectedName,
        actual: after.projectLabel,
        matches: after.projectLabel?.replace(/\*$/, "") === expectedName,
      },
      cleanState: {
        requested: false,
        actual: after.unsaved,
        matches: after.unsaved === false,
      },
      fileSize: {
        requested: fileState.size,
        actual: dispatched.file?.size ?? null,
        matches: dispatched.file?.size === fileState.size,
      },
      clusters: {
        requested: dispatched.project.expectedEngineIds.clusters,
        actual: after.engineMaps?.clusters?.ids ?? [],
        matches: sameIds(dispatched.project.expectedEngineIds.clusters, after.engineMaps?.clusters?.ids),
      },
      surfaces: {
        requested: dispatched.project.expectedEngineIds.surfaces,
        actual: after.engineMaps?.surfaces?.ids ?? [],
        matches: sameIds(dispatched.project.expectedEngineIds.surfaces, after.engineMaps?.surfaces?.ids),
      },
    };
    const verified = Object.values(verification).every((item) => item.matches);

    return toolResult({
      tool: "canvas_open_project",
      mode: "direct-renderer",
      interfaceName: "window.e2e.openProjectFile -> NgRx -> window.electronAPI.file.readSaveFile",
      requested: { path: requestedPath, confirm_discard_unsaved },
      actual: {
        interface: {
          transport: "Electron CDP page.evaluate",
          renderer: dispatched.dispatch,
          preload: dispatched.preload,
        },
        file: dispatched.file,
        project: dispatched.project,
        lifecycle: {
          dispatched: true,
          loadingSettled: true,
          elapsedMs: Date.now() - startedAt,
          discardedUnsavedProject: before.unsaved && confirm_discard_unsaved,
        },
        state: { before, after },
        verification,
      },
      verified,
      persisted: "project-state",
      warnings: verified ? [] : ["The direct project load completed, but one or more file, project, or MACE readbacks did not match."],
    });
  }
}
