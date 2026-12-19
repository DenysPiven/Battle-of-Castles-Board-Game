"""Generates 3D-printable parts for Crests: tiles, castles and a box whose tray is the board.

Run:  models/.venv/bin/python models/build.py
Needs: manifold3d, numpy, shapely (see models/README.md).
All dimensions are millimetres. Change the numbers in SIZES and FIT to resize the set.
"""
import json
import math
import struct
import subprocess
from pathlib import Path

import numpy as np
from manifold3d import CrossSection, Manifold, OpType
from shapely import affinity
from shapely.geometry import Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent / 'out'
SQRT3 = math.sqrt(3)

# Tile size per variant: square side, hex flat-to-flat distance, triangle side.
SIZES = {'square': 38.0, 'hex': 38.0, 'tri': 48.0}

FIT = {
    'tile_thickness': 4.0,   # two colours: change filament at half of this height
    'relief': 0.6,           # depth of arrows and crowns, on both faces
    'pocket_clearance': 0.2, # gap around a tile in its pocket, per side
    'divider': 1.6,          # wall between two pockets
    'pocket_depth': 2.0,     # tiles stand proud of the tray by thickness - depth
    'floor': 3.0,            # tray floor under the pockets
    'dimple_depth': 2.0,     # press-to-tilt dimple under one edge of each tile
    'dimple_radius': 10.0,   # radius of the sphere that cuts the dimple
    'wall': 2.4,             # tray rim around the outer pockets
    'lid_clearance': 0.15,   # gap between tray and lid skirt, per side
    'lid_wall': 1.6,
    'lid_top': 1.2,
    'lid_headroom': 0.3,     # gap between the tiles and the lid: less than pocket depth, so tiles stay put
    'corner': 2.5,           # corner rounding of square tiles
    'plate_gap': 3.0,        # spacing between tiles on the print plate
}

CASTLE = [(30, 72), (30, 34), (38, 34), (38, 42), (46, 42), (46, 34), (54, 34), (54, 42), (62, 42), (62, 34), (70, 34), (70, 72)]


# ---------- 2D helpers (shapely) ----------

def rot_screen(points, degrees, cx, cy):
    """Rotates drawing coordinates (y down) clockwise on screen, as SVG rotate() does."""
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c) for x, y in points]


def diamonds(count, cx, cy, scale=1.0):
    shapes = []
    for i in range(count):
        x = (i - (count - 1) / 2) * 16
        pts = [(x, -8), (x + 6, 0), (x, 8), (x - 6, 0)]
        shapes.append([(cx + px * scale, cy + py * scale) for px, py in pts])
    return shapes


class Shape:
    """One tile shape: outline and marks, drawn in the same units as src/tile.js, then scaled to mm."""

    def __init__(self, variant):
        self.variant = variant
        size = SIZES[variant]
        if variant == 'square':
            self.unit, self.centre = size / 100, (50, 50)
            self.inradius = size / 2
            half = size / 2 - FIT['corner']
            self.outline = Polygon([(-half, -half), (half, -half), (half, half), (-half, half)]).buffer(FIT['corner'], 16)
        elif variant == 'hex':
            self.unit, self.centre = size / 86.6, (50, 43.3)
            self.inradius = size / 2
            r = size / SQRT3
            self.outline = Polygon([(r * math.cos(math.radians(60 * k)), r * math.sin(math.radians(60 * k))) for k in range(6)])
        else:
            self.unit, self.centre = size / 100, (50, 57.735)
            self.inradius = size / (2 * SQRT3)
            raw = Polygon([(0, 2 * self.inradius), (size / 2, -self.inradius), (-size / 2, -self.inradius)])
            self.outline = raw.buffer(-1.5).buffer(1.5, 12)  # soften the three points

    def to_mm(self, points):
        cx, cy = self.centre
        return Polygon([((x - cx) * self.unit, -(y - cy) * self.unit) for x, y in points])

    def marks(self, mask, crowns, castle=False):
        cx, cy = self.centre
        shapes = []
        if self.variant == 'square':
            arrow, step, dirs, small = [(50, 7), (62, 24), (38, 24)], 45, 8, 1.0
        elif self.variant == 'hex':
            arrow, step, dirs, small = [(50, 7), (60, 21), (40, 21)], 60, 6, 1.0
        else:
            arrow, step, dirs, small = [(cx, cy - 25), (cx + 9, cy - 13), (cx - 9, cy - 13)], 60, 6, 0.62
        for d in range(dirs):
            if mask & (1 << d):
                shapes.append(rot_screen(arrow, d * step, cx, cy))
        shapes += diamonds(crowns, cx, cy, small)
        if castle:
            k = {'square': 1.0, 'hex': 0.8, 'tri': 0.62}[self.variant]
            shapes.append([(cx + (x - 50) * k, cy + (y - 53) * k) for x, y in CASTLE])
        return unary_union([self.to_mm(s) for s in shapes]) if shapes else None


