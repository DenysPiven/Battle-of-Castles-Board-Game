"""Generates 3D-printable parts for Battle of Castles: pieces and a square box whose tray is the board.

Run:  models/.venv/bin/python models/build.py
Needs: manifold3d, numpy, shapely, matplotlib (see models/README.md).
All dimensions are millimetres. Change the numbers in SIZES, GAPS, FIT and LID_TEXT to adjust the set.
"""
import json
import math
import re
import struct
import subprocess
import zipfile
from pathlib import Path

import numpy as np
import qrcode
from manifold3d import CrossSection, Manifold, OpType
from matplotlib.font_manager import FontProperties
from matplotlib.textpath import TextPath
from shapely import affinity
from shapely.geometry import Polygon, box as rectangle
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent / 'out'
SQRT3 = math.sqrt(3)

# Tile size per variant: square side, hex flat-to-flat distance.
SIZES = {'square': 25.0, 'hex': 25.0}
# Finger gap between neighbouring tiles.
GAPS = {'square': 4.4, 'hex': 4.4}
VARIANT_NAMES = {'square': 'Squares', 'hex': 'Hexes'}

LID_TEXT = {
    'overline': 'BATTLE OF',
    'title': 'CASTLES',
    'author': 'Denys Piven',
    'details': '2 players  ·  20 minutes  ·  age 8+',
}

# Underside of the box: what a buyer reads in a shop, then the credits. {tiles} is filled in per board.
BOTTOM = {
    'title': 'BATTLE OF CASTLES',
    'blurb': [
        'Two castles. One shared pyramid of tiles.',
        'Every tile you place attacks along its arrows and turns enemy tiles to your colour.',
        'Strong tiles win ground. Weak tiles carry diamonds. Which will you take, and what will you leave for your rival?',
    ],
    'facts': [
        '2 players  \u00b7  20 minutes  \u00b7  age 8+',
        'Inside: {tiles} two-colour tiles and 2 castles.',
        'The rules are printed inside the lid.',
    ],
    'credits': ['Denys Piven', '\u00a9 2026'],
    # Two codes, each with a caption pointing at it; the addresses themselves are not printed.
    'codes': [
        ('\u25c2 Play', 'https://denyspiven.github.io/Battle-of-Castles-Board-Game/'),
        ('Contacts \u25b8', 'https://denyspiven.github.io/Contacts/'),
    ],
    'qr_module': 1.3,  # size of one QR square
}

# The same two faces in Ukrainian; anything not listed here is taken from the English.
LID_TEXT_UK = {
    'overline': 'БИТВА',
    'title': 'ЗАМКІВ',
    'author': 'Денис Півень',
    'details': '2 гравці  \u00b7  20 хвилин  \u00b7  вік 8+',
}
BOTTOM_UK = {
    'title': 'БИТВА ЗАМКІВ',
    'blurb': [
        'Два замки. Одна спільна піраміда плиток.',
        'Кожна плитка атакує вздовж своїх стрілок і перевертає чужі плитки на твій колір.',
        'Сильні плитки захоплюють поле. Слабкі несуть діаманти. Що візьмеш ти, а що лишиш суперникові?',
    ],
    'facts': [
        '2 гравці  \u00b7  20 хвилин  \u00b7  вік 8+',
        'Усередині: {tiles} двоколірних плиток і 2 замки.',
        'Правила надруковані всередині кришки.',
    ],
    'credits': ['Денис Півень', '\u00a9 2026'],
    'codes': [
        ('\u25c2 Грати', BOTTOM['codes'][0][1]),
        ('Контакти \u25b8', BOTTOM['codes'][1][1]),
    ],
}
lid_text = lambda language: {**LID_TEXT, **(LID_TEXT_UK if language == 'uk' else {})}
bottom_text = lambda language: {**BOTTOM, **(BOTTOM_UK if language == 'uk' else {})}

# The complete rules, inlaid inside the lid; no paper rulebook. Each entry is a paragraph, wrapped and
# justified by block(): '#' starts a heading, 'N  ' a numbered step. {rows} is the pyramid of the board.
MEMO = {
    'en': [
        '#SETUP',
        'Castles stand in the middle of two opposite edges. Shuffle the tiles and build a pyramid next to'
        ' the box: rows of {rows}; every tile lies on two tiles of the next, wider row.',
        '#YOUR TURN',
        '1  Take any tile that no other tile covers.',
        '2  Place it your colour up, turned any way, on a free space sharing a side with your colour.',
        '3  Each arrow flips the enemy tile it points at. Lay it back turned any way. A tile with an arrow'
        ' pointing back is safe. Flipped tiles do not flip others. Castles never flip.',
        '#END OF THE GAME',
        'The game ends when the pyramid is gone, or at once if a player has nowhere to place a tile on their turn.'
        ' Score 1 for each tile of your colour, castle included, and 1 for each diamond on them. Most points wins. A tie goes to the second player.',
    ],
    'uk': [
        '#ПІДГОТОВКА',
        'Замки стоять посередині двох протилежних країв. Перемішай плитки й виклади поруч піраміду:'
        ' ряди по {rows}; кожна плитка лежить на двох плитках наступного, ширшого ряду.',
        '#ТВІЙ ХІД',
        '1  Візьми плитку, яку не накриває жодна інша.',
        '2  Поклади її своїм кольором догори, повернувши як завгодно, на вільне місце впритул до свого кольору.',
        '3  Кожна стрілка перевертає чужу плитку, на яку вказує. Клади її назад, повернувши як завгодно. Плитка'
        ' зі стрілкою у відповідь у безпеці. Перевернуті плитки інших не перевертають. Замки не перевертаються.',
        '#КІНЕЦЬ ГРИ',
        'Гра закінчується, коли піраміда скінчилась, або одразу, щойно комусь у свій хід нікуди покласти плитку.'
        ' Рахуй 1 очко за кожну плитку свого кольору разом із замком і 1 за кожен діамант на них. Нічия — перемагає той, хто ходив другим.',
    ],
}

# Captions of the small diagrams under the rules inside the lid.
CAPTIONS = {
    'en': {'open': 'TAKE AN OPEN TILE', 'flips': 'FLIPS', 'safe': 'SAFE'},
    'uk': {'open': 'БЕРИ ВІДКРИТУ', 'flips': 'ПЕРЕВЕРТАЄ', 'safe': 'У БЕЗПЕЦІ'},
}

