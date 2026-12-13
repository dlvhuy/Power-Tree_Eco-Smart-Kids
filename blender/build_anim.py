"""Demo videos of the Power Tree animations and their states (see ANIMATION.md).

Scenarios (first argument after `--`):
  energy    cars on the piezo tiles, solar leaves, pump, bags and mist (20 s)
  daynight  blue sky and sun, sunset, night with moon, stars and street lamps (24 s)
  flood     rain, the roads flood, storm drains fill the underground tank, the tree pumps it up (24 s)

Run from the repository root (writes JPEG frames; encode them with ffmpeg, see ANIMATION.md):
  blender --background --factory-startup --python blender/build_anim.py --python-exit-code 1 -- <scenario> <frames_dir>
Option: --frames 72,240 renders only those frames (for checks).
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

import build_city as bc  # noqa: E402
import build_objects as bo  # noqa: E402
import build_render as br  # noqa: E402
from build_lib import reset_scene, rgb  # noqa: E402

FPS = 24
RES = (1280, 720)
SPEED = 7.0  # car speed, m/s
ROAD = (-46.0, 16.0)  # cars loop along z inside this range (glTF), hidden near the ends
ICON_LIFE = 1.4
# time each car crosses z = 6 (the front piezo cluster) at full speed, by layout order of car_01..07
CROSS_AT = [0.8, 1.7, 6.1, 2.6, 3.6, 5.2, 8.0]
# materials of the ground surfaces, faded for the "see through the ground" shot of the flood
XRAY_MATS = ["mat_board_wood", "mat_ground", "mat_asphalt", "mat_road_paint", "mat_grass", "mat_soil", "mat_paver",
             "mat_curb", "mat_curb_white", "mat_planter"]


def mix(a, b, u):
    if isinstance(a, (tuple, list)):
        return tuple(mix(x, y, u) for x, y in zip(a, b))
    return a + (b - a) * u


def keyed(t, keys):
    """Value at time t from [(time, value), ...], eased between keys."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            return mix(v0, v1, smooth((t - t0) / (t1 - t0)))
    return keys[-1][1]


def col(hex_):
    return tuple(rgb(hex_))


