"""Builds the gameplay film in Blender from the parts (film/parts.py), a recorded game (film/game.mjs)
and the narration timings (film/script.json), then renders stills or the whole animation.

blender -b --python film/scene.py -- stills 30,400,900      # film/out/stills/
blender -b --python film/scene.py -- anim [first] [last]    # film/out/frames/
"""
import json
import math
import os
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
PARTS = HERE / 'parts'
OUT = HERE / 'out'
S = 0.01   # one Blender unit is 100 mm; everything below is written in millimetres
FPS = 30
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

layout = json.loads((PARTS / 'layout.json').read_text())
# FILM_GAME=game-v2.json takes another recorded game: the sell sheet's pictures use the present tile set.
game = json.loads((HERE / os.environ.get('FILM_GAME', 'game.json')).read_text())
script = json.loads((HERE / 'script.json').read_text())
SPOTS = [Vector((x, y, layout['floor'] + layout['thickness'] / 2)) for x, y in layout['spots']]
PI = math.pi
rng = random.Random(7)

# ---------- Timeline ----------
T = {}
frame = 1
for item in script:
    length = round(item['dur'] * FPS)
    T[item['id']] = (frame, frame + length)
    frame += length
LAST = frame

# ---------- Scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, LAST
scene.render.fps = FPS
edit = bpy.context.preferences.edit
edit.keyframe_new_interpolation_type = 'BEZIER'
edit.keyframe_new_handle_type = 'AUTO_CLAMPED'

COLOURS = {'box': (0.035, 0.04, 0.05), 'blue': (0.025, 0.16, 0.69), 'yellow': (0.77, 0.45, 0.04), 'light': (0.85, 0.80, 0.66)}
materials = {}


def material(name, colour, glow=0.0, rough=0.55):
    if name in materials:
        return materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = m.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value = (*colour, 1)
    shader.inputs['Roughness'].default_value = rough
    if glow:
        shader.inputs['Emission Color'].default_value = (*colour, 1)
        shader.inputs['Emission Strength'].default_value = glow
    materials[name] = m
    return m


for name, colour in COLOURS.items():
    material(name, colour)


def empty(name):
    obj = bpy.data.objects.new(name, None)
    scene.collection.objects.link(obj)
    return obj


def load(path, colour, parent=None):
    bpy.ops.wm.stl_import(filepath=str(path), global_scale=S)
    obj = bpy.context.selected_objects[0]
    obj.data.materials.append(materials[colour])
    if parent:
        obj.parent = parent
    return obj


def group(prefix, name):
    holder = empty(name)
    holder.rotation_mode = 'YZX'   # turned over first, then turned round, then tilted: the tilt stays the table's
    for colour in COLOURS:
        path = PARTS / f'{prefix}-{colour}.stl'
        if path.exists():
            load(path, colour, holder)
    return holder


# ---------- Keyframes ----------
state = {}


def put(obj, loc, rot=(0, 0, 0), scale=1.0):
    state[obj.name] = {'loc': Vector(loc), 'rot': tuple(rot), 'scale': scale}


def key(obj, at):
    s = state[obj.name]
    obj.location = s['loc'] * S
    obj.rotation_euler = s['rot']
    obj.scale = (s['scale'],) * 3
    for path in ('location', 'rotation_euler', 'scale'):
        obj.keyframe_insert(path, frame=at)


def to(obj, f0, f1, loc=None, rot=None, arc=0.0, scale=None):
    """Moves `obj` from where it is at f0 to the given pose at f1, over a hump `arc` mm high."""
    s = state[obj.name]
    key(obj, f0)
    target_loc = Vector(loc) if loc is not None else s['loc'].copy()
    target_rot = tuple(rot) if rot is not None else s['rot']
    if arc:
        mid = (s['loc'] + target_loc) / 2
        mid.z = max(s['loc'].z, target_loc.z) + arc
        mid_rot = tuple((a + b) / 2 for a, b in zip(s['rot'], target_rot))
        state[obj.name] = {'loc': mid, 'rot': mid_rot, 'scale': s['scale']}
        key(obj, (f0 + f1) // 2)
    state[obj.name] = {'loc': target_loc, 'rot': target_rot, 'scale': s['scale'] if scale is None else scale}
    key(obj, f1)


def face(blue, turn=0.0, tilt=0.0):
    """Euler angles of a tile lying blue or yellow side up, turned `turn` degrees, its far edge raised by `tilt`."""
    return (tilt, PI if blue else 0.0, math.radians(turn))


# ---------- Parts ----------
ground_mesh = bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -0.0005))
ground = bpy.context.object
ground.data.materials.append(material('table', (0.60, 0.55, 0.48), rough=0.8))

