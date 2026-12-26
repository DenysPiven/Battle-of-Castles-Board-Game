# Battle-of-Castles-Board-Game

![A game in progress: Yellow tries a tile that will flip a blue one](docs/img/game.png)

An original two-player abstract board game. The online desktop version comes first (rules enforced by an engine, 3D table later), the physical edition follows.

## Status

Playable browser prototype of variant A, "Battle of Castles", on the square board (hexes, triangles and rhombi are kept behind developer mode): rules engine, hot-seat play and a bot. No human playtests yet.

## Run

ES modules need a local server:

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173.

After changing anything in `src/`, `engines/` or `style.css`, run `node scripts/stamp.mjs` before committing: it writes a version into `index.html`, so browsers do not mix a new page with scripts they cached earlier.

## Bot

On the square board every level is one search: the search of [GenieLamp](https://github.com/fff-ggg-vvv/genielamp) with its hand-written valuation, no neural network (`scripts/fast/lamp.hpp`, used with its author's consent), compiled to WebAssembly (`src/lamp-wasm.js`, built by `scripts/fast/build-wasm.sh`, needs Emscripten). A level is how many moves ahead it looks: Easy 2, Medium 4, Hard 6, Expert 8; the deepest answers in a small part of a second. While the player thinks, the bot thinks about its replies to the likely moves and remembers them. The other boards, and a browser without WebAssembly, use a plain JavaScript bot (`src/bot.js`).

`scripts/fast/build.sh` builds it for the command line together with the rules in C (`scripts/fast/castles.c`), the referee when the bot plays itself; `scripts/fast/check.mjs` checks those rules against the JavaScript ones, `scripts/fast/tune.mjs` searches for a fairer tile set.

With the chain reaction or the relay on, the square board has a bot of its own: the same search over those rules (`scripts/fast/attack.cpp`, compiled to `src/attack-wasm.js`; `scripts/fast/check-attack.mjs` replays its games through `src/engine.js`).

## Advanced rules and the hint

Two switches under the board, off by default. **Chain reaction**: flipped tiles attack too, after whoever flipped them has turned them. **Relay**: your own tile that an attack points at attacks too. Online the host sets them. The third switch shows the move Expert would make; it works for two at one screen and against the bot, never online.

## Tile sets

The game is on its second set of 20 tiles. Since 26 December 2026 it is also played with the free turn: whoever flips a tile lays it turned any way they like (`freeTurn` in `src/engine.js`). The first set keeps the earlier rule, under which a flipped tile stays as it lay. Both sets, and how often the first player wins with each, are in [docs/tile-sets.md](docs/tile-sets.md). In developer mode the first set can still be chosen.

`scripts/fast/tune.mjs` searches for a fairer set step by step from a given one; `scripts/fast/model.mjs` learns from every set it has measured and plays the ones it expects to be best. In developer mode the list of levels also has Fast and Max: the GenieLamp neural networks, a pair for each tile set (`engines/` for the second, `engines/v1/` for the first), taught under the rule that a blocked player ends the game, the second set's with the free turn. With the chain reaction, the relay or both switched on they have networks of their own for the second set (`engines/advanced/`), taught with the free turn; on the first set Expert stands in for them.

## Balance check

```bash
node scripts/simulate.mjs 300 1 1
```

Arguments: number of games, bot depth for the first and the second player (0 random, 1 greedy, 2 looks one reply ahead).

First results, with the first tile set and the simple JavaScript bots (20 tiles, 5x5 board, second player wins ties):

| Bots (first / second) | Games | First player wins | Average margin |
|---|---|---|---|
| random / random | 300 | 49.3% | 4.9 |
| greedy / greedy | 300 | 52.0% | 7.1 |
| depth 2 / depth 2 | 40 | 57.5% | 5.3 |
| depth 2 / greedy | 40 | 92.5% | 11.6 |
| greedy / depth 2 | 40 | 10.0% | 9.5 |

Diamonds make up about 43% of all points. The game ends when the pyramid is empty, or as soon as the player to move has no free square beside their colour; between strong bots about one game in five ends that way.

## Design constraints

- Abstract game built on one simple mechanic, rules fit on one page
- 2 players, up to 30 minutes, nearly symmetric (chess-like)
- Has to look beautiful; few components, comfortable to handle, realistic to manufacture
- Desktop first, not mobile
- No table negotiation, campaigns, story text or hero rosters

## Rulebook

Printable A5 rulebook, 8 pages: [English](rulebook/Battle-of-Castles-Rulebook-en.pdf), [Ukrainian](rulebook/Battle-of-Castles-Rulebook-uk.pdf). Source is `rulebook/`; diagrams are drawn by the game's own tile renderer from a real bot game. Rebuild with `scripts/build-rulebook.sh` while the local server is running.

One-page sell sheet for publishers: [English](sellsheet/Battle-of-Castles-Sell-Sheet-en.pdf), [Ukrainian](sellsheet/Battle-of-Castles-Sell-Sheet-uk.pdf). Source is `sellsheet/`; its pictures are rendered from the 3D model by `film/scene.py` (`FILM_GAME=game-v2.json`, the `photo` mode). Rebuild with `scripts/build-sellsheet.sh` while the local server is running.

Files to 3D-print the game, in English and in Ukrainian: [print kit](https://github.com/DenysPiven/Battle-of-Castles-Board-Game/releases/tag/print-kit-2026-12-26). The models are built by `models/`.

Gameplay film, two minutes, narrated in Ukrainian, played with the first tile set: [watch or download](https://github.com/DenysPiven/Battle-of-Castles-Board-Game/releases/tag/film-2026-12-22). `film/` holds its source: a recorded bot game, the narration with timings and the Blender scene that animates them.

## Documents

- [docs/concepts.md](docs/concepts.md) — duel variants, comparison, parked ideas
- [docs/research.md](docs/research.md) — taste profile and BGG 2026 market notes

## Online play

The game mode is one switch with three choices: Two players (the default, on one device), Bot (then pick its level and whether it moves first or second) and Online. Online opens a room and shows a link; the game starts when the friend opens it. The host plays Blue. The two browsers talk directly (WebRTC through the PeerJS library and its public pairing server, loaded only when a room is opened); nothing is stored on a server. See `src/online.js`.

## Developer mode

Ten quick taps on the logo switch developer mode on or off; the choice is remembered in the browser. Only in it are the other boards (hexes, triangles, rhombi), the neural networks and the choice of the tile set shown.
