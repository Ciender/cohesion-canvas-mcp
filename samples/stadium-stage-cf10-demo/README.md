# Stadium stage CF10 demonstration

This sample is a complete, reproducible CANVAS/MACE workflow for a small parameterized stadium with a full concert stage and two CF10 mains. It is deliberately a workflow example, not a claim that two loudspeakers are an adequate stadium system.

The checked result improves coverage uniformity and demonstrates honest acceptance reporting:

| 2 kHz, both mains active | Baseline | Final | Demo criterion | Result |
|---|---:|---:|---:|---|
| Mean SPL | 77.274 dB | 77.531 dB | 82-86 dB | NOT PASS |
| P90-P10 spread | 9.980 dB | 8.612 dB | <= 10 dB | PASS |
| Max-Min spread | 16.314 dB | 13.501 dB | <= 16 dB | PASS |
| Maximum zone-band delta | 4.525 dB | 4.820 dB | <= 5 dB | PASS |
| Per-source headroom | 4.956 dB | 4.956 dB | >= 6 dB | NOT PASS |

![Final 2 kHz coverage](figures/02-2khz-coverage.png)

The [full sample report](REPORT.md) includes system layout, four-band coverage, source-mode comparisons, Measurement Line plots, arrival diagnostics, acceptance charts, and CANVAS view evidence. The [official export evidence index](official-exports/OFFICIAL_CANVAS_EXPORT_INDEX.md) separates CANVAS-native files, official 3D pane PNGs, native-window captures, and deliberately excluded vendor-derived outputs.

![Official CANVAS high-angle view](official-exports/views/21-3d-system-perspective-medium-minus4dbu-official.png)

## What is included

- `stadium-stage-demo.dae`: generated COLLADA venue with four audience groups and two visual groups.
- `stadium-full-stage-cf10-demo.can`: final CANVAS project bound to the source IDs used by the runners.
- `scripts/build_stadium_demo.py`: standard-library-only venue and sampling-point generator.
- `scripts/run_stadium_analysis.mjs`: left solo, right solo, and both-active MACE numerical analysis.
- `scripts/run_stadium_diagnostics.mjs`: Measurement Point/Line SPL and geometric direct-arrival diagnostics.
- `data/`: model declaration, 162 audience points, baseline/final summaries, and diagnostics.
- `figures/`: eight publication-ready PNG figures.
- `official-exports/`: reviewed CANVAS-native configuration exports, four official 3D screenshots, seven data-view captures, and a publication-boundary index.
- `SHA256SUMS.txt`: integrity hashes for every committed sample file except the checksum list itself.

The generated model is used instead of redistributing a third-party stadium asset. It has explicit metric scale, named groups, predictable axes, and no external textures or license dependencies.

An independent model search identified [BlendSwap Soccer Stadium 7488](https://blendswap.com/blend/7488) as the preferred external replacement: its page declares CC0, approximately 19,300 seats, and a roughly 77,000-triangle low-poly layer. BlendSwap requires an account to download it, so no third-party model is bundled here. A user who obtains it can isolate the low-poly venue, calibrate scale against a 105 x 68 m football field, preserve audience sections as separate Surfaces, and retain architecture as visual-only Production Elements.

## Declared design inputs

| Input | Demonstration value |
|---|---|
| Axes | +X stage to audience, +Y stage left, +Z up |
| Audience | Four zones, 162 samples, 1.2 m ear height |
| Sources | `STG_CF10_L_MAIN` and formal alias `STG_CF10_R_MAIN` |
| Final source position | `(-19,-8,8)` m and `(-19,+8,8)` m |
| Final orientation | roll `0`, pitch `0`, yaw `0` degrees |
| Processing | gain `0 dB`, delay `0 ms`, Normal polarity |
| Environment | 22 C, 50% RH |
| Input | IEC268 at -4 dBu, approximately 0.489 Vrms |
| Analysis | 1/3 Octave, dB-Z, 500 Hz / 1 kHz / 2 kHz / 4 kHz |

The -4 dBu value is a declared demonstration reference at unity downstream gain. It is not a field processor calibration. The acceptance limits are sample inputs, not contractual venue criteria.

## Run the sample

Prerequisites:

- Windows, CANVAS 2025.1.0, and MACE 8.3.4+0 as described in the repository [README](../../README.md).
- Dependencies installed from the repository root with `npm ci`.
- CANVAS launched through `canvas_launch_controlled`, or manually with its CDP endpoint bound to `127.0.0.1`.
- The included `.can` project open in that controlled CANVAS instance.

From the repository root:

```powershell
python samples/stadium-stage-cf10-demo/scripts/build_stadium_demo.py
node samples/stadium-stage-cf10-demo/scripts/run_stadium_analysis.mjs sample-run
node samples/stadium-stage-cf10-demo/scripts/run_stadium_diagnostics.mjs
```

The analysis runner creates `data/sample-run-results.json` and `data/sample-run-summary.json`. The diagnostics runner refreshes `data/measurement-diagnostics.json`. Both runners require `execution.verified=true`; temporary MACE objects must also return `cleanupMatches=true`.

The source IDs are intentionally bound to the included project:

```text
STG_CF10_L_MAIN : HtXSR4AVrv0xg7TkRRBQM
STG_CF10_R_MAIN : _goQzWkjNWhVIlUIxNVDH
```

If the sources are recreated rather than loaded from the included project, update those two IDs in both Node runners before analysis.

## Simulation boundary

Only the four `Audience_*_Surface` groups participate in MACE simulation/analysis. `Stage_Production_Visual` and `Stadium_Production_Visual` are CANVAS Production Elements: they are visual-only and neither obstruct nor reflect sound.

The results therefore describe direct-sound coverage. They do not model reflections, reverberation, STI, room modes, isolation, weather gradients, crowd absorption, structural response, or a code-compliant life-safety system.

CANVAS Phase rendered for this project. CANVAS Time Arrival remained blank for both a Measurement Line and a Measurement Point, so the report does not treat the empty view as evidence. `data/measurement-diagnostics.json` instead records geometric direct-arrival values calculated from source/receiver distances and the MACE getter-reported speed of sound.

The public export evidence intentionally omits `Sources CAD (.dxf)` and the brand-formatted Pinning Sheet PDF because those outputs can contain CANVAS-provided CF10 product geometry or vendor presentation material. Users with a licensed CANVAS installation can regenerate both from the included synthetic project.

## Result interpretation

The MCP workflow is complete: model import, source modes, numerical calls, cleanup verification, Measurement Point/Line diagnostics, persistent source configuration, reopen verification, figures, and report all ran successfully.

The fixed acoustic acceptance is not complete because mean SPL and headroom fail. A real design would normally require more loudspeakers, system zoning, processor calibration, audience-dependent targets, and field validation. Keeping that failure visible is part of this sample's result-contract demonstration: successful tool execution is not the same as successful acoustic acceptance.