# ---------- 3D helpers (manifold) ----------

def contours(geom):
    polys = [geom] if geom.geom_type == 'Polygon' else list(geom.geoms)
    rings = []
    for p in polys:
        p = orient(p, 1.0)  # outer rings counter-clockwise, holes clockwise
        rings.append(np.array(p.exterior.coords[:-1]))
        rings += [np.array(i.coords[:-1]) for i in p.interiors]
    return rings


def extrude(geom, height, z=0.0):
    return Manifold.extrude(CrossSection(contours(geom)), height).translate((0, 0, z))


def tile_solid(shape, mask, crowns, castle=False):
    t, depth = FIT['tile_thickness'], FIT['relief']
    solid = extrude(shape.outline, t)
    marks = shape.marks(mask, crowns, castle)
    if marks is not None:
        solid -= extrude(marks, depth + 0.01, t - depth)
        # The back shows the same picture after the tile is turned over sideways, so it is cut mirrored.
        solid -= extrude(affinity.scale(marks, xfact=-1, origin=(0, 0)), depth + 0.01, -0.01)
    return solid


def write_stl(path, solid):
    mesh = solid.to_mesh()
    verts = np.asarray(mesh.vert_properties)[:, :3]
    tris = verts[np.asarray(mesh.tri_verts)]
    normals = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    lengths = np.linalg.norm(normals, axis=1, keepdims=True)
    normals = np.divide(normals, lengths, out=np.zeros_like(normals), where=lengths > 0)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, 'wb') as f:
        f.write(b'Crests'.ljust(80, b' '))
        f.write(struct.pack('<I', len(tris)))
        for n, tri in zip(normals, tris):
            f.write(struct.pack('<12fH', *n, *tri.flatten(), 0))
    return tris


def size_of(solid):
    box = solid.bounding_box()
    return tuple(round(box[i + 3] - box[i], 1) for i in range(3))


# ---------- Board geometry ----------

def cells(variant, board):
    """Centre (x, y), rotation in degrees and tilt direction for every board cell, y up."""
    size = SIZES[variant]
    gap = 2 * FIT['pocket_clearance'] + FIT['divider']
    out = []
    if variant == 'square':
        pitch = size + gap
        for c in board['layout']:
            out.append(((c['col'] - 2) * pitch, (2 - c['row']) * pitch, 0, -90))
    elif variant == 'hex':
        s = (size + gap) / SQRT3
        for c in board['layout']:
            out.append((1.5 * c['q'] * s, -SQRT3 * (c['r'] + c['q'] / 2) * s, 0, -90))
    else:
        side = size + gap * SQRT3
        h = side * SQRT3 / 2
        for c in board['layout']:
            x = (c['x'] / 2 + 0.5) * side - 2 * side
            y_screen = c['row'] * h + (h / 3 if c['down'] else 2 * h / 3) - 2 * h
            out.append((x, -y_screen, 180 if c['down'] else 0, 90 if c['down'] else -90))
    return out


def place(geom, cell):
    x, y, turn, _ = cell
    return affinity.translate(affinity.rotate(geom, turn, origin=(0, 0)), x, y)


def box(variant, board, shape):
    f = FIT
    spots = cells(variant, board)
    pockets = unary_union([place(shape.outline.buffer(f['pocket_clearance'], 8), c) for c in spots])
    outline = pockets.convex_hull.buffer(f['wall'], 24)
    tray_height = f['floor'] + f['pocket_depth']
    tray = extrude(outline, tray_height) - extrude(pockets, f['pocket_depth'] + 0.01, f['floor'])

    # A dimple under one edge of each pocket: press that edge and the tile tips up to be picked.
    r, depth = f['dimple_radius'], f['dimple_depth']
    offset = shape.inradius - math.sqrt(r * r - (r - depth) ** 2) * 0.55
    ball = Manifold.sphere(r, 48)
    dimples = []
    for cell in spots:
        a = math.radians(cell[3])
        dimples.append(ball.translate((cell[0] + offset * math.cos(a), cell[1] + offset * math.sin(a), f['floor'] + r - depth)))
    reach = extrude(pockets, f['floor'] + 0.01, 0.6)  # keeps dimples inside their pockets and off the bottom skin
    tray -= Manifold.batch_boolean(dimples, OpType.Add) ^ reach

    inner = outline.buffer(f['lid_clearance'], 24)
    outer = inner.buffer(f['lid_wall'], 24)
    cavity = tray_height + (f['tile_thickness'] - f['pocket_depth']) + f['lid_headroom']
    lid = extrude(outer, cavity + f['lid_top']) - extrude(inner, cavity + 0.01, f['lid_top'])  # printed top down
    return tray, lid, spots, outline


