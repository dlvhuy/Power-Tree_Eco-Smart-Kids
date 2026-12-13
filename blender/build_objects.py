"""Power tree and the water system (fountain, underground tank, pump, drains).

Blender Z-up, metres. Front of every object faces -Y (glTF +Z after export).
Origins: bottom centre unless the docstring of the builder says otherwise.
"""
import json
import math
import os
import random

from mathutils import Matrix, Vector

from build_lib import (BLENDER_DIR, MeshBuilder, cached, empty, make_texture, material, mesh_object,
                       path_uv, planar_uv)

TAU = 2 * math.pi


def gl2b(p):
    """glTF/three.js (x, y-up, z) -> Blender (x, y, z-up)."""
    return (p[0], -p[2], p[1])


def load_layout():
    with open(os.path.join(BLENDER_DIR, "ref", "layout.json"), encoding="utf-8") as f:
        return json.load(f)


# ---------------------------------------------------------------- palette

def M():
    return {
        "wood": material("mat_trunk_wood", "#d9a441", rough=0.45),
        "wood_dark": material("mat_trunk_inner", "#6e4a22", rough=0.8),
        "trunk_light": material("mat_trunk_light", "#ffd36b", emit="#ffb627", strength=3.0),
        "band": material("mat_trunk_band", "#8a5a2b", rough=0.35, metal=0.7),
        "bag_water": material("mat_bag_water", "#0d5fe0", rough=0.1, emit="#1677ff", strength=1.1, alpha=0.92),
        "bag_shell": material("mat_bag_shell", "#c8ecff", rough=0.05, emit="#8fd4ff", strength=0.2, alpha=0.16, double_sided=True),
        "rope": material("mat_rope", "#c9b183", rough=0.9),
        "pipe": material("mat_pipe_water", "#6fd0ff", rough=0.2, emit="#38b6ff", strength=2.2, alpha=0.9),
        "arrow": material("mat_pipe_arrow", "#bff0ff", emit="#58d0ff", strength=5.0),
        "brass": material("mat_brass", "#c8962e", rough=0.3, metal=0.9),
        "mist": material("mat_mist", "#ffffff", rough=0.5, emit="#eaf6ff", strength=0.3, alpha=0.13, double_sided=True),
        "leaf_a": material("mat_leaf_a", "#56b232", rough=0.7, double_sided=True),
        "leaf_b": material("mat_leaf_b", "#86d444", rough=0.7, double_sided=True),
        "leaf_c": material("mat_leaf_c", "#3f9a2a", rough=0.7, double_sided=True),
        "leaf_core": material("mat_leaf_core", "#3a7f24", rough=0.9),
        "solar_rim": material("mat_solar_rim", "#b7e07a", rough=0.4, emit="#d8f59a", strength=0.6),
        "metal": material("mat_metal", "#b5bcc2", rough=0.3, metal=0.85),
        "metal_dark": material("mat_metal_dark", "#2e3135", rough=0.5, metal=0.6),
        "stone": material("mat_fountain_stone", "#bfc3c7", rough=0.7),
        "stone_b": material("mat_fountain_stone_b", "#d3d6d9", rough=0.7),
        "tile_blue": material("mat_pool_tile", "#2b6fc0", rough=0.3),
        "water": material("mat_fountain_water", "#3aa0ff", rough=0.05, emit="#2f86ff", strength=1.2, alpha=0.72),
        "jet": material("mat_fountain_jet", "#e6f7ff", rough=0.05, emit="#a6e0ff", strength=2.5, alpha=0.65),
        "tank_water": material("mat_tank_water", "#2c8cff", rough=0.1, emit="#1f7dff", strength=1.0, alpha=0.75),
        "pump": material("mat_pump_body", "#3cb043", rough=0.25, metal=0.3),
        "pump_head": material("mat_pump_head", "#2a5fd0", rough=0.25, metal=0.4),
        "concrete_tank": material("mat_concrete_tank", "#c9bda5", rough=0.9),
        "concrete_cut": material("mat_concrete_cut", "#ddd3bf", rough=0.95),
        "hole": material("mat_dark_hole", "#1d1f22", rough=1.0),
        "pvc_solid": material("mat_pvc_collar", "#8d9196", rough=0.4),
        "pump_light": material("mat_pump_light", "#9dffb5", emit="#3dff7a", strength=5.0),
        "pvc": material("mat_drain_pipe", "#8d9196", rough=0.3, alpha=0.55, double_sided=True),
        "drain_flow": material("mat_drain_flow", "#7fd3ff", emit="#3fb0ff", strength=1.5, alpha=0.6),
    }


