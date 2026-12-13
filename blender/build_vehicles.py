"""Cars and pedestrian figures. Front faces -Y (glTF +Z).

Cars: origin = centre of the footprint on the road; wheels are separate nodes with their origin on the axle.
"""
import math

from mathutils import Matrix

from build_lib import MeshBuilder, cached, empty, material, mesh_object

CAR_COLORS = {"white": "#f2f2f2", "orange": "#f07a2a", "red": "#d7262b", "blue": "#5aa0d8", "yellow": "#f2c230",
              "suv_white": "#ededed"}

CARS = {  # length, width, wheel radius, wheel y, body / cabin / roof side profiles (y, z), lamp z
    "car_sedan": dict(L=4.5, W=1.8, r=0.33, wy=1.38, lamp_z=0.72,
                      body=[(-2.25, 0.3), (2.25, 0.3), (2.25, 0.8), (2.0, 0.93), (-1.95, 0.93), (-2.25, 0.74)],
                      cabin=[(-1.3, 0.93), (1.45, 0.93), (0.85, 1.4), (-0.45, 1.42)],
                      roof=[(-0.47, 1.4), (0.87, 1.4), (0.83, 1.45), (-0.42, 1.45)]),
    "car_hatchback": dict(L=4.0, W=1.75, r=0.32, wy=1.25, lamp_z=0.76,
                          body=[(-2.0, 0.3), (2.0, 0.3), (2.0, 0.88), (1.9, 0.97), (-1.7, 0.97), (-2.0, 0.78)],
                          cabin=[(-1.05, 0.97), (1.85, 0.97), (1.7, 1.44), (-0.2, 1.46)],
                          roof=[(-0.23, 1.44), (1.72, 1.44), (1.68, 1.5), (-0.18, 1.5)]),
    "car_suv": dict(L=4.6, W=1.9, r=0.38, wy=1.42, lamp_z=0.88, rails=True,
                    body=[(-2.3, 0.38), (2.3, 0.38), (2.3, 1.0), (2.2, 1.08), (-1.95, 1.08), (-2.3, 0.94)],
                    cabin=[(-1.35, 1.08), (2.15, 1.08), (2.08, 1.62), (-0.55, 1.64)],
                    roof=[(-0.6, 1.62), (2.1, 1.62), (2.06, 1.7), (-0.5, 1.7)]),
}