tray = load(PARTS / 'tray-box.stl', 'box')
lid = group('lid-uk', 'lid')   # the narration is Ukrainian, so the box in the film is the Ukrainian one
LID_ON = (Vector((0, 0, layout['lid_height'])), (PI, 0, 0))
# Opened like the cover of a book: turned over its left edge, it lies to the left of the box, rules up.
LID_OFF = (Vector((-172, 0, 0)), (PI, PI, 0))
put(lid, *LID_ON)
key(lid, 1)

castles = [group('castle', f'castle{p}') for p in (0, 1)]
for p, obj in enumerate(castles):
    put(obj, SPOTS[game['castles'][p]], face(p == 0))
    key(obj, 1)

tiles = {t['id']: group(f"tile-{t['id']}", f"tile{t['id']}") for t in game['tiles']}
free = [c for c in range(len(SPOTS)) if c not in game['castles']]
HOME = dict(zip([t['id'] for t in game['tiles']], free))   # where each tile is stored in the box
blue_up = {tid: n % 2 == 1 for n, tid in enumerate(tiles)}
for tid, obj in tiles.items():
    put(obj, SPOTS[HOME[tid]], face(blue_up[tid]))
    key(obj, 1)

# ---------- Small helpers drawn on top: frames, beams, words ----------
GOLD = material('gold', (1.0, 0.72, 0.15), glow=5)
WHITE = material('white', (1.0, 0.97, 0.9), glow=5)
RED = material('red', (1.0, 0.18, 0.1), glow=5)
counter = [0]


def ring_mesh(outer, width):
    a, b = outer / 2 * S, (outer / 2 - width) * S
    verts = [(-a, -a, 0), (a, -a, 0), (a, a, 0), (-a, a, 0), (-b, -b, 0), (b, -b, 0), (b, b, 0), (-b, b, 0)]
    faces = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mesh = bpy.data.meshes.new('ring')
    mesh.from_pydata(verts, [], faces)
    return mesh


RING = ring_mesh(30.5, 2.2)


def shown(obj, f0, f1, grow=5):
    """The object is nothing before f0 and after f1, and full size in between."""
    for at, scale in ((1, 0), (f0 - 1, 0), (f0 + grow, 1), (f1 - grow, 1), (f1, 0)):
        obj.scale = (scale,) * 3
        obj.keyframe_insert('scale', frame=max(1, at))


def ring(loc, rot, f0, f1, mat=GOLD, lift=2.6):
    counter[0] += 1
    obj = bpy.data.objects.new(f'ring{counter[0]}', RING.copy())
    obj.data.materials.append(mat)
    scene.collection.objects.link(obj)
    obj.location = (Vector(loc) + Vector((0, 0, lift))) * S
    obj.rotation_euler = rot
    shown(obj, f0, f1)
    return obj


def beam(a, b, f0, f1, mat):
    """A bar of light from the middle of one cell to the edge of the next."""
    counter[0] += 1
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    obj.name = f'beam{counter[0]}'
    obj.data.materials.append(mat)
    a, b = Vector(a), Vector(b)
    span = b - a
    obj.location = ((a + b) / 2 + Vector((0, 0, 3.2))) * S
    obj.rotation_euler = (0, 0, math.atan2(span.y, span.x))
    obj.scale = (0, 0, 0)
    obj.keyframe_insert('scale', frame=1)
    obj.keyframe_insert('scale', frame=f0 - 1)
    for at, k in ((f0 + 6, 1), (f1 - 6, 1)):
        obj.scale = (span.length * S * k, 3.2 * S, 1.2 * S)
        obj.keyframe_insert('scale', frame=at)
    obj.scale = (0, 0, 0)
    obj.keyframe_insert('scale', frame=f1)