def catmull(points, steps=4):
    pts = [Vector(p) for p in points]
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
        for s in range(steps):
            t = s / steps
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(pts[-1])
    return [tuple(v) for v in out]


# ---------------------------------------------------------------- power tree

TRUNK_PROFILE = [  # (radius, z): splayed roots, belly holding the bags (z 3.0-5.4), narrow neck, flared crown
    (2.05, 0.0), (1.5, 0.3), (1.38, 0.85), (1.62, 2.0), (1.78, 3.2), (1.7, 4.4), (1.3, 5.5),
    (0.88, 6.4), (0.92, 7.0), (1.5, 7.8), (2.8, 8.6), (4.0, 9.2),
]
FRONT = -math.pi / 2
N_SLATS = 16
WINDOW_HALF = math.radians(40)  # slats in this front sector stop below and above the bags
WINDOW = (0.9, 6.1)
BAG_PROFILE = [(0.0, 0.0), (0.2, 0.05), (0.37, 0.22), (0.43, 0.5), (0.41, 0.9), (0.33, 1.35), (0.22, 1.8),
               (0.11, 2.15), (0.04, 2.35), (0.0, 2.4)]  # teardrop, hung from its tip


def profile_radius(z, prof):
    for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
        if z0 <= z <= z1:
            return r0 + (r1 - r0) * (z - z0) / (z1 - z0 or 1)
    return prof[-1][0]