def smooth(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


def ease_out_back(u):
    c = 1.70158
    u -= 1
    return 1 + (c + 1) * u ** 3 + c * u ** 2


# ---------------------------------------------------------------- shaders

def unlit(name, color, alpha=1.0, object_alpha=False):
    """Emission mixed with transparency; alpha can follow the object's colour alpha (per-icon fading).
    Faded icons are dithered (they write depth, so the parts of an icon stack correctly); see-through HUD panels
    are blended, drawn after the opaque HUD text that sits in front of them."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*rgb(color), 1)
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    if object_alpha:
        info = nt.nodes.new("ShaderNodeObjectInfo")
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = alpha
        nt.links.new(info.outputs["Alpha"], mul.inputs[0])
        nt.links.new(mul.outputs[0], mix.inputs["Fac"])
    else:
        mix.inputs["Fac"].default_value = alpha
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    mat.surface_render_method = "BLENDED" if alpha < 1 and not object_alpha else "DITHERED"
    return mat


def flow_shader(mat, scale, sharpness, base, gain):
    """Bright bands scrolling along UV v. Returns (mapping node, gain value node) to drive per frame."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    uv = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type, wave.bands_direction, wave.wave_profile = "BANDS", "Y", "SIN"
    wave.inputs["Scale"].default_value = scale
    wave.inputs["Distortion"].default_value = 0.0
    sharp = nt.nodes.new("ShaderNodeMath")
    sharp.operation = "POWER"
    sharp.inputs[1].default_value = sharpness
    amount = nt.nodes.new("ShaderNodeValue")
    amount.outputs[0].default_value = gain
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY_ADD"
    mul.inputs[2].default_value = base
    nt.links.new(uv.outputs["UV"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs[0], wave.inputs["Vector"])
    nt.links.new(wave.outputs["Fac"], sharp.inputs[0])
    nt.links.new(sharp.outputs[0], mul.inputs[0])
    nt.links.new(amount.outputs[0], mul.inputs[1])
    nt.links.new(mul.outputs[0], bsdf.inputs["Emission Strength"])
    return mapping, amount


def object_glow(mat, color, base, gain):
    """Emission strength = base + gain * object colour red, so each object can glow on its own."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Emission Color"].default_value = (*rgb(color), 1)
    info = nt.nodes.new("ShaderNodeObjectInfo")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY_ADD"
    mul.inputs[1].default_value = gain
    mul.inputs[2].default_value = base
    nt.links.new(info.outputs["Color"], sep.inputs[0])
    nt.links.new(sep.outputs[0], mul.inputs[0])
    nt.links.new(mul.outputs[0], bsdf.inputs["Emission Strength"])


# ---------------------------------------------------------------- icons

def icon_mesh(name, bg, plus, bolt):
    """'+ bolt' badge in the XY plane facing +Z, about 1.5 x 0.8 m."""
    bm = bmesh.new()

    def poly(pts, z, mat_index):
        f = bm.faces.new([bm.verts.new((x, y, z)) for x, y in pts])
        f.material_index = mat_index

    pill = []
    for k in range(24):
        a = math.pi / 2 + math.pi * k / 23
        pill.append((-0.36 + 0.4 * math.cos(a), 0.4 * math.sin(a)))
    for k in range(24):
        a = -math.pi / 2 + math.pi * k / 23
        pill.append((0.36 + 0.4 * math.cos(a), 0.4 * math.sin(a)))
    poly(pill, 0.0, 0)
    w, t = 0.2, 0.065
    poly([(-0.36 - w, -t), (-0.36 + w, -t), (-0.36 + w, t), (-0.36 - w, t)], 0.01, 1)
    poly([(-0.36 - t, -w), (-0.36 + t, -w), (-0.36 + t, w), (-0.36 - t, w)], 0.02, 1)
    s = 0.62
    bolt_pts = [(0.10, 0.50), (-0.20, -0.04), (-0.01, -0.04), (-0.12, -0.50), (0.22, 0.10), (0.03, 0.10)]
    poly([(0.33 + x * s, y * s) for x, y in bolt_pts], 0.02, 2)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for mat in (bg, plus, bolt):
        mesh.materials.append(mat)
    return mesh


class IconPool:
    def __init__(self, name, mesh, count, size):
        self.objs = []
        for k in range(count):
            obj = bpy.data.objects.new(f"{name}_{k:02d}", mesh)
            bpy.context.scene.collection.objects.link(obj)
            obj.hide_render = True
            self.objs.append(obj)
        self.live = []  # (obj, start time, base position)
        self.size = size

    def spawn(self, t, pos):
        used = {o for o, _, _ in self.live}
        free = next((o for o in self.objs if o not in used), None)
        if free is not None:
            self.live.append((free, t, Vector(pos)))

    def update(self, t, cam):
        keep = []
        for obj, t0, pos in self.live:
            u = (t - t0) / ICON_LIFE
            if u >= 1:
                obj.hide_render = True
                continue
            keep.append((obj, t0, pos))
            obj.hide_render = False
            obj.location = pos + Vector((0, 0, 2.2 * (1 - (1 - u) ** 3)))
            obj.rotation_euler = cam.rotation_euler
            obj.scale = (self.size * ease_out_back(min(1.0, u / 0.25)),) * 3
            obj.color = (1, 1, 1, 1.0 if u < 0.6 else 1 - (u - 0.6) / 0.4)
        self.live = keep


# ---------------------------------------------------------------- HUD

def hud_text(name, body, size, loc, mat, cam, align="LEFT"):
    curve = bpy.data.curves.new(name, "FONT")
    curve.body = body
    curve.size = size
    curve.align_x = align
    curve.font = load_font("C:/Windows/Fonts/segoeui.ttf")
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = cam
    obj.location = loc
    curve.materials.append(mat)
    return obj


def load_font(path):
    for f in bpy.data.fonts:
        if f.filepath == path:
            return f
    return bpy.data.fonts.load(path)


def hud_panel(name, x0, x1, y0, y1, mat, cam, z=-1.001):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], [], [(0, 1, 2, 3)])
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = cam
    obj.location = (0, 0, z)
    return obj


# ---------------------------------------------------------------- sky, sun, moon, rain, flood water

def sock(node, name, kind, out=False):
    return next(s for s in (node.outputs if out else node.inputs) if s.name == name and s.type == kind)


class Sky:
    """World: the camera sees a sky gradient with stars, everything else is lit by a separate ambient colour."""

    def __init__(self, scene):
        world = bpy.data.worlds.new("anim_sky")
        scene.world = world
        nt = world.node_tree
        nt.nodes.clear()
        n, link = nt.nodes.new, nt.links.new
        coord = n("ShaderNodeTexCoord")
        sep = n("ShaderNodeSeparateXYZ")
        link(coord.outputs["Generated"], sep.inputs[0])
        height = n("ShaderNodeMapRange")
        height.inputs["From Min"].default_value = -0.02
        height.inputs["From Max"].default_value = 0.45
        link(sep.outputs["Z"], height.inputs["Value"])
        self.horizon, self.zenith, self.amb_col = n("ShaderNodeRGB"), n("ShaderNodeRGB"), n("ShaderNodeRGB")
        grad = n("ShaderNodeMix")
        grad.data_type = "RGBA"
        link(height.outputs["Result"], sock(grad, "Factor", "VALUE"))
        link(self.horizon.outputs[0], sock(grad, "A", "RGBA"))
        link(self.zenith.outputs[0], sock(grad, "B", "RGBA"))
        vor = n("ShaderNodeTexVoronoi")
        vor.inputs["Scale"].default_value = 160
        link(coord.outputs["Generated"], vor.inputs["Vector"])
        dot = n("ShaderNodeMath")
        dot.operation = "LESS_THAN"
        dot.inputs[1].default_value = 0.07
        link(vor.outputs["Distance"], dot.inputs[0])
        twinkle = n("ShaderNodeMath")
        twinkle.operation = "MULTIPLY"
        link(dot.outputs[0], twinkle.inputs[0])
        link(sock(vor, "Color", "RGBA", out=True), twinkle.inputs[1])
        self.stars = n("ShaderNodeMath")
        self.stars.operation = "MULTIPLY"
        link(twinkle.outputs[0], self.stars.inputs[0])
        above = n("ShaderNodeMath")
        above.operation = "MULTIPLY"
        link(self.stars.outputs[0], above.inputs[0])
        link(height.outputs["Result"], above.inputs[1])
        add = n("ShaderNodeMix")
        add.data_type, add.blend_type = "RGBA", "ADD"
        link(above.outputs[0], sock(add, "Factor", "VALUE"))
        link(sock(grad, "Result", "RGBA", out=True), sock(add, "A", "RGBA"))
        sock(add, "B", "RGBA").default_value = (1, 1, 1, 1)
        sky_bg, amb_bg = n("ShaderNodeBackground"), n("ShaderNodeBackground")
        link(sock(add, "Result", "RGBA", out=True), sky_bg.inputs["Color"])
        link(self.amb_col.outputs[0], amb_bg.inputs["Color"])
        self.amb_strength = amb_bg.inputs["Strength"]
        path = n("ShaderNodeLightPath")
        pick = n("ShaderNodeMixShader")
        link(path.outputs["Is Camera Ray"], pick.inputs["Fac"])
        link(amb_bg.outputs[0], pick.inputs[1])
        link(sky_bg.outputs[0], pick.inputs[2])
        link(pick.outputs[0], n("ShaderNodeOutputWorld").inputs["Surface"])

    def set(self, zenith, horizon, stars, ambient, ambient_strength):
        self.zenith.outputs[0].default_value = (*zenith, 1)
        self.horizon.outputs[0].default_value = (*horizon, 1)
        self.stars.inputs[1].default_value = stars
        self.amb_col.outputs[0].default_value = (*ambient, 1)
        self.amb_strength.default_value = ambient_strength


def halo_material(name, color, alpha):
    """Soft round glow on a camera-facing plane (object coordinates -1..1)."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    n, link = nt.nodes.new, nt.links.new
    coord = n("ShaderNodeTexCoord")
    length = n("ShaderNodeVectorMath")
    length.operation = "LENGTH"
    link(coord.outputs["Object"], length.inputs[0])
    fall = n("ShaderNodeMath")
    fall.operation = "SUBTRACT"
    fall.use_clamp = True
    fall.inputs[0].default_value = 1.0
    link(length.outputs["Value"], fall.inputs[1])
    soft = n("ShaderNodeMath")
    soft.operation = "POWER"
    soft.inputs[1].default_value = 2.5
    link(fall.outputs[0], soft.inputs[0])
    amount = n("ShaderNodeMath")
    amount.operation = "MULTIPLY"
    amount.inputs[1].default_value = alpha
    link(soft.outputs[0], amount.inputs[0])
    em = n("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*rgb(color), 1)
    mixs = n("ShaderNodeMixShader")
    link(amount.outputs[0], mixs.inputs["Fac"])
    link(n("ShaderNodeBsdfTransparent").outputs[0], mixs.inputs[1])
    link(em.outputs[0], mixs.inputs[2])
    link(mixs.outputs[0], n("ShaderNodeOutputMaterial").inputs["Surface"])
    mat.surface_render_method = "BLENDED"
    return mat, amount.inputs[1], em.inputs["Color"]


class SkyBody:
    """Sun or moon: an unlit disc far away plus a glow plane, both placed along a direction each frame."""
    DIST = 380.0

    def __init__(self, name, radius, color, halo_color, halo_size, halo_alpha):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=radius)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        self.mat = unlit(f"mat_{name}", color)
        mesh.materials.append(self.mat)
        self.disc = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(self.disc)
        hm = bpy.data.meshes.new(name + "_halo")
        hm.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)])
        mat, self.halo_alpha, self.halo_color = halo_material(f"mat_{name}_halo", halo_color, halo_alpha)
        hm.materials.append(mat)
        self.halo = bpy.data.objects.new(name + "_halo", hm)
        bpy.context.scene.collection.objects.link(self.halo)
        self.halo.scale = (halo_size,) * 3
        self.base_alpha = halo_alpha

    def place(self, direction_gl, cam, visible=1.0, color=None):
        d = Vector(bo.gl2b(direction_gl)).normalized()
        pos = d * self.DIST
        self.disc.location = pos
        self.halo.location = pos - d * 2.0
        self.halo.rotation_euler = cam.rotation_euler
        shown = visible > 0.01 and d.z > -0.05
        self.disc.hide_render = self.halo.hide_render = not shown
        self.disc.scale = (max(visible, 1e-3),) * 3
        self.halo_alpha.default_value = self.base_alpha * visible
        if color is not None:
            next(n for n in self.mat.node_tree.nodes if n.type == "EMISSION").inputs["Color"].default_value = (*color, 1)
            self.halo_color.default_value = (*color, 1)


