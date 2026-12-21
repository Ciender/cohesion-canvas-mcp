# canvas-mcp

An unofficial, local [Model Context Protocol](https://modelcontextprotocol.io/) server for controlling Cohesion Audio CANVAS through its Electron renderer and MACE runtime.

`canvas-mcp` favors program interfaces and structured readback over visual automation. A tool reports a change as verified only when CANVAS, MACE, or the project file can return the resulting state. A click, filled field, console message, or screenshot is never treated as proof by itself.

> 中文概览：这是一个面向 CANVAS 2025.1.0 / MACE 8.3.4+0 的非官方本地 MCP Server。它通过仅绑定 `127.0.0.1` 的 Electron CDP 连接 CANVAS，优先调用 `window.mace`、renderer/project file 接口并用 getter 回读。中文官方工作流摘要和页码索引见 [docs/CANVAS_OFFICIAL_WORKFLOW.md](docs/CANVAS_OFFICIAL_WORKFLOW.md)。

## Status

| Item | Current target |
|---|---|
| CANVAS | 2025.1.0 |
| MACE | 8.3.4+0 |
| Electron | 37.2.5 |
| Node.js | 20 or newer |
| Operating system | Windows |
| MCP tools | 53 |

The CANVAS and MACE interfaces used here are internal, version-specific interfaces, not a published Cohesion SDK. Run `canvas_get_capabilities` after every CANVAS upgrade and expect compatibility work when the application changes.

## What It Provides

- Process discovery and loopback-only CANVAS launch/connection.
- Runtime capability checks for CANVAS, MACE, project-file, and renderer interfaces.
- Structured project-state and MACE object-map readback.
- Direct MACE environment, source, Surface, and SPL operations with getter verification.
- Direct project-file inspection and constrained Cluster transform/processing updates.
- CANVAS project open through its renderer/NgRx load path.
- CAD import planning, COLLADA group preservation, and semantic UI compatibility workflows.
- Audience, source, measurement, mapping, view, save, export, undo, and redo tools.
- Temporary MACE Measurement, Group, and FieldPoint lifecycle verification and cleanup.
- Renderer console/page-error diagnostics.
- Explicit screenshots for diagnostics only.

Tool domains:

| Domain | Tools |
|---|---:|
| Diagnostics | 8 |
| Project | 10 |
| Venue | 8 |
| System | 12 |
| Measurement | 3 |
| Simulation | 6 |
| View | 1 |
| Explicit fallback | 5 |
| **Total** | **53** |

## Requirements

1. A licensed local installation of Cohesion Audio CANVAS. This repository does not distribute CANVAS, MACE, loudspeaker data, official PDFs, or project assets.
2. Windows with CANVAS 2025.1.0 installed. The default executable path is `C:\Program Files\CANVAS\CANVAS.exe`.
3. Node.js 20 or newer.
4. An MCP client that can launch a stdio server, such as Codex.

## Install

```powershell
git clone <your-github-repository-url>
Set-Location canvas-mcp
npm ci
npm run check
```

The package remains marked `private` to prevent accidental npm publication. GitHub source distribution is supported; an npm package release would need a separate packaging review.

## Configure An MCP Client

For Codex, add a server entry to the user configuration. TOML literal strings avoid escaping Windows backslashes:

```toml
[mcp_servers.canvas-mcp]
command = "node"
args = ['C:\path\to\canvas-mcp\src\server.mjs']

[mcp_servers.canvas-mcp.env]
CANVAS_DEBUG_HOST = "127.0.0.1"
CANVAS_DEBUG_PORT = "9223"
CANVAS_EXE = 'C:\Program Files\CANVAS\CANVAS.exe'
```

Restart the MCP client after changing its configuration.

## Start CANVAS

The simplest path is to call `canvas_launch_controlled`. It launches CANVAS with a loopback-only Electron debugging endpoint and then connects the MCP server.

If CANVAS is already running without that endpoint, save and close it normally before calling the tool. The server will report `restartRequired=true` instead of killing or replacing the running application.

Manual PowerShell launch:

```powershell
& "C:\Program Files\CANVAS\CANVAS.exe" `
  --enable-dev-tools `
  --remote-debugging-address=127.0.0.1 `
  --remote-debugging-port=9223
```

Then call, in order:

1. `canvas_status`
2. `canvas_connect`
3. `canvas_get_capabilities`
4. `canvas_get_project_state`

## Security Boundary

Electron CDP can execute code inside the CANVAS renderer. Treat it as a privileged local interface:

- Keep `CANVAS_DEBUG_HOST=127.0.0.1`.
- Do not expose port `9223` on a LAN, VPN, container bridge, or public interface.
- Do not proxy the endpoint or disable the host restriction for remote access.
- Review project-file paths before write operations.
- Keep real `.can`, CAD, screenshots, and exported reports outside the repository.

The server exposes typed tools, not raw `window.maceAPI.send`, to preserve validation, type conversion, application-ID mapping, and cleanup controls.

## Result Contract

Each tool returns a common envelope:

```json
{
  "tool": "canvas_set_simulation_parameters",
  "execution": {
    "mode": "direct",
    "interface": "window.mace",
    "verified": true,
    "persisted": "engine-session"
  },
  "requested": {},
  "actual": {}
}
```

Important distinctions:

- `verified=true` means the requested operation matched a readable program state. It does not mean an acoustic design passed its acceptance criteria.
- `persisted="engine-session"` means a change affects the current MACE session but is not promised in the `.can` file.
- A persistent project/file result requires project or file readback.
- `ui-fallback` operations remain unverified unless a separate program-readable state can confirm them.
- Screenshots are explicit diagnostic artifacts and never verify another tool.

## Direct And Persistent Operations

Direct MACE operations include environment parameters, object state, source/Surface transforms, and numerical SPL calculation. They return getter or object-map readback.

`canvas_calculate_spl_map` creates temporary MACE objects, records the object lists before and after calculation, removes only objects introduced by the current call, and verifies that the final lists match the baseline. A source-isolated request also cleans up its temporary Group.

Direct engine setters do not automatically update Angular/NgRx project state. For persistent source changes, `canvas_update_project_sources` is deliberately restricted to existing Cluster position, orientation, gain, delay, and mute. It writes through CANVAS's structured file bridge, reads the file back, and can reopen it through the CANVAS load path for MACE getter verification.

See [docs/INTERFACES.md](docs/INTERFACES.md) for the complete persistence matrix.

## Mapping And Analysis Notes

`canvas_calculate_map` dispatches CANVAS's built-in Full Mapping and Recalculate Map commands (`F` and `V`). It accepts either a MACE Measurement lifecycle or a cached renderer lifecycle ending in map rendering as completion evidence. Numerical SPL samples come from `canvas_calculate_spl_map`.

CANVAS Production Elements are visual-only and excluded from simulation. Walls, ceilings, windows, stages, and similar imported objects do not become reflection or obstruction geometry merely because they are visible. The resulting map must not be described as room-reflection, reverberation, room-mode, isolation, or STI analysis.

The project-neutral summary of the official CANVAS workflow, page index, coordinate-system note, Point Source settings, data views, Measurement Point/Line roles, and acceptance boundary is included in [docs/CANVAS_OFFICIAL_WORKFLOW.md](docs/CANVAS_OFFICIAL_WORKFLOW.md).

## Test

```powershell
npm run check
npm test
```

The suite verifies syntax, module boundaries, result contracts, direct file operations, MACE setter/getter behavior, temporary-object cleanup, renderer commands, view selection, CAD planning, COLLADA splitting, MCP tool registration, and local speaker-model discovery.

When a controlled CANVAS instance is available with at least one Cluster loaded, the smoke test also performs a real source-isolated `2 kHz`, `1/3 Octave`, dB-Z SPL call and requires `execution.verified=true` plus `cleanupMatches=true`.

## Samples

- [Stadium stage CF10 demonstration](samples/stadium-stage-cf10-demo/README.md): a parameterized stadium and full concert stage with a persistent two-source CANVAS project, 162-point four-band MACE analysis, Measurement Point/Line diagnostics, arrival checks, figures, an acceptance report, and reviewed [official export evidence](samples/stadium-stage-cf10-demo/official-exports/OFFICIAL_CANVAS_EXPORT_INDEX.md). The sample intentionally distinguishes a verified workflow from an acoustic result with two `NOT PASS` criteria.

## Project Layout

```text
src/
  adapters/       Direct MACE, project-file, project-state, and log adapters
  core/           Shared result contract
  tools/          Typed MCP schemas and domain handlers
  legacy/         Explicit semantic UI compatibility layer
  server.mjs      Stdio MCP entry point
test/             Unit, contract, fixture, and live smoke tests
docs/             Architecture, interface inventory, and official workflow notes
```

Architecture details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Known Limitations

- Tested against CANVAS 2025.1.0 and MACE 8.3.4+0 on Windows.
- Internal renderer and MACE interfaces may change without notice.
- CANVAS must be installed and running; this project is not a standalone acoustic solver.
- Several persistent Angular/NgRx workflows still require semantic UI compatibility paths.
- No raw private MACE TCP client is implemented.
- Acoustic acceptance thresholds remain project-specific and must be declared separately.

## Contributing

Keep direct behavior in an adapter and a typed domain tool. Do not add selectors, clicks, CDP calls, or MACE calls to `canvas-controller.mjs`. New state-changing tools must return structured requested/actual values and must not claim verification without a readable state source.

Before opening a pull request:

```powershell
npm ci
npm run check
npm test
```

Do not commit MACE binaries, loudspeaker databases, official manuals, customer projects, private CAD, credentials, local machine paths, or unsanitized customer screenshots/reports. Synthetic repository samples may include small generated `.can`/CAD assets and reviewed evidence figures when they contain no third-party project data or licensed binary payloads.

## License And Attribution

The original code in this repository is released under [MIT + NO CLAUDE (MITNC-1.0)](LICENSE).

This is an independent, unofficial project. It is not affiliated with, endorsed by, or supported by Cohesion Audio. CANVAS, MACE, Cohesion Audio, and related product names are trademarks or product names of their respective owners.

Official references:

- [CANVAS overview](https://www.cohesionaudio.com/canvas/overview)
- [CANVAS User Guide 1.0, document 18118TL01](https://cdn.prod.website-files.com/6489cd41cc5f57f16dcc3e7e/6a443ad767ca91613b67dcf7_18118TL01-CANVAS_User_Guide_1_0-en.pdf)