def solar_texture():
    def px(x, y):
        u = abs(x - 128)
        if u < 3 or (u > 6 and (y + 0.75 * u) % 40 < 3):
            return (0.86, 0.90, 0.95)
        if x % 21 == 0 or y % 21 == 0:
            return (0.30, 0.42, 0.75)
        return (0.07, 0.18, 0.55) if (x // 21 + y // 21) % 2 else (0.09, 0.22, 0.62)
    return make_texture("solar_leaf_veins.png", 256, px)


def solar_leaf_mesh(m):
    """Leaf-shaped panel 2.9 x 1.6 m, centred on its origin, tip toward -Y, cells on +Z."""
    def build():
        cell = material("mat_solar_cell", "#1e3c8c", rough=0.25, metal=0.3, image=solar_texture())
        L, W, rows = 2.9, 1.6, 10
        mb = MeshBuilder()

        def outline(scale, z0, mat):
            verts, faces = [], []
            for i in range(rows + 1):
                t = i / rows
                w = W / 2 * scale * math.sin(math.pi * t ** 0.85)
                y = L / 2 * scale - L * scale * t
                lift = 0.05 * math.sin(math.pi * t)
                verts += [(w, y, z0 + lift - 0.03), (0, y, z0 + lift + 0.02), (-w, y, z0 + lift - 0.03)]
            for i in range(rows):
                a = i * 3
                faces += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
            return mb.add_faces(verts, faces, mat)

        outline(1.0, 0.02, cell)
        outline(1.1, 0.0, m["solar_rim"])
        mb.tube([(0, 1.0, -0.03), (0, 1.45, -0.6)], 0.06, 6, m["brass"])
        mb.box((0.2, 0.3, 0.06), (0, 1.05, -0.06), m["brass"])
        mesh = mb.to_mesh("solar_leaf", recalc=False)
        planar_uv(mesh, 0, 1)
        return mesh
    return cached("solar_leaf", build)


def build_power_tree(layout=None, parent=None):
    """Origin = centre of the trunk base on the road surface. pipe_up reaches down to the pump (z -2.5)."""
    layout = layout or load_layout()
    m = M()
    rng = random.Random(7)
    root = empty("power_tree", parent=parent)
    inst = [i for i in layout["instances"] if i["id"].startswith("power_tree_")]

    # trunk: 16 wavy honey-wood slats, each with an LED strip; roots, belly, neck, crown; bronze bands
    mb = MeshBuilder()
    leds = MeshBuilder()
    prof = catmull(TRUNK_PROFILE, 3)

    def slat_r(z):
        return 0.16 if z < 7.8 else 0.16 * max(0.4, 1 - (z - 7.8) / 1.8)

    for k in range(N_SLATS):
        a0 = FRONT + TAU * (k + 0.5) / N_SLATS
        d = (a0 - FRONT + math.pi) % TAU - math.pi
        side = (-math.sin(a0), math.cos(a0), 0)
        pts = []
        for r, z in prof:
            a = a0 + 0.08 * math.sin(z * 0.9 + k * 1.3)
            pts.append((r * math.cos(a), r * math.sin(a), z))
        runs = [[p for p in pts if p[2] <= WINDOW[0]], [p for p in pts if p[2] >= WINDOW[1]]] \
            if abs(d) < WINDOW_HALF else [pts]
        for run in runs:
            mb.tube(run, 0.16, 4, m["wood"], flat=(0.34, 0.12), radii=[slat_r(p[2]) for p in run], side=side)
            led = []
            for x, y, z in run:
                if 0.15 < z < 9.0:
                    h = math.hypot(x, y) or 1.0
                    led.append((x + 0.085 * x / h, y + 0.085 * y / h, z))
            if len(led) >= 2:
                leds.tube(led, 0.035, 4, m["trunk_light"], smooth=False)
    for k in range(10):
        a = TAU * k / 10 + 0.15
        path = []
        for s_ in range(6):
            t = s_ / 5
            r = 0.95 + 3.7 * t
            path.append((r * math.cos(a + 0.25 * t), r * math.sin(a + 0.25 * t), 7.0 + 2.6 * t - 0.5 * t * t))
        mb.tube(path, 0.13, 6, m["wood"], radii=[0.13 - 0.016 * i for i in range(6)])
        leds.tube([(x, y, z + 0.13) for x, y, z in path[:-1]], 0.03, 4, m["trunk_light"], smooth=False)
    for zc, half, thick in ((0.9, 0.1, 0.08), (6.35, 0.17, 0.09), (7.05, 0.09, 0.07)):
        r = profile_radius(zc, prof) + 0.08
        mb.lathe([(r, zc - half), (r + thick, zc - half), (r + thick, zc + half), (r, zc + half), (r, zc - half)],
                 32, m["band"], smooth=False, cap_bottom=False, cap_top=False)
    back = [(r * 0.84, z) for r, z in prof if 0.3 <= z <= 6.6]
    mb.lathe(back, 18, m["wood_dark"], arc=(FRONT + math.radians(62), FRONT + TAU - math.radians(62)))
    mb.cylinder(1.25, 0.3, 20, (0, 0, 0.0), m["wood_dark"], smooth=False)
    mb.to_object("tree_trunk", parent=root)
    led_mesh = leds.to_mesh("tree_led_strips")
    planar_uv(led_mesh, 0, 2)  # v runs bottom -> top for a "light climbing" shader
    mesh_object("tree_led_strips", led_mesh, parent=root)

    # water bags: water mesh is the level (origin at the bag bottom), shell + ties separate
    for side in ("L", "R"):
        spec = next(i for i in inst if i["id"] == "power_tree_water_bag" and (i["pos"][0] < 0) == (side == "L"))
        base = gl2b(spec["pos"])
        wb = MeshBuilder()
        full = 0.88 * BAG_PROFILE[-1][1]
        water = [(r * 0.92, z * 0.97 + 0.03) for r, z in BAG_PROFILE if z * 0.97 + 0.03 < full]
        water.append((profile_radius(full, BAG_PROFILE) * 0.92, full))
        wb.lathe(water, 18, m["bag_water"])
        mesh_object(f"water_bag_{side}", wb.to_mesh(f"water_bag_{side}"), loc=base, parent=root)
        sb = MeshBuilder()
        sb.lathe(BAG_PROFILE, 18, m["bag_shell"])
        for zt in (0.04, 2.36):
            sb.lathe([(0.07, zt - 0.06), (0.1, zt - 0.03), (0.1, zt + 0.03), (0.07, zt + 0.06)], 10, m["rope"])
        sx = 1 if side == "R" else -1
        sb.tube([(0, 0, 2.4), (sx * 0.1, 0, 2.75), (sx * 0.25, 0.0, 2.95)], 0.025, 5, m["rope"])
        sb.tube([(0, 0, 0.0), (-sx * 0.2, 0, -0.25), (-sx * 0.46, 0, -0.3)], 0.04, 6, m["pipe"])
        sb.tube([(-sx * 0.2, 0, 2.15), (-sx * 0.47, 0, 2.15)], 0.035, 6, m["pipe"])
        mesh_object(f"water_bag_{side}_shell", sb.to_mesh(f"water_bag_{side}_shell"), loc=base, parent=root)

    # main pipe from the pump (z -2.5) to the canopy (z 9), glowing arrows; branch down to the fountain
    pipe_spec = next(i for i in inst if i["id"] == "power_tree_pipe")
    pz = gl2b(pipe_spec["pos"])[2]
    pb = MeshBuilder()
    pb.cylinder(0.12, 9.0 - pz, 12, (0, 0, 0), m["pipe"])
    pipe_mesh = pb.to_mesh("pipe_up")
    planar_uv(pipe_mesh, 0, 2)
    mesh_object("pipe_up", pipe_mesh, loc=(0, 0, pz), parent=root)
    ab = MeshBuilder()
    for z in (4.9, 7.4):
        ab.cylinder(0.08, 0.6, 8, (0, -0.13, z - 0.6), m["arrow"], smooth=False)
        ab.cylinder(0.26, 0.4, 10, (0, -0.13, z), m["arrow"], smooth=False, r_top=0.0)
    for x, y, z in ((0, -0.13, 2.4), (0, -1.25, 1.55)):
        down = ab.cylinder(0.26, 0.4, 10, (0, 0, 0), m["arrow"], smooth=False, r_top=0.0)
        ab.transform_last(down, Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.pi, 4, "X"))
        if y > -1:
            ab.cylinder(0.08, 0.6, 8, (x, y, z), m["arrow"], smooth=False)
    mesh_object("pipe_arrows", ab.to_mesh("pipe_arrows"), parent=root)
    fb = MeshBuilder()
    for z in (pz + 0.05, -0.1, 1.3, 3.0, 5.6, 8.85):
        fb.cylinder(0.13, 0.12, 12, (0, 0, z - 0.06), m["brass"], smooth=False)
    tee = fb.cylinder(0.11, 0.16, 10, (0, 0, 0), m["brass"], smooth=False)
    fb.transform_last(tee, Matrix.Translation((0, -0.05, 1.3)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    mesh_object("pipe_fittings", fb.to_mesh("pipe_fittings"), parent=root)
    dp = MeshBuilder()
    down_path = [(0, 0, 1.3), (0, -0.7, 1.3), (0, -1.25, 1.15), (0, -1.75, 0.95), (0, -2.0, 0.9)]
    dp.tube(down_path, 0.07, 8, m["pipe"])
    down_mesh = dp.to_mesh("pipe_down")
    path_uv(down_mesh, down_path)
    mesh_object("pipe_down", down_mesh, parent=root)

    build_canopy(m, rng, root, inst)
    return root


def build_canopy(m, rng, parent, inst):
    """tree_canopy origin at z 8 (layout); leaf clusters sit on the crown branches from z ~9 to 13.6.
    Solar leaves and mist nozzles are its children."""
    cz = 8.0
    cb = MeshBuilder()
    clusters = [((4.4 * math.cos(TAU * k / 12 + 0.1), 4.4 * math.sin(TAU * k / 12 + 0.1), 9.7), 1.45) for k in range(12)]
    clusters += [((2.7 * math.cos(TAU * k / 8 + 0.4), 2.7 * math.sin(TAU * k / 8 + 0.4), 11.0), 1.55) for k in range(8)]
    clusters += [((1.0 * math.cos(TAU * k / 3), 1.0 * math.sin(TAU * k / 3), 12.2), 1.5) for k in range(3)]
    leaf_mats = [m["leaf_a"], m["leaf_b"], m["leaf_c"]]
    up = Vector((0, 0, 1))
    for (cx, cy, cz_), size in clusters:
        c = Vector((cx, cy, cz_ - cz))
        cb.ico(size * 0.55, c, m["leaf_core"], subdiv=1, scale=(1, 1, 0.7), jitter=0.15, rng=rng)
        out = Vector((cx, cy, 0)).normalized() if (cx or cy) else Vector((0, 0, 0))
        for _ in range(44):
            while True:
                d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.35, 1)))
                if 0.3 < d.length <= 1:
                    break
            d = (d.normalized() + out * 0.35).normalized()
            length = size * rng.uniform(0.7, 1.05)
            w = length * 0.62
            droop = Vector((0, 0, -0.25 * length * max(0.0, 1 - d.z)))
            b = d.cross(up)
            b = b.normalized() if b.length > 1e-3 else Vector((1, 0, 0))
            n = b.cross(d).normalized()
            base = c + d * size * 0.25
            tip = base + d * length + droop
            p1 = base + d * length * 0.3 + droop * 0.1
            p2 = base + d * length * 0.68 + droop * 0.45
            mid = base + d * length * 0.48 + droop * 0.25 - n * 0.07
            verts = [base, p1 + b * w * 0.42 + n * 0.05, p2 + b * w * 0.36 + n * 0.05, tip,
                     p2 - b * w * 0.36 + n * 0.05, p1 - b * w * 0.42 + n * 0.05, mid]
            cb.add_faces(verts, [(6, i, (i + 1) % 6) for i in range(6)], rng.choice(leaf_mats))
    canopy = cb.to_object("tree_canopy", loc=(0, 0, cz), parent=parent)

    leaf_mesh = solar_leaf_mesh(m)
    leaves = [i for i in inst if i["id"] == "power_tree_solar_leaf"]
    for n, spec in enumerate(leaves, 1):
        x, y, z = gl2b(spec["pos"])
        outer = math.hypot(x, y) > 3.0  # layout rings sit inside the widened crown: move them to its rim
        k = 1.3 if outer else 1.15
        z = z - 0.3 if outer else z + 0.25
        obj = mesh_object(f"solar_leaf_{n:02d}", leaf_mesh, loc=(x * k, y * k, z - cz), parent=canopy)
        obj.rotation_euler = (math.radians(spec.get("tilt_deg", 25)), 0, math.radians(spec["rot_y_deg"]))

    def nozzle_mesh():
        nb = MeshBuilder()
        nb.cylinder(0.02, 0.05, 8, (0, 0, 0.0), m["metal"], smooth=False, r_top=0.03)
        nb.lathe([(0.03, 0.05), (0.07, 0.07), (0.075, 0.15), (0.05, 0.19), (0.03, 0.21)], 10, m["metal"])
        nb.cylinder(0.035, 0.2, 8, (0, 0, 0.2), m["brass"], smooth=False)
        return nb.to_mesh("mist_nozzle")

    def spray_mesh():
        sb = MeshBuilder()
        sb.lathe([(0.02, 0.0), (0.25, -0.6), (0.55, -1.5), (0.7, -2.0)], 12, m["mist"], cap_bottom=False,
                 cap_top=False)
        return sb.to_mesh("mist_spray")
    nm = cached("mist_nozzle", nozzle_mesh)
    spm = cached("mist_spray", spray_mesh)
    feed = MeshBuilder()
    nozzles = [i for i in inst if i["id"] == "power_tree_mist_nozzle"]
    for n, spec in enumerate(nozzles, 1):
        x, y, z = gl2b(spec["pos"])
        noz = mesh_object(f"mist_nozzle_{n:02d}", nm, loc=(x, y, z - cz), parent=canopy)
        mesh_object(f"mist_spray_{n:02d}", spm, parent=noz)
        feed.tube([(0, 0, 0.85), (x * 0.25, y * 0.25, 0.45), (x * 0.97, y * 0.97, 0.42), (x, y, 0.4)], 0.045, 6,
                  m["pipe"])
    mesh_object("mist_pipes", feed.to_mesh("mist_pipes"), parent=canopy)
    return canopy


