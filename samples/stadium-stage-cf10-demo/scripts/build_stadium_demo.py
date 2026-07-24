from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Iterable


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
DAE_PATH = ROOT / "stadium-stage-demo.dae"
SPEC_PATH = DATA_DIR / "model-spec.json"
POINTS_PATH = DATA_DIR / "sample-points.json"

COLLADA_NS = "http://www.collada.org/2005/11/COLLADASchema"
ET.register_namespace("", COLLADA_NS)


@dataclass
class Mesh:
    vertices: list[tuple[float, float, float]]
    triangles: list[tuple[int, int, int]]


def q(tag: str) -> str:
    return f"{{{COLLADA_NS}}}{tag}"


def combine(meshes: Iterable[Mesh]) -> Mesh:
    vertices: list[tuple[float, float, float]] = []
    triangles: list[tuple[int, int, int]] = []
    for mesh in meshes:
        offset = len(vertices)
        vertices.extend(mesh.vertices)
        triangles.extend(tuple(index + offset for index in tri) for tri in mesh.triangles)
    return Mesh(vertices, triangles)


def box(x0: float, x1: float, y0: float, y1: float, z0: float, z1: float) -> Mesh:
    vertices = [
        (x0, y0, z0),
        (x1, y0, z0),
        (x1, y1, z0),
        (x0, y1, z0),
        (x0, y0, z1),
        (x1, y0, z1),
        (x1, y1, z1),
        (x0, y1, z1),
    ]
    triangles = [
        (0, 2, 1), (0, 3, 2),
        (4, 5, 6), (4, 6, 7),
        (0, 1, 5), (0, 5, 4),
        (1, 2, 6), (1, 6, 5),
        (2, 3, 7), (2, 7, 6),
        (3, 0, 4), (3, 4, 7),
    ]
    return Mesh(vertices, triangles)


def grid_surface(
    x_values: list[float],
    y_values: list[float],
    z_at: Callable[[float, float], float],
) -> Mesh:
    vertices = [(x, y, z_at(x, y)) for y in y_values for x in x_values]
    triangles: list[tuple[int, int, int]] = []
    width = len(x_values)
    for row in range(len(y_values) - 1):
        for col in range(width - 1):
            a = row * width + col
            b = a + 1
            c = a + width
            d = c + 1
            triangles.extend(((a, b, d), (a, d, c)))
    return Mesh(vertices, triangles)


def frange(start: float, stop: float, step: float) -> list[float]:
    values: list[float] = []
    current = start
    while current <= stop + 1e-9:
        values.append(round(current, 6))
        current += step
    return values


def left_stand_z(_x: float, y: float) -> float:
    return 0.6 + ((abs(y) - 16.0) / 12.0) * 7.2


def right_stand_z(_x: float, y: float) -> float:
    return 0.6 + ((abs(y) - 16.0) / 12.0) * 7.2


def rear_stand_z(x: float, _y: float) -> float:
    return 0.8 + ((x - 30.0) / 14.0) * 9.2