def rain_mesh(count=3600, seed=7):
    """Thin streaks in a box x -22..22, depth -34..26 (glTF z), height 0..24, facing the front cameras."""
    rng = random.Random(seed)
    verts, faces = [], []
    for k in range(count):
        x, y, z = rng.uniform(-22, 22), -rng.uniform(-34, 26), rng.uniform(0, 24)
        length, w = rng.uniform(0.6, 1.1), 0.018
        i = len(verts)
        verts += [(x - w, y, z), (x + w, y, z), (x + w + 0.12, y, z + length), (x - w + 0.12, y, z + length)]
        faces.append((i, i + 1, i + 2, i + 3))
    mesh = bpy.data.meshes.new("rain")
    mesh.from_pydata(verts, [], faces)
    return mesh


def water_surface(name):
    """Flood water over the roads and sidewalks (x -15.5..15.5, z -46..16 glTF), rippled by animated noise."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(-15.5, -16, 0), (15.5, -16, 0), (15.5, 46, 0), (-15.5, 46, 0)], [], [(0, 1, 2, 3)])
    mat = bpy.data.materials.new("mat_flood_water")
    nt = mat.node_tree
    n, link = nt.nodes.new, nt.links.new
    bsdf = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*rgb("#6a8ca3"), 1)
    bsdf.inputs["Roughness"].default_value = 0.25
    bsdf.inputs["Alpha"].default_value = 0.62
    bsdf.inputs["Emission Color"].default_value = (*rgb("#5d8fb3"), 1)
    bsdf.inputs["Emission Strength"].default_value = 0.15
    noise = n("ShaderNodeTexNoise")
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = 2.5
    bump = n("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    link(noise.outputs["Fac"], bump.inputs["Height"])
    link(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mat.surface_render_method = "BLENDED"
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj, noise.inputs["W"]


def bsdf_of(name):
    return next(n for n in bpy.data.materials[name].node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def set_xray(alpha):
    for name in XRAY_MATS:
        mat = bpy.data.materials.get(name)
        if mat is None:
            continue
        bsdf_of(name).inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED" if alpha < 0.999 else "DITHERED"


# ---------------------------------------------------------------- the show: city, effects, HUD

class Show:
    def __init__(self, lens):
        self.scene = scene = reset_scene()
        bc.build_city()
        br.setup_look(scene, RES)
        scene.render.fps = FPS
        scene.eevee.taa_render_samples = 64
        self.cam = cam = br.camera(scene, lens)
        cam.data.clip_start = 0.05
        cam.data.clip_end = 1000
        bpy.context.view_layer.update()

        O = bpy.data.objects
        self.tiles = sorted((o for o in O if o.name.startswith("piezo_tile_")), key=lambda o: o.name)
        self.tile_gl = [(o.location.x, -o.location.y) for o in self.tiles]  # glTF (x, z)
        self.rows = {}
        for i, (x, z) in enumerate(self.tile_gl):
            self.rows.setdefault((x < 0, abs(x) < 8.0, round(z, 1)), []).append(i)
        self.cars = []
        for n, spec in enumerate([s for k in ("car_sedan", "car_hatchback", "car_suv") for s in bc.instances(k)], 1):
            root = O[f"car_{n:02d}"]
            wheels = [c for c in root.children if "_wheel_" in c.name]
            self.cars.append(dict(root=root, x=spec["pos"][0], dir=1 if spec.get("rot_y_deg", 0) == 0 else -1,
                                  cross=CROSS_AT[n - 1], wheels=[(w, w.rotation_euler.x) for w in wheels]))
        self.leaves = sorted((o for o in O if o.name.startswith("solar_leaf_")), key=lambda o: o.name)
        self.sprays = sorted((o for o in O if o.name.startswith("mist_spray_")), key=lambda o: o.name)
        self.jets = sorted((o for o in O if o.name.startswith("fountain_jet_")), key=lambda o: o.name)
        self.bags = [O["water_bag_L"], O["water_bag_R"]]

        m = bpy.data.materials
        object_glow(m["mat_piezo_glow"], "#7fe3e0", 0.8, 9.0)
        object_glow(m["mat_solar_cell"], "#9fd8ff", 0.0, 2.5)
        self.pipe_map, self.pipe_amt = flow_shader(m["mat_pipe_water"], 4.0, 4.0, 0.3, 0.0)
        self.led_map, self.led_amt = flow_shader(m["mat_trunk_light"], 1.6, 6.0, 0.7, 5.0)
        bsdf_of("mat_mist").inputs["Alpha"].default_value = 0.3
        self.arrow = bsdf_of("mat_pipe_arrow").inputs["Emission Strength"]
        for o in self.tiles + self.leaves:
            o.color = (0, 0, 0, 1)

        piezo_icon = icon_mesh("icon_piezo", unlit("mat_icon_piezo_bg", "#0f3d4a", 1.0, True),
                               unlit("mat_icon_piezo_plus", "#7ff7e6", 1.0, True),
                               unlit("mat_icon_bolt", "#ffd83a", 1.0, True))
        solar_icon = icon_mesh("icon_solar", unlit("mat_icon_solar_bg", "#1b2f72", 1.0, True),
                               unlit("mat_icon_solar_plus", "#ffe680", 1.0, True), m["mat_icon_bolt"])
        self.piezo_pool = IconPool("icon_piezo", piezo_icon, 36, 1.0)
        self.solar_pool = IconPool("icon_solar", solar_icon, 24, 1.0)

        self.white = unlit("mat_hud_white", "#ffffff")
        self.on_mat = unlit("mat_hud_on", "#a6ff6e")
        self.off_mat = unlit("mat_hud_off", "#8b9097")
        yellow = unlit("mat_hud_yellow", "#ffd83a")
        panel = unlit("mat_hud_panel", "#101820", 0.82)
        hx, hy = -0.49, 0.255
        hud_panel("hud_panel", hx - 0.015, hx + 0.40, hy - 0.226, hy + 0.024, panel, cam)
        hud_text("hud_title", "TRẠNG THÁI POWER TREE", 0.026, (hx, hy - 0.012, -1), yellow, cam)
        self.lines = [hud_text(f"hud_line_{k}", "", 0.021, (hx, hy - 0.05 - k * 0.034, -1), self.off_mat, cam)
                      for k in range(5)]
        self.battery_bar = hud_panel("hud_battery", 0, 1, -0.005, 0.005, yellow, cam, z=-0.999)
        self.battery_bar.location = (hx, hy - 0.207, -0.999)
        hud_panel("hud_caption_bg", -0.38, 0.38, -0.288, -0.226, panel, cam)
        self.caption = hud_text("hud_caption", "", 0.027, (0, -0.266, -1), self.white, cam, align="CENTER")

        self.glow = [0.0] * len(self.tiles)
        self.contact_prev = set()
        self.travel = 0.0
        self.solar_acc = [-(0.6 + 0.37 * k) for k in range(len(self.leaves))]
        self.solar_last = [-10.0] * len(self.leaves)

    def camera(self, t, shots):
        frm = keyed(t, [(s[0], s[1]) for s in shots])
        look = keyed(t, [(s[0], s[2]) for s in shots])
        self.cam.location = bo.gl2b(frm)
        br.look_at(self.cam, bo.gl2b(look))

    def cars_and_piezo(self, t, dt, speed=1.0):
        """Move the cars along their lanes, light the tiles under them, pop an icon per newly pressed row."""
        span = ROAD[1] - ROAD[0]
        contact, cars_on = set(), 0
        for c in self.cars:
            z = ROAD[0] + (6.0 - ROAD[0] + c["dir"] * (self.travel - SPEED * c["cross"])) % span
            c["root"].location = bo.gl2b((c["x"], 0, z))
            visible = ROAD[0] + 1.5 < z < ROAD[1] - 1.5
            c["root"].scale = (1, 1, 1) if visible else (1e-4,) * 3
            for w, x0 in c["wheels"]:
                w.rotation_euler.x = x0 - c["dir"] * self.travel / 0.33
            on = False
            for i, (tx, tz) in enumerate(self.tile_gl):
                if abs(tx - c["x"]) < 1.3 and abs(tz - z) < 2.6:
                    contact.add(i)
                    on = True
            cars_on += on
        self.travel += SPEED * speed * dt
        for key, idx in self.rows.items():
            if any(i in contact for i in idx) and not any(i in self.contact_prev for i in idx):
                x = sum(self.tile_gl[i][0] for i in idx) / len(idx)
                self.piezo_pool.spawn(t, bo.gl2b((x, 0.6, key[2])))
        self.contact_prev = contact
        for i, o in enumerate(self.tiles):
            self.glow[i] = 1.0 if i in contact else max(0.0, self.glow[i] - dt * 2.5)
            o.color = (self.glow[i], 0, 0, 1)
        self.piezo_pool.update(t, self.cam)
        return cars_on

    def solar(self, t, dt, rate):
        """Each leaf pops an icon every ~2.6 s at full sun; rate (0..1) scales how fast that comes round."""
        for k, o in enumerate(self.leaves):
            self.solar_acc[k] += rate * dt
            period = 2.6 + 0.4 * math.sin(k * 1.7)
            if self.solar_acc[k] >= 0:
                self.solar_acc[k] -= period
                self.solar_last[k] = t
                self.solar_pool.spawn(t, o.matrix_world.translation + Vector((0, 0, 0.6)))
            o.color = (max(0.0, 1 - (t - self.solar_last[k]) * 1.5), 0, 0, 1)
        self.solar_pool.update(t, self.cam)

    def water(self, t, pump, bag, mist=0.0, jets=True, led_gain=5.0):
        """pump, mist: 0..1 amounts; bag: water level of both bags."""
        self.pipe_amt.outputs[0].default_value = 5.0 * pump
        self.pipe_map.inputs["Location"].default_value[1] = -t * 0.35
        self.led_map.inputs["Location"].default_value[1] = -t * 0.45
        self.led_amt.outputs[0].default_value = led_gain
        self.arrow.default_value = 1.0 + pump * (1.0 + 5.0 * (0.5 + 0.5 * math.sin(t * 8)))
        for b in self.bags:
            b.scale.z = bag
        for k, s in enumerate(self.sprays):
            pulse = 0.5 + 0.5 * math.sin(t * 5 + k * 1.1)
            s.scale = (mist * (0.8 + 0.3 * pulse),) * 3
            s.hide_render = mist <= 0.0
        for k, j in enumerate(self.jets):
            j.hide_render = not jets
            j.scale.z = 0.75 + 0.3 * math.sin(t * 5 + k * 2) + 0.25 * pump

    def hud(self, texts, caption, battery):
        for obj, (body, active) in zip(self.lines, texts):
            obj.data.body = body
            obj.data.materials[0] = self.white if active is None else (self.on_mat if active else self.off_mat)
        self.battery_bar.scale.x = 0.39 * max(0.0, min(100.0, battery)) / 100
        self.caption.data.body = caption

    def render(self, out_dir, f):
        self.scene.render.filepath = os.path.join(out_dir, f"frame_{f:04d}.jpg")
        bpy.ops.render.render(write_still=True)


def caption_at(t, captions):
    return next(c for t0, c in reversed(captions) if t >= t0)


def piezo_line(cars_on):
    if cars_on:
        return f"• Ô piezo: {cars_on} xe đang đè  +{1.5 * cars_on:.1f} W", True
    return "• Ô piezo: chờ xe", False


# ---------------------------------------------------------------- scenario: energy

class Energy:
    duration, lens = 20.0, 35
    shots = [
        (0.0, (13, 10, 22), (0, 0.5, 4)),
        (6.0, (10, 9, 19), (0, 0.5, 4)),
        (8.0, (7, 14, 21), (0, 11, 0)),
        (12.5, (-4, 15, 20), (0, 11, 0)),
        (14.5, (5, 7, 21), (0, 4.2, 0)),
        (20.0, (-2.5, 7, 20), (0, 4.2, 0)),
    ]
    captions = [
        (0.0, "Xe chạy qua ô piezo → ô sáng lên và sinh ra điện"),
        (7.0, "Nắng chiếu lá pin mặt trời → điện nạp vào pin lưu trữ"),
        (13.5, "Bơm đẩy nước từ bể ngầm lên túi nước trong thân cây"),
        (16.5, "Túi nước cấp cho vòi phun sương tưới mát dải phân cách"),
    ]
    PUMP_ON, MIST_ON = 13.0, 16.5

    def __init__(self, show):
        self.battery, self.bag = 58.0, 0.35

    def step(self, show, t, dt):
        cars_on = show.cars_and_piezo(t, dt)
        show.solar(t, dt, 1.0)
        pumping, misting = t >= self.PUMP_ON, t >= self.MIST_ON
        if pumping:
            self.bag = min(0.95, self.bag + dt * 0.11)
        show.water(t, 1.0 if pumping else 0.0, self.bag, smooth((t - self.MIST_ON) / 0.6) if misting else 0.0)
        self.battery += dt * (0.5 * cars_on + 0.9 - (1.2 if pumping else 0.0) - (0.3 if misting else 0.0))
        show.hud([
            piezo_line(cars_on),
            ("• Lá pin mặt trời: nắng  +6.0 W", True),
            ("• Bơm: bể ngầm → túi nước" if pumping else "• Bơm: tắt (chờ bể ngầm đầy)", pumping),
            ("• Phun sương: bật" if misting else "• Phun sương: tắt", misting),
            (f"• Túi nước {self.bag * 100:.0f}%    Pin {self.battery:.0f}%", None),
        ], caption_at(t, self.captions), self.battery)


# ---------------------------------------------------------------- scenario: day to night

def street_lights(color):
    """One point light under each lamp head; they share one light datablock."""
    data = bpy.data.lights.new("street_light", "POINT")
    data.color = rgb(color)
    data.energy = 0.0
    data.shadow_soft_size = 0.3
    data.use_shadow = False
    for o in [o for o in bpy.data.objects if o.name.startswith("lamp_head_")]:
        light = bpy.data.objects.new(o.name + "_light", data)
        bpy.context.scene.collection.objects.link(light)
        light.location = o.matrix_world.translation - Vector((0, 0, 0.35))
    return data


class DayNight:
    duration, lens = 24.0, 30
    shots = [
        (0.0, (22, 8, 36), (0, 6.5, -8)),
        (8.0, (14, 7, 32), (0, 6.5, -8)),
        (13.0, (-6, 6, 28), (0, 6, -6)),
        (24.0, (-14, 4.5, 22), (0, 5, -4)),
    ]
    captions = [
        (0.0, "Ban ngày: trời xanh, mặt trời chiếu lá pin → nạp điện"),
        (8.0, "Hoàng hôn: nắng yếu dần, lá pin sinh ít điện hơn"),
        (13.0, "Trời tối: đèn đường tự bật bằng điện đã tích ban ngày"),
        (18.5, "Ban đêm: xe qua ô piezo vẫn sinh điện, thân cây sáng LED"),
    ]
    hour = [(0.0, 10.0), (8.0, 16.0), (13.0, 18.5), (24.0, 21.0)]
    sky = [  # time, zenith, horizon, stars, ambient colour, ambient strength
        (0.0, col("#2f7fe0"), col("#b4dcff"), 0.0, col("#efe0c8"), 0.55),
        (8.0, col("#3b78d0"), col("#d6e6f5"), 0.0, col("#efe0c8"), 0.5),
        (10.5, col("#4a5a9a"), col("#ff9a5a"), 0.0, col("#ffc08a"), 0.32),
        (13.0, col("#121c45"), col("#3a3060"), 0.35, col("#3a4370"), 0.14),
        (15.0, col("#040a1c"), col("#14224a"), 1.0, col("#1c2848"), 0.1),
    ]
    sun_dir = [(0.0, (-0.32, 0.17, -0.93)), (8.0, (-0.12, 0.09, -1.0)), (12.5, (0.06, -0.06, -1.0))]
    sun_col = [(0.0, col("#fff6d8")), (8.0, col("#ffe0a0")), (11.5, col("#ff8a3c"))]
    lamp = [  # sun light: time, energy, colour, rotation (deg)
        (0.0, 3.2, col("#fff0dc"), (48.0, 12.0, -35.0)),
        (8.0, 2.6, col("#ffe6c4"), (60.0, 12.0, -35.0)),
        (11.0, 1.0, col("#ff9a50"), (80.0, 12.0, -35.0)),
        (13.0, 0.0, col("#9bb8ff"), (60.0, -20.0, 30.0)),
        (15.0, 0.45, col("#9bb8ff"), (55.0, -20.0, 30.0)),
    ]
    MOON_DIR = (0.42, 0.22, -0.88)

    def __init__(self, show):
        self.sky_w = Sky(show.scene)
        self.sun = SkyBody("sun_disc", 9.0, "#fff6d8", "#ffe9a8", 60.0, 0.55)
        self.moon = SkyBody("moon_disc", 6.0, "#f2f0e6", "#c9d8ff", 34.0, 0.35)
        self.lights = street_lights("#ffc35c")
        self.sun_light = bpy.data.objects["review_sun"]
        self.battery = 64.0

    def step(self, show, t, dt):
        hour = keyed(t, self.hour)
        s = keyed(t, [(k[0], k[1:]) for k in self.sky])
        self.sky_w.set(*s)
        sun_vis = 1.0 - smooth((t - 11.8) / 1.0)
        self.sun.place(keyed(t, self.sun_dir), show.cam, sun_vis, keyed(t, self.sun_col))
        self.moon.place(self.MOON_DIR, show.cam, smooth((t - 12.5) / 2.0))
        energy, colour, rot = keyed(t, [(k[0], k[1:]) for k in self.lamp])
        self.sun_light.data.energy = energy
        self.sun_light.data.color = colour
        self.sun_light.rotation_euler = tuple(math.radians(a) for a in rot)

        lamps_on = smooth((hour - 18.0) / 0.25)
        bsdf_of("mat_lamp_light").inputs["Emission Strength"].default_value = 0.4 + 14.0 * lamps_on
        self.lights.energy = 700.0 * lamps_on
        bsdf_of("mat_window_light").inputs["Emission Strength"].default_value = 1.0 + 3.5 * lamps_on
        bsdf_of("mat_car_headlight").inputs["Emission Strength"].default_value = 0.4 + 6.0 * lamps_on
        bsdf_of("mat_car_taillight").inputs["Emission Strength"].default_value = 1.0 + 3.0 * lamps_on

        sun_rate = keyed(t, [(0.0, 1.0), (8.0, 0.8), (11.0, 0.0)])
        cars_on = show.cars_and_piezo(t, dt)
        show.solar(t, dt, sun_rate)
        show.water(t, 0.0, 0.7, led_gain=5.0 + 6.0 * lamps_on)
        solar_w = 6.0 * sun_rate
        self.battery += dt * (0.15 * solar_w + 0.5 * cars_on - 1.6 * lamps_on)
        hh, mm = int(hour), int(round((hour % 1) * 60)) % 60
        phase = "ban ngày" if hour < 17 else ("hoàng hôn" if hour < 18.5 else "ban đêm")
        show.hud([
            (f"• Giờ: {hh:02d}:{mm:02d}  ({phase})", None),
            (f"• Lá pin mặt trời: +{solar_w:.1f} W" if solar_w > 0.05 else "• Lá pin mặt trời: không có nắng",
             solar_w > 0.05),
            piezo_line(cars_on),
            ("• Đèn đường: bật  −2.4 W" if lamps_on > 0.5 else "• Đèn đường: tắt", lamps_on > 0.5),
            (f"• Pin lưu trữ {self.battery:.0f}%", None),
        ], caption_at(t, self.captions), self.battery)


# ---------------------------------------------------------------- scenario: rain and flood

class Flood:
    duration, lens = 24.0, 32
    shots = [
        (0.0, (17, 7, 27), (0, 1, -2)),
        (8.5, (13, 6, 22), (0, 1, -2)),
        (10.0, (13, 10, 19), (0, -2.2, -1)),
        (15.0, (8, 9, 17), (0, -2.2, -1)),
        (16.5, (5, 7, 21), (0, 4.2, 0)),
        (24.0, (-3, 7, 20), (0, 4.2, 0)),
    ]
    captions = [
        (0.0, "Mưa to: nước mưa dồn xuống mặt đường"),
        (4.0, "Nước dâng, ngập ô piezo rồi tràn lên vỉa hè; xe phải chạy chậm"),
        (9.5, "Nhìn xuyên mặt đất: hố ga thu nước, ống dẫn về bể ngầm dưới cây"),
        (13.5, "Bể ngầm đủ nước → bơm bật, đẩy nước lên túi trong thân cây"),
        (18.5, "Tạnh mưa: đường rút nước, túi nước được tích cho ngày hạn"),
    ]
    rain = [(0.0, 0.0), (1.0, 1.0), (16.0, 1.0), (18.5, 0.0)]
    level = [(0.0, 0.0), (1.5, 0.0), (8.5, 0.27), (15.0, 0.2), (22.0, 0.02), (24.0, 0.0)]
    tank = [(0.0, 0.25), (9.0, 0.4), (14.0, 0.82), (24.0, 0.55)]
    xray = [(0.0, 1.0), (9.0, 1.0), (10.0, 0.15), (15.0, 0.15), (16.0, 1.0)]
    sky = [  # time, zenith, horizon, stars, ambient colour, ambient strength
        (0.0, col("#8fa4ba"), col("#c4ccd4"), 0.0, col("#d9d4cc"), 0.5),
        (2.0, col("#5d6874"), col("#9aa3ab"), 0.0, col("#b8bec4"), 0.42),
        (16.0, col("#5d6874"), col("#9aa3ab"), 0.0, col("#b8bec4"), 0.42),
        (20.0, col("#4f8fd6"), col("#cfe0ee"), 0.0, col("#efe0c8"), 0.55),
    ]
    PUMP_ON = 13.5

    def __init__(self, show):
        self.sky_w = Sky(show.scene)
        self.lights = street_lights("#ffc35c")
        self.sun_light = bpy.data.objects["review_sun"]
        self.flood, self.ripple = water_surface("flood_water")
        self.flood_alpha = bsdf_of("mat_flood_water").inputs["Alpha"]
        mesh = rain_mesh()
        self.rain_mat = unlit("mat_rain", "#e4f1ff", 0.35)
        mesh.materials.append(self.rain_mat)
        self.rain_fac = next(n for n in self.rain_mat.node_tree.nodes if n.type == "MIX_SHADER").inputs["Fac"]
        self.rain_objs = []
        for k in range(2):
            obj = bpy.data.objects.new(f"rain_{k}", mesh)
            show.scene.collection.objects.link(obj)
            self.rain_objs.append(obj)
        self.drain_flows = [o for o in bpy.data.objects if o.name.startswith("drain_pipe_") and o.name.endswith("_flow")]
        self.drain_map, self.drain_amt = flow_shader(bpy.data.materials["mat_drain_flow"], 3.0, 4.0, 0.3, 0.0)
        self.tank_water = bpy.data.objects["tank_water"]
        self.pump_light = bsdf_of("mat_pump_light").inputs["Emission Strength"]
        self.battery, self.bag = 70.0, 0.3

    def step(self, show, t, dt):
        rain, h = keyed(t, self.rain), keyed(t, self.level)
        tank, xa = keyed(t, self.tank), keyed(t, self.xray)
        self.sky_w.set(*keyed(t, [(k[0], k[1:]) for k in self.sky]))
        self.sun_light.data.energy = 3.2 - 2.2 * rain
        set_xray(xa)

        self.flood.location.z = h
        self.flood_alpha.default_value = 0.62 * (0.3 + 0.7 * smooth((xa - 0.15) / 0.85))
        self.flood.hide_render = h < 0.01
        self.ripple.default_value = t * 1.5
        drop = (t * 17.0) % 24.0
        for k, obj in enumerate(self.rain_objs):
            obj.location.z = -drop + 24.0 * k
        rain_shown = rain * smooth((xa - 0.6) / 0.4)
        self.rain_fac.default_value = 0.35 * rain_shown
        for obj in self.rain_objs:
            obj.hide_render = rain_shown < 0.02

        draining = min(1.0, h / 0.06)
        self.drain_amt.outputs[0].default_value = 6.0 * draining
        self.drain_map.inputs["Location"].default_value[1] = -t * 0.6
        self.tank_water.scale.z = tank
        pumping = t >= self.PUMP_ON
        self.pump_light.default_value = 5.0 if pumping else 0.3
        if pumping:
            self.bag = min(0.95, self.bag + dt * 0.09)

        dark = smooth((rain - 0.6) / 0.2)
        bsdf_of("mat_lamp_light").inputs["Emission Strength"].default_value = 0.4 + 10.0 * dark
        self.lights.energy = 450.0 * dark
        bsdf_of("mat_car_headlight").inputs["Emission Strength"].default_value = 0.4 + 5.0 * dark

        cars_on = show.cars_and_piezo(t, dt, speed=1.0 - 0.6 * h / 0.27)
        show.solar(t, dt, 0.6 * (1.0 - rain) * smooth((t - 18.0) / 2.0))
        show.water(t, 1.0 if pumping else 0.0, self.bag, jets=pumping)
        self.battery += dt * (0.5 * cars_on - (1.2 if pumping else 0.0) - 1.0 * dark)
        rain_word = "to" if rain > 0.7 else ("nhỏ dần" if rain > 0.05 else "tạnh")
        show.hud([
            (f"• Mưa: {rain_word}", rain > 0.05),
            (f"• Ngập đường: {h * 100:.0f} cm" if h > 0.01 else "• Đường: khô ráo", h > 0.01),
            ("• Hố ga → bể ngầm: đang thu nước" if draining > 0.2 else "• Hố ga: không có nước", draining > 0.2),
            ("• Bơm: bể ngầm → túi nước" if pumping else f"• Bơm: tắt (bể ngầm {tank * 100:.0f}%, bật ở 70%)",
             pumping),
            (f"• Bể ngầm {tank * 100:.0f}%   Túi nước {self.bag * 100:.0f}%   Pin {self.battery:.0f}%", None),
        ], caption_at(t, self.captions), self.battery)


SCENARIOS = {"energy": Energy, "daynight": DayNight, "flood": Flood}


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    kind = SCENARIOS[args[0]]
    out_dir = os.path.abspath(args[1])
    only = None
    if "--frames" in args:
        only = {int(f) for f in args[args.index("--frames") + 1].split(",")}
    os.makedirs(out_dir, exist_ok=True)

    show = Show(kind.lens)
    story = kind(show)
    dt = 1.0 / FPS
    for f in range(int(kind.duration * FPS)):
        t = f * dt
        show.scene.frame_set(f)
        show.camera(t, kind.shots)
        story.step(show, t, dt)
        if only is None or f in only:
            show.render(out_dir, f)


if __name__ == "__main__":
    main()
