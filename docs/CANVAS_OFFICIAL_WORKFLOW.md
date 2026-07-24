# CANVAS Official Workflow Notes / CANVAS 官方工作流摘要

This is an independently authored, project-neutral summary of the official CANVAS User Guide. It is not a copy of the manual and does not replace the official document.

本文是对 CANVAS 官方用户指南的原创、项目无关摘要，不复制或替代官方手册。页码同时列出 PDF 阅读器中的物理页和书内印刷页。

Official source / 官方来源：

- [CANVAS User Guide 1.0, document 18118TL01, release 2025.1.0](https://cdn.prod.website-files.com/6489cd41cc5f57f16dcc3e7e/6a443ad767ca91613b67dcf7_18118TL01-CANVAS_User_Guide_1_0-en.pdf)
- [CANVAS product overview](https://www.cohesionaudio.com/canvas/overview)

## Scope And Interpretation / 范围与解释

The official guide describes the CANVAS user workflow and the meaning of its components, controls, settings, and views. It does not provide universal SPL, coverage-spread, headroom, or frequency-response pass/fail thresholds for every project. Those criteria must be declared by the project before final acceptance.

官方手册定义 CANVAS 的操作流程以及组件、控件、设置和视图的含义，但不会为所有项目规定统一的 SPL、覆盖 spread、headroom 或频率响应通过阈值。正式验收必须先由项目声明这些指标。

## Key Page Index / 关键页码索引

| Physical PDF page | Printed page | Official topic | Practical use |
|---:|---:|---|---|
| 9 | 6 | File Management | `.can` files, Save/Save As, dirty-title behavior |
| 17-18 | 14-15 | Quick Start Workflow | Venue -> Sources -> Simulation -> Analysis -> Refine/Document -> Save |
| 33 | 30 | Calculation, Mapping, Scale Settings | IEC268, bandwidth, frequency, A/C/Z weighting, drive level, resolution |
| 36 | 33 | Coordinate-system note | Axis orientation is not definitionally tied to the audience |
| 43 | 40 | Venue component types | Audience Surface versus visual-only Production Element |
| 47 | 44 | Measurement overview | Measurement Point and Measurement Line roles |
| 65 | 62 | System Data Views | 3D, Top, Cross Section, SPL/Distance, Magnitude, Phase, Time Arrival |
| 70 | 67 | Mapping Controls | Dot/Full Map, SPL Map visibility, manual calculation |
| 77-80 | 74-77 | Venue Coordinates and Orientation | Right-handed coordinates and the typical stage-facing convention |
| 113-118 | 110-115 | CAD/Venue Import | Units, groups, Surface, Production Element, Audience Height |
| 127 | 124 | Mirrored source identity | Main/mirror naming and side conventions |
| 169-175 | 166-172 | Point Source workflow | Add, position, aim, process, map, and analyze Point Sources |
| 180 | 177 | Key Commands | `F=Full Mapping`, `V=Recalculate Map` |
| 195 | 192 | Measurement Point fields | Name and X/Y/Z position |
| 196 | 193 | Measurement Line fields | Start/end, length, angle, and grouping |

## 1. Complete Workflow / 完整流程

The official quick-start sequence is broader than successfully rendering one SPL map:

1. Create or import a Venue; verify geometry, units, component types, coordinates, and Audience Height.
2. Add and configure sources and, where the design requires them, Measurement Points or Lines.
3. Set simulation stimulus, bandwidth, frequency, weighting, drive level, environmental values, and map resolution.
4. Calculate mapping for the intended active/unmuted sources.
5. Analyze the result in the appropriate model and data views.
6. Refine source placement, aiming, horn orientation, gain, delay, or the Venue definition according to declared targets.
7. Recalculate, document the final settings, save, reopen, and confirm that the project is reproducible.

官方 Quick Start 的含义不只是“地图成功出图”，而是 Venue、声源、仿真设置、分析、结果驱动优化、文档和保存重开的连续闭环。

## 2. Coordinates Without A Stage / 无舞台坐标

CANVAS uses a right-handed coordinate system. The guide describes `+X` from a stage toward the audience as a typical stage-facing convention, but explicitly notes that axis orientation is not definitionally tied to the audience.

CANVAS 使用右手坐标系，但 `+X` 从舞台朝向听众只是典型舞台工作流。住宅、会议室或没有舞台/屏幕的项目不需要虚构舞台方向；应选择稳定的建筑基准轴，并根据“声源到目标区域”的相对向量判断瞄准。

## 3. Surface And Production Element / 求解组件边界

An Audience Surface participates in mapping and analysis at its configured Audience Height. A Production Element is visual-only and excluded from simulation and acoustic analysis.

Audience Surface 会在配置的 Audience Height 上参与 mapping。Production Element 只用于视觉表达，不参与 simulation 或 acoustic analysis。

Consequences:

- A visible wall, ceiling, window, stage, video wall, or truss does not automatically obstruct or reflect sound.
- A CANVAS SPL map must not be presented as room-reflection, reverberation-time, room-mode, sound-isolation, or STI analysis unless a separate validated method provides those results.
- Imported CAD must be classified deliberately. Visual realism and acoustic participation are different properties.

因此，墙、顶棚、窗、舞台等对象即使在 3D 中可见，也不会自动成为遮挡或反射边界。CANVAS 覆盖图不能直接称为混响、驻波、隔声或 STI 结果。

## 4. Simulation And Mapping Settings / 仿真与地图设置

The guide exposes these independent choices:

| Setting | Meaning |
|---|---|
| Input Spectrum | Stimulus/program spectrum, including IEC268 |
| Bandwidth | Frequency-band aggregation such as 1/3 Octave |
| Frequency | Displayed or evaluated target band/range |
| Weighting | A, C, or Z weighting |
| Drive Level | Electrical input applied to the simulated system, in dBu |
| Resolution | Mapping sample spacing/refinement |
| Temperature/Humidity | Environmental values used by the acoustic engine |

For Point Source coverage, the guide recommends a Program/IEC268 stimulus, 1/3-octave analysis, target frequencies in the example range from 500 Hz to 4 kHz, and dB-Z when inspecting frequency-dependent coverage.

Point Source 专章建议使用 Program/IEC268、1/3 Octave、目标频带（示例范围 500 Hz 至 4 kHz）和 dB-Z 检查覆盖。

Selecting exactly `500 Hz`, `1 kHz`, `2 kHz`, and `4 kHz`, or always using High resolution, is a project QA protocol rather than a universal requirement in the manual. Document that distinction.

固定采用 500 Hz、1 kHz、2 kHz、4 kHz 四点，或者最终统一使用 High，是合理的项目 QA 协议，但不是官方对所有项目的强制规定。

## 5. Mapping Lifecycle / 地图生命周期

- Dot Mapping is useful for initial ray/impact and aiming checks.
- Full Mapping renders the continuous heat map.
- Mapping includes the active, unmuted sources.
- After changing relevant parameters, recalculate the map.
- Official key commands include `F` for Full Mapping and `V` for Recalculate Map.

For a two-source mirrored pair, the non-duplicated source-mode matrix is:

| Source mode | Purpose |
|---|---|
| Source A solo | Inspect the first source independently |
| Source B solo | Inspect the second source independently |
| Both active | Inspect the mirror pair / complete two-source system |

如果系统只有两个镜像源，“镜像对”和“两源全系统 active”是同一个场景，不应在测试矩阵中重复计算为两行。

## 6. Point Source Analysis / Point Source 分析

The Point Source workflow uses source Setup and Processing values such as X/Y/Z, horizontal and vertical aiming, horn orientation, gain, and delay. After mapping, the guide calls out these views:

| View | Primary question |
|---|---|
| 3D System / Top View | Where are the sources, aiming lines, and mapped coverage located? |
| Cross Section | How does vertical aiming intersect the audience geometry? |
| SPL/Distance | How does on-axis level vary with distance from the selected source? |

Other System Data Views, including Magnitude/Distance, Magnitude, Phase, and Time Arrival, are available for frequency-response and source-interaction questions. They are not unconditional acceptance requirements for every Point Source project; use them when the declared design problem requires them.

Magnitude/Distance、Magnitude、Phase、Time Arrival 属于完整 System Data Views，但不是每个 Point Source 项目都无条件必做。源间存在覆盖重叠、delay 或极性对齐问题时，Phase 和 Time Arrival 才成为关键验收项。

## 7. Measurement Points And Lines / 测点与测线

A Measurement Point represents a defined reference or listener position. A Measurement Line samples SPL and frequency-response consistency at evenly spaced positions along a path across an audience area or seating section.

Measurement Point 用于明确的参考/听众位置；Measurement Line 用于沿 Audience Area 或 Seating Section 的路径等间隔检查声级和频响一致性。

The guide does not prescribe a universal number of points, lines, or spacing. Define the listening area and seating layout first, then place center, near, far, left/right boundary, and overlap-region points or lines as the project requires. An arbitrary line across an undefined floor is not meaningful acceptance evidence.

官方没有规定统一的测点数、测线数或间距。必须先确定实际听音区和座位，再根据中心、近端、远端、左右边界和重叠区布置。跨越未定义楼板的任意测线不能作为正式验收依据。

## 8. Verification Versus Acoustic Acceptance / 技术验证与声学验收

These are separate decisions:

| Layer | Question |
|---|---|
| Tool execution | Did the command run and return structured data? |
| State verification | Does a CANVAS/MACE/file getter match the request? |
| Persistence | Will the value survive save and reopen? |
| Acoustic acceptance | Does the result satisfy declared project targets? |

`execution.verified=true` can establish the first two layers. It does not establish the fourth. Final acceptance still requires an explicitly defined listening area, target SPL, allowed coverage spread, frequency criteria, drive-level/system-gain basis, headroom, and any required arrival-time or phase criteria.

`execution.verified=true` 只能证明工具执行和程序状态回读正确，不能替代声学设计目标。正式验收仍需声明听音区、目标 SPL、允许 spread、频带指标、输入/系统增益依据、headroom，以及必要的到达时间或相位标准。

## 9. Recommended Project QA Matrix / 建议项目 QA 矩阵

After the listening area and acceptance thresholds are defined, a practical Point Source QA matrix is:

| Source mode | 500 Hz | 1 kHz | 2 kHz | 4 kHz |
|---|---:|---:|---:|---:|
| Source A solo | Check | Check | Check | Check |
| Source B solo | Check | Check | Check | Check |
| Both active | Check | Check | Check | Check |

Use consistent IEC268, 1/3 Octave, and dB-Z settings for comparison. Add Dot Map, 3D, Cross Section, and SPL/Distance evidence for source aiming; add Measurement Lines and other data views only after the audience geometry gives them a defined meaning.

This 12-case matrix is a recommended project protocol derived from the official workflow, not a verbatim mandatory matrix from the manual.

上述 12 组是根据官方流程形成的建议项目协议，不是官方手册逐字规定的强制矩阵。

## 10. Save, Reopen, And Document / 保存、重开与文档

A repeatable completion record should include:

- CANVAS/MACE versions and project-file identity.
- Venue component classifications and Audience Height.
- Source positions, orientations, horn configuration, gain, delay, and mute state.
- Simulation settings and source-mode/frequency matrix.
- Numerical statistics tied to an explicitly defined sampling region.
- Required analysis views and known model limitations.
- Clean save state, reopened getter/file readback, and repeat calculation.
- Deployment settings and acceptance thresholds.

工程可重开、参数可读回、数值可复现，是正式文档链的一部分；但只有当预先声明的声学阈值也满足时，才能称为完整验收通过。

## Legal Note / 法律说明

This summary uses factual references and independently written explanations. The official manual, CANVAS application, MACE runtime, loudspeaker data, trademarks, and product names remain the property of their respective owners. Do not add the official PDF or extracted vendor application assets to this repository.
