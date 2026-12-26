// Battle of Castles on the square board, in C: the rules, as in src/engine.js (plain rules: no chain reaction, no
// relay), and the referee for games the bot plays against itself. The bot is the search in lamp.hpp, linked in by
// scripts/fast/build.sh.
//
//   castles selfplay <tiles> <diamonds> <depth> <games> <seed>   the bot plays itself, looking that many moves ahead
//   castles duel <tiles> <diamonds> <a> <b> <games> <seed>      depth a (moving first) against depth b
//   castles replay <tiles> <diamonds>                            plays scripted games from stdin, for checking
//
// <tiles> is the set as 20 comma-separated arrow masks (bit d = direction d, clockwise from north), <diamonds> the
// diamonds on a tile with 1,2,3,4,5 arrows, e.g. 1,1,0,0,0, or the diamonds on each of the 20 tiles in turn.
// FREE_TURN=0 in the environment plays without the free turn of flipped tiles, as the first tile set is played.
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define SIZE 5
#define CELLS 25
#define DIRS 8
#define MAX_TILES 28
#define MAX_MOVES 700
#define SAFETY 0.5
#define ROOM 0.25

typedef struct {
  int8_t owner[CELLS];   // -1 empty, 0 the first player, 1 the second
  uint8_t mask[CELLS];
  uint8_t crowns[CELLS];
  int8_t pyramid[MAX_TILES]; // tile id in each slot, -1 once taken
  int8_t turn, left;
  uint64_t hash;
} State;

typedef struct { int8_t slot, cell, rot; int spins; } Move; // spins: two bits for every direction from the cell, the quarter turns of the tile flipped there

static int tile_count, row_count, rows[8];
static uint8_t tile_mask[MAX_TILES], tile_crowns[MAX_TILES];
static int8_t cover[MAX_TILES][2];
static int8_t near[CELLS][DIRS];
static const int castle[2] = { CELLS - 3, 2 };
static uint64_t zob_tile[CELLS][2][256], zob_slot[MAX_TILES], zob_turn;

static uint64_t rng_state = 88172645463325252ULL;
static uint64_t rnd(void) { rng_state ^= rng_state << 13; rng_state ^= rng_state >> 7; rng_state ^= rng_state << 17; return rng_state; }
static double now_ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000.0 + t.tv_nsec / 1e6; }

static void setup_board(void) {
  static const int dr[DIRS] = { -1, -1, 0, 1, 1, 1, 0, -1 }, dc[DIRS] = { 0, 1, 1, 1, 0, -1, -1, -1 };
  for (int cell = 0; cell < CELLS; cell++) for (int d = 0; d < DIRS; d++) {
    int r = cell / SIZE + dr[d], c = cell % SIZE + dc[d];
    near[cell][d] = r < 0 || c < 0 || r >= SIZE || c >= SIZE ? -1 : r * SIZE + c;
  }
  uint64_t keep = rng_state;
  rng_state = 0x9e3779b97f4a7c15ULL;
  for (int c = 0; c < CELLS; c++) for (int o = 0; o < 2; o++) for (int m = 0; m < 256; m++) zob_tile[c][o][m] = rnd();
  for (int s = 0; s < MAX_TILES; s++) zob_slot[s] = rnd();
  zob_turn = rnd();
  rng_state = keep;
}

static int free_turn = 1; // whoever flips a tile may lay it turned any way
static int popcount8(int m) { return __builtin_popcount(m); }

/** The pyramid's rows for a number of tiles, as in scripts/tune/tune.mjs. */
static void setup_tiles(const char *masks, const char *diamonds) {
  int given[MAX_TILES + 9] = { 0 };
  char buffer[512];
  strncpy(buffer, diamonds, sizeof buffer - 1); buffer[sizeof buffer - 1] = 0;
  int k = 0;
  for (char *part = strtok(buffer, ","); part && k < MAX_TILES; part = strtok(NULL, ",")) given[k++] = atoi(part);
  const int each = k > 8; // one number for every tile, not for every count of arrows
  strncpy(buffer, masks, sizeof buffer - 1); buffer[sizeof buffer - 1] = 0;
  tile_count = 0;
  for (char *part = strtok(buffer, ","); part && tile_count < MAX_TILES; part = strtok(NULL, ",")) {
    tile_mask[tile_count] = (uint8_t)atoi(part);
    tile_crowns[tile_count] = (uint8_t)(each ? given[tile_count] : popcount8(tile_mask[tile_count]) ? given[popcount8(tile_mask[tile_count]) - 1] : 0);
    tile_count++;
  }
  static const int shapes[][8] = { { 18, 3, 4, 5, 6, 0 }, { 20, 2, 3, 4, 5, 6, 0 }, { 21, 1, 2, 3, 4, 5, 6, 0 }, { 22, 4, 5, 6, 7, 0 } };
  row_count = 0;
  for (int i = 0; i < 4; i++) if (shapes[i][0] == tile_count) for (int j = 1; shapes[i][j]; j++) rows[row_count++] = shapes[i][j];
  if (!row_count) { fprintf(stderr, "no pyramid for %d tiles\n", tile_count); exit(2); }
  int start = 0;
  for (int r = 0; r < row_count; r++) {
    for (int i = 0; i < rows[r]; i++) {
      int slot = start + i;
      cover[slot][0] = cover[slot][1] = -1;
      if (r + 1 < row_count) { cover[slot][0] = (int8_t)(start + rows[r] + i); cover[slot][1] = (int8_t)(start + rows[r] + i + 1); }
    }
    start += rows[r];
  }
}