FIT = {
    'box_side': 150.0,       # square tray for every variant
    'box_corner': 3.0,
    'tile_thickness': 4.0,   # lower half blue, upper half yellow
    'inlay': 0.6,            # depth of the coloured arrows, diamonds and lettering
    'pocket_clearance': 0.2, # gap around a tile in its pocket, per side
    'pocket_depth': 1.6,     # tiles stand proud of the tray by thickness - depth
    'floor': 3.0,            # tray floor under the pockets
    'dimples': True,         # a hill in every pocket: push any edge of a tile down and the opposite one rises
    'dimple_depth': 1.5,     # how far the floor drops from the flat top to the pocket walls
    'dimple_reach': 4.0,     # width of the slope; the flat top is the pocket less two slopes
    'lid_clearance': 0.15,   # gap between tray and lid skirt, per side
    'lid_wall': 2.0,         # the snap grooves are cut into it and leave 0.85 mm
    'lid_top': 2.0,
    'memo_inlay': 0.4,       # depth of the rules reminder inside the lid
    'memo_cap': 4.2,         # height of its capital letters; much smaller text will not print cleanly
    'under_cap': 4.5,        # the same for the text under the tray, which is squashed against the bed and needs more
    'mark_min': 0.95,        # dots and other small marks of the lettering are never smaller than this
    'counter_min': 0.55,     # nor the holes inside letters
    'lid_headroom': 0.3,     # spare gap under the lid
    'corner': 1.8,           # corner rounding of square tiles
    'plate_gap': 3.0,
    # Snap that keeps the lid on: two springy arms cut into each side of the tray rim close to its corners, each with a bump
    # that clicks into a groove inside the lid skirt. The closed box is a plain block with no lip and no gaps: at the corners the lid
    # skirt reaches down to the table and covers the arms, and the middle of every side is a wall of the tray, flush with
    # the skirt and as high as the tiles, that the lid rests on. One hand takes the tray by these walls, the other the lid
    # by its corners, and they come apart.
    'latch_arm': 15.0,       # length of a spring arm
    'latch_at': 59.0,        # centre of an arm, measured from the middle of its side; its free end faces the corner, where the lid wall is stiff and a knock lands
    'latch_thick': 1.4,      # its thickness, measured in from the tray edge
    'latch_slot': 1.1,       # the cut that frees it; the free end moves 1.2 times as far as the bump, about 0.9 mm, and must not touch the rim behind
    'latch_bump': 0.9,       # how far the bump stands out of the tray edge
    'latch_foot': 1.2,       # the bump begins half a millimetre above this height
    'skirt_gap': 0.1,        # the lid skirt stops this far above the table
    'wall_top': 48.0,        # half the length of a tray wall at its top ...
    'wall_foot': 50.0,       # ... and at the table: the sloping ends guide the lid into place; the snap arms begin 51.5 mm from the middle
    'wall_gap': 0.2,         # between the ends of a wall and the lid skirt
}

# The lettering and pictures on the lid and under the tray are drawn for a box of this side, then scaled.
DESIGN_SIDE = 212.0

# Plastic colours: name -> colour written to the 3MF files.
COLOURS = {'blue': '#2C6FD8', 'yellow': '#E3B23A', 'light': '#EFE8D6', 'box': '#2A3038'}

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


def mirror_x(geom):
    return affinity.scale(geom, xfact=-1, origin=(0, 0))


def mirror_y(geom):
    return affinity.scale(geom, yfact=-1, origin=(0, 0))


def text(string, cap_height, weight='bold', family='DejaVu Serif', centred=True):
    """Outline of a line of text, centred on the origin, capital letters `cap_height` tall."""
    font = FontProperties(family=family, weight=weight)
    path = TextPath((0, 0), string, size=100, prop=font)
    shape = Polygon()
    for ring in path.to_polygons(closed_only=True):
        if len(ring) >= 4:
            shape = shape.symmetric_difference(Polygon(ring).buffer(0))  # even-odd: counters become holes
    cap = TextPath((0, 0), 'H', size=100, prop=font).get_extents().height
    shape = affinity.scale(shape, cap_height / cap, cap_height / cap, origin=(0, 0))
    shape = sturdy(shape)
    x0, _, x1, _ = shape.bounds
    return affinity.translate(shape, -(x0 + x1) / 2 if centred else 0, -cap_height / 2)


def sturdy(letters):
    """Grows what a 0.4 mm nozzle would lose: dots and accents, full stops and the holes inside letters.

    Works in the units the lettering is drawn in; the limits in FIT are millimetres on the finished box.
    """
    k = DESIGN_SIDE / FIT['box_side']
    mark, counter, clear = FIT['mark_min'] * k, FIT['counter_min'] * k, 0.45 * k

    def grown(geom, least):
        x0, y0, x1, y1 = geom.bounds
        return affinity.scale(geom, max(1, least / (x1 - x0)), max(1, least / (y1 - y0)), origin='center')

    bodies = [letters] if letters.geom_type == 'Polygon' else list(letters.geoms)
    out = []
    for body in bodies:
        x0, y0, x1, y1 = body.bounds
        if y1 - y0 < mark and x1 - x0 < 2.2 * mark:
            # The two dots of a diaeresis would grow into one bar, so they only grow taller.
            twin = any(b is not body and b.bounds[1] < y1 and b.bounds[3] > y0 and b.bounds[3] - b.bounds[1] < mark
                       and max(b.bounds[0] - x1, x0 - b.bounds[2]) < mark for b in bodies)
            body = affinity.scale(body, 1, max(1, mark / (y1 - y0)), origin='center') if twin else grown(body, mark)
            below = [b.bounds[3] for b in bodies if b.bounds[3] <= y0 and b.bounds[0] < x1 and b.bounds[2] > x0]
            if below:  # an accent keeps clear of its letter
                body = affinity.translate(body, 0, max(0, max(below) + clear - body.bounds[1]))
        holes = [grown(Polygon(ring), counter) for ring in body.interiors]
        out.append(Polygon(body.exterior).difference(unary_union(holes)) if holes else body)
    return unary_union(out)


