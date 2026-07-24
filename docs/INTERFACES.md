# CANVAS Interface Inventory

Target versions:

```text
CANVAS 2025.1.0
MACE 8.3.4+0
Electron 37.2.5
```

These interfaces were identified from the installed CANVAS application and live runtime. `window.mace` is an internal Cohesion interface, not a published stable SDK; `canvas_get_capabilities` performs runtime availability checks.

## `window.mace`

High-level MACE client used by the CANVAS Angular application itself.

Verified environment/simulation methods:

```text
general.getVersion
environment.getTemperature
environment.getHumidity
environment.getAirLoss
environment.getSpeedOfSound
simulation.getDriveLevel
simulation.getStimulus
simulation.listBandwidths
simulation.listWeightings
setTemperature
setHumidity
setInputSpectrum
simulation.setDriveLevel
getSplMap
simulation.listFieldPoints
simulation.listMeasurements
simulation.listGroups
```

Identified high-level component methods:

```text
getCluster
setClusterOrigin
setClusterOrientation
setClusterGain
setClusterDelay
setClusterMute
getSurface
moveSurface
rotateSurface
```

The high-level client keeps application-ID maps such as clusters and surfaces. `canvas_list_engine_objects` exposes those IDs before direct component calls.

`canvas_calculate_spl_map` uses the same high-level calculation lifecycle as CANVAS: it creates temporary field points and a measurement, enables calculation, receives the measurement result, reads the SPL data, and tears the temporary objects down. A source-isolated request can also create a temporary MACE Group. Cleanup compares the raw pre-call and post-calculation IDs, removes only Measurement/Group/FieldPoint IDs introduced by the current request, preserves pre-existing objects, and then checks the final lists against the original baseline. The tool returns numerical vertex/SPL pairs, `observedAfterCalculation`, every cleanup call, and the final object lists; a UI click is not accepted as calculation proof.

The current adapter still reaches this interface through `page.evaluate` in the CANVAS renderer. The direct calculation boundary is intentionally isolated in `MaceAdapter` so a future standalone TCP `mace-client` can replace the transport without changing the MCP tool contract. Raw private-protocol `send` remains unexposed.

Direct component setters are engine-session operations. CANVAS Angular/NgRx does not automatically learn about calls made outside its action/effect flow, so `.can` persistence is not claimed.

## `window.maceAPI`

Electron preload transport exposed by CANVAS:

```text
send
getHardwarePath
getPredefinedClustersPath
setupNotify
notifyMeasurement
```

`send` carries Cohesion's private MACE binary/message protocol. The MCP does not expose a raw `send` tool: doing so would bypass the high-level type conversion, validation, application-ID mapping, and safety checks already provided by `window.mace`.

## `window.electronAPI`

Electron preload services include version, window, file, report, asset, and logger operations. The file bridge parses and writes CANVAS's encrypted/ZIP project container directly:

Useful read-oriented services include:

```text
versions
file.getFileMeta
file.readSaveFile
file.writeSaveFile
file.importDXF
file.convert2DXF
assets.loadProjectElements
logger
```

`canvas_inspect_project_file` uses `getFileMeta/readSaveFile` without changing renderer state. `canvas_update_project_sources` is deliberately narrower than an arbitrary project patcher: it only updates persisted Cluster position (`x`, `y`, `z`), orientation (`roll`, `pitch`, `yaw`), gain, delay, and mute for explicitly identified Cluster IDs or names. It writes through CANVAS's own serializer, reads the file back, and can reload it through NgRx. Reopen verification compares both file fields and `window.mace.getCluster` origin/orientation/processing getters. Direct file mutation bypasses the undo stack and is reported as such.

The bridge does not expose an in-memory project exporter. Save and Save As still use the CANVAS save workflow because `writeSaveFile` requires an already assembled project object.

## `window.e2e`

The production renderer exposes a small version-specific injection surface:

```text
openProjectFile(path)
importProjectElements(filePaths)
loadAssets(...)
waitForHardwareLoaded(...)
openDevTools()
closeDevTools()
```

`canvas_open_project` uses `window.e2e.openProjectFile(path)`, which dispatches CANVAS's NgRx load action and ultimately calls `file.readSaveFile(path)`. Verification waits for the project label, clean state, loading completion, and expected Cluster/Surface application IDs in the MACE maps. Project Home and its Browse/Open controls are not involved.

## Angular/NgRx Project State

CANVAS owns component creation, project tree, undo/redo, dirty state, autosave, and `.can` serialization in its Angular/NgRx layer. This version does not expose a supported external store/action API.

Until a broader internal action bridge is proven and version-guarded, these domains remain semantic UI fallbacks:

- new/save/save-as;
- CAD import and group classification;
- persistent source or Surface creation;
- Audience Area and Section drawing;
- Production Element creation;
- persistent mapping display settings.

Opening and inspecting project files are direct renderer operations. Persisted Cluster transform/gain/delay/mute can be updated in an existing `.can` file through the constrained direct file tool. The Angular production build does not expose `window.ng`; arbitrary live NgRx dispatch is therefore not claimed.

## Renderer Commands

CANVAS registers application commands for keyboard shortcuts. `canvas_calculate_map` dispatches the built-in `FullMapping` and `RecalculateMap` commands as renderer keyboard events (`F`, `V`) rather than locating a button. It verifies either a MACE Measurement create/remove lifecycle or a cached renderer lifecycle ending in `SPL map rendered`. Numerical SPL values still come only from `canvas_calculate_spl_map`.

Fallback operations return a renderer project-state readback. A raw `clicked` or field-fill result is retained as workflow diagnostics and is not treated as verification. Without a matching program getter, fallback operations report `execution.verified=false` and persistence as `unknown`.

## Persistence Matrix

| Operation | Interface | Verification | Persistence |
|---|---|---|---|
| Temperature/humidity/stimulus/drive | `window.mace` | MACE getters | Engine session |
| Existing source transform/processing | `window.mace` | `getCluster` | Engine session |
| Existing Surface transform | `window.mace` | `getSurface` | Engine session |
| SPL map calculation | `window.mace.getSplMap` | Numerical samples + temporary-object cleanup | Not persisted |
| Visible map refresh | Renderer `FullMapping`/`RecalculateMap` commands | Busy state or renderer/Measurement lifecycle | Not persisted |
| Project tree read | Renderer DOM + MACE maps | Structured readback | Read-only |
| Project file inspect | `file.getFileMeta/readSaveFile` | Structured entity/settings summary | Read-only |
| Project open | `window.e2e.openProjectFile` -> NgRx | File metadata + renderer/MACE IDs | Project state |
| Persisted Cluster transform/processing patch | `file.readSaveFile/writeSaveFile` | Structured file readback + optional NgRx reopen and MACE getter comparison | Output file/project state |
| Project save/save-as | CANVAS workflow | Renderer state + output path | Project/file |
| CAD import | CANVAS Import CAD Tool | Plan + passes + tree readback | Project state |
| Logs | Renderer console/pageerror | Buffer read | Diagnostic only |
| Screenshot | Native window capture | File existence | Diagnostic only |
