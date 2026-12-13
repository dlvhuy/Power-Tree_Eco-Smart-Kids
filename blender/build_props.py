"""Street props: road, crosswalk, sidewalk, piezo tile, lamp, trees, planters, bench, median, ground.

Blender Z-up, metres, front = -Y. Origin = bottom centre unless noted.
"""
import math
import random

from mathutils import Vector

from build_lib import MeshBuilder, cached, empty, make_texture, material, mesh_object, metric_uv, path_uv

TAU = 2 * math.pi


def P():
    return {
        "asphalt": material("mat_asphalt", "#3c3f44", rough=0.75),
        "paint": material("mat_road_paint", "#f4f2ea", rough=0.6),
        "curb": material("mat_curb", "#d9d2c6", rough=0.8),
        "curb_white": material("mat_curb_white", "#f1efe9", rough=0.7),
        "grass": material("mat_grass", "#5fae32", rough=0.95),
        "soil": material("mat_soil", "#6b4b2e", rough=1.0),
        "piezo": material("mat_piezo_glow", "#7fe3e0", rough=0.3, emit="#7fe3e0", strength=1.5),
        "piezo_frame": material("mat_piezo_frame", "#33363b", rough=0.6, metal=0.3),
        "cable": material("mat_piezo_cable", "#f2c12e", rough=0.5, emit="#ffc928", strength=0.8),
        "pole": material("mat_lamp_pole", "#4a4e54", rough=0.45, metal=0.6),
        "lamp_light": material("mat_lamp_light", "#ffe6a8", emit="#ffc35c", strength=12.0),
        "bark": material("mat_bark", "#6e5a48", rough=0.9),
        "foliage_a": material("mat_foliage_a", "#4fae2e", rough=0.85),
        "foliage_b": material("mat_foliage_b", "#7dcb3f", rough=0.85),
        "foliage_c": material("mat_foliage_c", "#3d9426", rough=0.85),
        "planter": material("mat_planter", "#c9c6c0", rough=0.8),
        "fl_pink": material("mat_flower_pink", "#ff7fb0", rough=0.7),
        "fl_red": material("mat_flower_red", "#e8413c", rough=0.7),
        "fl_orange": material("mat_flower_orange", "#ff9a2e", rough=0.7),
        "fl_purple": material("mat_flower_purple", "#a066d8", rough=0.7),
        "fern": material("mat_fern", "#4e9a32", rough=0.8, double_sided=True),
        "bench_wood": material("mat_bench_wood", "#b86a32", rough=0.6),
        "bench_metal": material("mat_bench_metal", "#3b3f45", rough=0.5, metal=0.6),
        "ground": material("mat_ground", "#e3d5ba", rough=0.95),
        "board": material("mat_board_wood", "#c79a62", rough=0.6),
    }


# ---------------------------------------------------------------- road, crosswalk, sidewalk, piezo

def build_road_segment(name="road_segment", parent=None):
    """7 x 10 m carriageway, 2 lanes. Origin on the asphalt SURFACE (layout y=0 = road surface)."""
    p = P()

    def build():
        mb = MeshBuilder()
        mb.box((7.0, 10.0, 0.05), (0, 0, -0.025), p["asphalt"])
        for x in (-3.3, 3.3):
            mb.box((0.15, 10.0, 0.006), (x, 0, 0.003), p["paint"])
        for y in (-2.5, 2.5):
            mb.box((0.15, 3.0, 0.006), (0, y, 0.003), p["paint"])
        return mb.to_mesh("road_segment")
    root = empty(name, parent=parent)
    mesh_object(name + "_mesh", cached("road_segment", build), parent=root)
    return root


def build_crosswalk(name="crosswalk", parent=None):
    """7 x 3 m zebra: 0.5 m stripes, 0.5 m gaps, parallel to traffic."""
    p = P()

    def build():
        mb = MeshBuilder()
        for i in range(7):
            mb.box((0.5, 3.0, 0.02), (-3.0 + i, 0, 0.01), p["paint"])
        return mb.to_mesh("crosswalk")
    root = empty(name, parent=parent)
    mesh_object(name + "_mesh", cached("crosswalk", build), parent=root)
    return root


def paver_texture():
    rng = random.Random(3)
    shades = [rng.uniform(-0.035, 0.035) for _ in range(64)]

    def px(x, y):
        row = y // 32
        off = 32 if row % 2 else 0
        col = (x + off) // 64
        if y % 32 < 2 or (x + off) % 64 < 2:
            return (0.60, 0.57, 0.53)
        s = shades[(row * 5 + col) % 64]
        return (0.80 + s, 0.77 + s, 0.72 + s)
    return make_texture("paver.png", 256, px)


