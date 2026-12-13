"""Modern 2-3 storey buildings and the shop sign. Front faces -Y, origin bottom centre."""
import math
import random

import bpy

from build_lib import MeshBuilder, empty, material, mesh_object

# per floor: (x offset, y offset, width, depth); the front face is at y_off - depth / 2
BUILDINGS = {
    "building_a": dict(floor_h=3.8, parapet=1.1, floors=[(0, 0, 14, 11), (0, 0, 14, 11), (-1.5, 1.2, 11, 8.6)],
                       balconies=[(1, -7.0, -2.9, 1.4)], cladding=(1, 4.6, 6.6), storefront=True),
    "building_b": dict(floor_h=3.8, parapet=0.9, floors=[(0, 0, 12, 10), (0.6, 0.4, 10.8, 9.2)],
                       balconies=[(1, -5.4, 2.2, 1.3)], cladding=(1, 2.6, 5.8), storefront=False),
    "building_c": dict(floor_h=3.6, parapet=1.2, floors=[(0, 0, 12, 10), (0.9, -0.6, 10.6, 9.0), (-0.9, 0.5, 10.0, 8.6)],
                       balconies=[(1, -4.2, 4.1, 1.2), (2, -2.6, 4.6, 1.0)], cladding=(0, -6.0, -3.8),
                       storefront=False, charcoal=True),
}


def B():
    return {
        "wall": material("mat_wall_white", "#fbfaf7", rough=0.7),
        "wall_alt": material("mat_wall_light_grey", "#dcdad5", rough=0.7),
        "frame": material("mat_frame_grey", "#373a40", rough=0.5),
        "charcoal": material("mat_wall_charcoal", "#3d4046", rough=0.7),
        "wood": material("mat_wood_cladding", "#b8763e", rough=0.6),
        "window": material("mat_window_light", "#ffdca0", rough=0.15, emit="#ffbf5e", strength=2.4),
        "rail": material("mat_glass_rail", "#cfe9ef", rough=0.05, alpha=0.38, double_sided=True),
        "pot": material("mat_pot", "#9a8f84", rough=0.7),
        "plant_a": material("mat_foliage_a", "#4fae2e", rough=0.85),
        "plant_b": material("mat_foliage_b", "#7dcb3f", rough=0.85),
        "plant_c": material("mat_foliage_c", "#3d9426", rough=0.85),
        "trunk": material("mat_bark", "#6e5a48", rough=0.9),
        "deck": material("mat_roof_deck", "#d8d2c6", rough=0.85),
    }


def potted_plant(mb, b, rng, x, y, z, size):
    """Planter pot standing on z with a leafy plant; size is the pot width."""
    mb.box((size, size, size * 0.9), (x, y, z + size * 0.45), b["pot"])
    leaves = [b["plant_a"], b["plant_b"], b["plant_c"]]
    mb.ico(size * 0.8, (x, y, z + size * 1.45), rng.choice(leaves), subdiv=1, scale=(1, 1, 1.3), jitter=0.18, rng=rng)
    mb.ico(size * 0.5, (x + size * 0.3, y - size * 0.2, z + size * 2.15), rng.choice(leaves), subdiv=1, jitter=0.2,
           rng=rng)


def planter_row(mb, b, rng, x0, x1, y, z):
    """Long planter box along a roof edge, planted with shrubs."""
    mb.box((x1 - x0, 0.7, 0.5), ((x0 + x1) / 2, y, z + 0.25), b["wood"])
    n = max(2, int((x1 - x0) / 0.9))
    for k in range(n):
        x = x0 + (x1 - x0) * (k + 0.5) / n
        mb.ico(rng.uniform(0.45, 0.6), (x, y + rng.uniform(-0.1, 0.1), z + 0.75),
               rng.choice([b["plant_a"], b["plant_b"], b["plant_c"]]), subdiv=1, scale=(1, 1, 1.2), jitter=0.18,
               rng=rng)


