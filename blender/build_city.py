"""Build every Power Tree city object, export one GLB per object to public/models plus blender/city_full.glb (not served), save the .blend, render.

Run from the repository root:
  blender --background --factory-startup --python blender/build_city.py --python-exit-code 1
Options after `--`: --no-render (skip the review renders).
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

import build_buildings as bb  # noqa: E402
import build_objects as bo  # noqa: E402
import build_props as bp  # noqa: E402
import build_render as br  # noqa: E402
import build_vehicles as bv  # noqa: E402
from build_lib import BLENDER_DIR, MODELS_DIR, empty, export_glb, purge, reset_scene  # noqa: E402

LAYOUT = bo.load_layout()
MEDIAN_Y = -LAYOUT["instances"][[i["id"] for i in LAYOUT["instances"]].index("median_strip")]["pos"][2]


def instances(id_):
    return [i for i in LAYOUT["instances"] if i["id"] == id_]


def place(obj, spec):
    obj.location = bo.gl2b(spec["pos"])
    obj.rotation_euler = (0, 0, math.radians(spec.get("rot_y_deg", 0)))
    return obj


def median_keep_clear():
    """Plant-free circles in median-local coordinates: tree, fountain, trees, planters, lamps."""
    clear = [(0, -MEDIAN_Y, 2.3)]
    fx, fy, _ = bo.gl2b(instances("fountain_basin")[0]["pos"])
    clear += [(fx - 1.4, fy - MEDIAN_Y, 2.1), (fx + 1.4, fy - MEDIAN_Y, 2.1)]
    radius = {"roadside_tree": 0.9, "shrub_flower": 1.1, "street_lamp": 0.4}
    for spec in LAYOUT["instances"]:
        x, y, _ = bo.gl2b(spec["pos"])
        if spec["id"] in radius and abs(x) < 4.5:
            clear.append((x, y - MEDIAN_Y, radius[spec["id"]]))
    return clear


def piezo_cable_paths():
    """One underground cable per piezo cluster (tiles sharing a layout note), running to the trunk base."""
    clusters = {}
    for spec in instances("piezo_tile"):
        clusters.setdefault(spec.get("note", ""), []).append(bo.gl2b(spec["pos"]))
    paths, per_side = [], {-1: 0, 1: 0}
    for tiles in clusters.values():
        xc = sum(t[0] for t in tiles) / len(tiles)
        yc = sum(t[1] for t in tiles) / len(tiles)
        sx = 1 if xc > 0 else -1
        k = per_side[sx]
        per_side[sx] += 1
        z = -0.35 - 0.08 * k
        xr = sx * (1.6 + 0.12 * k)
        yr = 0.12 * (k - 1.5)
        paths.append([(xc, yc, -0.03), (xc, yc, z), (xr, yc, z), (xr, yr, z), (sx * 1.25, yr, z),
                      (sx * 1.25, yr, 0.25)])
    return paths


SINGLE = {
    "power_tree": lambda: bo.build_power_tree(LAYOUT),
    "fountain_basin": bo.build_fountain_basin,
    "median_strip": lambda: bp.build_median_strip(keep_clear=median_keep_clear()),
    "underground_tank": bo.build_underground_tank,
    "water_pump": bo.build_water_pump,
    "storm_drain": bo.build_storm_drain,
    "drain_pipe": bo.build_drain_pipe,
    "piezo_tile": lambda: bp.build_piezo_tile("piezo_tile_01"),
    "street_lamp": lambda: bp.build_street_lamp("street_lamp", "lamp_head_01"),
    "road_segment": bp.build_road_segment,
    "crosswalk": bp.build_crosswalk,
    "sidewalk": bp.build_sidewalk,
    "building_a": lambda: bb.build_building("building_a", window_name="building_window_01"),
    "building_b": lambda: bb.build_building("building_b", window_name="building_window_01"),
    "building_c": lambda: bb.build_building("building_c", window_name="building_window_01"),
    "fpt_sign": bb.build_fpt_sign,
    "roadside_tree": bp.build_roadside_tree,
    "shrub_flower": bp.build_shrub_flower,
    "bench": bp.build_bench,
    "car_sedan": lambda: bv.build_car("car_sedan", "white"),
    "car_hatchback": lambda: bv.build_car("car_hatchback", "red"),
    "car_suv": lambda: bv.build_car("car_suv", "suv_white"),
    "pedestrian": lambda: bv.build_pedestrian("boy_backpack"),
    "ground_base": lambda: bp.build_ground_base(median=(MEDIAN_Y, 50.0)),
}


def export_singles(report):
    for id_, build in SINGLE.items():
        purge()
        root = build()
        tris, size = export_glb([root], os.path.join(MODELS_DIR, f"{id_}.glb"))
        report[f"{id_}.glb"] = {"triangles": tris, "bytes": size}
        print(f"EXPORT {id_}.glb tris={tris} bytes={size}")
    purge()


def numbered(prefix, n):
    return f"{prefix}_{n:02d}"


def build_city():
    city = empty("city")

    def add(obj):
        obj.parent = city
        return obj

    add(bo.build_power_tree(LAYOUT))
    add(bp.build_ground_base(median=(MEDIAN_Y, 50.0)))
    add(place(bp.build_median_strip(keep_clear=median_keep_clear()), instances("median_strip")[0]))
    add(place(bo.build_fountain_basin(), instances("fountain_basin")[0]))
    add(place(bo.build_underground_tank(), instances("underground_tank")[0]))
    add(place(bo.build_water_pump(), instances("water_pump")[0]))
    for n, spec in enumerate(instances("road_segment"), 1):
        add(place(bp.build_road_segment(numbered("road_segment", n)), spec))
    for n, spec in enumerate(instances("sidewalk"), 1):
        add(place(bp.build_sidewalk(numbered("sidewalk", n)), spec))
    for n, spec in enumerate(instances("crosswalk"), 1):
        add(place(bp.build_crosswalk(numbered("crosswalk", n)), spec))
    for n, spec in enumerate(instances("piezo_tile"), 1):
        add(place(bp.build_piezo_tile(numbered("piezo_tile", n)), spec))
    for n, path in enumerate(piezo_cable_paths(), 1):
        add(bp.build_piezo_cable(numbered("piezo_cable", n), path))
    for n, spec in enumerate(instances("storm_drain"), 1):
        add(place(bo.build_storm_drain(numbered("storm_drain", n)), spec))
    for n, spec in enumerate(instances("drain_pipe"), 1):
        add(bo.build_drain_pipe(numbered("drain_pipe", n), bo.gl2b(spec["start"]), bo.gl2b(spec["end"])))
    for n, spec in enumerate(instances("street_lamp"), 1):
        add(place(bp.build_street_lamp(numbered("street_lamp", n), numbered("lamp_head", n)), spec))
    for n, spec in enumerate(instances("roadside_tree"), 1):
        add(place(bp.build_roadside_tree(numbered("roadside_tree", n), variant=n % 3), spec))
        bpy.data.objects[numbered("roadside_tree", n)].rotation_euler[2] = n * 1.3
    for n, spec in enumerate(instances("shrub_flower"), 1):
        add(place(bp.build_shrub_flower(numbered("shrub_flower", n)), spec))
    for n, spec in enumerate(instances("bench"), 1):
        add(place(bp.build_bench(numbered("bench", n)), spec))
    win = 0
    for kind in ("building_a", "building_b", "building_c"):
        specs = instances(kind)
        for n, spec in enumerate(specs, 1):
            win += 1
            name = kind if len(specs) == 1 else numbered(kind, n)
            add(place(bb.build_building(kind, name, numbered("building_window", win)), spec))
    for spec in instances("fpt_sign"):
        add(place(bb.build_fpt_sign(), spec))
    # second, smaller blade sign at right angles to building_a's front so it reads from up and down the road
    blade = add(place(bb.build_fpt_sign("fpt_sign_02"), {"pos": [-15.0, 4.2, 6.0], "rot_y_deg": 0}))
    blade.scale = (0.65, 0.65, 0.65)
    car = 0
    for kind in ("car_sedan", "car_hatchback", "car_suv"):
        for spec in instances(kind):
            car += 1
            variant = spec.get("variant", "white")
            if kind == "car_suv" and variant == "white":
                variant = "suv_white"
            add(place(bv.build_car(kind, variant, numbered("car", car)), spec))
    for n, spec in enumerate(instances("pedestrian"), 1):
        add(place(bv.build_pedestrian(spec.get("variant", "boy_red_shirt"), numbered("pedestrian", n)), spec))
    return city


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    scene = reset_scene()
    report = {}
    export_singles(report)
    city = build_city()
    tris, size = export_glb([city], os.path.join(BLENDER_DIR, "city_full.glb"))
    report["city_full.glb"] = {"triangles": tris, "bytes": size}
    print(f"EXPORT city_full.glb tris={tris} bytes={size}")
    os.makedirs(os.path.join(BLENDER_DIR, "renders"), exist_ok=True)
    with open(os.path.join(BLENDER_DIR, "renders", "glb_report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    br.setup_look(scene)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLENDER_DIR, "power_tree_city.blend"), relative_remap=True)
    if "--no-render" not in args:
        hints = {k: dict(v) for k, v in LAYOUT["camera_hints"].items() if isinstance(v, dict)}
        for side in ("02_phai", "03_sau", "04_trai"):
            hints[side]["lens"] = 42  # the reference side views show the whole board
        hints["05_can_cay"] = {"from": [0, 16, 40], "look_at": [0, 6.0, -2]}
        br.render_hints(scene, os.path.join(BLENDER_DIR, "renders"), hints, bo.gl2b)


if __name__ == "__main__":
    main()
