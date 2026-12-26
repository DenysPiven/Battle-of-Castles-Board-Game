# Tile sets

Between the two versions the 20 tiles changed and, since 26 December 2026, one rule: with V2 whoever flips a tile lays it turned any way they like, with V1 a flipped tile stays as it lay. Arrows are named clockwise from north; a tile may be turned, so a picture stands for all four of its turns. A star marks a tile with a diamond. In both sets a tile with one or two arrows carries one diamond and a tile with more arrows carries none.

In `src/engine.js` the game's own set is `VARIANTS.square`; the first set is kept as `VARIANTS.square1` for developer mode.

## V2, the game's set since 24 December 2026

| Tiles | Picture | Diamond |
|---|---|---|
| 4 | N | * |
| 4 | NE | * |
| 1 | N+SE | * |
| 1 | N+S | * |
| 2 | NE+S | * |
| 4 | NE+SW | * |
| 3 | N+E+SW | |
| 1 | N+E+S+SW | |

8 pictures, 16 diamonds, 36 arrows. Masks (bit d is direction d clockwise from north), in the order of the game's list:

`1,1,1,1,2,2,2,2,9,17,18,18,34,34,34,34,37,37,37,53`

## V1, the first set (printed prototype of December 2026)

| Tiles | Picture | Diamond |
|---|---|---|
| 2 | N | * |
| 2 | NE | * |
| 1 | N+NE | * |
| 2 | N+E | * |
| 1 | NE+E | * |
| 1 | N+SE | * |
| 1 | NE+SE | * |
| 2 | NE+S | * |
| 1 | NE+SW | * |
| 1 | N+NE+E | |
| 1 | N+E+SE | |
| 1 | NE+E+SW | |
| 1 | NE+SE+SW | |
| 1 | N+NE+SE+S | |
| 1 | N+NE+E+S+SW | |
| 1 | N+NE+SE+S+SW | |

16 pictures, 13 diamonds, 43 arrows. Masks:

`1,1,2,2,3,5,5,6,9,10,18,18,34,7,13,38,42,27,55,59`

## Why V2

With V1 the player who moves first wins far too often, and the stronger the players, the more so. V2 came out of a search over tile sets (`scripts/fast/tune.mjs`), scored by the engine playing a set against itself.

Share of games won on points by the first player when a player meets itself (a level score goes to the second player):

| Player | V1 | V2 |
|---|---|---|
| Easy | 74% | 70% |
| Medium | 83% | 64% |
| Hard | 88% | 54% |
| Expert | 91% | 57% |
| Fast, neural network | 95% | 64% |
| Max, neural network | 96% | 68% |

V1: 500 to 600 games a cell, good to about four points. V2: 1,000 games, good to about three points; Fast and Max against themselves 3,000 games, good to about two. The networks were taught on the set they play, with the recipe of the GenieLamp engine: `engines/v1/` for V1, `engines/` for V2.

Every level against every level, the first player down the side:

![Levels against each other on V1](img/levels-v1.png)

![Levels against each other on V2](img/levels-v2.png)

Since 25 December 2026 the game ends when the player to move has no free square, and the points are counted. Both sets were measured under this rule, with networks taught under it.

## A player with no free square

Three rules were compared on V2 with Expert against itself, 4,000 games each on the same shuffles (good to about 1.5 points):

| Rule | First player wins | Games with a blocked player |
|---|---|---|
| Discard a tile, play on (the old rule) | 58.0% | 19% |
| The blocked player loses | 60.8% | 14% |
| **The game ends, points decide (the rule now)** | 56.8% | 20% |

Nearly every blocked player is the second one, which is why losing at once helps the first player. Playing on after a block changed the winner in 33 of 4,000 games, while the blocked player sat idle.