def build_building(kind, name=None, window_name=None, parent=None):
    cfg = BUILDINGS[kind]
    name = name or kind
    window_name = window_name or f"building_window_{kind[-1]}"
    b = B()
    rng = random.Random(sum(map(ord, kind)))
    fh = cfg["floor_h"]
    root = empty(name, parent=parent)
    mb, wb = MeshBuilder(), MeshBuilder()
    floors = cfg["floors"]
    for i, (xo, yo, w, d) in enumerate(floors):
        z0 = i * fh
        front = yo - d / 2
        wall = b["charcoal"] if cfg.get("charcoal") and i == 1 else b["wall"]
        mb.box((w, d, fh - 0.25), (xo, yo, z0 + (fh - 0.25) / 2), wall)
        mb.box((w + 0.3, d + 0.3, 0.25), (xo, yo, z0 + fh - 0.125), b["frame"])
        mb.box((w - 0.1, d - 0.1, 0.03), (xo, yo, z0 + fh + 0.015), b["deck"])
        for k in range(3):  # back windows with sills
            bx = xo + w * (k - 1) * 0.3
            wb.box((w * 0.18, 0.06, fh * 0.55), (bx, yo + d / 2 + 0.02, z0 + 0.7 + fh * 0.275), b["window"])
            mb.box((w * 0.18 + 0.2, 0.12, 0.1), (bx, yo + d / 2 + 0.05, z0 + 0.65), b["frame"])
        # front glazing with mullions
        if i == 0 and cfg["storefront"]:
            gx0, gx1, gz0, gh = xo - w / 2 + 0.6, xo + w / 2 - 3.0, z0 + 0.1, fh - 0.7
        else:
            gx0, gx1, gz0, gh = xo - w / 2 + 0.8, xo + w / 2 - 0.8, z0 + 0.3, fh - 0.85
        cl = cfg["cladding"]
        if i >= cl[0] and cl[0] >= 0:
            if cl[1] > 0:
                gx1 = min(gx1, xo + cl[1] - 0.3)
            else:
                gx0 = max(gx0, xo + cl[2] + 0.3)
        gw = gx1 - gx0
        wb.box((gw, 0.06, gh), ((gx0 + gx1) / 2, front - 0.02, gz0 + gh / 2), b["window"])
        panes = max(2, int(gw / 1.6))
        for k in range(panes + 1):
            x = gx0 + gw * k / panes
            mb.box((0.09, 0.1, gh + 0.1), (x, front - 0.06, gz0 + gh / 2), b["frame"])
        for zf in (gz0, gz0 + gh):
            mb.box((gw + 0.3, 0.16, 0.16), ((gx0 + gx1) / 2, front - 0.08, zf), b["frame"])
        for xf in (gx0, gx1):
            mb.box((0.16, 0.16, gh + 0.16), (xf, front - 0.08, gz0 + gh / 2), b["frame"])
        # side windows
        for sx in (-1, 1):
            for k in (-1, 1):
                y = yo + k * d * 0.22
                wb.box((0.06, 1.5, fh * 0.5), (xo + sx * (w / 2 + 0.02), y, z0 + 0.8 + fh * 0.25), b["window"])
                mb.box((0.1, 1.6, 0.1), (xo + sx * (w / 2 + 0.05), y, z0 + 0.75), b["frame"])
        # setback terrace on the roof of the floor below
        if i > 0:
            pxo, pyo, pw, pd = floors[i - 1]
            if front - (pyo - pd / 2) > 0.6:
                fz = z0
                mb.box((pw, 0.04, 1.0), (pxo, pyo - pd / 2 + 0.1, fz + 0.5), b["rail"])
                mb.box((pw, 0.08, 0.08), (pxo, pyo - pd / 2 + 0.1, fz + 1.02), b["frame"])
                planter_row(mb, b, rng, pxo - pw / 2 + 0.6, pxo - pw / 2 + pw * 0.45, pyo - pd / 2 + 0.55, fz)
                potted_plant(mb, b, rng, pxo + pw * 0.3, pyo - pd / 2 + 0.6, fz, 0.55)
    # vertical wood cladding (slats)
    cl = cfg["cladding"]
    if cl[0] >= 0:
        xo, yo, w, d = floors[cl[0]]
        z0, z1 = cl[0] * fh, len(floors) * fh - 0.25
        front = min(f[1] - f[3] / 2 for f in floors[cl[0]:])
        x0, x1 = xo + min(cl[1], cl[2]), xo + max(cl[1], cl[2])
        mb.box((x1 - x0, 0.08, z1 - z0), ((x0 + x1) / 2, front - 0.03, (z0 + z1) / 2), b["frame"])
        n = int((x1 - x0) / 0.22)
        for k in range(n):
            x = x0 + (k + 0.5) * (x1 - x0) / n
            mb.box((0.12, 0.12, z1 - z0 - 0.1), (x, front - 0.12, (z0 + z1) / 2), b["wood"])
    # balconies: dark slab with wood soffit, glass railing with a dark handrail, potted plants
    for fl, bx0, bx1, depth in cfg["balconies"]:
        xo, yo, w, d = floors[fl]
        front = yo - d / 2
        z0 = fl * fh
        x0, x1 = xo + min(bx0, bx1), xo + max(bx0, bx1)
        cx, cy = (x0 + x1) / 2, front - depth / 2
        mb.box((x1 - x0, depth, 0.22), (cx, cy, z0 + 0.11), b["frame"])
        mb.box((x1 - x0 - 0.1, depth - 0.1, 0.04), (cx, cy - 0.02, z0 - 0.02), b["wood"])
        mb.box((x1 - x0, 0.05, 1.05), (cx, front - depth + 0.05, z0 + 0.74), b["rail"])
        mb.box((x1 - x0 + 0.06, 0.1, 0.07), (cx, front - depth + 0.05, z0 + 1.28), b["frame"])
        for sx in (x0, x1):
            mb.box((0.05, depth, 1.05), (sx, cy, z0 + 0.74), b["rail"])
            mb.box((0.07, depth, 0.07), (sx, cy, z0 + 1.28), b["frame"])
        n = max(2, int((x1 - x0) / 1.6))
        for k in range(n):
            px = x0 + (x1 - x0) * (k + 0.5) / n
            potted_plant(mb, b, rng, px, front - depth + 0.4, z0 + 0.22, 0.42)
    # parapet and roof garden on the top floor
    xo, yo, w, d = floors[-1]
    ztop = len(floors) * fh
    ph = cfg["parapet"]
    for sy in (-1, 1):
        mb.box((w, 0.18, ph), (xo, yo + sy * (d / 2 - 0.09), ztop + ph / 2), b["wall"])
    for sx in (-1, 1):
        mb.box((0.18, d - 0.36, ph), (xo + sx * (w / 2 - 0.09), yo, ztop + ph / 2), b["wall"])
    front = yo - d / 2
    mb.box((w * 0.45, 0.08, 1.0), (xo + w * 0.22, front - 0.02, ztop + ph + 0.5), b["rail"])
    planter_row(mb, b, rng, xo - w / 2 + 0.5, xo + w / 2 - 0.5, front + 0.6, ztop)
    planter_row(mb, b, rng, xo - w / 2 + 0.5, xo - 0.5, yo + d / 2 - 0.6, ztop)
    for k in range(2):
        tx, ty = xo + w * (0.3 - 0.55 * k), yo + d * 0.1
        mb.cylinder(0.1, 1.2, 6, (tx, ty, ztop), b["trunk"], smooth=False)
        mb.ico(1.0, (tx, ty, ztop + 1.8), rng.choice([b["plant_a"], b["plant_c"]]), subdiv=1, scale=(1, 1, 1.15),
               jitter=0.18, rng=rng)
        mb.box((1.0, 1.0, 0.5), (tx, ty, ztop + 0.25), b["wood"])
    # entrance door + canopy on the ground floor
    xo, yo, w, d = floors[0]
    front = yo - d / 2
    dx = xo + w / 2 - 1.8
    wb.box((2.0, 0.06, 2.7), (dx, front - 0.02, 1.35), b["window"])
    for xf in (dx - 1.05, dx, dx + 1.05):
        mb.box((0.12, 0.14, 2.8), (xf, front - 0.07, 1.4), b["frame"])
    mb.box((2.8, 1.4, 0.16), (dx, front - 0.7, 3.0), b["frame"])
    mb.box((2.7, 1.3, 0.03), (dx, front - 0.7, 2.91), b["wood"])
    mb.to_object(name + "_body", parent=root)
    wb.to_object(window_name, parent=root)
    return root