def words(text, loc, size, mat, f0, f1, lean=0.0):
    counter[0] += 1
    curve = bpy.data.curves.new(f'words{counter[0]}', 'FONT')
    curve.body = text
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.size = size * S
    obj = bpy.data.objects.new(f'words{counter[0]}', curve)
    obj.data.materials.append(mat)
    scene.collection.objects.link(obj)
    obj.visible_shadow = False
    obj.location = Vector(loc) * S
    obj.rotation_euler = (lean, 0, 0)
    shown(obj, f0, f1, grow=8)
    return obj


# ---------- Camera and light ----------
bpy.ops.object.camera_add()
camera = bpy.context.object
camera.data.lens = 50
camera.data.clip_start, camera.data.clip_end = 0.05, 500
scene.camera = camera
aim = empty('aim')
track = camera.constraints.new('TRACK_TO')
track.target = aim
track.track_axis = 'TRACK_NEGATIVE_Z'
track.up_axis = 'UP_Y'

SHOTS = {
    'box': ((-190, -400, 285), (0, 0, 4)),
    'box2': ((190, -400, 300), (0, 0, 4)),
    'open': ((-86, -560, 540), (-86, 14, 45)),
    'rules': ((-172, -120, 455), (-172, 2, 0)),
    'wide': ((25, -520, 640), (25, 8, 0)),
    'pyramid': ((215, -215, 210), (215, 2, 0)),
    'board': ((0, -235, 265), (0, 4, 0)),
    'top': ((0, -120, 345), (0, 2, 0)),
    'score': ((110, -400, 420), (110, 6, 0)),
    'site': ((3000, -4, 425), (3000, 0, 0)),
    'site2': ((3000, -4, 395), (3000, 0, 0)),
}


def fit(name, points, margin=0.05):
    """Moves a shot along its own line of sight until the given points just fill the frame."""
    from bpy_extras.object_utils import world_to_camera_view
    loc, look = (Vector(v) for v in SHOTS[name])
    ray = (loc - look).normalized()
    points = [Vector(q) for q in points]
    centre = sum(points, Vector()) / len(points)
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1080

    def spill(distance, target):
        camera.location = (target + ray * distance) * S
        aim.location = target * S
        bpy.context.view_layer.update()
        seen = [world_to_camera_view(scene, camera, q * S) for q in points]
        xs, ys = [v.x for v in seen], [v.y for v in seen]
        return min(xs), max(xs), min(ys), max(ys)

    target = centre
    for _ in range(6):   # re-centre on what is seen, then close in
        low, high = 50.0, 3000.0
        for _ in range(30):
            mid = (low + high) / 2
            x0, x1, y0, y1 = spill(mid, target)
            if x1 - x0 > 1 - 2 * margin or y1 - y0 > 1 - 2 * margin:
                low = mid
            else:
                high = mid
        x0, x1, y0, y1 = spill(high, target)
        right = Vector((-ray.y, ray.x, 0)).normalized()
        up = ray.cross(right)
        span = 2 * high * math.tan(camera.data.angle / 2)
        target = target + right * ((x0 + x1) / 2 - 0.5) * span + up * ((y0 + y1) / 2 - 0.5) * span * 1080 / 1920
    SHOTS[name] = (tuple(target + ray * high), tuple(target))


box_points = [(x, y, z) for x in (-79.5, 79.5) for y in (-79.5, 79.5) for z in (0, 10)]
lid_points = [(x - 172, y, z) for x, y, z in box_points]
fit('box', box_points)
fit('box2', box_points)
SHOTS['open2'] = SHOTS['open']
fit('open', box_points + [(x, y, 176) for x in (-90, -80) for y in (-78, 78)])   # the lid standing on its edge
fit('open2', box_points + lid_points)
fit('rules', lid_points, margin=0.04)


