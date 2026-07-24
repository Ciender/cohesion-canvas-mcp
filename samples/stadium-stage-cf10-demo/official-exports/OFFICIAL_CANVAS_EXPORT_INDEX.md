# CANVAS official export evidence

This directory contains the reviewed, redistribution-conscious CANVAS export
evidence for the stadium-stage sample. It is intentionally narrower than a raw
working artifact directory: only synthetic-project configuration exports and
validated screenshots are published.

## Final settings

- Input spectrum: IEC 268 program
- Drive level: -4 dBu
- Environment: 22 C / 50% RH
- Display: 1/3 Octave, 2 kHz, dB-Z
- Map resolution: Medium
- Sample display range: 68-91 dB

The final Full Map lifecycle completed normally. CANVAS calculated 841 points
on the field and 561 points on each audience-stand Surface. All temporary MACE
CoverageMap measurements were removed before rendering completed.

## Native configuration exports

| File | CANVAS command | Scope |
| --- | --- | --- |
| `files/stadium-cf10-sources-official.csrc` | Sources | Two CF10 source definitions for this synthetic project |
| `files/stadium-venue-surfaces-official.csrf` | Surfaces | Four acoustic audience Surface definitions |
| `files/stadium-production-elements-official.cprd` | Production Elements | Synthetic visual-only stage and stadium geometry |

These are CANVAS binary containers, not portable JSON and not standalone MACE
speaker databases. `Data (.json)` was not visible in the tested CANVAS build.

## Official 3D single-view PNGs

These four files were created with CANVAS's own **Save Screenshot** control in
the 3D System pane. The high-angle perspective is the report cover; the top
view is the clearest native coverage comparison.

| Priority | File | Use |
| --- | --- | --- |
| Primary | `views/21-3d-system-perspective-medium-minus4dbu-official.png` | Stage, field, stands, sources, and coverage in one view |
| Primary | `views/22-3d-system-top-medium-minus4dbu-official.png` | Orthographic coverage comparison |
| Supporting | `views/24-3d-system-front-medium-minus4dbu-official.png` | Official front/X view |
| Supporting | `views/25-3d-system-side-medium-minus4dbu-official.png` | Official side/negative-Y view |

The front and side images show only a narrow colored edge because the four
audience Surfaces are predominantly horizontal. This is an expected projection
result, not a missing map.

## CANVAS native-window captures

CANVAS does not expose the same single-pane PNG command for the following data
views, so these are explicitly named as native-window captures.

| File | View | Status |
| --- | --- | --- |
| `views/23-top-view-window-capture-valid.png` | Top View | Valid; axes and Measurement geometry are visible |
| `views/27-cross-section-window-capture-valid.png` | Cross Section | Valid; stage trim, ear-height path, and rear-stand slope |
| `views/28-spl-distance-window-capture-valid.png` | SPL / Distance | Valid final -4 dBu curve |
| `views/17-magnitude-distance-window-capture-valid.png` | Magnitude / Distance | Valid multi-curve response view |
| `views/18-phase-window-capture-valid.png` | Phase | Valid phase view with wrap discontinuities |
| `views/19-time-arrival-window-capture-valid.png` | Time Arrival | Empty CANVAS grid retained as a documented limitation, not evidence |
| `views/20-magnitude-window-capture-valid.png` | Magnitude | Valid Measurement magnitude comparison |

The official single-view PNGs do not contain a dB legend, frequency, drive
level, or project settings. Read them together with this index and the parent
sample's `REPORT.md` and annotated figures.

## Deliberately not redistributed

The complete local export pass also produced `Sources CAD (.dxf)` and a
brand-formatted `Pinning Sheet (.pdf)`. Those files can contain CANVAS-provided
CF10 product geometry or vendor presentation material, so they are not
redistributed in this public repository. They can be regenerated from the
included synthetic `.can` project by users with their own licensed CANVAS
installation.

Temporary automation scripts, superseded -10 dBu views, the High-map timeout
capture, and initially misnamed/repeated screenshots are also excluded.

## Interpretation boundary

CANVAS exposes a mechanical Pinning Sheet, not a multi-view acoustic report.
The parent sample therefore supplies an external report layout and annotated
figures. This remains a direct-sound MCP workflow example, not a commissioned
stadium design or formal acoustic acceptance. It does not model reflections,
reverberation, STI, weather gradients, crowd absorption, structural response,
or obstruction by visual-only Production Elements.

Use `SHA256SUMS.txt` in this directory to verify the published export evidence.