def build_sidewalk(name="sidewalk", parent=None):
    """4 x 10 m, 0.18 m high, staggered block pavers, curbs on both long edges."""
    p = P()

    def build():
        pav = material("mat_paver", "#ffffff", rough=0.85, image=paver_texture())
        mb = MeshBuilder()
        mb.box((3.6, 10.0, 0.16), (0, 0, 0.08), pav)
        for x in (-1.9, 1.9):
            mb.box((0.2, 10.0, 0.18), (x, 0, 0.09), p["curb"])
        mesh = mb.to_mesh("sidewalk")
        metric_uv(mesh, 1.6, 0, 1)
        return mesh
    root = empty(name, parent=parent)
    mesh_object(name + "_mesh", cached("sidewalk", build), parent=root)
    return root


def build_piezo_tile(name="piezo_tile_01", parent=None):
    """1 x 1 x 0.05 m tile; glowing top uses mat_piezo_glow. Origin bottom centre."""
    p = P()

    def build():
        mb = MeshBuilder()
        mb.box((1.0, 1.0, 0.04), (0, 0, 0.02), p["piezo_frame"])
        mb.box((0.86, 0.86, 0.012), (0, 0, 0.044), p["piezo"])
        mb.tube([(0.5, 0.2, 0.02), (0.6, 0.22, 0.0), (0.66, 0.3, -0.12)], 0.015, 5, p["cable"])
        return mb.to_mesh("piezo_tile")
    return mesh_object(name, cached("piezo_tile", build), parent=parent)


def build_piezo_cable(name, points, parent=None):
    """Underground yellow cable from a piezo cluster to the tree base; UV v runs 0 -> 1 toward the tree."""
    p = P()
    mb = MeshBuilder()
    mb.tube(points, 0.04, 6, p["cable"], smooth=False)
    mesh = mb.to_mesh(name)
    path_uv(mesh, points)
    return mesh_object(name, mesh, parent=parent)


# ---------------------------------------------------------------- street lamp

def build_street_lamp(name="street_lamp", head_name="lamp_head_01", parent=None):
    """6 m pole, short curved arm reaching 1.4 m toward the front (-Y)."""
    p = P()

    def pole():
        mb = MeshBuilder()
        mb.cylinder(0.2, 0.35, 8, (0, 0, 0), p["pole"], smooth=False, r_top=0.15)
        mb.cylinder(0.1, 5.4, 10, (0, 0, 0.35), p["pole"], r_top=0.075)
        mb.cylinder(0.11, 0.18, 10, (0, 0, 2.4), p["pole"], smooth=False)
        mb.tube([(0, 0, 5.6), (0, -0.25, 5.95), (0, -0.7, 6.05), (0, -1.2, 5.98)], 0.055, 8, p["pole"])
        return mb.to_mesh("street_lamp_pole")

    def head():
        mb = MeshBuilder()
        mb.lathe([(0.0, 0.09), (0.2, 0.08), (0.33, 0.03), (0.35, -0.02), (0.3, -0.04)], 16, p["pole"],
                 scale_xy=(0.62, 1.0), cap_bottom=False)
        mb.lathe([(0.0, -0.045), (0.3, -0.045)], 16, p["lamp_light"], scale_xy=(0.62, 1.0), cap_bottom=False,
                 cap_top=False)
        return mb.to_mesh("lamp_head")
    root = empty(name, parent=parent)
    mesh_object(name + "_pole", cached("street_lamp_pole", pole), parent=root)
    mesh_object(head_name, cached("lamp_head", head), loc=(0, -1.3, 5.95), parent=root)
    return root


# ---------------------------------------------------------------- vegetation

