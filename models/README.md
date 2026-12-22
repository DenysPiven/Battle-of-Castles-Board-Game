# 3D-printable set

One square box per board (squares, hexes, triangles) in `out/<board>/`. The tray is the board; the lid carries the title, the author and the logo.

| File | What |
|---|---|
| `pieces.3mf` | All tiles and both castles on one plate, one part per plastic colour |
| `lid.3mf` | Lid, outer face down, lettering and logo as colour parts; the complete rules are inlaid inside |
| `lid-uk.3mf` | The same lid with the rules in Ukrainian |
| `tray.3mf` | Box bottom = board; the underside carries the shop text, credits and two QR codes |
| `fit-test.stl` | A strip with two pockets, the left with a hill floor and the right flat: print it with one tile to try the fit and the tipping |
| `snap-test.stl` | Two strips cut across the real box through a pair of opposite snap arms, a slice of the tray and a slice of the lid: press one onto the other to try the click before printing the whole box. Two of the eight bumps are at work, so the whole lid needs about four times the force |
| `printed-parts.png` | Every part as it comes off the printer: tray, lid (inside up), the plate of pieces and the two test prints |
| `pieces-*.stl`, `lid-*.stl`, `tray-*.stl` | The same colour parts as separate files, sharing one origin |
| `preview.png` | Render of the open box |

`out/report.json` lists sizes, volumes and the interference checks (all 0 mm3).

## Colours

| Part name | Used for |
|---|---|
| `blue`, `yellow` | The two halves of every tile and castle (split at 2.0 mm), the two halves of the lid logo |
| `light` | Arrows, diamonds and castle on blue faces; lid lettering, the rules inside the lid, the text under the tray |
| `box` | Lid shell and tray; arrows, diamonds and castle on yellow faces |

The whole set prints from four spools: every `.3mf` has the same four parts, so a four-slot multi-colour unit is loaded once for all three prints.

Marks are inlaid 0.6 mm deep and flush with the surface, so they need a multi-colour printer. On a single-nozzle printer print `pieces-blue.stl` and `pieces-yellow.stl` loaded together as one job with a filament change at 2.0 mm: the marks stay as 0.6 mm recesses to fill with paint.

## Design

- Every box is 158.5 x 158.5 x 9.3 mm closed (tray 150 mm, grip lip 158.5 mm, lid 153.5 mm): about a CD case, for a coat pocket. Lettering and pictures on the lid and under the tray are laid out for a 212 mm box (`DESIGN_SIDE`) and scaled with `box_side`.
- There is no paper rulebook: the complete rules (the `MEMO` table in `build.py`) are inlaid inside the lid in letters about 3 mm tall. Under them are three small colour diagrams: the pyramid with its open row, an arrow that flips a tile, an arrow that is answered. The arrows in these diagrams are only 1.5-2 mm wide and may print poorly.
- Tiles are 4 mm thick and sit in pockets 1.6 mm deep, so they stand 2.4 mm proud with a finger gap between neighbours.
- The gap under the lid (0.3 mm) is smaller than the pocket depth, so nothing leaves its pocket in a closed box.
- The lid snaps on (the `latch_*` and `lip*` numbers in `FIT`): two springy arms are cut into each side of the tray rim, level with the second tile from each corner (29 mm from the middle of the side), eight in all, each with a bump 0.6 mm proud that clicks into a groove inside the lid wall. The tray has a lip 1.2 mm high all round its foot that stands 2.5 mm out beyond the lid: the lid stops on it, and a thumb holds it while the other hand lifts one end of the lid first (about 9 N). Pulled straight off, the eight bumps hold about 24 N (2.4 kg, 60 g of jolt on a 39 g lid); the arms bend 0.45 mm, a strain of about 0.7%. `docs/mechanics.html` animates this with the forces. Not yet tried in plastic; change `latch_bump` to make the snap firmer or lighter.
- Every pocket floor carries the picture of the tile that is stored there (sunk 0.4 mm into the floor as a recess in the box plastic, not a separate colour): packing the box shows at once whether a tile is missing or extra. As recesses they show only by their shadow, so they do not read as tiles during play. Every pocket floor is a low hill (`dimples`, `dimple_depth`, `dimple_reach` in `FIT`): a flat top 17 mm wide on which the tile lies, and a slope 4 mm wide dropping 1.5 mm to the walls on all sides. Push any edge or corner of a tile with a fingertip and it tips over the rim of the top, lifting the opposite side about 3.5 mm clear of the neighbours, so it can be taken and turned over without nails. Tipping needs about 4 grams of force; this is calculated, not yet tried in plastic. `out/<board>/tray-empty.png` shows the tray alone.
- The underside of the tray (the `BOTTOM` table in `build.py`) has the game description beside a small colour picture of a game in progress (a fixed bot game from `scripts/example-positions.mjs`), players, time and age, the author and year, and two QR codes with captions: one to the online game, one to the contacts page (the addresses are not printed). Scan both on the first print; if a phone will not read them, raise `qr_module`. The age mark is a placeholder to confirm before selling.
- Body text is wrapped and justified by `block()` in `build.py`; lines that would stretch too far stay flush left.
- The lower face of a tile is mirrored, so a tile turned over sideways shows the same picture.

| Board | Tile | Gap between tiles | Pieces / pockets |
|---|---|---|---|
| Squares | 25 mm side | 4.0 mm | 22 / 25 |
| Hexes | 25 mm flat to flat | 4.0 mm | 16 / 19 |
| Triangles | 30 mm side | 3.2 mm | 22 / 24 |

Not test-printed yet. Print one tile and one corner of the tray first: the 0.2 mm pocket clearance and 0.15 mm lid clearance depend on the printer.

## Rebuild

```bash
python3 -m venv models/.venv && models/.venv/bin/pip install manifold3d numpy shapely matplotlib qrcode
models/.venv/bin/python models/build.py
/Applications/Blender.app/Contents/MacOS/Blender -b --python models/render.py
```

Sizes, gaps, fits and the lid text are the tables at the top of `build.py`; tile sets come from `src/engine.js`.
