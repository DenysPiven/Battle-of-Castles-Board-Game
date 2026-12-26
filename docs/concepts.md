# Concepts

All numbers are starting values for playtests.

## A. Battle of Castles — tile draft and flipping (recommended)

Players take tiles from a shared pyramid and place them on the board, flipping opponent tiles to their own colour.

- Components: 5x5 board, 20 thick double-sided tiles (one side per house colour), 2 castle tiles, double-sided like the rest (each player lays theirs own colour up). Each tile has 1-5 arrows in eight directions.
- Setup: castles start in the centre of each player's home row. The 20 tiles form a pyramid in rows of 2-3-4-5-6, upper rows partly covering lower ones.
- Turn: take any uncovered tile from the pyramid and place it on a free cell next to one of your tiles.
- Capture: every adjacent opponent tile that an arrow of the new tile points at flips to your colour. A tile is protected if it has an arrow pointing back. Castles never flip. Since 26 December 2026 whoever flips a tile lays it turned any way they like.
- End: the pyramid is empty (10 turns each), or the player to move has no free space beside their colour. Count every tile of your colour, castle included, then add the diamonds on them (on squares a tile with one or two arrows carries one diamond, on hexes a tile with up to three). Most points wins.
- Tension: a strong tile uncovers the ones beneath it for the opponent; a weak tile gives diamonds but is easy to flip.
- Physical tiles: double-sided, one colour per side, no extra tokens. The back is printed as a mirror image; a flipped tile may be laid turned any way, so nobody has to remember how it lay.
- Symmetry: same rules for both, second player wins ties. Optional: one unique tile per house.

### Hex variant of Battle of Castles

Same rules on a hexagonal board, playable as a second tab in the prototype.

- Board: a hexagon of 19 flat-top hexes (radius 2); castles on the top and bottom hexes.
- Tiles: 14 hexagonal tiles with 1-4 arrows on their six edges; pyramid rows of 2-3-4-5; 7 turns each.
- Placement: any free hex sharing a side with your colour. A tile can be turned six ways.
- Tile set: 5 one-arrow tiles, 5 two-arrow tiles, 3 three-arrow tiles (one diamond each), 1 four-arrow tile (no diamond).
- First bot results with the original set: first player wins 42-47% between equal bots, ties (won by the second player) in 8-18% of games. The set above came from the tile-set search and removed nearly all ties.

### Triangle variant of Battle of Castles

Third tab in the prototype. A hexagon of 24 triangles (rows of 5-7-7-5), castles in the middle of the top and bottom rows, 20 tiles in a 2-3-4-5-6 pyramid. A tile has arrows on its three sides and can be turned three ways; on a point-down cell it lies turned half way round.

- Only three kinds of tile exist: one arrow (2 diamonds, 7 tiles), two arrows (1 diamond, 8 tiles), three arrows (no diamonds, 5 tiles).
- First bot results: greedy vs greedy 50% first-player wins, 2.2 flips per game; sharp vs sharp 64%, ties 17%, no flips at all. With only three neighbours a tile is too easy to shield, so the triangle board plays as a race for diamonds rather than a fight.

### Rhombus board ("tumbling blocks")

24 rhombi around a point where six of them meet, 20 tiles, pyramid 2-3-4-5-6. A tile has four sides and can lie two ways round; on the two upright kinds of space it is the same tile turned by a third. There are 9 different pictures (2 with one arrow, 4 with two, 2 with three, 1 with four).

First bot results with the starting tile set: greedy vs greedy 55% first-player wins, 2.3 flips and 1.15 discards per game (400 games); sharp vs sharp 77%, 0.1 flips, 0.65 discards (200 games). Half of the spaces have only two neighbours, so tiles are easy to shield and players get locked out often; like the triangle board it needs different rules or a different tile set to be a good game.

### Chain reaction rule (optional switch)

A flipped tile keeps its picture and attacks at once with its own arrows; the tiles it flips attack too, until nothing more flips. Works on both boards; switched on with the "Chain reaction" toggle, or the `chain` argument of `scripts/simulate.mjs`.

First bot results (first-player win rate, flips per game):

| Bots (first / second) | Squares | Hexes |
|---|---|---|
| greedy / greedy, 200 games | 50.5%, 31.6 flips | 37.5%, 20.9 flips |
| sharp / sharp, 60 games | 55.0%, 4.3 flips | 53.3%, 1.1 flips |
| sharp / greedy, 60 games | 86.7% | 91.7% |
| greedy / sharp, 60 games | 8.3% | 5.0% |

### Relay rule (optional switch)

An arrow pointing at a tile of your own colour makes that tile attack with its arrows as well; the tiles it points at relay further. Each tile attacks once per move. Flipped tiles do not attack unless the chain rule is also on. Switched on with the "Relay through own tiles" toggle, or the `relay` argument of `scripts/simulate.mjs` (`chain+relay` for both).

First bot results (first-player win rate, flips per game; plain rules in brackets):