def build_roadside_tree(name="roadside_tree", variant=0, parent=None):
    """3.6 m wide, 5.5 m tall model tree with a stone-edged pit."""
    p = P()

    def build():
        rng = random.Random(11 + variant)
        mb = MeshBuilder()
        mb.box((1.2, 1.2, 0.06), (0, 0, 0.21), p["soil"])
        for sx, sy, w, d in ((0, -0.55, 1.3, 0.1), (0, 0.55, 1.3, 0.1), (-0.55, 0, 0.1, 1.1), (0.55, 0, 0.1, 1.1)):
            mb.box((w, d, 0.26), (sx, sy, 0.13), p["curb"])
        mb.tube([(0, 0, 0.2), (0.05, 0.02, 1.6), (-0.05, 0.0, 2.6), (0, 0, 3.4)], 0.13, 7, p["bark"],
                radii=[0.14, 0.11, 0.09, 0.07])
        mb.tube([(0.03, 0, 2.0), (0.6, 0.2, 2.8)], 0.06, 5, p["bark"])
        mb.tube([(-0.03, 0, 2.3), (-0.55, -0.3, 3.0)], 0.05, 5, p["bark"])
        mats = [p["foliage_a"], p["foliage_b"], p["foliage_c"]]
        blobs = [((0, 0, 4.25), 1.25)]
        for k in range(6):
            a = TAU * k / 6 + rng.uniform(-0.3, 0.3)
            blobs.append(((1.05 * math.cos(a), 1.05 * math.sin(a), 3.75 + rng.uniform(-0.25, 0.35)),
                          rng.uniform(0.7, 0.85)))
        for k in range(3):
            a = TAU * k / 3 + 0.5
            blobs.append(((0.55 * math.cos(a), 0.55 * math.sin(a), 4.75), 0.7))
        for c, r in blobs:
            mb.ico(r, c, mats[rng.randrange(3)], subdiv=1, jitter=0.12, rng=rng)
        return mb.to_mesh(f"roadside_tree_v{variant}")
    root = empty(name, parent=parent)
    mesh_object(name + "_mesh", cached(f"roadside_tree_v{variant}", build), parent=root)
    return root


def flower_clump(mb, rng, center, p, radius=0.35, n=6, z=0.0):
    cols = [p["fl_pink"], p["fl_red"], p["fl_orange"], p["fl_purple"]]
    mb.ico(radius, (center[0], center[1], z + radius * 0.5), p["foliage_a"], subdiv=1, scale=(1, 1, 0.7),
           jitter=0.15, rng=rng)
    col = rng.choice(cols)
    for _ in range(n):
        a, r = rng.uniform(0, TAU), rng.uniform(0, radius * 0.9)
        mb.ico(0.07, (center[0] + r * math.cos(a), center[1] + r * math.sin(a), z + radius * 0.75 + rng.uniform(0, 0.12)),
               col if rng.random() < 0.8 else rng.choice(cols), subdiv=0)


def fern(mb, rng, center, p, size=0.6, z=0.0):
    k = rng.randint(6, 8)
    for i in range(k):
        a = TAU * i / k + rng.uniform(-0.2, 0.2)
        L = size * rng.uniform(0.8, 1.2)
        ca, sa = math.cos(a), math.sin(a)
        base = Vector((center[0], center[1], z))
        tip = base + Vector((ca * L, sa * L, L * 0.35))
        mid = base + Vector((ca * L * 0.5, sa * L * 0.5, L * 0.55))
        side = Vector((-sa, ca, 0)) * 0.09
        mb.add_faces([base, mid + side, tip, mid - side], [(0, 1, 2, 3)], p["fern"])


def build_shrub_flower(name="shrub_flower", parent=None):
    """1.8 x 0.8 x 0.9 m concrete planter with shrubs and flowers."""
    p = P()

    def build():
        rng = random.Random(5)
        mb = MeshBuilder()
        mb.box((1.8, 0.8, 0.45), (0, 0, 0.225), p["planter"])
        mb.box((1.66, 0.66, 0.02), (0, 0, 0.45), p["soil"])
        for x in (-0.55, 0.0, 0.55):
            flower_clump(mb, rng, (x, 0.0), p, radius=0.32, n=7, z=0.42)
        return mb.to_mesh("shrub_flower")
    root = empty(name, parent=parent)
    mesh_object(name + "_mesh", cached("shrub_flower", build), parent=root)
    return root


def build_bench(name="bench", parent=None):
    """1.6 x 0.65 x 0.85 m, seat faces -Y."""
    p = P()

    def build():
        mb = MeshBuilder()
        for i in range(3):
            mb.box((1.6, 0.11, 0.04), (0, -0.2 + 0.13 * i, 0.45), p["bench_wood"])
        for i in range(2):
            mb.box((1.6, 0.04, 0.1), (0, 0.25, 0.6 + 0.14 * i), p["bench_wood"])
        for x in (-0.7, 0.7):
            mb.box((0.06, 0.55, 0.05), (x, 0.0, 0.41), p["bench_metal"])
            mb.box((0.06, 0.06, 0.42), (x, -0.22, 0.21), p["bench_metal"])
            mb.box((0.06, 0.06, 0.85), (x, 0.25, 0.425), p["bench_metal"])
            mb.box((0.06, 0.5, 0.04), (x, 0.0, 0.64), p["bench_metal"])
        return mb.to_mesh("bench")
    root = empty(name, parent=parent)
    mesh_object(name + "_mesh", cached("bench", build), parent=root)
    return root


