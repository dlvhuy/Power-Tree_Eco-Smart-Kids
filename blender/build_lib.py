"""Shared helpers for the Power Tree city build scripts (Blender 5.3, Z-up, metres)."""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLENDER_DIR = os.path.join(ROOT, "blender")
MODELS_DIR = os.path.join(ROOT, "public", "models")
TEX_DIR = os.path.join(BLENDER_DIR, "textures")


# ---------------------------------------------------------------- scene

def reset_scene():
    bpy.ops.wm.read_homefile(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def purge():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.images):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)
    MESH_CACHE.clear()


def link(obj, collection=None):
    (collection or bpy.context.scene.collection).objects.link(obj)
    return obj


def empty(name, loc=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 0.5
    obj.location = loc
    link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


# ---------------------------------------------------------------- materials

def rgb(hexstr):
    h = hexstr.lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


def material(name, color="#ffffff", rough=0.6, metal=0.0, emit=None, strength=0.0,
             alpha=1.0, image=None, double_sided=False):
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name)
    nodes = mat.node_tree.nodes
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    base = rgb(color)
    bsdf.inputs["Base Color"].default_value = (*base, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit is not None:
        bsdf.inputs["Emission Color"].default_value = (*rgb(emit), 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    if image is not None:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = image
        tex.location = (-400, 200)
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    mat.use_backface_culling = not double_sided
    mat.diffuse_color = (*base, alpha)
    return mat


# ---------------------------------------------------------------- meshes

MESH_CACHE = {}


def mesh_object(name, mesh, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def cached(key, build):
    """Return a mesh datablock shared between instances (keeps GLB small)."""
    mesh = MESH_CACHE.get(key)
    if mesh is None or mesh.name not in bpy.data.meshes:
        mesh = build()
        mesh.name = key
        MESH_CACHE[key] = mesh
    return mesh


class MeshBuilder:
    """Accumulates bmesh geometry with per-part materials, then writes one mesh."""

    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def _mat_index(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def _assign(self, faces, mat, smooth=False):
        idx = self._mat_index(mat)
        for f in faces:
            f.material_index = idx
            f.smooth = smooth

    def add_faces(self, verts, faces, mat, smooth=False):
        bv = [self.bm.verts.new(v) for v in verts]
        out = []
        for f in faces:
            try:
                out.append(self.bm.faces.new([bv[i] for i in f]))
            except ValueError:
                pass
        self._assign(out, mat, smooth)
        return out

    def box(self, size, center, mat, rot_z=0.0, taper=None):
        """Axis box of size (x,y,z) centred at center; taper=(sx,sy) scales the top face."""
        sx, sy, sz = (s / 2 for s in size)
        tx, ty = taper or (1.0, 1.0)
        pts = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
               (-sx * tx, -sy * ty, sz), (sx * tx, -sy * ty, sz), (sx * tx, sy * ty, sz), (-sx * tx, sy * ty, sz)]
        rm = Matrix.Rotation(rot_z, 3, "Z")
        c = Vector(center)
        verts = [rm @ Vector(p) + c for p in pts]
        faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        return self.add_faces(verts, faces, mat)

    def lathe(self, profile, seg, mat, center=(0, 0, 0), smooth=True, cap_bottom=True, cap_top=True,
              scale_xy=(1.0, 1.0), arc=None):
        """Revolve (radius, z) profile around Z. arc=(a0, a1) builds an open sector."""
        cx, cy, cz = center
        ring = []
        full = arc is None
        a0, a1 = arc if arc else (0.0, 2 * math.pi)
        n = seg if full else seg + 1
        verts = []
        for r, z in profile:
            row = []
            for i in range(n):
                a = a0 + (a1 - a0) * i / seg
                row.append(len(verts))
                verts.append((cx + r * math.cos(a) * scale_xy[0], cy + r * math.sin(a) * scale_xy[1], cz + z))
            ring.append(row)
        faces = []
        for j in range(len(profile) - 1):
            for i in range(seg):
                i2 = (i + 1) % n if full else i + 1
                faces.append((ring[j][i], ring[j][i2], ring[j + 1][i2], ring[j + 1][i]))
        out = self.add_faces(verts, faces, mat, smooth)
        if full and cap_bottom and profile[0][0] > 1e-4:
            out += self.add_faces([verts[k] for k in ring[0]], [tuple(reversed(range(n)))], mat)
        if full and cap_top and profile[-1][0] > 1e-4:
            out += self.add_faces([verts[k] for k in ring[-1]], [tuple(range(n))], mat)
        return out

    def cylinder(self, r, h, seg, center, mat, smooth=True, r_top=None):
        rt = r if r_top is None else r_top
        return self.lathe([(r, 0.0), (rt, h)], seg, mat, center=center, smooth=smooth)

    def tube(self, points, radius, sides, mat, smooth=True, caps=True, radii=None, flat=None, side=None):
        """Sweep a circle (or flat rectangle width x thickness) along a polyline."""
        pts = [Vector(p) for p in points]
        n = len(pts)
        verts = []
        up_ref = Vector((0, 0, 1))
        prev_side = None
        for k, p in enumerate(pts):
            if k == 0:
                t = pts[1] - pts[0]
            elif k == n - 1:
                t = pts[-1] - pts[-2]
            else:
                t = (pts[k + 1] - pts[k - 1])
            t.normalize()
            if side is not None:
                sd = Vector(side)
                sd = (sd - t * sd.dot(t)).normalized()
            else:
                sd = t.cross(up_ref)
                if sd.length < 1e-3:
                    sd = prev_side if prev_side is not None else t.cross(Vector((1, 0, 0)))
                sd.normalize()
            prev_side = sd
            up = sd.cross(t).normalized()
            r = radii[k] if radii else radius
            if flat:
                w, th = flat
                w *= r / radius
                prof = [(-w / 2, -th / 2), (w / 2, -th / 2), (w / 2, th / 2), (-w / 2, th / 2)]
            else:
                prof = [(r * math.cos(2 * math.pi * i / sides), r * math.sin(2 * math.pi * i / sides)) for i in range(sides)]
            for a, b in prof:
                verts.append(p + sd * a + up * b)
        m = 4 if flat else sides
        faces = []
        for k in range(n - 1):
            for i in range(m):
                i2 = (i + 1) % m
                faces.append((k * m + i, k * m + i2, (k + 1) * m + i2, (k + 1) * m + i))
        if caps:
            faces.append(tuple(reversed(range(m))))
            faces.append(tuple((n - 1) * m + i for i in range(m)))
        return self.add_faces(verts, faces, mat, smooth and not flat)

    def ico(self, radius, center, mat, subdiv=1, scale=(1, 1, 1), smooth=False, jitter=None, rng=None):
        tmp = bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=subdiv, radius=radius)
        verts = []
        for v in tmp.verts:
            co = v.co.copy()
            if jitter and rng:
                co *= 1.0 + rng.uniform(-jitter, jitter)
            verts.append((center[0] + co.x * scale[0], center[1] + co.y * scale[1], center[2] + co.z * scale[2]))
        faces = [tuple(v.index for v in f.verts) for f in tmp.faces]
        tmp.free()
        return self.add_faces(verts, faces, mat, smooth)

    def transform_last(self, faces, matrix):
        vs = {v for f in faces for v in f.verts}
        bmesh.ops.transform(self.bm, matrix=matrix, verts=list(vs))

    def to_mesh(self, name, recalc=True):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)
        if recalc:
            bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for m in self.mats:
            mesh.materials.append(m)
        return mesh

    def to_object(self, name, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
        return mesh_object(name, self.to_mesh(name), loc, rot, parent)


def make_texture(name, size, pixel_fn):
    """Create (once) a PNG under blender/textures from pixel_fn(x, y) -> (r, g, b) and load it."""
    img = bpy.data.images.get(name)
    if img is not None:
        return img
    path = os.path.join(TEX_DIR, name)
    if not os.path.exists(path):
        gen = bpy.data.images.new(name + "_gen", size, size, alpha=False)
        px = []
        for y in range(size):
            for x in range(size):
                px += [*pixel_fn(x, y), 1.0]
        gen.pixels = px
        os.makedirs(TEX_DIR, exist_ok=True)
        gen.filepath_raw = path
        gen.file_format = "PNG"
        gen.save()
        bpy.data.images.remove(gen)
    img = bpy.data.images.load(path)
    img.name = name
    return img


def metric_uv(mesh, scale=1.0, axis_u=0, axis_v=1):
    """UV = local coordinates / scale, for tiling textures."""
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv = mesh.uv_layers.active.data
    for loop in mesh.loops:
        c = mesh.vertices[loop.vertex_index].co
        uv[loop.index].uv = (c[axis_u] / scale, c[axis_v] / scale)


def path_uv(mesh, points):
    """UV v = arc-length fraction along a polyline (0 at the first point), for flow/pulse shaders."""
    pts = [Vector(p) for p in points]
    lengths = [0.0]
    for a, b in zip(pts, pts[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    total = lengths[-1] or 1.0
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv = mesh.uv_layers.active.data
    for loop in mesh.loops:
        co = mesh.vertices[loop.vertex_index].co
        best = None
        for i, (a, b) in enumerate(zip(pts, pts[1:])):
            seg = b - a
            t = max(0.0, min(1.0, (co - a).dot(seg) / (seg.length_squared or 1.0)))
            d = (a + seg * t - co).length
            if best is None or d < best[0]:
                best = (d, (lengths[i] + seg.length * t) / total)
        uv[loop.index].uv = (0.5, best[1])


def planar_uv(mesh, axis_u=0, axis_v=1):
    """Map UV from bounding box of two local axes (0..1)."""
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv = mesh.uv_layers.active.data
    cos = [v.co for v in mesh.vertices]
    umin = min(c[axis_u] for c in cos); umax = max(c[axis_u] for c in cos)
    vmin = min(c[axis_v] for c in cos); vmax = max(c[axis_v] for c in cos)
    for loop in mesh.loops:
        c = cos[loop.vertex_index]
        uv[loop.index].uv = ((c[axis_u] - umin) / (umax - umin or 1), (c[axis_v] - vmin) / (vmax - vmin or 1))


# ---------------------------------------------------------------- hierarchy / export

def descendants(obj):
    out = [obj]
    for c in obj.children:
        out += descendants(c)
    return out


def triangle_count(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    total = 0
    for o in objs:
        if o.type != "MESH":
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        total += len(me.loop_triangles)
        ev.to_mesh_clear()
    return total


def export_glb(roots, path):
    bpy.ops.object.select_all(action="DESELECT")
    objs = []
    for r in roots:
        objs += descendants(r)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = roots[0]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    res = bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True,
        export_apply=True, export_materials="EXPORT", export_cameras=False,
        export_lights=False, export_extras=False, export_animations=False,
        export_image_format="AUTO", export_texcoords=True, export_normals=True)
    assert res == {"FINISHED"}, res
    return triangle_count(objs), os.path.getsize(path)