| Bots (first / second) | Squares | Hexes | Triangles |
|---|---|---|---|
| greedy / greedy, 200 games | 49.5%, 23.6 flips (57%, 12.8) | 41.0%, 13.9 flips (39%, 9.2) | 38.5%, 5.4 flips |
| sharp / sharp, 60 games | 43.3%, 7.9 flips (55%, 3.8) | 51.7%, 4.5 flips (40%, 1.1) | 70.0%, 0.1 flips |
| sharp / greedy, 60 games | 83.3% | 78.3% | 98.3% |
| greedy / sharp, 60 games | 3.3% | 5.0% | 11.7% |

Careful bots still flip tiles under this rule (about twice to four times as often as under the plain rules), because a tile that is safe from its neighbours can be reached through a relay. Ties on hexes drop from 25% to 12% between sharp bots. The sharp-bot samples are 60 games, so win rates there are within about 13 points of noise.

Average margin between greedy bots grows to 16-21 points: one careless tile can turn most of the board.

## B. Facets — dice as pieces

A chess-like game where pieces are dice and the top face is stamina; dice are never rolled.

- Components: 5x5 board, 5 large dice per player, one of them a king.
- Setup: dice stand on the home row showing 3, king in the centre.
- Turn, one of two: move a die in a straight line up to its value and reduce the value by 1; or rest — add 2 to one die (max 6).
- Capture: land on an opponent die with a lower value; it is removed.
- Win: capture the king or bring your king to the opponent's home row.

## C. Lantern — one shared piece

The lightest variant: both players move one shared piece and leave their stones behind it.

- Components: 6x6 board, one heavy lantern, 18 glass stones per player.
- Turn: move the lantern in a straight line (like a rook) through free cells, then put your stone on the cell it left.
- Win: four of your stones in a row, or the opponent cannot move the lantern.

## Comparison

| Criterion | A. Battle of Castles | B. Facets | C. Lantern |
|---|---|---|---|
| Weight | 2.0 | 2.3 | 1.3 |
| Play time | 20 min | 20-30 min | 10 min |
| Chess-likeness | medium | high | low |
| Table presence | high | medium | medium |
| Replayability | high (new pyramid each game) | low (fixed start) | low |
| Design risk | arrow/diamond balance | long games, draws | first-move advantage, shallow |

## Parked ideas

- Area control with Slavic gods (in the vein of big asymmetric area-control games) — good, but too large for a first project.
- Lighthouse keepers on a storm island, cooperative — liked, but not as a horror game.

## Next step

Browser prototype of the chosen variant for desktop: rules engine, hot-seat play for two, a simple bot for balance checks. 3D table and network play after the rules survive playtests.

## Tile-set search (December 2026)

A script (since replaced by `scripts/fast/tune.mjs`) hill-climbed over tile sets: replace, remove or add one tile, play a few hundred fast games of the sharp bot against itself, keep the best neighbour. The score rewards an even first/second split, flips, lead changes and variety, and punishes ties and discards. Thirteen chains of 25 steps were run; each final set was confirmed on 20,000 games.

| Set | First player wins | Ties | Flips per game |
|---|---|---|---|
| Squares, original 20 | 62.3% | 0.4% | 4.2 |
| Squares, found 20 (now the default) | 50.1% | 0.1% | 4.6 |
| Squares, found 18 | 49.0% | 0.0% | 3.7 |
| Squares, found 20 with relay | 48.3% | 0.1% | 8.8 |
| Squares, 21 / 22 tiles | 65.1% / 50.7% | 8.6% / 7.7% | 4.5 / 4.7 |
| Hexes, original 14 | 52.2% | 17.6% | 1.2 |
| Hexes, found 14 (now the default) | 49.1% | 0.0% | 1.8 |
| Hexes, 12 / 15 tiles | 50.5% / 66.3% | 10.7% / 13.9% | 1.1 / 1.8 |

What changed in the default sets: on squares the symmetric pictures (cross, four diagonals, straight pairs) gave way to lopsided ones and two five-arrow tiles; on both boards every tile with up to three arrows carried exactly one diamond. Later the diamond was taken off three-arrow square tiles: the balance stays the same (first player 48–52% for easy, medium and hard bots over 4000 games each) and seven tiles instead of three are without one, so the rule that strong tiles bring no bonus is visible. An odd number of tiles favours the first player whatever the set.

The search used one bot. Stronger styles playing themselves (400 games each) still favour the first seat, though less than before:

| Set | master | blocker | guard | raider |
|---|---|---|---|---|
| Squares, original | 77.5% | 85.3% | 59.5% | 84.8% |
| Squares, found 20 | 66.0% | 72.8% | 43.0% | 72.5% |
| Squares, original with relay | 53.8% | 58.8% | 38.0% | 58.8% |
| Squares, found-for-relay 20 with relay | 55.8% | 54.5% | 39.8% | 54.8% |
| Hexes, original | 52.3% (26% ties) | 67.0% | 42.5% | 67.0% |
| Hexes, found 14 | 61.8% | 57.5% | 40.5% | 57.8% |

So the first-move advantage on squares is reduced, not removed, for aggressive play; relay brings it closest to even but doubles the flipping.

Flips per move with the default sets (sharp bot, 3,000 games): plain rules flip something on 22% of moves on squares and 13% on hexes, never more than 3 tiles at once; relay 33% and 30%, at most 5; chain reaction flips less often (16% and 8%) but up to 10 tiles in one move.