def build_meshes() -> dict[str, tuple[Mesh, tuple[float, float, float, float]]]:
    field = grid_surface(frange(-12, 30, 6), frange(-14, 14, 4), lambda _x, _y: 0.0)
    left = grid_surface(frange(-8, 32, 5), frange(-28, -16, 3), left_stand_z)
    right = grid_surface(frange(-8, 32, 5), frange(16, 28, 3), right_stand_z)
    rear = grid_surface(frange(30, 44, 3.5), frange(-20, 20, 5), rear_stand_z)

    stage_parts = [
        box(-32, -20, -12, 12, 0, 1.5),
        box(-31, -21, -11, 11, 9.0, 9.5),
        box(-31.6, -31.0, -7, 7, 2.0, 8.0),
        box(-30.9, -30.5, -10.9, -10.5, 1.5, 9.0),
        box(-30.9, -30.5, 10.5, 10.9, 1.5, 9.0),
        box(-21.5, -21.1, -10.9, -10.5, 1.5, 9.0),
        box(-21.5, -21.1, 10.5, 10.9, 1.5, 9.0),
        box(-20, -18, -10, 10, 0, 1.5),
        box(-19.2, -18.8, -8.3, -7.7, 0, 7.8),
        box(-19.2, -18.8, 7.7, 8.3, 0, 7.8),
    ]

    stadium_parts = [
        box(-14, 30, -15, 15, -0.25, -0.02),
        box(-8, 32, -28, -27.5, 0, 7.8),
        box(-8, 32, 27.5, 28, 0, 7.8),
        box(43.5, 44, -20, 20, 0, 10.0),
        box(-12.2, 30.2, -14.2, -14.0, 0.01, 0.04),
        box(-12.2, 30.2, 14.0, 14.2, 0.01, 0.04),
        box(29.8, 30.2, -14, 14, 0.01, 0.04),
        box(-12.2, -11.8, -14, 14, 0.01, 0.04),
    ]
    for x in (-5.0, 28.0):
        for y in (-31.0, 31.0):
            stadium_parts.append(box(x - 0.2, x + 0.2, y - 0.2, y + 0.2, 0, 16.0))
            stadium_parts.append(box(x - 1.2, x + 1.2, y - 0.45, y + 0.45, 16.0, 16.6))

    return {
        "Audience_Field_Surface": (field, (0.18, 0.56, 0.32, 1.0)),
        "Audience_Left_Stand_Surface": (left, (0.35, 0.55, 0.72, 1.0)),
        "Audience_Right_Stand_Surface": (right, (0.35, 0.55, 0.72, 1.0)),
        "Audience_Rear_Stand_Surface": (rear, (0.42, 0.62, 0.76, 1.0)),
        "Stage_Production_Visual": (combine(stage_parts), (0.24, 0.25, 0.28, 1.0)),
        "Stadium_Production_Visual": (combine(stadium_parts), (0.55, 0.56, 0.58, 1.0)),
    }


def add_text(parent: ET.Element, tag: str, value: str, **attrs: str) -> ET.Element:
    element = ET.SubElement(parent, q(tag), attrs)
    element.text = value
    return element


def build_collada(meshes: dict[str, tuple[Mesh, tuple[float, float, float, float]]]) -> None:
    root = ET.Element(q("COLLADA"), {"version": "1.4.1"})
    asset = ET.SubElement(root, q("asset"))
    contributor = ET.SubElement(asset, q("contributor"))
    add_text(contributor, "authoring_tool", "Codex parametric stadium demo generator")
    ET.SubElement(asset, q("unit"), {"meter": "1", "name": "Meter"})
    add_text(asset, "up_axis", "Z_UP")

    effects = ET.SubElement(root, q("library_effects"))
    materials = ET.SubElement(root, q("library_materials"))
    geometries = ET.SubElement(root, q("library_geometries"))
    visual_scenes = ET.SubElement(root, q("library_visual_scenes"))
    visual_scene = ET.SubElement(visual_scenes, q("visual_scene"), {"id": "Scene", "name": "Scene"})

    for index, (name, (mesh, color)) in enumerate(meshes.items(), start=1):
        safe = f"g{index}"
        effect_id = f"{safe}-effect"
        material_id = f"{safe}-material"
        symbol = f"{safe}-symbol"

        effect = ET.SubElement(effects, q("effect"), {"id": effect_id})
        profile = ET.SubElement(effect, q("profile_COMMON"))
        technique = ET.SubElement(profile, q("technique"), {"sid": "common"})
        lambert = ET.SubElement(technique, q("lambert"))
        diffuse = ET.SubElement(lambert, q("diffuse"))
        add_text(diffuse, "color", " ".join(f"{value:.6f}" for value in color))

        material = ET.SubElement(materials, q("material"), {"id": material_id, "name": name})
        ET.SubElement(material, q("instance_effect"), {"url": f"#{effect_id}"})

        geometry_id = f"{safe}-mesh"
        geometry = ET.SubElement(geometries, q("geometry"), {"id": geometry_id, "name": name})
        mesh_element = ET.SubElement(geometry, q("mesh"))
        source_id = f"{safe}-positions"
        array_id = f"{safe}-positions-array"
        source = ET.SubElement(mesh_element, q("source"), {"id": source_id})
        values = " ".join(f"{coordinate:.6f}" for vertex in mesh.vertices for coordinate in vertex)
        add_text(source, "float_array", values, id=array_id, count=str(len(mesh.vertices) * 3))
        technique_common = ET.SubElement(source, q("technique_common"))
        accessor = ET.SubElement(
            technique_common,
            q("accessor"),
            {"source": f"#{array_id}", "count": str(len(mesh.vertices)), "stride": "3"},
        )
        for axis in "XYZ":
            ET.SubElement(accessor, q("param"), {"name": axis, "type": "float"})

        vertices_id = f"{safe}-vertices"
        vertices = ET.SubElement(mesh_element, q("vertices"), {"id": vertices_id})
        ET.SubElement(vertices, q("input"), {"semantic": "POSITION", "source": f"#{source_id}"})
        triangles = ET.SubElement(
            mesh_element,
            q("triangles"),
            {"count": str(len(mesh.triangles)), "material": symbol},
        )
        ET.SubElement(triangles, q("input"), {"semantic": "VERTEX", "source": f"#{vertices_id}", "offset": "0"})
        add_text(triangles, "p", " ".join(str(index_value) for tri in mesh.triangles for index_value in tri))

        node = ET.SubElement(visual_scene, q("node"), {"id": f"{safe}-node", "name": name, "type": "NODE"})
        instance = ET.SubElement(node, q("instance_geometry"), {"url": f"#{geometry_id}"})
        bind = ET.SubElement(instance, q("bind_material"))
        bind_common = ET.SubElement(bind, q("technique_common"))
        ET.SubElement(bind_common, q("instance_material"), {"symbol": symbol, "target": f"#{material_id}"})

    scene = ET.SubElement(root, q("scene"))
    ET.SubElement(scene, q("instance_visual_scene"), {"url": "#Scene"})
    tree = ET.ElementTree(root)
    ET.indent(tree, space="  ")
    tree.write(DAE_PATH, encoding="utf-8", xml_declaration=True)


