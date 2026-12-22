"""Renders a preview of each box. Run after build.py:
/Applications/Blender.app/Contents/MacOS/Blender -b --python models/render.py
"""
from pathlib import Path

import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parent / 'out'
COLOURS = {'box': (0.035, 0.04, 0.05), 'blue': (0.025, 0.16, 0.69), 'yellow': (0.77, 0.45, 0.04), 'light': (0.85, 0.80, 0.66), 'dark': (0.008, 0.01, 0.012), 'hint': (0.16, 0.19, 0.22)}


def load(path):
    if hasattr(bpy.ops.wm, 'stl_import'):
        bpy.ops.wm.stl_import(filepath=str(path))
    else:
        bpy.ops.import_mesh.stl(filepath=str(path))
    return bpy.context.selected_objects[0]


for folder in sorted((OUT / '_preview').iterdir()):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    low, high = Vector((1e9, 1e9, 1e9)), Vector((-1e9, -1e9, -1e9))
    for name, colour in COLOURS.items():
        if not (folder / f'{name}.stl').exists():
            continue
        obj = load(folder / f'{name}.stl')
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        shader = material.node_tree.nodes['Principled BSDF']
        shader.inputs['Base Color'].default_value = (*colour, 1)
        shader.inputs['Roughness'].default_value = 0.55
        obj.data.materials.append(material)
        for corner in obj.bound_box:
            point = obj.matrix_world @ Vector(corner)
            low = Vector(map(min, low, point))
            high = Vector(map(max, high, point))
    centre = (low + high) / 2
    span = max(high.x - low.x, high.y - low.y)
    centre.z = 0

    bpy.ops.mesh.primitive_plane_add(size=span * 20, location=(centre.x, centre.y, -0.05))
    ground = bpy.data.materials.new('ground')
    ground.use_nodes = True
    ground.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.50, 0.42, 1)
    bpy.context.object.data.materials.append(ground)

    bpy.ops.object.light_add(type='SUN', rotation=(0.75, 0.1, 0.6))
    bpy.context.object.data.energy = 3.5
    bpy.context.object.data.angle = 0.2
    world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    scene.world = world

    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.location = centre + Vector((0, -span * 0.45, span * 1.75))
    camera.rotation_euler = (Vector((centre.x, centre.y, 0)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera.data.lens = 50
    camera.data.clip_end = 5000
    scene.camera = camera

    scene.view_settings.view_transform = 'Standard'  # the default film-like transform washes the plastic colours out
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 48
    scene.render.resolution_x, scene.render.resolution_y = 1700, 1560
    variant, _, kind = folder.name.partition('-')
    scene.render.filepath = str(OUT / variant / {'': 'preview.png', 'empty': 'tray-empty.png', 'print': 'printed-parts.png', 'all': 'all-parts.png', 'sidea': 'print-side-a.png', 'sideb': 'print-side-b.png'}[kind])
    bpy.ops.render.render(write_still=True)
