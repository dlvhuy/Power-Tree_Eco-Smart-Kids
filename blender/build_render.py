"""Lighting and 4-view review renders for the Power Tree city."""
import math
import os

import bpy
from mathutils import Vector

from build_lib import rgb


def setup_look(scene, res=(1280, 854)):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 90
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    world = bpy.data.worlds.get("warm_world") or bpy.data.worlds.new("warm_world")
    scene.world = world
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (*rgb("#efe0c8"), 1.0)
    bg.inputs["Strength"].default_value = 0.55
    if "review_sun" not in bpy.data.objects:
        sun = bpy.data.lights.new("review_sun", "SUN")
        sun.energy = 3.2
        sun.color = rgb("#fff0dc")
        sun.angle = math.radians(8)
        obj = bpy.data.objects.new("review_sun", sun)
        obj.rotation_euler = (math.radians(48), math.radians(12), math.radians(-35))
        scene.collection.objects.link(obj)
    try:
        scene.eevee.use_shadows = True
    except AttributeError:
        pass


def look_at(cam, target):
    d = Vector(target) - cam.location
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def camera(scene, lens):
    cam_data = bpy.data.cameras.get("review_cam") or bpy.data.cameras.new("review_cam")
    cam_data.lens = lens
    cam_data.clip_end = 500
    cam = bpy.data.objects.get("review_cam") or bpy.data.objects.new("review_cam", cam_data)
    if cam.name not in scene.collection.objects:
        scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def render_hints(scene, out_dir, hints, convert, lens=60):
    """Render one still per layout camera hint ({name: {from, look_at, lens?}} in glTF coordinates)."""
    os.makedirs(out_dir, exist_ok=True)
    cam = camera(scene, lens)
    paths = []
    for name, hint in hints.items():
        cam.data.lens = hint.get("lens", lens)
        cam.location = convert(hint["from"])
        look_at(cam, convert(hint["look_at"]))
        scene.render.filepath = os.path.join(out_dir, f"city_{name}.jpg")
        bpy.ops.render.render(write_still=True)
        paths.append(scene.render.filepath)
    return paths