def prism(mb, prof, hw_bottom, hw_top, mat):
    """Extrude a convex (y, z) side profile across X; half width tapers from bottom to top."""
    zs = [z for _, z in prof]
    z0, z1 = min(zs), max(zs)
    n = len(prof)
    verts = []
    for sx in (-1, 1):
        for y, z in prof:
            t = (z - z0) / (z1 - z0 or 1)
            verts.append((sx * (hw_bottom + (hw_top - hw_bottom) * t), y, z))
    faces = [tuple(range(n)), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return mb.add_faces(verts, faces, mat)


def car_materials(variant):
    return {
        "paint": material(f"mat_car_paint_{variant}", CAR_COLORS[variant], rough=0.25, metal=0.2),
        "glass": material("mat_car_glass", "#26313c", rough=0.1, metal=0.2),
        "trim": material("mat_car_trim", "#202226", rough=0.6),
        "tyre": material("mat_tyre", "#1c1c1e", rough=0.9),
        "hub": material("mat_hub", "#c3c8cc", rough=0.3, metal=0.8),
        "head": material("mat_car_headlight", "#fffbe8", emit="#fff2c8", strength=5.0),
        "tail": material("mat_car_taillight", "#c4141c", emit="#ff2a2a", strength=3.0),
        "plate": material("mat_car_plate", "#f7f7f2", rough=0.5),
    }


def wheel_mesh(r):
    def build():
        c = car_materials("white")
        mb = MeshBuilder()
        mb.lathe([(r * 0.6, -0.11), (r * 0.95, -0.115), (r, -0.08), (r, 0.08), (r * 0.95, 0.115), (r * 0.6, 0.11)],
                 14, c["tyre"], cap_bottom=False, cap_top=False)
        mb.cylinder(r * 0.62, 0.2, 10, (0, 0, -0.1), c["hub"], smooth=False)
        mb.transform_last(list(mb.bm.faces), Matrix.Rotation(math.pi / 2, 4, "Y"))
        return mb.to_mesh(f"car_wheel_{int(r * 100)}")
    return cached(f"car_wheel_{int(r * 100)}", build)


def body_mesh(kind, variant):
    spec = CARS[kind]

    def build():
        c = car_materials(variant)
        L, W = spec["L"], spec["W"]
        mb = MeshBuilder()
        prism(mb, spec["body"], W / 2, W / 2 - 0.05, c["paint"])
        prism(mb, spec["cabin"], W / 2 - 0.1, W / 2 - 0.28, c["glass"])
        prism(mb, spec["roof"], W / 2 - 0.26, W / 2 - 0.3, c["paint"])
        zb = spec["body"][0][1]
        mb.box((W - 0.2, L - 0.5, zb - 0.12), (0, 0, 0.12 + (zb - 0.12) / 2), c["trim"])
        lz = spec["lamp_z"]
        for sx in (-1, 1):
            mb.box((0.36, 0.05, 0.12), (sx * (W / 2 - 0.3), -L / 2 - 0.01, lz), c["head"])
            mb.box((0.32, 0.05, 0.11), (sx * (W / 2 - 0.28), L / 2 + 0.01, lz + 0.02), c["tail"])
        for sy in (-1, 1):
            mb.box((0.5, 0.04, 0.12), (0, sy * (L / 2 + 0.01), zb + 0.18), c["plate"])
        mb.box((W - 0.9, 0.05, 0.14), (0, -L / 2 - 0.01, lz - 0.12), c["trim"])
        if spec.get("rails"):
            rz = spec["roof"][-1][1]
            for sx in (-1, 1):
                mb.box((0.05, 1.9, 0.06), (sx * (W / 2 - 0.34), 0.75, rz + 0.04), c["trim"])
        return mb.to_mesh(f"{kind}_{variant}_body")
    return cached(f"{kind}_{variant}_body", build)


def build_car(kind, variant, name=None, parent=None):
    """Car root at the footprint centre; children <name>_body and <name>_wheel_fl/fr/rl/rr."""
    spec = CARS[kind]
    name = name or kind
    root = empty(name, parent=parent)
    mesh_object(f"{name}_body", body_mesh(kind, variant), parent=root)
    wm = wheel_mesh(spec["r"])
    hw = spec["W"] / 2 - 0.12
    for tag, x, y in (("fl", hw, -spec["wy"]), ("fr", -hw, -spec["wy"]), ("rl", hw, spec["wy"]),
                      ("rr", -hw, spec["wy"])):
        mesh_object(f"{name}_wheel_{tag}", wm, loc=(x, y, spec["r"]), parent=root)
    return root


# ---------------------------------------------------------------- pedestrians

PEOPLE = {
    "boy_red_shirt": dict(h=1.3, shirt="#e23b3b", legs="#2f5fb3", long_legs=False, backpack=None, hair="#2b1d14"),
    "boy_backpack": dict(h=1.3, shirt="#d9572b", legs="#3e5f8a", long_legs=False, backpack="#2b3550", hair="#3a2418"),
    "girl_white": dict(h=1.3, shirt="#f5f5f0", legs="#2f5fb3", long_legs=False, backpack=None, hair="#3a2418",
                       long_hair=True),
    "adult_blue": dict(h=1.7, shirt="#3a7bd5", legs="#25282d", long_legs=True, backpack=None, hair="#1f1712"),
}


def person_mesh(variant):
    spec = PEOPLE[variant]

    def build():
        s = spec["h"] / 1.7
        kid = spec["h"] < 1.5
        skin = material("mat_skin", "#e8b48a", rough=0.6)
        shirt = material(f"mat_shirt_{variant}", spec["shirt"], rough=0.7)
        legs = material(f"mat_legs_{variant}", spec["legs"], rough=0.7)
        hair = material(f"mat_hair_{variant}", spec["hair"], rough=0.8)
        shoe = material("mat_shoe", "#f2f2f2", rough=0.6)
        mb = MeshBuilder()
        for sx in (-1, 1):
            x = sx * 0.085 * s
            mb.box((0.11 * s, 0.2 * s, 0.07 * s), (x, -0.03 * s, 0.035 * s), shoe)
            if spec["long_legs"]:
                mb.cylinder(0.07 * s, 0.78 * s, 8, (x, 0, 0.07 * s), legs, r_top=0.08 * s)
            else:
                mb.cylinder(0.06 * s, 0.5 * s, 8, (x, 0, 0.07 * s), skin, r_top=0.065 * s)
                mb.cylinder(0.085 * s, 0.3 * s, 8, (x, 0, 0.55 * s), legs, r_top=0.09 * s)
        mb.lathe([(0.15 * s, 0.82 * s), (0.17 * s, 1.0 * s), (0.19 * s, 1.3 * s), (0.12 * s, 1.4 * s)], 10, shirt,
                 scale_xy=(1.0, 0.65))
        for sx in (-1, 1):
            mb.tube([(sx * 0.2 * s, 0, 1.32 * s), (sx * 0.24 * s, 0, 1.12 * s)], 0.055 * s, 6, shirt)
            mb.tube([(sx * 0.24 * s, 0, 1.12 * s), (sx * 0.25 * s, -0.03 * s, 0.84 * s)], 0.045 * s, 6, skin)
        head_r = (0.15 if kid else 0.12) * s / (0.9 if kid else 1.0)
        hz = 1.4 * s + head_r * 0.95
        mb.cylinder(0.05 * s, 0.08 * s, 6, (0, 0, 1.38 * s), skin)
        mb.ico(head_r, (0, 0, hz), skin, subdiv=2, smooth=True)
        mb.ico(head_r * 1.05, (0, 0.02 * s, hz + head_r * 0.25), hair, subdiv=2, scale=(1, 1, 0.75), smooth=True)
        if spec.get("long_hair"):
            mb.box((head_r * 1.6, head_r * 0.6, head_r * 1.5), (0, head_r * 0.6, hz - head_r * 0.4), hair)
        if spec["backpack"]:
            bag = material(f"mat_backpack_{variant}", spec["backpack"], rough=0.6)
            mb.box((0.28 * s, 0.16 * s, 0.34 * s), (0, 0.18 * s, 1.12 * s), bag)
        return mb.to_mesh(f"pedestrian_{variant}")
    return cached(f"pedestrian_{variant}", build)


def build_pedestrian(variant, name="pedestrian", parent=None):
    return mesh_object(name, person_mesh(variant), parent=parent)