# ---------------------------------------------------------------- median strip

def stadium(width, length, seg=12):
    r = width / 2
    half = length / 2 - r
    pts = []
    for i in range(seg + 1):
        a = math.pi + math.pi * i / seg
        pts.append((r * math.cos(a), -half + r * math.sin(a)))
    for i in range(seg + 1):
        a = math.pi * i / seg
        pts.append((r * math.cos(a), half + r * math.sin(a)))
    return pts


def build_median_strip(name="median_strip", keep_clear=(), parent=None):
    """9 x 50 m planted median, 0.35 m curb with white trim, rounded ends.

    keep_clear: list of (x, y, radius) in local coordinates where no plants are placed.
    """
    p = P()
    root = empty(name, parent=parent)
    W, L, H = 9.0, 50.0, 0.35
    outer = stadium(W, L)
    inner = stadium(W - 0.5, L - 0.5)
    n = len(outer)
    mb = MeshBuilder()
    verts = [(x, y, 0.0) for x, y in outer] + [(x, y, H) for x, y in outer] + \
            [(x, y, H) for x, y in inner] + [(x, y, H - 0.05) for x, y in inner]
    side = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    top = [(n + i, n + (i + 1) % n, 2 * n + (i + 1) % n, 2 * n + i) for i in range(n)]
    inner_wall = [(2 * n + i, 2 * n + (i + 1) % n, 3 * n + (i + 1) % n, 3 * n + i) for i in range(n)]
    mb.add_faces(verts, side, p["curb"])
    mb.add_faces(verts, top, p["curb_white"])
    mb.add_faces(verts, inner_wall, p["curb"])
    mb.add_faces([(x, y, H - 0.05) for x, y in inner], [tuple(range(n))], p["grass"])
    mb.to_object(name + "_curb", parent=root)

    rng = random.Random(21)
    pb = MeshBuilder()

    def clear(x, y, pad=0.0):
        return all(math.hypot(x - cx, y - cy) > r + pad for cx, cy, r in keep_clear)

    placed = 0
    tries = 0
    while placed < 320 and tries < 8000:
        tries += 1
        x = rng.uniform(-3.9, 3.9)
        y = rng.uniform(-L / 2 + 2.5, L / 2 - 2.5)
        if abs(x) < 1.0 and rng.random() < 0.7:
            continue
        if not clear(x, y, 0.3):
            continue
        if rng.random() < 0.45:
            fern(pb, rng, (x, y), p, size=rng.uniform(0.45, 0.75), z=H - 0.05)
        else:
            flower_clump(pb, rng, (x, y), p, radius=rng.uniform(0.25, 0.4), n=5, z=H - 0.05)
        placed += 1
    pb.to_object(name + "_plants", parent=root)
    return root


# ---------------------------------------------------------------- ground board

def build_ground_base(name="ground_base", x_half=30.0, y_range=(-15.0, 45.0), median=(16.0, 50.0), parent=None):
    """Diorama board; top at -0.05 under the asphalt, infill to 0 under sidewalks, lots and the median (centre y, length)."""
    p = P()
    root = empty(name, parent=parent)
    y0, y1 = y_range
    mb = MeshBuilder()
    mb.box((2 * x_half, y1 - y0, 0.45), (0, (y0 + y1) / 2, -0.275), p["board"])
    for sx in (-1, 1):
        mb.box((x_half - 11.5, y1 - y0, 0.05), (sx * (11.5 + x_half) / 2, (y0 + y1) / 2, -0.025), p["ground"])
    mb.box((9.0, median[1], 0.05), (0, median[0], -0.025), p["asphalt"])
    front, back = median[0] - median[1] / 2, median[0] + median[1] / 2
    for ya, yb in ((y0, front), (back, y1)):
        if yb > ya:
            mb.box((9.0, yb - ya, 0.05), (0, (ya + yb) / 2, -0.025), p["asphalt"])
    mb.to_object(name + "_mesh", parent=root)
    return root
