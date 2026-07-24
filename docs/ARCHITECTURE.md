# Architecture

## Request Flow

```text
MCP JSON request
  -> tool-catalog.mjs schema
  -> tools/index.mjs registry
  -> domain handler
       -> MaceAdapter                 direct engine operation
       -> ProjectStateAdapter         structured readback
       -> RendererLogAdapter          diagnostic logs
       -> compatibility components    explicit UI fallback by domain
  -> core/result.mjs
  -> MCP JSON response
```

`CanvasController` only owns adapter instances and dispatches registered handlers. It contains no domain switch and no UI selectors.

## Verification Rule

Success is established in this order:

1. The program API Promise completes.
2. A getter or renderer project state is read back.
3. Requested and actual values are compared.
4. The result reports `verified` and `persisted` independently.
5. Renderer logs are available as diagnostics but do not establish success.

The following are never sufficient success evidence:

- a button was clicked;
- a field received text;
- a screenshot looks correct;
- a console line was printed.

## Compatibility Boundary

`legacy/ui-controller.mjs` is a thin composition entry. The compatibility implementation itself is split into `session`, `project`, `cad`, `navigation`, `component`, `venue`, `system`, `measurement`, `simulation`, and `automation` modules. These modules implement only behavior for which CANVAS 2025.1.0 exposes no supported project API, including CAD import, project save/open, project-tree creation, and some Angular form settings.

New direct code must be added to an adapter and a typed domain tool. It must not be added to a compatibility component. The composition entry must stay free of selectors, clicks, CDP details, MACE calls, and tool routing logic.

## Compatibility Verification

A successful compatibility workflow and a verified state change are different facts. Compatibility tools return their raw workflow result plus renderer project-state readback, but default to `execution.verified=false` and `execution.persisted="unknown"`. A compatibility handler may claim verification only when it supplies an explicit verifier that compares the request with a program-readable state value.

This prevents a click, a filled form, or the mere availability of the project tree from being reported as proof of success.

## Tool Domains

| Domain | Module | Tools |
|---|---|---:|
| Diagnostics | `tools/diagnostics.mjs` | 8 |
| Project | `tools/project.mjs` | 10 |
| Venue | `tools/venue.mjs` | 8 |
| System | `tools/system.mjs` | 12 |
| Measurement | `tools/measurement.mjs` | 3 |
| Simulation | `tools/simulation.mjs` | 6 |
| View | `tools/view.mjs` | 1 |
| Explicit fallback | `tools/fallback.mjs` | 5 |

Total: 53 tools.
