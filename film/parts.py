"""Exports every part of the square set as its own mesh for the film, with where things go.
models/.venv/bin/python film/parts.py
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'models'))
import build  # noqa: E402

OUT = Path(__file__).resolve().parent / 'parts'
OUT.mkdir(exist_ok=True)
dump = subprocess.run(['node', '--input-type=module', '-e',
                       "import { VARIANTS } from './src/engine.js'; const v = VARIANTS.square;"
                       "console.log(JSON.stringify({ tiles: v.tiles, layout: v.layout, castleCells: v.castleCells, pyramidRows: v.pyramidRows }))"],
                      cwd=ROOT, capture_output=True, text=True, check=True)
board = json.loads(dump.stdout)
shape = build.Shape('square')
tray_solid, spots, _ = build.tray('square', board, shape)
hints = build.storage_hints(shape, board, board['tiles'], spots, tray_solid)
build.write_stl(OUT / 'tray-box.stl', tray_solid - hints)
for name, solid in build.lid(shape, board['pyramidRows']).items():
    build.write_stl(OUT / f'lid-{name}.stl', solid)
# Ukrainian lid, and the tray's underside in both languages, for the pictures of the sell sheet.
for name, solid in build.lid(shape, board['pyramidRows'], 'uk').items():
    build.write_stl(OUT / f'lid-uk-{name}.stl', solid)
position = json.loads(subprocess.run(['node', 'scripts/example-positions.mjs'], cwd=ROOT, capture_output=True, text=True, check=True).stdout)['square']
for language in ('en', 'uk'):
    art = build.bottom_art(shape, board, position, language)
    under = {name: build.extrude(build.mirror_x(geom), build.FIT['memo_inlay'], 0) for name, geom in art.items()}
    under['box'] = tray_solid - hints - build.join(list(under.values()))
    for name, solid in under.items():
        build.write_stl(OUT / f'under-{language}-{name}.stl', solid)
half = build.FIT['tile_thickness'] / 2
for tile in board['tiles']:
    for name, solid in build.piece(shape, tile['mask'], tile['crowns']).items():
        build.write_stl(OUT / f"tile-{tile['id']}-{name}.stl", solid.translate((0, 0, -half)))
for name, solid in build.piece(shape, 0, 0, castle=True).items():
    build.write_stl(OUT / f'castle-{name}.stl', solid.translate((0, 0, -half)))
layout = {'spots': [list(s[:2]) for s in spots], 'floor': build.FIT['floor'], 'thickness': build.FIT['tile_thickness'],
          'tile': build.SIZES['square'], 'box': build.FIT['box_side'], 'lid_height': build.lid_height(),
          'storage': {str(cell): list(what) for cell, what in build.storage_cells(board, board['tiles']).items()}}
(OUT / 'layout.json').write_text(json.dumps(layout))
print(layout['floor'], layout['thickness'], layout['box'], layout['lid_height'], len(spots))
