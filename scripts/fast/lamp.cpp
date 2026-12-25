// The glue between the game and the search in lamp.hpp: lays a tile set, takes a position, answers with a move.
// Natively it is linked into scripts/fast/castles (build.sh); for the site it is src/lamp-wasm.js (build-wasm.sh).
#include "lamp.hpp"
using namespace lamp;

static std::unique_ptr<Engine> engine;

extern "C" {
/** A set of 20 tiles: their arrow masks, and the diamonds (0 to 3) on each of them. */
void lamp_setup(const int* masks, const int* diamonds) {
  T.lay(masks, diamonds);
  if (!engine) engine = std::make_unique<Engine>(22); // the table of known positions: 4M entries, 48 MB
  else engine->forget();
  Knobs k; k.proof = 0; engine->tune(k); // a level is a depth: no proof of the endgame beyond it
}

/**
 * The best move looking `depth` moves ahead, in at most `ms` milliseconds (0: no limit).
 * owner: -1 for an empty cell, else 0 or 1; mask and diamonds of the tile on it; pyramid: tile number by slot, -1 once
 * taken. Answers (slot + 1) * 10000 + (cell + 1) * 100 + turn. The player to move must have a cell to place on.
 */
int lamp_move(const int* owner, const int* mask, const int* diamonds, const int* pyramid, int turn, int depth, double ms) {
  Record r{}; int points[2] = {0, 0};
  for (int i = 0; i < CELLS; i++) if (owner[i] >= 0) { const int d = std::min(3, std::max(0, diamonds[i])); r.own[owner[i]] |= 1u << i; if (d > 0) r.rich |= 1u << i; if (d > 1) r.more[0] |= 1u << i; if (d > 2) r.more[1] |= 1u << i; points[owner[i]] += 1 + d; }
  const u32 taken = r.own[0] | r.own[1];
  for (int i = 0; i < CELLS; i++) if (owner[i] >= 0) for (int m = mask[i]; m; m &= m - 1) { const int d = low(u32(m)), n = T.next[i][d]; if (n >= 0 && !(taken >> n & 1)) r.guard[n] |= u8(1 << (d ^ 4)); }
  for (int i = 0; i < SLOTS; i++) if (pyramid[i] >= 0) { r.pyramid |= 1u << i; r.kind[i] = u8(T.kindOf[pyramid[i]]); r.left++; }
  r.turn = u8(turn); r.lead = (signed char)(points[turn] - points[1 - turn]);
  Engine* e = engine.get(); e->load(r);
  e->tell = [e, depth](int done, int, int, bool) { if (done >= depth) e->nodeLimit = e->nodes + 1; };
  const int m = e->bestMove(ms, 0), cell = m >> 5 & 31;
  return ((m & 31) + 1) * 10000 + (cell == DISCARD ? 0 : cell + 1) * 100 + (cell == DISCARD ? 0 : m >> 10);
}
}

#ifdef __EMSCRIPTEN__
// ---------- In the browser (used by src/fast.js) ----------
#include <emscripten.h>
#include <cstdlib>
// The page writes a position here: the turn, then owner (-1 for empty), mask and diamonds of each of the 25 cells,
// then the tile number in each pyramid slot (-1 once taken).
static int wire[1 + CELLS * 3 + SLOTS];
static void numbers(const char* text, int* out, int count) { for (int i = 0; i < count; i++) { out[i] = int(strtol(text, const_cast<char**>(&text), 10)); if (*text == ',') text++; } }
extern "C" {
EMSCRIPTEN_KEEPALIVE int* fast_wire() { return wire; }
EMSCRIPTEN_KEEPALIVE void fast_setup(const char* tiles, const char* diamonds) { int masks[SLOTS], by[5], each[SLOTS]; numbers(tiles, masks, SLOTS); numbers(diamonds, by, 5);
  for (int t = 0; t < SLOTS; t++) { const int arrows = __builtin_popcount(unsigned(masks[t])); each[t] = arrows >= 1 && arrows <= 5 ? by[arrows - 1] : 0; }
  lamp_setup(masks, each); }
EMSCRIPTEN_KEEPALIVE int fast_move(int depth, double ms) {
  int owner[CELLS], mask[CELLS], diamonds[CELLS];
  for (int i = 0; i < CELLS; i++) { owner[i] = wire[1 + i * 3]; mask[i] = wire[2 + i * 3]; diamonds[i] = wire[3 + i * 3]; }
  return lamp_move(owner, mask, diamonds, wire + 1 + CELLS * 3, wire[0], depth, ms);
}
}
#endif