def block(paragraphs, cap, width, justify=True):
    """Paragraphs wrapped to `width` and justified, top left corner at the origin. Returns (outline, height).

    '#Heading' is a heading, '' a small gap, 'N  text' a numbered step with a hanging indent.
    The last line of a paragraph stays flush left, as in print.
    """
    font = FontProperties(family='DejaVu Sans', weight='bold')
    unit = cap / TextPath((0, 0), 'H', size=100, prop=font).get_extents().height
    bar = TextPath((0, 0), '|', size=100, prop=font).get_extents().x1

    def advance(string):  # width including trailing spaces, which the outline alone would lose
        return (TextPath((0, 0), string + '|', size=100, prop=font).get_extents().x1 - bar) * unit if string else 0.0

    space, pitch = advance(' '), cap * 1.9
    shapes, y = [], 0.0
    for paragraph in paragraphs:
        if not paragraph:
            y -= cap * 0.9
            continue
        if paragraph.startswith('#'):
            size = cap * 1.25
            y -= cap * 0.5
            shapes.append(affinity.translate(text(paragraph[1:], size, family='DejaVu Sans', centred=False), 0, y - size / 2))
            y -= cap * 2.3
            continue
        numbered = re.match(r'(\d)  (.+)', paragraph)
        label, rest = numbered.groups() if numbered else ('', paragraph)
        indent = advance('0') + 2 * space if label else 0.0
        if label:
            shapes.append(affinity.translate(text(label, cap, family='DejaVu Sans', centred=False), 0, y - cap / 2))
        words = [(word, advance(word)) for word in rest.split()]
        lines, current, used = [], [], 0.0
        for word, w in words:
            if current and used + space + w > width - indent:
                lines.append(current)
                current, used = [], 0.0
            used += (space if current else 0.0) + w
            current.append((word, w))
        lines.append(current)
        for n, line in enumerate(lines):
            natural = sum(w for _, w in line) + space * (len(line) - 1)
            extra = (width - indent - natural) / max(len(line) - 1, 1)
            # Very loose lines read worse stretched than ragged, so those are left as they are.
            stretch = justify and n < len(lines) - 1 and len(line) > 1 and extra <= 1.3 * space
            gap = space + (extra if stretch else 0.0)
            x = indent
            for word, w in line:
                shapes.append(affinity.translate(text(word, cap, family='DejaVu Sans', centred=False), x, y - cap / 2))
                x += w + gap
            y -= pitch
    return unary_union(shapes), -y - (pitch - cap)


def qr_code(url, module):
    """A light square with the dark QR modules left out of it, lower left corner at the origin."""
    # Every code is laid on the same grid of 33 squares, whatever the length of its address; a shorter address
    # leaves room for stronger error correction.
    for level in (qrcode.constants.ERROR_CORRECT_H, qrcode.constants.ERROR_CORRECT_Q, qrcode.constants.ERROR_CORRECT_M):
        code = qrcode.QRCode(version=4, error_correction=level, border=0)
        code.add_data(url)
        try:
            code.make(fit=False)
            break
        except qrcode.exceptions.DataOverflowError:
            continue
    else:
        raise ValueError(f'{url} is too long for a code of 33 squares')
    matrix = code.get_matrix()
    n, quiet = len(matrix), 2
    dark = unary_union([rectangle(c, n - 1 - r, c + 1, n - r) for r, row in enumerate(matrix) for c, on in enumerate(row) if on])
    field = rectangle(-quiet, -quiet, n + quiet, n + quiet).difference(dark)
    return affinity.scale(affinity.translate(field, quiet, quiet), module, module, origin=(0, 0)), (n + 2 * quiet) * module


def memo(language, rows, cap):
    """The rules set in letters `cap` tall, top left corner at the origin. Returns (outline, height)."""
    listed = ', '.join(map(str, rows[:-1])) + (' and ' if language == 'en' else ' і ') + str(rows[-1])
    return block([p.format(rows=listed) for p in MEMO[language]], cap, DESIGN_SIDE - 16)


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
            self.cell = (size, size)
        elif variant == 'hex':
            self.unit, self.centre = size / 86.6, (50, 43.3)
            self.inradius = size / 2
            r = size / SQRT3
            self.outline = Polygon([(r * math.cos(math.radians(60 * k)), r * math.sin(math.radians(60 * k))) for k in range(6)])
            self.cell = (2 * r, size)

    def to_mm(self, points):
        cx, cy = self.centre
        return Polygon([((x - cx) * self.unit, -(y - cy) * self.unit) for x, y in points])

    def marks(self, mask, crowns, castle=False, turned=False):
        """`turned` draws the castle upside down, as the second player lays it: they sit at the opposite edge."""
        cx, cy = self.centre
        shapes = []
        if self.variant == 'square':
            arrow, step, dirs, small = [(50, 7), (62, 24), (38, 24)], 45, 8, 1.0
        else:
            arrow, step, dirs, small = [(50, 7), (60, 21), (40, 21)], 60, 6, 1.0
        for d in range(dirs):
            if mask & (1 << d):
                shapes.append(rot_screen(arrow, d * step, cx, cy))
        shapes += diamonds(crowns, cx, cy, small)
        if castle:
            k = {'square': 1.0, 'hex': 0.8}[self.variant]
            k = -k if turned else k
            shapes.append([(cx + (x - 50) * k, cy + (y - 53) * k) for x, y in CASTLE])
        return unary_union([self.to_mm(s) for s in shapes])


# ---------- Diagrams inside the lid ----------

def shift(art, dx, dy):
    return {name: affinity.translate(geom, dx, dy) for name, geom in art.items()}


def scaled(art):
    """Artwork is laid out for a box of DESIGN_SIDE and shrunk or grown with the real box."""
    k = FIT['box_side'] / DESIGN_SIDE
    return {name: affinity.scale(geom, k, k, origin=(0, 0)) for name, geom in art.items()}


def combine(arts):
    names = {name for art in arts for name in art}
    return {name: unary_union([art[name] for art in arts if name in art]) for name in names}


def extent(art):
    return unary_union(list(art.values())).bounds


def row(arts, gap):
    """Lays pictures out left to right, bottoms aligned, the whole row centred on x = 0 with its top at y = 0."""
    placed, x = [], 0.0
    for art in arts:
        x0, y0, x1, _ = extent(art)
        placed.append(shift(art, x - x0, -y0))
        x += x1 - x0 + gap
    whole = combine(placed)
    x0, _, x1, y1 = extent(whole)
    return shift(whole, -(x0 + x1) / 2, -y1)