static void start_game(State *s, const int8_t *deal) {
  memset(s->owner, -1, sizeof s->owner);
  memset(s->mask, 0, sizeof s->mask);
  memset(s->crowns, 0, sizeof s->crowns);
  s->hash = 0;
  for (int p = 0; p < 2; p++) { s->owner[castle[p]] = (int8_t)p; s->hash ^= zob_tile[castle[p]][p][0]; }
  for (int i = 0; i < tile_count; i++) { s->pyramid[i] = deal[i]; s->hash ^= zob_slot[i]; }
  s->turn = 0;
  s->left = (int8_t)tile_count;
}

static inline int is_castle(int cell) { return cell == castle[0] || cell == castle[1]; }

static int open_slots(const State *s, int8_t *out) {
  int n = 0;
  for (int i = 0; i < tile_count; i++) {
    if (s->pyramid[i] < 0) continue;
    if ((cover[i][0] < 0 || s->pyramid[cover[i][0]] < 0) && (cover[i][1] < 0 || s->pyramid[cover[i][1]] < 0)) out[n++] = (int8_t)i;
  }
  return n;
}

/** Empty cells that share a side with a tile of the player's colour. */
static int legal_cells(const State *s, int player, int8_t *out) {
  int n = 0;
  for (int cell = 0; cell < CELLS; cell++) {
    if (s->owner[cell] >= 0) continue;
    for (int d = 0; d < DIRS; d += 2) {
      int next = near[cell][d];
      if (next >= 0 && s->owner[next] == player) { if (out) out[n] = (int8_t)cell; n++; break; }
    }
  }
  return n;
}

static inline uint8_t turned(uint8_t m, int rot) { int shift = (rot & 3) * 2; return (uint8_t)((m << shift) | (m >> (8 - shift))); }

/** The game is over when the pyramid is empty or the player to act has no cell to place on. */
static int is_over(const State *s) { return s->left <= 0 || !legal_cells(s, s->turn, NULL); }

/** Every move for the player to act, in the order of src/engine.js, flipped tiles left as they lie. None when they have no cell: the game is over. */
static int legal_moves(const State *s, Move *out) {
  int8_t slots[MAX_TILES], cells[CELLS];
  int ns = open_slots(s, slots);
  if (!ns) { out[0] = (Move){ -1, -1, 0, 0 }; return 1; }
  int nc = legal_cells(s, s->turn, cells);
  int n = 0;
  for (int i = 0; i < ns; i++) {
    uint8_t base = tile_mask[s->pyramid[slots[i]]], seen[4];
    int ks = 0;
    for (int rot = 0; rot < 4; rot++) {
      uint8_t m = turned(base, rot);
      int twin = 0;
      for (int j = 0; j < ks; j++) if (seen[j] == m) twin = 1;
      if (twin) continue;
      seen[ks++] = m;
      for (int c = 0; c < nc; c++) out[n++] = (Move){ slots[i], cells[c], (int8_t)rot, 0 };
    }
  }
  return n;
}

/** Cells that flip when `player` lays a tile with mask `m` on `cell`. */
static int captures(const State *s, int cell, uint8_t m, int player, int8_t *out) {
  int n = 0;
  for (int d = 0; d < DIRS; d++) {
    if (!(m & (1 << d))) continue;
    int target = near[cell][d];
    if (target < 0 || s->owner[target] < 0 || s->owner[target] == player || is_castle(target)) continue;
    if (s->mask[target] & (1 << ((d + 4) & 7))) continue;
    out[n++] = (int8_t)target;
  }
  return n;
}