def text_mesh(text, size, extrude):
    curve = bpy.data.curves.new("tmp_text", "FONT")
    curve.body = text
    curve.size = size
    curve.extrude = extrude
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    obj = bpy.data.objects.new("tmp_text", curve)
    bpy.context.scene.collection.objects.link(obj)
    dg = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)
    return mesh


def build_fpt_sign(name="fpt_sign", parent=None):
    """4.9 x 1.9 x 0.2 m sign of three tilted tiles (F blue, P orange, T green). Origin bottom centre."""
    tiles = [("F", "#1f5fb0", -1.6), ("P", "#f27a1a", 0.0), ("T", "#3ba33b", 1.6)]
    white = material("mat_sign_letter", "#ffffff", rough=0.4, emit="#ffffff", strength=0.6)
    root = empty(name, parent=parent)
    for letter, col, x in tiles:
        bg = material(f"mat_sign_{letter.lower()}", col, rough=0.35, emit=col, strength=0.35)
        mb = MeshBuilder()
        mb.box((1.5, 0.14, 1.72), (0, 0.0, 0.0), white)
        mb.box((1.38, 0.16, 1.6), (0, -0.01, 0.0), bg)
        tile = mb.to_object(f"{name}_{letter.lower()}", loc=(x, 0, 0.96), parent=root)
        tile.rotation_euler = (0, math.radians(-8), 0)
        tm = text_mesh(letter, 1.3, 0.03)
        tm.materials.append(white)
        letter_obj = mesh_object(f"{name}_{letter.lower()}_letter", tm, loc=(0, -0.12, 0.0), parent=tile)
        letter_obj.rotation_euler = (math.radians(90), 0, 0)
    return root