def shot(name, at):
    loc, look = SHOTS[name]
    camera.location = Vector(loc) * S
    aim.location = Vector(look) * S
    camera.keyframe_insert('location', frame=at)
    aim.keyframe_insert('location', frame=at)


bpy.ops.object.light_add(type='SUN', rotation=(0.75, 0.1, 0.6))
bpy.context.object.data.energy = 3.2
bpy.context.object.data.angle = 0.1
bpy.ops.object.light_add(type='AREA', location=(-3, -3, 4))
bpy.context.object.data.energy = 250
bpy.context.object.data.size = 4
world = bpy.data.worlds.new('world')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.85
scene.world = world

# ---------- The film ----------
sec = lambda s: round(s * FPS)

# Intro: the closed box.
f0, f1 = T['intro']
shot('box', f0)
shot('box2', f1)

# The lid comes off and shows the rules inside; the tray is the board.
f0, f1 = T['open']
to(lid, f0 + sec(0.6), f0 + sec(1.4), loc=(0, 0, 22))
to(lid, f0 + sec(1.4), f0 + sec(3.4), loc=LID_OFF[0], rot=LID_OFF[1], arc=75)
shot('open', f0 + sec(1.2))
shot('open', f0 + sec(2.5))
shot('open2', f0 + sec(3.5))
shot('open2', f0 + sec(4.2))
shot('rules', f0 + sec(5.0))
shot('rules', f0 + sec(7.6))
shot('wide', f1 - sec(1.0))

# Twenty tiles leave the box for the table; the castles stay.
f0, f1 = T['out']
shot('wide', f0)
order = list(tiles)
slots_on_table = [Vector((153 + 31 * c + rng.uniform(-2.5, 2.5), -46 + 31 * r + rng.uniform(-2.5, 2.5), layout['thickness'] / 2)) for r in range(4) for c in range(5)]
rng.shuffle(slots_on_table)
where = {}
for n, tid in enumerate(order):
    start = f0 + sec(0.8) + n * 7
    where[tid] = slots_on_table[n]
    to(tiles[tid], start, start + sec(1.0), loc=where[tid], rot=face(blue_up[tid], rng.uniform(-30, 30)), arc=45)

# They are shuffled, then laid as a pyramid with every row over the one before.
f0, f1 = T['pyramid']
for round_ in range(2):
    spots = [where[tid] for tid in order]
    rng.shuffle(spots)
    start = f0 + sec(0.2) + round_ * sec(1.1)
    for n, tid in enumerate(order):
        if rng.random() < 0.5:
            blue_up[tid] = not blue_up[tid]
        where[tid] = spots[n]
        to(tiles[tid], start + n % 4, start + sec(1.0), loc=where[tid], rot=face(blue_up[tid], rng.uniform(-40, 40)), arc=14 + 5 * (n % 4))

ROWS = [2, 3, 4, 5, 6]
TILT = math.asin(4 / 17)
slot_pose = []
for r, count in enumerate(ROWS):
    for i in range(count):
        x = 215 + (i - (count - 1) / 2) * 27.5
        y = 34 - 17 * r
        z = 2.0 if r == 0 else 12.5 * math.sin(TILT) + 2 * math.cos(TILT)
        slot_pose.append((Vector((x, y, z)), 0.0 if r == 0 else TILT))
in_slot = {}
for slot, tid in enumerate(game['deal']):
    start = f0 + sec(2.4) + slot * 6
    loc, tilt = slot_pose[slot]
    blue_up[tid] = rng.random() < 0.5
    turn = 90 * rng.randrange(4)
    to(tiles[tid], start, start + sec(0.9), loc=loc, rot=face(blue_up[tid], turn, tilt), arc=28)
    in_slot[slot] = tid
shot('wide', f0 + sec(2.2))
shot('pyramid', f1 - sec(0.5))

# The game itself.
on_cell = {game['castles'][0]: castles[0], game['castles'][1]: castles[1]}
owner_of = {}