# ---------------------------------------------------------------- fountain basin

def build_fountain_basin(name="fountain_basin", parent=None):
    """5.0 x 3.6 m, 0.7 m high stone basin; fountain_water origin at the pool floor (scale Z = level)."""
    m = M()
    root = empty(name, parent=parent)
    W, D, H, t = 5.0, 3.6, 0.7, 0.28
    mb = MeshBuilder()
    mb.box((W - 0.1, D - 0.1, 0.12), (0, 0, 0.06), m["tile_blue"])
    for sx in (-1, 1):
        mb.box((t, D, H - 0.1), (sx * (W - t) / 2, 0, (H - 0.1) / 2), m["stone"])
    for sy in (-1, 1):
        mb.box((W - 2 * t, t, H - 0.1), (0, sy * (D - t) / 2, (H - 0.1) / 2), m["stone"])
    n = 0
    for sy in (-1, 1):
        for i in range(10):
            x0 = -W / 2 - 0.05 + (W + 0.1) * i / 10
            mb.box(((W + 0.1) / 10 - 0.02, t + 0.1, 0.1), (x0 + (W + 0.1) / 20, sy * (D - t) / 2, H - 0.05),
                   m["stone_b"] if n % 2 else m["stone"])
            n += 1
    for sx in (-1, 1):
        for i in range(6):
            y0 = -(D - 2 * t) / 2 + (D - 2 * t) * i / 6
            mb.box((t + 0.1, (D - 2 * t) / 6 - 0.02, 0.1), (sx * (W - t) / 2, y0 + (D - 2 * t) / 12, H - 0.05),
                   m["stone_b"] if n % 2 else m["stone"])
            n += 1
    for x in (-1.3, 0, 1.3):
        mb.cylinder(0.16, 0.25, 10, (x, -0.2, 0.12), m["stone_b"], smooth=False)
    mb.to_object(name + "_stone", parent=root)
    wb = MeshBuilder()
    wb.box((W - 2 * t, D - 2 * t, 0.43), (0, 0, 0.215), m["water"])
    mesh_object("fountain_water", wb.to_mesh("fountain_water"), loc=(0, 0, 0.12), parent=root)

    def jet():
        jb = MeshBuilder()
        jb.lathe([(0.0, 0.0), (0.09, 0.0), (0.06, 0.4), (0.035, 0.85), (0.0, 1.0)], 10, m["jet"])
        jb.lathe([(0.0, 0.55), (0.22, 0.6), (0.3, 0.52), (0.18, 0.6), (0.0, 0.62)], 10, m["jet"], smooth=False)
        return jb.to_mesh("fountain_jet")
    jm = cached("fountain_jet", jet)
    for n, x in enumerate((-1.3, 0, 1.3), 1):
        mesh_object(f"fountain_jet_{n:02d}", jm, loc=(x, -0.2, 0.37), parent=root)
    sb = MeshBuilder()
    sb.tube([(0, 1.6, 0.9), (0, 1.48, 0.8), (0, 1.38, 0.62), (0, 1.33, 0.45)], 0.06, 8, m["jet"],
            radii=[0.06, 0.07, 0.08, 0.1])
    mesh_object("fountain_stream", sb.to_mesh("fountain_stream"), parent=root)
    return root


