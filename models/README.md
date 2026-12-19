# 3D-printable set

One square box per board (squares, hexes, triangles) in `out/<board>/`. The tray is the board; the lid carries the title, the author and the logo.

| File | What |
|---|---|
| `pieces.3mf` | All tiles and both castles on one plate, one part per plastic colour |
| `lid.3mf` | Lid, outer face down, lettering and logo as colour parts; the complete rules are inlaid inside |
| `lid-uk.3mf` | The same lid with the rules in Ukrainian |
| `tray.3mf` | Box bottom = board; the underside carries the shop text, credits and two QR codes |
| `fit-test.stl` | A strip with two pockets, the left with a press dimple and the right without: print it with one tile to try the fit and the dimple |
| `pieces-*.stl`, `lid-*.stl`, `tray-*.stl` | The same colour parts as separate files, sharing one origin |
| `preview.png` | Render of the open box |

`out/report.json` lists sizes, volumes and the interference checks (all 0 mm3).

## Colours

| Part name | Used for |
|---|---|
| `azure`, `or` | The two halves of every tile (split at 2.0 mm), one castle each, the two halves of the lid logo |
| `light` | Arrows, diamonds and castle on azure faces; lid lettering, the rules inside the lid, the text under the tray |
| `dark` | Arrows, diamonds and castle on or faces |
| `box` | Lid shell and tray |
| `hint` | Grey storage pictures in the pocket floors of the tray |

Marks are inlaid 0.6 mm deep and flush with the surface, so they need a multi-colour printer. On a single-nozzle printer print `pieces-azure.stl` and `pieces-or.stl` loaded together as one job with a filament change at 2.0 mm: the marks stay as 0.6 mm recesses to fill with paint.

## Design

- Every box is 215.5 x 215.5 x 9.3 mm closed (tray 212 mm); it needs a bed of at least 220 x 220 mm.
- There is no paper rulebook: the complete rules (the `MEMO` table in `build.py`) are inlaid inside the lid in letters 4.2 mm tall. Under them are three small colour diagrams: the pyramid with its open row, an arrow that flips a tile, an arrow that is answered. The arrows in these diagrams are only 2-3 mm wide and may print poorly.
- Tiles are 4 mm thick and sit in pockets 1.6 mm deep, so they stand 2.4 mm proud with a finger gap between neighbours.
- The gap under the lid (0.3 mm) is smaller than the pocket depth, so nothing leaves its pocket in a closed box.
- Every pocket floor carries the picture of the tile that is stored there (the `hint` part, 0.4 mm deep, flush): packing the box shows at once whether a tile is missing or extra. The pictures are a quiet grey so they do not read as tiles during play. The pocket floors are flat: press dimples for tipping a tile out are switched off (`dimples` in `FIT`) until the test strip shows whether they help. `out/<board>/tray-empty.png` shows the tray alone.
- The underside of the tray (the `BOTTOM` table in `build.py`) has the game description beside a small colour picture of a game in progress (a fixed bot game from `scripts/example-positions.mjs`), players, time and age, the author and year, and two QR codes with captions: one to the online game, one to the contacts page (the addresses are not printed). Scan both on the first print; if a phone will not read them, raise `qr_module`. The age mark is a placeholder to confirm before selling.
- Body text is wrapped and justified by `block()` in `build.py`; lines that would stretch too far stay flush left.
- The lower face of a tile is mirrored, so a tile turned over sideways shows the same picture.

| Board | Tile | Gap between tiles | Pieces / pockets |
|---|---|---|---|
| Squares | 35 mm side | 6.6 mm | 22 / 25 |
| Hexes | 35 mm flat to flat | 6.6 mm | 16 / 19 |
| Triangles | 42 mm side | 4.6 mm | 22 / 24 |

Not test-printed yet. Print one tile and one corner of the tray first: the 0.2 mm pocket clearance and 0.15 mm lid clearance depend on the printer.

## Rebuild

```bash
python3 -m venv models/.venv && models/.venv/bin/pip install manifold3d numpy shapely matplotlib qrcode
models/.venv/bin/python models/build.py
/Applications/Blender.app/Contents/MacOS/Blender -b --python models/render.py
```

Sizes, gaps, fits and the lid text are the tables at the top of `build.py`; tile sets come from `src/engine.js`.