def play(ply, lift, land, hover=None):
    """One recorded move: the tile leaves the pyramid at `lift` and lies on the board at `land`."""
    move = game['moves'][ply]
    tid = in_slot.pop(move['slot'])
    obj = tiles[tid]
    blue = move['player'] == 0
    turn = -90 * move['rot']
    above = state[obj.name]['loc'] + Vector((0, 0, 34))
    target = SPOTS[move['cell']]
    quick = land - lift < 40   # too short for separate steps: rise, then turn over on the way, then set down
    if quick:
        up, down = lift + round((land - lift) * 0.25), land - round((land - lift) * 0.25)
        to(obj, lift, up, loc=above)
        to(obj, up, down, loc=target + Vector((0, 0, 30)), rot=face(blue, turn))
        to(obj, down, land, loc=target)
    else:
        to(obj, lift, lift + 16, loc=above, rot=face(blue_up[tid], math.degrees(state[obj.name]['rot'][2])))
        rest = lift + 16
        if hover:
            key(obj, hover - 24)
            rest = hover
            to(obj, hover - 24, hover, rot=face(blue, turn))   # turned over to one's own colour, in the air
        else:
            to(obj, rest, rest + 14, rot=face(blue, turn))
            rest += 14
        to(obj, rest, land - 10, loc=target + Vector((0, 0, 30)), arc=12)
        to(obj, land - 10, land, loc=target)
    blue_up[tid] = blue
    on_cell[move['cell']] = obj
    owner_of[move['cell']] = move['player']
    glow = 17 if quick else 40
    for hit in move['flipped'] + move['answered']:
        beam(target, SPOTS[hit], land + 2, land + glow, RED if hit in move['flipped'] else WHITE)
    for hit in move['answered']:
        ring(SPOTS[hit], (0, 0, 0), land + 3, land + (18 if quick else 60), WHITE)
    for n, hit in enumerate(move['flipped']):
        victim = on_cell[hit]
        start = land + (2 if quick else 24 + n * 10)
        rise, over, fall = (4, 7, 4) if quick else (9, 12, 8)
        owner_of[hit] = move['player']
        turn_now = math.degrees(state[victim.name]['rot'][2])
        to(victim, start, start + rise, loc=SPOTS[hit] + Vector((0, 0, 15)))
        to(victim, start + rise, start + rise + over, rot=face(blue, turn_now))
        to(victim, start + rise + over, start + rise + over + fall, loc=SPOTS[hit])
    for slot in move['opened']:
        loc, tilt = slot_pose[slot]
        ring(loc, (tilt, 0, 0), land + (3 if quick else 14), land + (19 if quick else 75), GOLD)
    return land


def spread(seg, plies, pause=0.0, tail=1.0):
    f0, f1 = T[seg]
    window = (f1 - f0 - sec(pause) - sec(tail)) / len(plies)
    for n, ply in enumerate(plies):
        lift = round(f0 + sec(pause) + n * window)
        play(ply, lift, lift + round(window * 0.8 if window < 40 else min(window * 0.62, 78)))


# "Take any open tile": the open row lights up, the first tile rises.
f0, f1 = T['take']
shot('pyramid', f0 + sec(4.5))
for slot in range(14, 20):
    loc, tilt = slot_pose[slot]
    ring(loc, (tilt, 0, 0), f0 + sec(3.2), f0 + sec(7.5), GOLD)
# "Put it beside your castle": the free cells light up, the tile is turned to blue and laid.
g0, g1 = T['place']
shot('wide', g0 + sec(1.5))
home = SPOTS[game['castles'][0]]
for cell in (17, 21, 23):
    ring(SPOTS[cell] - Vector((0, 0, 2)), (0, 0, 0), g0 + sec(2.5), g0 + sec(7.2), material('blue glow', (0.2, 0.5, 1.0), glow=5), lift=2.2)
play(0, f1 - sec(1.4), g1 - sec(2.2), hover=g0 + sec(2.4))
shot('wide', g1)

spread('reply', [1], pause=0.4)
spread('opened', [2, 3], pause=0.3)

f0, f1 = T['attack']
shot('wide', f0)
shot('board', f0 + sec(3.0))
play(4, f0 + sec(0.8), f0 + sec(4.2))
f0, f1 = T['counter']
play(5, f0 + sec(0.3), f0 + sec(2.8))
f0, f1 = T['defence']
play(6, f0 + sec(1.0), f0 + sec(4.6))
shot('board', f1 - sec(1.5))
shot('wide', f1)