def mini(shape, k, mask, colour, turn=0, castle=False, crowns=0):
    """A small tile for a diagram. Marks are light on blue; on yellow they are left in the lid's own colour."""
    outline = affinity.scale(affinity.rotate(shape.outline, turn, origin=(0, 0)), k, k, origin=(0, 0))
    drawn = mask or castle or crowns
    marks = affinity.scale(shape.marks(mask, crowns, castle, turned=colour == 'yellow'), k, k, origin=(0, 0)) if drawn else Polygon()
    art = {colour: outline.difference(marks)}
    if colour == 'blue' and drawn:
        art['light'] = marks
    return art


def captioned(art, caption):
    x0, y0, x1, _ = extent(art)
    label = affinity.translate(text(caption, 3.6, family='DejaVu Sans'), (x0 + x1) / 2, y0 - 5.5)
    return combine([art, {'light': label}])


def diagrams(shape, rows, language):
    """Three pictures: the pyramid with its open row, an arrow that flips, an arrow that is answered."""
    words = CAPTIONS[language]
    size = SIZES[shape.variant]

    # Pyramid: covered tiles as frames, the open row filled.
    k = 6.5 / shape.cell[1]
    step_x, step_y = shape.cell[0] * k + 1.2, shape.cell[1] * k * 0.62
    tiles = []
    for r, count in enumerate(rows):
        for i in range(count):
            tile = affinity.translate(affinity.scale(shape.outline, k, k, origin=(0, 0)), (i - (count - 1) / 2) * step_x, -r * step_y)
            tiles.append(tile if r == len(rows) - 1 else tile.difference(tile.buffer(-0.9)))
    pyramid = captioned({'light': unary_union(tiles)}, words['open'])

    # An attacker and its neighbour: which side they share depends on the board.
    k = 13 / shape.cell[1]
    if shape.variant == 'square':
        aim, back, idle, turn, angle, reach = 2, 6, 0, 0, 0, size * 1.1
    else:
        aim, back, idle, turn, angle, reach = 1, 4, 0, 0, 30, size * 1.1
    dx, dy = reach * k * math.cos(math.radians(angle)), reach * k * math.sin(math.radians(angle))

    def pair(target_mask, target_colour):
        attacker = mini(shape, k, 1 << aim, 'blue')
        target = shift(mini(shape, k, 1 << target_mask, target_colour, turn), dx, dy)
        return combine([attacker, target])

    pointer = {'light': Polygon([(0, 1.2), (6, 1.2), (6, 3.2), (10, 0), (6, -3.2), (6, -1.2), (0, -1.2)])}
    before, after = pair(idle, 'yellow'), pair(idle, 'blue')
    x0, y0, x1, y1 = extent(before)
    flips = combine([before, shift(pointer, x1 + 3, (y0 + y1) / 2), shift(after, x1 - x0 + 16, 0)])
    return row([pyramid, captioned(flips, words['flips']), captioned(pair(back, 'yellow'), words['safe'])], 14)


def position_picture(shape, board, position, width):
    """A game in progress, drawn small: tiles in their colours, empty spaces as frames."""
    spots = cells(shape.variant, board)
    footprint = unary_union([place(shape.outline, c) for c in spots]).bounds
    k = width / (footprint[2] - footprint[0])
    arts = []
    for (x, y, turn, _), tile in zip(spots, position):
        if tile:
            art = mini(shape, k, tile['mask'], 'blue' if tile['owner'] == 0 else 'yellow', turn, tile['castle'], tile['crowns'])
        else:
            outline = affinity.scale(affinity.rotate(shape.outline, turn, origin=(0, 0)), k, k, origin=(0, 0))
            art = {'light': outline.difference(outline.buffer(-0.8))}
        arts.append(shift(art, x * k, y * k))
    return combine(arts)


def bottom_art(shape, board, position, language='en'):
    """Artwork for the underside of the tray, as read when the box is turned over (x right, y up)."""
    cap, side = FIT['under_cap'], DESIGN_SIDE
    BOTTOM = bottom_text(language)
    left, top, width = -side / 2 + 9, side / 2 - 12, side - 18
    picture_width = 74
    title = affinity.translate(text(BOTTOM['title'], 9), 0, top - 4.5)
    blurb, blurb_height = block([p for item in BOTTOM['blurb'] for p in (item, '')][:-1], cap, width - picture_width - 9)
    facts, facts_height = block([line.format(tiles=len(board['tiles'])) for line in BOTTOM['facts']], cap, width, justify=False)
    (play_caption, play_url), (contact_caption, contact_url) = BOTTOM['codes']
    play, code_side = qr_code(play_url, BOTTOM['qr_module'])
    contact, contact_side = qr_code(contact_url, BOTTOM['qr_module'])
    line = lambda string, size, y: affinity.translate(text(string, size, family='DejaVu Sans'), 0, y)
    small = FIT['memo_cap']

    def caption(string, right):
        """Beside its code, level with the top of it."""
        words = text(string, small, family='DejaVu Sans', centred=False)
        x = left + width - contact_side - 5 - words.bounds[2] if right else left + code_side + 5
        return affinity.translate(words, x, floor + code_side - small / 2 - 1)

    floor = -side / 2 + 9
    picture = position_picture(shape, board, position, picture_width)
    x0, y0, x1, y1 = extent(picture)
    body_top = top - 20
    body_height = max(blurb_height, y1 - y0)
    picture = shift(picture, left + width - x1, body_top - body_height / 2 - (y0 + y1) / 2)
    assert body_top - body_height - 7 - facts_height > floor + code_side + 8, 'the text under the tray does not fit'
    words = unary_union([
        title,
        rectangle(left, top - 13.2, left + width, top - 12.2),
        affinity.translate(blurb, left, body_top - (body_height - blurb_height) / 2),
        affinity.translate(facts, left, body_top - body_height - 7),
        rectangle(left, floor + code_side + 5, left + width, floor + code_side + 6),
        affinity.translate(play, left, floor),
        affinity.translate(contact, left + width - contact_side, floor),
        caption(play_caption, False),
        caption(contact_caption, True),
        line(BOTTOM['credits'][0], cap * 1.15, floor + cap * 2.9),
        line(BOTTOM['credits'][1], cap, floor + cap * 0.6),
    ])
    return scaled(combine([{'light': words}, picture]))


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