def plate(variant, shape, tiles):
    """All tiles of a variant laid out for one print job."""
    gap = FIT['plate_gap']
    size = SIZES[variant]
    solids = []
    if variant == 'tri':
        per_row, dx, dy = 7, size / 2 + gap, size * SQRT3 / 2 + gap
        for i, t in enumerate(tiles):
            col, row = i % per_row, i // per_row
            solid = tile_solid(shape, t['mask'], t['crowns'])
            if col % 2:
                solid = solid.rotate((0, 0, 180)).translate((0, shape.inradius, 0))
            solids.append(solid.translate((col * dx, -row * dy, 0)))
    else:
        per_row = 5 if variant == 'square' else 4
        dx = (size if variant == 'square' else 2 * size / SQRT3) + gap
        dy = size + gap
        for i, t in enumerate(tiles):
            solids.append(tile_solid(shape, t['mask'], t['crowns']).translate(((i % per_row) * dx, -(i // per_row) * dy, 0)))
    return Manifold.batch_boolean(solids, OpType.Add)


# ---------- Checks and preview ----------

def check_fit(variant, shape, tray, lid, spots):
    f = FIT
    blanks = [extrude(place(shape.outline, c), f['tile_thickness'], f['floor']) for c in spots]
    packed = Manifold.batch_boolean(blanks, OpType.Add)
    lid_on = lid.rotate((180, 0, 0)).translate((0, 0, f['floor'] + f['pocket_depth'] + (f['tile_thickness'] - f['pocket_depth']) + f['lid_headroom'] + f['lid_top']))
    clash = {
        'tiles_vs_tray': round((packed ^ tray).volume(), 3),
        'tiles_vs_lid': round((packed ^ lid_on).volume(), 3),
        'tray_vs_lid': round((tray ^ lid_on).volume(), 3),
    }
    return clash, lid_on


def preview_parts(folder, board, shape, tray, lid, spots, tiles):
    """Meshes for models/render.py: the tray with every piece in place, split by plastic colour."""
    half = FIT['tile_thickness'] / 2
    colours = {0: [], 1: []}
    castles = board['castleCells']
    free = [i for i in range(len(spots)) if i not in castles]
    pieces = [(castles[0], tile_solid(shape, 0, 0, castle=True), 0, True), (castles[1], tile_solid(shape, 0, 0, castle=True), 1, True)]
    pieces += [(free[n], tile_solid(shape, t['mask'], t['crowns']), n % 2, False) for n, t in enumerate(tiles)]
    for cell, solid, owner, single in pieces:
        x, y, turn, _ = spots[cell]
        placed = solid.rotate((0, 0, turn)).translate((x, y, FIT['floor']))
        top, bottom = placed.split_by_plane((0, 0, 1), FIT['floor'] + half)
        colours[owner].append(top)
        colours[owner if single else 1 - owner].append(bottom)
    width = size_of(tray)[0]
    write_stl(folder / 'tray.stl', tray)
    write_stl(folder / 'lid.stl', lid.translate((width + 12, 0, 0)))
    write_stl(folder / 'azure.stl', Manifold.batch_boolean(colours[0], OpType.Add))
    write_stl(folder / 'or.stl', Manifold.batch_boolean(colours[1], OpType.Add))


def main():
    dump = subprocess.run(
        ['node', '--input-type=module', '-e',
         "import { VARIANTS } from './src/engine.js';"
         "console.log(JSON.stringify(Object.fromEntries(Object.entries(VARIANTS).map(([k, v]) =>"
         "[k, { tiles: v.tiles, layout: v.layout, castleCells: v.castleCells }]))))"],
        cwd=ROOT, capture_output=True, text=True, check=True)
    boards = json.loads(dump.stdout)
    report = {}
    for variant, board in boards.items():
        shape = Shape(variant)
        tiles = board['tiles']
        tray, lid, spots, _ = box(variant, board, shape)
        parts = {
            'tiles-plate': plate(variant, shape, tiles),
            'castle': tile_solid(shape, 0, 0, castle=True),
            'tray': tray,
            'lid': lid,
        }
        clash, _ = check_fit(variant, shape, tray, lid, spots)
        info = {'pieces': len(tiles) + 2, 'pockets': len(spots), 'clash_mm3': clash, 'parts': {}}
        for name, solid in parts.items():
            write_stl(OUT / variant / f'{name}.stl', solid)
            info['parts'][name] = {
                'size_mm': size_of(solid),
                'volume_cm3': round(solid.volume() / 1000, 1),
                'status': str(solid.status()).split('.')[-1],
            }
        preview_parts(OUT / '_preview' / variant, board, shape, tray, lid, spots, tiles)
        report[variant] = info
    (OUT / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