# The rest of the game runs through both lines at one pace.
T['rest'] = (T['think'][0], T['fast'][1])
spread('rest', list(range(7, 20)), pause=0.2, tail=0.5)

# Scoring: each colour's tiles hop in turn, then the sums appear where the pyramid was.
f0, f1 = T['score']
shot('wide', f0)
shot('score', f0 + sec(1.5))
final = game['final']
for player, begin in ((0, f0 + sec(0.8)), (1, f0 + sec(4.2))):
    mine = sorted(cell for cell, who in owner_of.items() if who == player) + [game['castles'][player]]
    for n, cell in enumerate(mine):
        obj = on_cell[cell]
        start = begin + n * 5
        rest = state[obj.name]['loc'].copy()
        to(obj, start, start + 6, loc=rest + Vector((0, 0, 9)))
        to(obj, start + 6, start + 13, loc=rest)
    tone = material('blue words', (0.03, 0.2, 0.9), glow=0.7) if player == 0 else material('gold words', (0.95, 0.55, 0.05), glow=1.3)
    total = final[player]
    words(f"{total['tiles']} + {total['crowns']} = {total['total']}", (200, 24 - 48 * player, 16), 23, tone, begin + sec(1.6), f1 - 4, lean=math.radians(52))
winner = 0 if final[0]['total'] > final[1]['total'] else 1
shot('score', f1)

# Everything goes back into the box and the lid clicks on.
f0, f1 = T['pack']
shot('wide', f0 + sec(1.0))
for n, (tid, obj) in enumerate(tiles.items()):
    start = f0 + sec(0.3) + n * 2
    to(obj, start, start + sec(1.3), loc=SPOTS[HOME[tid]], rot=face(blue_up[tid], 0), arc=38 + 4 * (n % 5))
to(lid, f0 + sec(2.6), f0 + sec(4.3), loc=(0, 0, 22), rot=LID_ON[1], arc=75)
to(lid, f0 + sec(4.3), f0 + sec(4.8), loc=LID_ON[0])
shot('box2', f1 - 1)

# The site: a picture of it, far from the table, and its address.
f0, f1 = T['site']
picture = HERE / 'site-uk.png'
bpy.ops.mesh.primitive_plane_add(size=1, location=(3000 * S, 0, 0.02))
screen = bpy.context.object
screen.scale = (215 * S, 144.5 * S, 1)
screen.location.y = 10 * S
m = bpy.data.materials.new('screen')
m.use_nodes = True
nodes, links = m.node_tree.nodes, m.node_tree.links
image = nodes.new('ShaderNodeTexImage')
image.image = bpy.data.images.load(str(picture))
shader = nodes['Principled BSDF']
links.new(image.outputs['Color'], shader.inputs['Base Color'])
links.new(image.outputs['Color'], shader.inputs['Emission Color'])
shader.inputs['Emission Strength'].default_value = 0.9
shader.inputs['Roughness'].default_value = 0.9
screen.data.materials.append(m)
bpy.ops.mesh.primitive_plane_add(size=1, location=(3000 * S, 0, 0.01))
backdrop = bpy.context.object
backdrop.scale = (900 * S, 600 * S, 1)
backdrop.data.materials.append(material('backdrop', (0.012, 0.016, 0.022), rough=1.0))
words('denyspiven.github.io/Battle-of-Castles-Board-Game', (3000, -72, 3), 7.5, material('address', (0.9, 0.86, 0.75), glow=1.2), f0 + sec(1.0), f1, lean=0)
shot('site', f0)
shot('site2', f1 - 1)

# The end: the closed box again.
f0, f1 = T['end']
shot('box2', f0)
shot('box', LAST)

# ---------- Render ----------
scene.view_settings.view_transform = 'Standard'
for engine in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
    try:
        scene.render.engine = engine
        break
    except TypeError:
        continue