def join(solids):
    return Manifold.batch_boolean(solids, OpType.Add) if solids else Manifold()


def piece(shape, mask, crowns, castle=False):
    """One piece as plastic colours, lying as printed: blue half down, yellow half up.

    Marks are inlaid flush into both faces: light on blue, dark on yellow. The lower face is
    mirrored, so a piece turned over sideways shows the same picture. A castle is a tile like any
    other and turns over about the same axis; the second player just lays it facing their own edge.
    """
    t, depth = FIT['tile_thickness'], FIT['inlay']
    upper = extrude(shape.marks(mask, crowns, castle=castle), depth, t - depth)
    lower = extrude(mirror_x(shape.marks(mask, crowns, castle=castle)), depth, 0)
    body = extrude(shape.outline, t) - upper - lower
    above, below = body.split_by_plane((0, 0, 1), t / 2)
    # Marks on the yellow face are printed in the box plastic, so the whole set needs four spools: box, light, blue, yellow.
    return {'blue': below, 'yellow': above, 'light': lower, 'box': upper}


def move(parts, transform):
    return {name: transform(solid) for name, solid in parts.items()}


def merge(groups):
    names = {name for group in groups for name in group}
    return {name: join([group[name] for group in groups if name in group]) for name in sorted(names)}


def triangles(solid):
    mesh = solid.to_mesh()
    return np.asarray(mesh.vert_properties)[:, :3], np.asarray(mesh.tri_verts)


def write_stl(path, solid):
    verts, faces = triangles(solid)
    tris = verts[faces]
    normals = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    lengths = np.linalg.norm(normals, axis=1, keepdims=True)
    normals = np.divide(normals, lengths, out=np.zeros_like(normals), where=lengths > 0)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, 'wb') as f:
        f.write(b'Battle of Castles'.ljust(80, b' '))
        f.write(struct.pack('<I', len(tris)))
        for n, tri in zip(normals, tris):
            f.write(struct.pack('<12fH', *n, *tri.flatten(), 0))


