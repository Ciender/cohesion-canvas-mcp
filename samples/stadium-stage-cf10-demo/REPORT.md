# CANVAS 体育场完整舞台 CF10 MCP 样例报告

> 状态：MCP/CANVAS/MACE 工作流已完整跑通；固定演示验收未全部通过。该结果用于样例和接口演示，不代表真实体育场声学验收。

## 一页结论

- 162 个正式听区点，500 Hz / 1 kHz / 2 kHz / 4 kHz，左 Solo / 右 Solo / 两源 Active 全部完成，所有数值调用均为 `execution.verified=true` 且 `cleanupMatches=true`。
- 最终 2 kHz 两源 Active：mean `77.531 dB`，P90-P10 `8.612 dB`，Max-Min `13.501 dB`。
- 相比基线：mean `+0.257 dB`，P90-P10 `-1.368 dB`，Max-Min `-2.813 dB`。
- spread 与分区频带容差通过；目标 mean 和 6 dB headroom 未通过。两只单箱 CF10 在该覆盖范围与 -4 dBu 驱动下是容量演示，不是合格体育场方案。
- 中轴测点左右到达时差为 0 ms；左右看台为约 -28.342 / +28.342 ms，因此保持全局 0 ms / Normal，而不声称全场相位对齐。

![系统布局](figures/01-system-overview.png)

## 参数声明

| 项目 | 声明值 |
|---|---|
| 坐标轴 | +X 舞台朝听众，+Y 舞台左侧，+Z 向上 |
| 正式听区 | 4 区、162 点、耳高 1.2 m |
| CF10 用途 | L/R 左右主扩，共同播放 mono 节目 |
| 最终位置 | (-19,-8,8) / (-19,+8,8) m |
| 最终方向 | roll=0, pitch=0, yaw=0 deg |
| Processing | gain=0 dB, delay=0 ms, polarity=Normal |
| 驱动 | IEC268, -4 dBu, 约 0.489 Vrms, unity downstream demo reference |
| 环境 | 22 C / 50% RH |
| 频带 | 1/3 Octave, dB-Z, 500 Hz / 1 kHz / 2 kHz / 4 kHz |

## 图件

### 系统与测量布局

![系统与测量布局](figures/01-system-overview.png)

### 2 kHz 最终覆盖

![2 kHz 最终覆盖](figures/02-2khz-coverage.png)

### 四频带覆盖

![四频带覆盖](figures/03-frequency-small-multiples.png)

### Source Mode 对比

![Source Mode 对比](figures/04-source-mode-comparison.png)

### Measurement Line 曲线

![Measurement Line 曲线](figures/05-measurement-lines.png)

### 分区与验收

![分区与验收](figures/06-zone-and-acceptance.png)

### 到达与对齐

![到达与对齐](figures/07-arrival-alignment.png)

### CANVAS 官方视图

![CANVAS 官方视图](figures/08-canvas-official-views.png)

#### 最终高角度官方 3D PNG

![最终高角度官方 3D PNG](official-exports/views/21-3d-system-perspective-medium-minus4dbu-official.png)

#### 最终官方顶视 PNG

![最终官方顶视 PNG](official-exports/views/22-3d-system-top-medium-minus4dbu-official.png)

完整的原生导出、数据视图、空白 Time Arrival 限制和公开发布边界见 [CANVAS 官方导出证据索引](official-exports/OFFICIAL_CANVAS_EXPORT_INDEX.md)。官方 `Save Screenshot` 只保存 3D pane 且不附带 dB 图例或仿真参数，因此必须与本报告和带图例图件一起阅读。

## 验收表

| 判据 | 阈值 | 最终值 | 状态 |
|---|---:|---:|---|
| 2 kHz mean | 82-86 dB | 77.531 dB | NOT PASS |
| P90-P10 spread | <= 10 dB | 8.612 dB | PASS |
| Max-Min spread | <= 16 dB | 13.501 dB | PASS |
| 分区频带均值偏差 | <= 5 dB | 4.820 dB | PASS |
| 每只 CF10 headroom | >= 6 dB | 4.956 / 4.956 dB | NOT PASS |

## Time Arrival 说明

CANVAS `Time Arrival` 视图在本工程对 Measurement Line 和 Measurement Point 都未绘制曲线；主报告没有用空图冒充验证。`data/measurement-diagnostics.json` 通过源点到测点距离和 MACE getter 的声速计算几何直达声到达时间，并保留两类证据。

## 模型与边界

- `Audience_*_Surface` 共 4 个，参与 simulation/analysis。
- `Stage_Production_Visual` 与 `Stadium_Production_Visual` 为 visual-only Production Element。
- 结果是直达声覆盖，不含遮挡、反射、混响、STI、房间模态、隔声或结构声学。
- 外部模型筛选优先考虑 CC0 的 BlendSwap Soccer Stadium 7488，但下载要求账号登录。本仓库不重新分发该资产，样例改用自建、可审计、无外部许可依赖的 DAE。

## 可复现文件

- `stadium-full-stage-cf10-demo.can`：最终 CANVAS 工程。
- `stadium-stage-demo.dae`：参数化体育场与完整舞台模型。
- `scripts/build_stadium_demo.py`：模型/采样点生成器。
- `scripts/run_stadium_analysis.mjs`：三 Source Mode 数值 runner。
- `scripts/run_stadium_diagnostics.mjs`：Measurement Point/Line 与到达诊断 runner。
- `data/baseline-summary.json`、`data/final-summary.json`：三种 Source Mode、四个频带和四个区域的统计摘要。
- `data/orientation-search.json`：对称 yaw/pitch 搜索记录。
- `data/measurement-diagnostics.json`：Measurement Point/Line SPL 与几何直达到达诊断。
- `official-exports/`：审核后的 CANVAS 原生配置导出、官方 3D PNG 和数据视图证据；不重新分发可能含厂商 CF10 几何的 DXF 或品牌化 Pinning Sheet PDF。