scene.eevee.taa_render_samples = 32
for name, value in (('shadow_ray_count', 3), ('shadow_step_count', 10)):
    if hasattr(scene.eevee, name):
        setattr(scene.eevee, name, value)
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.image_settings.file_format = 'PNG'
print('FRAMES', LAST, json.dumps({k: v for k, v in T.items()}))

if ARGS[:1] == ['stills']:
    scene.render.resolution_percentage = int(ARGS[2]) if len(ARGS) > 2 else 50
    for at in [int(a) for a in ARGS[1].split(',')]:
        scene.frame_set(at)
        scene.render.filepath = str(OUT / 'stills' / f'{at:05d}.png')
        bpy.ops.render.render(write_still=True)
elif ARGS[:1] == ['anim']:
    scene.frame_start = int(ARGS[1]) if len(ARGS) > 1 else 1
    scene.frame_end = int(ARGS[2]) if len(ARGS) > 2 else LAST
    scene.render.filepath = str(OUT / 'frames' / 'f')
    scene.render.use_overwrite = False
    bpy.ops.render.render(animation=True)
elif ARGS[:1] == ['save']:
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'film.blend'))
elif ARGS[:1] == ['photo']:
    # Two pictures from straight above for the sell sheet: lid, board and pyramid in a row; and the closed box.
    def above(centre, width, size, at, name):
        scene.frame_set(at)
        camera.animation_data_clear()
        for c in list(camera.constraints):
            camera.constraints.remove(c)
        camera.data.type = 'ORTHO'
        camera.data.ortho_scale = width * S
        camera.location = (centre[0] * S, centre[1] * S, 5)
        camera.rotation_euler = (0, 0, 0)
        scene.render.resolution_x, scene.render.resolution_y = size
        scene.render.filepath = str(OUT / 'stills' / name)
        bpy.ops.render.render(write_still=True)

    ROW = (3600, 930)
    language = ARGS[1] if len(ARGS) > 1 else 'en'
    if language != 'uk':
        for child in list(lid.children):
            bpy.data.objects.remove(child)
        for colour in COLOURS:
            load(PARTS / f'lid-{colour}.stl', colour, lid)
    # Lower row, taken first while everything is still packed: the lid inside up, the tray's underside, the full box.
    scene.frame_set(1)
    lid.animation_data_clear()
    lid.location = Vector((-466, 0, 0)) * S
    lid.rotation_euler = LID_OFF[1]
    under = empty('under')
    for colour in COLOURS:
        path = PARTS / f'under-{language}-{colour}.stl'
        if path.exists():
            load(path, colour, under)
    bpy.context.view_layer.update()
    height = max((child.matrix_world @ Vector(corner)).z for child in under.children for corner in child.bound_box) / S
    under.location = Vector((-233, 0, height)) * S
    under.rotation_euler = (0, PI, 0)
    above((-233, 0), 700, ROW, 1, f'photo-{language}-2.png')
    under.location.x = -50
    # Upper row, seven moves in; the pyramid is restaged so that both ends of its widest row are still there.
    scene.frame_set(3088)
    lid.location = Vector((-233, 0, layout['lid_height'])) * S
    lid.rotation_euler = LID_ON[1]
    left = {slot: tid for slot, tid in enumerate(game['deal'])}
    for move in game['moves'][:7]:
        left.pop(move['slot'])
    # The film's own game is restaged by hand; any other is closed up into full rows from the top, so no tile hangs.
    restage = {11: 5, 12: 9, 17: 14, 18: 19} if 'FILM_GAME' not in os.environ else {slot: n for n, slot in enumerate(sorted(left))}
    for obj in scene.objects:
        if obj.name.startswith('words'):
            obj.hide_render = True
    for slot, tid in left.items():
        obj = tiles[tid]
        obj.animation_data_clear()
        obj.location = (slot_pose[restage.get(slot, slot)][0] + Vector((18, 0, 0))) * S
        if 'FILM_GAME' in os.environ:
            obj.rotation_euler = face(blue_up[tid], 0, slot_pose[restage.get(slot, slot)][1])
    above((0, 0), 700, ROW, 3088, f'photo-{language}-1.png')
