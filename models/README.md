# 3D-printable set

Parts for each board (squares, hexes, triangles) in `out/<board>/`:

| File | What | Print |
|---|---|---|
| `tiles-plate.stl` | All tiles of the set on one plate | Two colours: change filament at 2.0 mm (half height) |
| `castle.stl` | One castle | Print twice, once in each colour |
| `tray.stl` | Box bottom, which is also the board | Any neutral colour |
| `lid.stl` | Box lid | Already lies top down for printing |
| `preview.png` | Render of the packed box | |

`out/report.json` lists sizes, volumes and the interference check (tiles against tray and lid: 0 mm3).

## Design

- Tiles are 4 mm thick. Arrows and crowns are cut 0.6 mm deep into both faces; the back is mirrored, so a tile turned over sideways shows the same picture.
- The tray has one pocket per board cell, 2 mm deep, so tiles stand 2 mm proud and cannot slide.
- Under one edge of every pocket there is a dimple: press that edge and the tile tips up to be taken or flipped.
- The lid leaves 0.3 mm above the tiles, less than the pocket depth, so nothing leaves its pocket in a closed box.
- Every part fits a 220 x 220 mm bed.

| Board | Tile | Pieces / pockets | Closed box |
|---|---|---|---|
| Squares | 38 mm side | 22 / 25 | 207 x 207 x 8.5 mm |
| Hexes | 38 mm flat to flat | 16 / 19 | 191 x 207 x 8.5 mm |
| Triangles | 48 mm side | 22 / 24 | 209 x 185 x 8.5 mm |

Not test-printed yet. Print one tile and check it in a pocket before the full set: the 0.2 mm pocket clearance and 0.15 mm lid clearance (`FIT` in `build.py`) depend on the printer.

## Rebuild

```bash
python3 -m venv models/.venv && models/.venv/bin/pip install manifold3d numpy shapely
models/.venv/bin/python models/build.py
/Applications/Blender.app/Contents/MacOS/Blender -b --python models/render.py
```

Sizes and fits are the `SIZES` and `FIT` tables at the top of `build.py`; tile sets come from `src/engine.js`.