/** Plays the move; returns how many tiles it flipped. */
static int apply_move(State *s, Move move) {
  int flips = 0;
  if (move.slot >= 0) {
    int id = s->pyramid[move.slot];
    s->pyramid[move.slot] = -1;
    s->hash ^= zob_slot[move.slot];
    s->left--;
    if (move.cell >= 0) {
      uint8_t m = turned(tile_mask[id], move.rot);
      int8_t hit[DIRS];
      flips = captures(s, move.cell, m, s->turn, hit);
      s->owner[move.cell] = s->turn; s->mask[move.cell] = m; s->crowns[move.cell] = tile_crowns[id];
      s->hash ^= zob_tile[move.cell][s->turn][m];
      for (int i = 0; i < flips; i++) {
        int c = hit[i];
        s->hash ^= zob_tile[c][1 - s->turn][s->mask[c]];
        if (free_turn) for (int d = 0; d < DIRS; d++) if (near[move.cell][d] == c) s->mask[c] = turned(s->mask[c], move.spins >> (2 * d) & 3);
        s->hash ^= zob_tile[c][s->turn][s->mask[c]];
        s->owner[c] = s->turn;
      }
    }
  }
  s->turn = (int8_t)(1 - s->turn);
  s->hash ^= zob_turn;
  return flips;
}

/** Points of `player` minus the other's: tiles of their colour, castle included, plus the diamonds on them. */
static int lead(const State *s, int player) {
  int total = 0;
  for (int cell = 0; cell < CELLS; cell++) {
    if (s->owner[cell] < 0) continue;
    total += s->owner[cell] == player ? 1 + s->crowns[cell] : -(1 + s->crowns[cell]);
  }
  return total;
}

/** Points at risk: own tiles beside an empty cell the opponent can reach, with no arrow guarding that side. */
static int exposure(const State *s, int player) {
  uint8_t reach[CELLS] = { 0 };
  int8_t cells[CELLS];
  int n = legal_cells(s, 1 - player, cells);
  for (int i = 0; i < n; i++) reach[cells[i]] = 1;
  int risk = 0;
  for (int cell = 0; cell < CELLS; cell++) {
    if (s->owner[cell] != player || is_castle(cell)) continue;
    for (int d = 0; d < DIRS; d++) {
      int next = near[cell][d];
      if (next >= 0 && reach[next] && !(s->mask[cell] & (1 << d))) { risk += 1 + s->crowns[cell]; break; }
    }
  }
  return risk;
}

/** The hand-written view of a position that is not over: points, tiles left open to a flip, room to place. */
static double judge(const State *s, int player) {
  return lead(s, player) - SAFETY * (exposure(s, player) - exposure(s, 1 - player))
    + ROOM * (legal_cells(s, player, NULL) - legal_cells(s, 1 - player, NULL));
}

// ---------- The bot ----------

// The search of lamp.hpp, linked in by build.sh.
extern int lamp_spins;
void lamp_rule(int free_turn);
void lamp_setup(const int *masks, const int *diamonds);
int lamp_move(const int *owner, const int *mask, const int *diamonds, const int *pyramid, int turn, int depth, double ms);
static Move lamp_search(const State *s, int depth) {
  int owner[CELLS], mask[CELLS], diamonds[CELLS], pyramid[MAX_TILES];
  for (int i = 0; i < CELLS; i++) { owner[i] = s->owner[i]; mask[i] = s->mask[i]; diamonds[i] = s->crowns[i]; }
  for (int i = 0; i < tile_count; i++) pyramid[i] = s->pyramid[i];
  int packed = lamp_move(owner, mask, diamonds, pyramid, s->turn, depth, 0);
  Move m = { (int8_t)(packed / 10000 - 1), (int8_t)(packed / 100 % 100 - 1), (int8_t)(packed % 100), lamp_spins };
  // The referee is this file: a move its rules do not know ends the run.
  static Move legal[MAX_MOVES];
  int n = legal_moves(s, legal), fine = 0;
  for (int i = 0; i < n && !fine; i++) fine = legal[i].slot == m.slot && legal[i].cell == m.cell
    && (m.cell < 0 || turned(tile_mask[s->pyramid[m.slot]], legal[i].rot) == turned(tile_mask[s->pyramid[m.slot]], m.rot));
  if (!fine) { fprintf(stderr, "illegal move by the search: %d %d %d\n", m.slot, m.cell, m.rot); exit(3); }
  return m;
}
// ---------- Commands ----------

static void shuffle_deal(int8_t *deal) {
  for (int i = 0; i < tile_count; i++) deal[i] = (int8_t)i;
  for (int i = tile_count - 1; i > 0; i--) { int j = (int)(rnd() % (uint64_t)(i + 1)); int8_t t = deal[i]; deal[i] = deal[j]; deal[j] = t; }
}