# ---------------------------------------------------------------- underground tank, pump, drains

def build_underground_tank(name="underground_tank", parent=None,
                           inlets=((-3.0, -3.0, 1.9), (-3.0, 3.0, 1.9), (3.0, -3.0, 1.9), (3.0, 3.0, 1.9)),
                           pipe_hole=(0.0, -1.0)):
    """6 x 8 x 2.5 m concrete tank; the front (-Y) is a cut-away showing the water.

    tank_water origin on the inner floor (scale Z = level). inlets: drain pipe holes (x, y, z) on the side
    walls; pipe_hole: (x, y) of the riser through the roof. Defaults match layout.json.
    """
    m = M()
    root = empty(name, parent=parent)
    W, D, H, t = 6.0, 8.0, 2.5, 0.3
    mb = MeshBuilder()
    mb.box((W, D, t), (0, 0, t / 2), m["concrete_tank"])
    mb.box((W, D, t), (0, 0, H - t / 2), m["concrete_tank"])
    for sx in (-1, 1):
        mb.box((t, D, H - 2 * t), (sx * (W - t) / 2, 0, H / 2), m["concrete_tank"])
    mb.box((W - 2 * t, t, H - 2 * t), (0, (D - t) / 2, H / 2), m["concrete_tank"])
    for sx in (-1, 1):  # cut faces of the section, a lighter shade
        mb.box((t + 0.02, 0.02, H), (sx * (W - t) / 2, -D / 2 - 0.01, H / 2), m["concrete_cut"])
    for sz in (t / 2, H - t / 2):
        mb.box((W, 0.02, t + 0.02), (0, -D / 2 - 0.01, sz), m["concrete_cut"])
    mb.cylinder(0.45, 0.08, 16, (1.6, 2.4, H), m["metal_dark"], smooth=False)
    mb.cylinder(0.16, 0.02, 12, (pipe_hole[0], pipe_hole[1], H), m["hole"], smooth=False)
    for x, y, z in inlets:
        sx = 1 if x > 0 else -1
        hole = mb.cylinder(0.19, 0.04, 12, (0, 0, 0), m["hole"], smooth=False)
        mb.transform_last(hole, Matrix.Translation((x + sx * 0.0, y, z)) @ Matrix.Rotation(sx * math.pi / 2, 4, "Y"))
    mb.to_object(name + "_shell", parent=root)
    wb = MeshBuilder()
    wb.box((W - 2 * t - 0.02, D - t - 0.02, 1.7), (0, -t / 2, 0.85), m["tank_water"])
    mesh_object("tank_water", wb.to_mesh("tank_water"), loc=(0, 0, t), parent=root)
    return root