def point(zone: str, x: float, y: float, surface_z: float, ear_height: float = 1.2) -> dict[str, float | str]:
    return {
        "zone": zone,
        "x": round(x, 4),
        "y": round(y, 4),
        "z": round(surface_z + ear_height, 4),
        "surface_z": round(surface_z, 4),
        "ear_height": ear_height,
    }


def build_points() -> dict[str, object]:
    samples: list[dict[str, float | str]] = []
    for x in frange(-10, 30, 5):
        for y in frange(-12, 12, 4):
            samples.append(point("Field", x, y, 0.0))
    for x in frange(-5, 30, 5):
        for y in (-26.0, -23.0, -20.0, -17.0):
            samples.append(point("Left stand", x, y, left_stand_z(x, y)))
        for y in (17.0, 20.0, 23.0, 26.0):
            samples.append(point("Right stand", x, y, right_stand_z(x, y)))
    for x in (32.0, 35.0, 38.0, 41.0, 44.0):
        for y in (-18.0, -12.0, -6.0, 0.0, 6.0, 12.0, 18.0):
            samples.append(point("Rear stand", x, y, rear_stand_z(x, y)))

    centerline = []
    for x in frange(-10, 44, 2):
        surface_z = rear_stand_z(x, 0.0) if x >= 30 else 0.0
        centerline.append(point("Centerline", x, 0.0, surface_z))

    crossline = []
    for y in frange(-26, 26, 2):
        if abs(y) <= 14:
            surface_z = 0.0
        elif abs(y) >= 16:
            surface_z = left_stand_z(10.0, y) if y < 0 else right_stand_z(10.0, y)
        else:
            continue
        crossline.append(point("Crossline", 10.0, y, surface_z))

    return {
        "coordinateSystem": {
            "+X": "stage to audience",
            "+Y": "stage left when facing the audience",
            "+Z": "up",
        },
        "samples": samples,
        "measurementLines": {
            "Longitudinal centerline": centerline,
            "Cross-field line": crossline,
        },
        "counts": {
            "samples": len(samples),
            "centerline": len(centerline),
            "crossline": len(crossline),
        },
    }