static int cmd_selfplay(int depth, int games, uint64_t seed) {
  long first = 0, ties = 0, diff = 0, flips = 0, blocked = 0, lead_changes = 0;
  double t0 = now_ms();
  for (int g = 0; g < games; g++) {
    rng_state = (seed + (uint64_t)g * 7919ULL) * 0x2545F4914F6CDD1DULL + 1442695040888963407ULL;
    for (int i = 0; i < 8; i++) rnd();
    int8_t deal[MAX_TILES];
    shuffle_deal(deal);
    State s;
    start_game(&s, deal);
    int leader = 0;
    while (!is_over(&s)) {
      Move m = lamp_search(&s, depth);
      flips += apply_move(&s, m);
      int now = lead(&s, 0);
      int sign = (now > 0) - (now < 0);
      if (sign && leader && sign != leader) lead_changes++;
      if (sign) leader = sign;
    }
    int d = lead(&s, 0);
    if (s.left > 0) blocked++;
    if (d > 0) first++;
    if (d == 0) ties++;
    diff += d;
  }
  printf("{\"games\":%d,\"first\":%ld,\"ties\":%ld,\"diff\":%ld,\"flips\":%ld,\"blocked\":%ld,\"leadChanges\":%ld,\"depth\":%d,\"sec\":%.2f}\n",
    games, first, ties, diff, flips, blocked, lead_changes, depth, (now_ms() - t0) / 1000);
  return 0;
}

/** `a` against `b`, `a` moving first, on deals numbered from `seed`: how often the first player won, and the ties. */
static int cmd_duel(int a, int b, int games, uint64_t seed) {
  long first = 0, ties = 0, diff = 0;
  double t0 = now_ms();
  for (int g = 0; g < games; g++) {
    rng_state = (seed + (uint64_t)g * 7919ULL) * 0x2545F4914F6CDD1DULL + 1442695040888963407ULL;
    for (int i = 0; i < 8; i++) rnd();
    int8_t deal[MAX_TILES];
    shuffle_deal(deal);
    State s;
    start_game(&s, deal);
    while (!is_over(&s)) apply_move(&s, lamp_search(&s, s.turn == 0 ? a : b));
    int d = lead(&s, 0);
    if (d > 0) first++;
    if (d == 0) ties++;
    diff += d;
  }
  printf("{\"a\":%d,\"b\":%d,\"from\":%llu,\"games\":%d,\"first\":%ld,\"ties\":%ld,\"diff\":%ld,\"sec\":%.1f}\n", a, b, (unsigned long long)seed, games, first, ties, diff, (now_ms() - t0) / 1000);
  return 0;
}

/**
 * Checking against the JavaScript engine. Each line of stdin is a deal (tile ids in slot order) and a number k;
 * the game is played by always taking legal move number (k * (ply + 1)) mod the count of legal moves, with the
 * flipped tiles turned by the bits of k * (ply + 3).
 * Prints the final lead, the flips, the sum of the hand-written view over every position, and the board.
 */
static int cmd_replay(void) {
  for (;;) {
    int8_t deal[MAX_TILES];
    int value, k;
    for (int i = 0; i < tile_count; i++) { if (scanf("%d", &value) != 1) return 0; deal[i] = (int8_t)value; }
    if (scanf("%d", &k) != 1) return 0;
    State s;
    start_game(&s, deal);
    long flips = 0;
    double view = 0;
    for (int ply = 0; !is_over(&s); ply++) {
      Move moves[MAX_MOVES];
      int n = legal_moves(&s, moves);
      Move m = moves[((long)k * (ply + 1)) % n];
      m.spins = (int)((long)k * (ply + 3) & 0xffff);
      flips += apply_move(&s, m);
      if (!is_over(&s)) view += judge(&s, 0);
    }
    printf("%d %ld %.2f ", lead(&s, 0), flips, view);
    for (int cell = 0; cell < CELLS; cell++) printf(s.owner[cell] < 0 ? "-" : "%d:%d ", s.owner[cell], s.mask[cell]);
    printf("\n");
  }
}

int main(int argc, char **argv) {
  if (argc < 4) { fprintf(stderr, "usage: castles selfplay|duel|replay <tiles> <diamonds> ...\n"); return 2; }
  setup_board();
  setup_tiles(argv[2], argv[3]);
  if (tile_count != 20) { fprintf(stderr, "the bot plays with 20 tiles\n"); return 2; }
  int masks[20], each[20];
  for (int i = 0; i < 20; i++) { masks[i] = tile_mask[i]; each[i] = tile_crowns[i]; }
  if (getenv("FREE_TURN")) free_turn = atoi(getenv("FREE_TURN")) != 0;
  lamp_rule(free_turn);
  lamp_setup(masks, each);
  if (!strcmp(argv[1], "replay")) return cmd_replay();
  if (!strcmp(argv[1], "selfplay") && argc >= 7) return cmd_selfplay(atoi(argv[4]), atoi(argv[5]), strtoull(argv[6], NULL, 10));
  if (!strcmp(argv[1], "duel") && argc >= 8) return cmd_duel(atoi(argv[4]), atoi(argv[5]), atoi(argv[6]), strtoull(argv[7], NULL, 10));
  fprintf(stderr, "bad arguments\n");
  return 2;
}