def build_water_pump(name="water_pump", parent=None):
    """Submersible pump: grille foot, green motor, blue pump head, brass outlet up to z 1.0."""
    m = M()
    root = empty(name, parent=parent)
    mb = MeshBuilder()
    mb.cylinder(0.3, 0.12, 16, (0, 0, 0), m["metal_dark"], smooth=False)
    mb.cylinder(0.26, 0.45, 16, (0, 0, 0.12), m["pump"])
    for k in range(8):
        a = TAU * k / 8
        mb.box((0.04, 0.04, 0.4), (0.27 * math.cos(a), 0.27 * math.sin(a), 0.34), m["pump"])
    mb.cylinder(0.3, 0.2, 16, (0, 0, 0.57), m["pump_head"], smooth=False, r_top=0.22)
    mb.cylinder(0.08, 0.23, 10, (0, 0, 0.77), m["brass"], smooth=False)
    mb.to_object(name + "_body", parent=root)
    lb = MeshBuilder()
    lb.ico(0.05, (0, 0, 0), m["pump_light"], subdiv=1, smooth=True)
    mesh_object("pump_light", lb.to_mesh("pump_light"), loc=(0, -0.29, 0.66), parent=root)
    return root


def build_storm_drain(name="storm_drain", parent=None):
    """Origin = centre of the grate on the road surface; the concrete pit reaches 1.2 m down (drain pipes
    in layout.json leave at y = -1.0), outlet stub on the front (-Y)."""
    m = M()
    root = empty(name, parent=parent)

    def build():
        mb = MeshBuilder()
        mb.box((0.62, 1.12, 0.04), (0, 0, -0.01), m["metal_dark"])
        for i in range(7):
            mb.box((0.05, 0.9, 0.03), (-0.18 + 0.06 * i, 0, 0.012), m["metal_dark"])
        mb.box((0.5, 1.0, 0.02), (0, 0, -0.06), m["hole"])
        for sx in (-1, 1):
            mb.box((0.08, 1.12, 1.17), (sx * 0.27, 0, -0.615), m["concrete_tank"])
        for sy in (-1, 1):
            mb.box((0.46, 0.08, 1.17), (0, sy * 0.52, -0.615), m["concrete_tank"])
        mb.box((0.62, 1.12, 0.08), (0, 0, -1.16), m["concrete_tank"])
        stub = mb.cylinder(0.17, 0.25, 12, (0, 0, 0), m["pvc_solid"], smooth=False)
        mb.transform_last(stub, Matrix.Translation((0, -0.5, -1.0)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
        return mb.to_mesh("storm_drain")
    mesh_object(name + "_grate", cached("storm_drain", build), parent=root)
    return root


def build_drain_pipe(name="drain_pipe", start=(0, -3.5, -1.0), end=(0, 3.5, -1.0), parent=None):
    """Pipe between two Blender points; origin at the midpoint. Default: 7 m along Y.
    <name>_flow is a glowing core whose UV v runs from start (0) to end (1)."""
    m = M()
    s, e = Vector(start), Vector(end)
    mid = (s + e) / 2
    d = (e - s).normalized()
    mb = MeshBuilder()
    mb.tube([s - mid, e - mid], 0.15, 12, m["pvc"])
    for p in (s - mid + d * 0.15, e - mid - d * 0.15):
        mb.tube([p - d * 0.12, p + d * 0.12], 0.18, 12, m["pvc_solid"], smooth=False)
    obj = mesh_object(name, mb.to_mesh(name), loc=mid, parent=parent)
    fb = MeshBuilder()
    fb.tube([s - mid, e - mid], 0.07, 6, m["drain_flow"], smooth=False)
    fm = fb.to_mesh(name + "_flow")
    path_uv(fm, [s - mid, e - mid])
    mesh_object(name + "_flow", fm, parent=obj)
    return obj