def build_spec(meshes: dict[str, tuple[Mesh, tuple[float, float, float, float]]]) -> dict[str, object]:
    left_source = (-19.0, -8.0, 8.0)
    right_source = (-19.0, 8.0, 8.0)
    aim_target = (20.0, 0.0, 1.2)
    groups = {}
    for name, (mesh, _color) in meshes.items():
        groups[name] = {
            "type": "Surface" if name.startswith("Audience_") else "Production Element",
            "vertices": len(mesh.vertices),
            "triangles": len(mesh.triangles),
        }
    return {
        "name": "Community stadium full-stage CANVAS demonstration",
        "purpose": "Auditable direct-sound workflow demonstration; not a real venue acceptance.",
        "dimensionsM": {
            "stage": {"x": [-32, -18], "y": [-12, 12], "deckZ": 1.5, "roofZ": 9.5},
            "fieldAudience": {"x": [-12, 30], "y": [-14, 14], "z": 0},
            "sideStands": {"x": [-8, 32], "innerY": 16, "outerY": 28, "z": [0.6, 7.8]},
            "rearStand": {"x": [30, 44], "y": [-20, 20], "z": [0.8, 10.0]},
        },
        "groups": groups,
        "sources": [
            {
                "name": "STG_CF10_L_MAIN",
                "model": "CF10",
                "purpose": "Left main, mono program, shared audience coverage",
                "origin": dict(zip(("x", "y", "z"), left_source)),
                "orientation": {"yaw": 0.0, "pitch": 0.0, "roll": 0.0},
                "gainDb": 0.0,
                "delayMs": 0.0,
                "polarity": "Normal",
            },
            {
                "name": "STG_CF10_R_MAIN",
                "model": "CF10",
                "purpose": "Right main, mono program, shared audience coverage",
                "origin": dict(zip(("x", "y", "z"), right_source)),
                "orientation": {"yaw": 0.0, "pitch": 0.0, "roll": 0.0},
                "gainDb": 0.0,
                "delayMs": 0.0,
                "polarity": "Normal",
            },
        ],
        "aimTarget": {"x": aim_target[0], "y": aim_target[1], "z": aim_target[2]},
        "orientationSelection": "A symmetric yaw/pitch grid search selected roll=0, pitch=0, yaw=0 for both sources against the declared coverage objective.",
        "simulation": {
            "temperatureC": 22,
            "humidityPercent": 50,
            "inputSpectrum": "IEC268",
            "driveLevelDbu": -4,
            "bandwidth": "1/3 Octave",
            "weighting": "dB-Z",
            "frequencies": ["500 Hz", "1 kHz", "2 kHz", "4 kHz"],
        },
        "acceptance": {
            "referenceBand": "2 kHz",
            "activeMeanDb": {"min": 82, "target": 84, "max": 86},
            "robustSpreadP90P10DbMax": 10,
            "fullSpreadDbMax": 16,
            "zoneBandMeanRelativeTo2kDbMax": 5,
            "sourceHeadroomDbMin": 6,
        },
        "inputBasis": "-4 dBu equals about 0.489 Vrms. It is a declared IEC268 demonstration reference at unity downstream gain, not a field-verified processor calibration.",
        "alignmentBasis": "Symmetric mono mains use 0 ms relative delay and normal polarity. Phase/arrival views are required because their coverage overlaps.",
        "limitations": [
            "Production Elements are visual-only and do not obstruct or reflect sound.",
            "Results are direct-sound MACE coverage, not reverberation, STI, room mode, isolation, or structural analysis.",
            "Acceptance thresholds are declared for this demonstration and are not a venue contract.",
        ],
    }


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    meshes = build_meshes()
    build_collada(meshes)
    SPEC_PATH.write_text(json.dumps(build_spec(meshes), indent=2), encoding="utf-8")
    points = build_points()
    POINTS_PATH.write_text(json.dumps(points, indent=2), encoding="utf-8")
    print(json.dumps({
        "dae": str(DAE_PATH),
        "spec": str(SPEC_PATH),
        "points": str(POINTS_PATH),
        "groups": list(meshes),
        "sampleCounts": points["counts"],
    }, indent=2))


if __name__ == "__main__":
    main()