def write_3mf(path, parts):
    """One object made of a part per plastic colour, for multi-colour printers."""
    names = list(parts)
    materials = ''.join(f'<base name="{n}" displaycolor="{COLOURS[n]}"/>' for n in names)
    objects, components = [], []
    for index, name in enumerate(names):
        verts, faces = triangles(parts[name])
        vertices = ''.join(f'<vertex x="{x:.4f}" y="{y:.4f}" z="{z:.4f}"/>' for x, y, z in verts)
        tris = ''.join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in faces)
        objects.append(f'<object id="{index + 2}" type="model" name="{name}" pid="1" pindex="{index}">'
                       f'<mesh><vertices>{vertices}</vertices><triangles>{tris}</triangles></mesh></object>')
        components.append(f'<component objectid="{index + 2}"/>')
    whole = len(names) + 2
    model = ('<?xml version="1.0" encoding="UTF-8"?>'
             '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
             f'<resources><basematerials id="1">{materials}</basematerials>{"".join(objects)}'
             f'<object id="{whole}" type="model" name="{path.stem}"><components>{"".join(components)}</components></object>'
             f'</resources><build><item objectid="{whole}"/></build></model>')
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>'
                   '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
        z.writestr('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>'
                   '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Target="/3D/3dmodel.model" Id="rel0" '
                   'Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
        z.writestr('3D/3dmodel.model', model)


def size_of(solid):
    b = solid.bounding_box()
    return tuple(round(b[i + 3] - b[i], 1) for i in range(3))


# ---------- Board and box ----------

def cells(variant, board):
    """Centre (x, y), rotation in degrees and tilt direction for every board cell, y up."""
    size = SIZES[variant]
    gap = GAPS[variant]
    out = []
    if variant == 'square':
        pitch = size + gap
        for c in board['layout']:
            out.append(((c['col'] - 2) * pitch, (2 - c['row']) * pitch, 0, -90))
    else:
        s = (size + gap) / SQRT3
        for c in board['layout']:
            out.append((1.5 * c['q'] * s, -SQRT3 * (c['r'] + c['q'] / 2) * s, 0, -90))
    return out


def place(geom, cell):
    x, y, turn, _ = cell
    return affinity.translate(affinity.rotate(geom, turn, origin=(0, 0)), x, y)


def rounded_square(side, corner):
    half = side / 2 - corner
    return rectangle(-half, -half, half, half).buffer(corner, 24)


def lid_height():
    f = FIT
    return f['floor'] + f['tile_thickness'] + f['lid_headroom'] + f['lid_top']


def pocketed(shape, outline, spots, dimpled):
    """A slab with a pocket at every spot; the spots listed in `dimpled` also get a hill floor."""
    f = FIT
    pockets = unary_union([place(shape.outline.buffer(f['pocket_clearance'], 8), c) for c in spots])
    solid = extrude(outline, f['floor'] + f['pocket_depth']) - extrude(pockets, f['pocket_depth'] + 0.01, f['floor'])

    # A hill in every pocket: the tile lies on a flat top and the floor slopes away to the walls on every side.
    # Push any edge or corner down with a fingertip and the tile tips over the rim of the top, lifting the
    # opposite side clear of its neighbours.
    depth, slope = f['dimple_depth'], f['dimple_reach']
    room = shape.outline.buffer(f['pocket_clearance'], 8)
    x0, y0, x1, y1 = room.bounds
    top = 1 - 2 * slope / min(x1 - x0, y1 - y0)
    hill = Manifold.extrude(CrossSection(contours(room)), depth, 0, 0.0, (top, top))
    moat = (extrude(room, depth + 0.01) - hill).translate((0, 0, f['floor'] - depth))
    moats = [moat.rotate((0, 0, spots[i][2])).translate((spots[i][0], spots[i][1], 0)) for i in dimpled]
    if moats:
        solid -= join(moats)
    return solid, pockets


def prism_along_y(profile, y0, y1):
    """A solid with the given (x, z) profile, running from y0 to y1."""
    return extrude(profile, y1 - y0).rotate((90, 0, 0)).translate((0, y1, 0))


def lid_outline(grow=0.0):
    f = FIT
    reach = f['lid_clearance'] + grow
    return rounded_square(f['box_side'] + 2 * reach, f['box_corner'] + reach)


def latch():
    """Snap between tray and lid, in the closed box's own coordinates (tray bottom at z = 0).

    Returns (cuts in the tray, bumps added to it, grooves cut in the lid).
    """
    f = FIT
    half, arm, thick, slot, bump, lip = f['box_side'] / 2, f['latch_arm'], f['latch_thick'], f['latch_slot'], f['latch_bump'], f['latch_foot']
    tall = f['floor'] + f['pocket_depth']
    inner = half - thick
    y0, y1 = f['latch_at'] - arm / 2, f['latch_at'] + arm / 2  # the arm is fixed at y0 and free at y1
    # The cut frees the arm from the rim.
    free = unary_union([rectangle(inner - slot, y0, inner, y1 + slot), rectangle(inner - slot, y1, half + 5, y1 + slot)])
    # Round the ends of the cut, so the root of the arm has no sharp corner to crack from.
    free = free.buffer(-0.3).buffer(0.3, 8)
    cut = extrude(free, tall + 0.02, -0.01)
    # Seen from the side: a gentle slope on top for closing, a slope of 45 degrees below for opening.
    profile = Polygon([(half - 0.2, lip + 0.5), (half + bump, lip + 1.6), (half + bump, lip + 1.8), (half - 0.2, lip + 3.3)])
    knob = prism_along_y(profile, y1 - 4.0, y1 - 0.4)
    deep = f['lid_clearance'] + bump + 0.1
    # The lower side of the groove follows the bump at 0.1 mm, so that the closed lid does not rattle.
    room = Polygon([(half, lip + 0.6), (half + deep, lip + 1.7), (half + deep, lip + 2.1), (half, lip + 3.7)])
    groove = prism_along_y(room, y1 - 4.6, y1 + 0.2)
    around = lambda solid: join([part.rotate((0, 0, turn)) for part in (solid, solid.mirror((0, 1, 0))) for turn in (0, 90, 180, 270)])
    return around(cut), around(knob), around(groove)


def walls(top, spare=0.0):
    """The middle of the four sides as seen from outside, from the table up to `top`; the lid leaves room for them with `spare` at the ends."""
    f = FIT
    high, a, b = lid_height() - f['lid_top'], f['wall_top'] + spare, f['wall_foot'] + spare
    at = lambda z: b + (a - b) * z / high
    face = Polygon([(-at(0), 0), (at(0), 0), (at(top), top), (-at(top), top)])
    one = prism_along_y(face, -f['box_side'], -f['box_side'] / 2 + 0.35)  # a little way into the rim: 2.5 mm thick
    return join([one.rotate((0, 0, turn)) for turn in (0, 90, 180, 270)])


def tray(variant, board, shape):
    spots = cells(variant, board)
    outline = rounded_square(FIT['box_side'], FIT['box_corner'])
    solid, pockets = pocketed(shape, outline, spots, range(len(spots)) if FIT['dimples'] else [])
    cuts, bumps, _ = latch()
    solid = solid - cuts + bumps
    top = lid_height() - FIT['lid_top']
    solid += walls(top) ^ extrude(lid_outline(FIT['lid_wall']), top)
    return solid, spots, round(outline.exterior.distance(pockets), 2)


def fit_test(variant, shape):
    """A small strip with two pockets, the left one with a hill floor and the right one flat.

    Print it with one tile to try the pocket clearance and to feel whether the hill helps.
    """
    pitch = shape.cell[0] + GAPS[variant] + 2
    spots = [(-pitch / 2, 0, 0, -90), (pitch / 2, 0, 0, -90)]
    x0, y0, x1, y1 = unary_union([place(shape.outline, c) for c in spots]).bounds
    outline = rectangle(x0 - 2, y0 - 2, x1 + 2, y1 + 2).buffer(2, 16)
    return pocketed(shape, outline, spots, [0])[0]


def snap_test(tray_solid, lid_parts):
    """Two strips cut across the real box through a pair of opposite snap arms: a slice of the tray and a slice of the lid.

    Print both as they lie, press the lid strip onto the tray strip and pull it off: two of the eight bumps
    are at work, so the whole lid will need about four times the force.
    """
    f = FIT
    y0, y1 = f['latch_at'] - 12, f['latch_at'] + 12
    band = extrude(rectangle(-f['box_side'], y0, f['box_side'], y1), 40, -1)
    lid_solid = join(list(lid_parts.values()))
    return (tray_solid ^ band) + (lid_solid ^ band).translate((0, y1 - y0 + 6, 0))


def print_parts(folder, shape, variant, tray_parts, lid_parts, pieces, turned, tests, spots, tiles, position):
    """Meshes for models/render.py: everything as it comes off the printer, each part lying the way it is printed."""
    # In these pictures the lid lies rules up and upright: turned over like a page, it shows its title upright too.
    shift = FIT['box_side'] + 16
    x0, y0, x1, y1 = (lambda low, high: (low[0], low[1], high[0], high[1]))(*[b[:2] for b in (lambda s: (s.bounding_box()[:3], s.bounding_box()[3:]))(join(list(pieces.values())))])
    laid = [tray_parts, move(lid_parts, lambda s: s.rotate((0, 0, 180)).translate((shift, 0, 0))),
            move(pieces, lambda s: s.translate((-(x0 + x1) / 2, -shift - (y0 + y1) / 2, 0))),
            {'box': tests.translate((shift, -shift, 0))}]
    for name, solid in merge(laid).items():
        write_stl(folder / f'{name}.stl', solid)
    # At a glance: a finished game on the tray, so every tile is in view, and the lid beside it; below them the tray and the lid turned over.
    t, floor = FIT['tile_thickness'], FIT['floor']
    tray_height = lid_height() - FIT['lid_top']
    crowns = {bin(tile['mask']).count('1'): tile['crowns'] for tile in tiles}
    glance = [tray_parts,
              move(lid_parts, lambda s: s.rotate((180, 0, 0)).translate((shift, 0, lid_height()))),
              move(tray_parts, lambda s: s.rotate((0, 180, 0)).translate((0, -shift, tray_height))),
              move(lid_parts, lambda s: s.rotate((0, 0, 180)).translate((shift, -shift, 0)))]
    for (x, y, turn, _), tile in zip(spots, position):
        if not tile:
            continue
        parts = piece(shape, tile['mask'], 0 if tile['castle'] else crowns[bin(tile['mask']).count('1')], castle=tile['castle'])
        if tile['owner'] == 0:  # blue side up: turned over sideways
            parts = move(parts, lambda s: s.rotate((0, 180, 0)).translate((0, 0, t)))
        elif tile['castle']:  # the second player's castle faces the opposite edge
            turn += 180
        glance.append(move(parts, lambda s, x=x, y=y, turn=turn: s.rotate((0, 0, turn)).translate((x, y, floor))))
    for name, solid in merge(glance).items():
        write_stl(folder.parent / f'{variant}-all' / f'{name}.stl', solid)
    # For whoever prints the set: the three prints as they lie on the bed, and the same three turned over.
    plate_at = lambda s: s.translate((-(x0 + x1) / 2, -(y0 + y1) / 2, 0))
    sides = {'sidea': [tray_parts, move(lid_parts, lambda s: s.rotate((0, 0, 180)).translate((shift, 0, 0))),
                       move(pieces, lambda s: plate_at(s).translate((0, -shift, 0)))],
             'sideb': [move(tray_parts, lambda s: s.rotate((0, 180, 0)).translate((0, 0, tray_height))),
                       move(lid_parts, lambda s: s.rotate((180, 0, 0)).translate((shift, 0, lid_height()))),
                       move(turned, lambda s: plate_at(s).translate((0, -shift, 0)))]}   # each piece turned over in its own place
    for side, group in sides.items():
        for name, solid in merge(group).items():
            write_stl(folder.parent / f'{variant}-{side}' / f'{name}.stl', solid)


def storage_cells(board, tiles):
    """Which piece lies in which pocket when the box is packed: cell -> (mask, diamonds, is castle)."""
    castles = board['castleCells']
    free = [i for i in range(len(board['layout'])) if i not in castles]
    home = {cell: (0, 0, True) for cell in castles}
    for cell, tile in zip(free, tiles):
        home[cell] = (tile['mask'], tile['crowns'], False)
    return home


def lid_inside(shape, rows, language):
    """Rules and diagrams for the inner face of the lid, centred. Letters shrink until everything fits."""
    side = DESIGN_SIDE - 16
    pictures = diagrams(shape, rows, language)
    picture_height = -extent(pictures)[1]
    gap, cap = 6.0, FIT['memo_cap']
    while True:
        rules, height = memo(language, rows, cap)
        total = height + gap + picture_height
        if total <= side or cap <= 3.0:
            break
        cap = round(cap - 0.1, 2)
    top = total / 2
    art = combine([{'light': affinity.translate(rules, -side / 2, top)}, shift(pictures, 0, top - height - gap)])
    return scaled(art), round(cap * FIT['box_side'] / DESIGN_SIDE, 2)


def lid(shape, rows, language='en'):
    """The lid as printed: outer face down. Lettering and logo are inlaid into that face."""
    f = FIT
    inner = lid_outline()
    outer = inner.buffer(f['lid_wall'], 24)
    height = lid_height()
    skirt = height - f['skirt_gap']
    shell = extrude(outer, skirt) - extrude(inner, height, f['lid_top'])
    # The lid is printed upside down: what the closed box has at height z is at height - z here.
    grooves = latch()[2]
    shell -= grooves.rotate((180, 0, 0)).translate((0, 0, height))
    # The middle of every side belongs to the tray walls.
    shell -= walls(height - f['lid_top'], f['wall_gap']).rotate((180, 0, 0)).translate((0, 0, height)) - extrude(outer.buffer(200), f['lid_top'])

    # Artwork as seen on the closed box (x right, y up), then mirrored for the face-down print.
    emblem = affinity.translate(Polygon([((x - 50) * 0.9, -(y - 53) * 0.9) for x, y in CASTLE]), 0, 56)
    left = emblem.intersection(rectangle(-100, -200, 0, 200))
    right = emblem.intersection(rectangle(0, -200, 100, 200))
    LID_TEXT = lid_text(language)
    letters = unary_union([
        affinity.translate(text(LID_TEXT['overline'], 8.5), 0, 20),
        affinity.translate(text(LID_TEXT['title'], 22), 0, -6),
        rectangle(-52, -27.2, 52, -26),
        affinity.translate(text(LID_TEXT['author'], 7.5), 0, -38),
        affinity.translate(text(LID_TEXT['details'], 6, family='DejaVu Sans'), 0, -84),
    ])
    art = scaled({'blue': left, 'yellow': right, 'light': letters})
    parts = {name: extrude(mirror_y(geom), f['inlay'], 0) for name, geom in art.items()}
    # The reminder is on the inner face, which is printed facing up, so it is not mirrored. It is turned half a
    # turn against the outer face: the lid is opened like the cover of a book, and then the rules read upright.
    inside, _ = lid_inside(shape, rows, language)
    for name, geom in inside.items():
        parts[name] += extrude(affinity.rotate(geom, 180, origin=(0, 0)), f['memo_inlay'], f['lid_top'] - f['memo_inlay'])
    parts['box'] = shell - join(list(parts.values()))
    return parts


def plate(variant, shape, tiles, flipped=False):
    """Every piece of a variant laid out for one print job, as plastic colours.

    With flipped, each piece is turned over where it lies, as a hand would turn it, for the picture of the bed side."""
    gap = FIT['plate_gap']
    pieces = [piece(shape, 0, 0, castle=True), piece(shape, 0, 0, castle=True)]
    pieces += [piece(shape, t['mask'], t['crowns']) for t in tiles]
    per_row = {'square': 5, 'hex': 4}[variant]
    dx = shape.cell[0] + gap
    dy = shape.cell[1] + gap
    placed = []
    for i, parts in enumerate(pieces):
        col, row = i % per_row, i // per_row
        if flipped:
            parts = move(parts, lambda s: s.rotate((0, 180, 0)).translate((0, 0, FIT['tile_thickness'])))
        placed.append(move(parts, lambda s, col=col, row=row: s.translate((col * dx, -row * dy, 0))))
    return merge(placed)


# ---------- Checks and preview ----------

def check_fit(shape, tray_solid, lid_parts, spots):
    f = FIT
    blanks = join([extrude(place(shape.outline, c), f['tile_thickness'], f['floor']) for c in spots])
    lid_solid = join(list(lid_parts.values()))
    lid_on = lid_solid.rotate((180, 0, 0)).translate((0, 0, lid_height()))
    return {
        'tiles_vs_tray': round((blanks ^ tray_solid).volume(), 3),
        'tiles_vs_lid': round((blanks ^ lid_on).volume(), 3),
        'tray_vs_lid': round((tray_solid ^ lid_on).volume(), 3),
    }


def preview_parts(folder, board, shape, tray_parts, lid_parts, spots, tiles):
    """Meshes for models/render.py: the tray with every piece in place and the lid beside it."""
    t, floor = FIT['tile_thickness'], FIT['floor']
    castles = board['castleCells']
    home = storage_cells(board, tiles)
    placed = []

    def put(parts, cell, azure_up):
        x, y, turn, _ = spots[cell]
        if azure_up:  # turned over sideways
            parts = move(parts, lambda s: s.rotate((0, 180, 0)).translate((0, 0, t)))
        placed.append(move(parts, lambda s: s.rotate((0, 0, turn)).translate((x, y, floor))))

    put(piece(shape, 0, 0, castle=True), castles[0], True)
    put(move(piece(shape, 0, 0, castle=True), lambda s: s.rotate((0, 0, 180))), castles[1], False)
    for n, (cell, (mask, crowns, castle)) in enumerate(home.items()):
        if not castle:
            put(piece(shape, mask, crowns), cell, n % 2 == 1)
    shift = FIT['box_side'] + 14
    placed.append(move(lid_parts, lambda s: s.rotate((180, 0, 0)).translate((shift, 0, lid_height()))))
    placed.append(move(lid_parts, lambda s: s.translate((0, -shift, 0))))  # inside up, showing the reminder
    placed.append(tray_parts)
    tray_height = lid_height() - FIT['lid_top']
    placed.append(move(tray_parts, lambda s: s.rotate((0, 180, 0)).translate((shift, -shift, tray_height))))  # underside
    scene = merge(placed)
    for name, solid in scene.items():
        write_stl(folder / f'{name}.stl', solid)
    empty = folder.parent / f'{folder.name}-empty'  # the tray alone
    for name, solid in tray_parts.items():
        write_stl(empty / f'{name}.stl', solid)


def main():
    dump = subprocess.run(
        ['node', '--input-type=module', '-e',
         "import { VARIANTS } from './src/engine.js';"
         "console.log(JSON.stringify(Object.fromEntries(Object.entries(VARIANTS).map(([k, v]) =>"
         "[k, { tiles: v.tiles, layout: v.layout, castleCells: v.castleCells, pyramidRows: v.pyramidRows }]))))"],
        cwd=ROOT, capture_output=True, text=True, check=True)
    boards = json.loads(dump.stdout)
    positions = json.loads(subprocess.run(['node', 'scripts/example-positions.mjs'], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    finished = json.loads(subprocess.run(['node', 'scripts/example-positions.mjs', '--full'], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    report = {}
    for variant, board in boards.items():
        if variant not in SIZES:
            continue  # boards that exist only in the browser game
        shape = Shape(variant)
        tiles = board['tiles']
        tray_solid, spots, rim = tray(variant, board, shape)
        lid_parts = lid(shape, board['pyramidRows'])
        pieces = plate(variant, shape, tiles)
        folder = OUT / variant
        for old in folder.glob('*.stl'):
            old.unlink()

        # The underside is printed on the bed and read from below, so its artwork is mirrored.
        art = bottom_art(shape, board, positions[variant])
        tray_parts = {name: extrude(mirror_x(geom), FIT['memo_inlay'], 0) for name, geom in art.items()}
        tray_parts['box'] = tray_solid - join(list(tray_parts.values()))
        write_3mf(folder / 'tray.3mf', tray_parts)
        art_uk = bottom_art(shape, board, positions[variant], 'uk')
        tray_uk = {name: extrude(mirror_x(geom), FIT['memo_inlay'], 0) for name, geom in art_uk.items()}
        tray_uk['box'] = tray_solid - join(list(tray_uk.values()))
        write_3mf(folder / 'tray-uk.3mf', tray_uk)
        for name, solid in tray_parts.items():
            write_stl(folder / f'tray-{name}.stl', solid)
        strip = fit_test(variant, shape)
        write_stl(folder / 'fit-test.stl', strip)
        snap = snap_test(tray_solid, lid_parts)
        write_stl(folder / 'snap-test.stl', snap)
        print_parts(OUT / '_preview' / f'{variant}-print', shape, variant, tray_parts, lid_parts, pieces, plate(variant, shape, tiles, flipped=True), snap + strip.translate((0, -45, 0)), spots, tiles, finished[variant])
        write_3mf(folder / 'pieces.3mf', pieces)
        write_3mf(folder / 'lid.3mf', lid_parts)
        write_3mf(folder / 'lid-uk.3mf', lid(shape, board['pyramidRows'], 'uk'))
        for name, solid in pieces.items():
            write_stl(folder / f'pieces-{name}.stl', solid)
        for name, solid in lid_parts.items():
            write_stl(folder / f'lid-{name}.stl', solid)

        solids = {'tray': tray_solid, 'lid': join(list(lid_parts.values())), 'pieces plate': join(list(pieces.values()))}
        report[variant] = {
            'tile_mm': SIZES[variant],
            'gap_between_tiles_mm': round(GAPS[variant] - 2 * FIT['pocket_clearance'], 1),
            'pieces': len(tiles) + 2,
            'pockets': len(spots),
            'memo_cap_height_mm': {lang: lid_inside(shape, board['pyramidRows'], lang)[1] for lang in MEMO},
            'thinnest_rim_mm': rim,
            'clash_mm3': check_fit(shape, tray_solid, lid_parts, spots),
            'parts': {name: {'size_mm': size_of(s), 'volume_cm3': round(s.volume() / 1000, 1),
                             'status': str(s.status()).split('.')[-1]} for name, s in solids.items()},
            'colour_volumes_cm3': {name: round(s.volume() / 1000, 2) for name, s in pieces.items()},
        }
        preview_parts(OUT / '_preview' / variant, board, shape, tray_parts, lid_parts, spots, tiles)
    (OUT / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report))


if __name__ == '__main__':
    main()
