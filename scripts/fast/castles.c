// Battle of Castles on the square board, in C: the rules and the expert's search, many times faster than the
// JavaScript in src/. Same rules as src/engine.js (plain rules: no chain reaction, no relay), same search as
// src/bot.js with the hand-written view of a position. Built by scripts/fast/build.sh.
//
//   castles selfplay <tiles> <diamonds> <nodes> <ms> <games> <seed> [depth] [lamp]   the search plays itself; lamp: the search of lamp.hpp, the game's bot, at that depth
//   castles duel <tiles> <diamonds> <a> <b> <games> <seed>           a (moving first) against b: easy, medium, hard, a node count, d4 = the old search four moves deep, d8t5000 = eight deep in at most 5 s, l4 = the game's bot (lamp.hpp) four deep
//   castles move <tiles> <diamonds> <nodes> <ms> <seed>               best move for a position read from stdin
//   castles replay <tiles> <diamonds>                                 plays scripted games from stdin, for checking
//
// <tiles> is the set as comma-separated arrow masks (bit d = direction d, clockwise from north), <diamonds> the
// diamonds on a tile with 1,2,3,4,5 arrows, e.g. 1,1,0,0,0. <nodes> and <ms> bound one move's thinking; 0 = no bound.
#include <math.h>
#include <setjmp.h>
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
#define WON 1000.0
#define WIDTH 8
#define EXACT_LEFT 7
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

typedef struct { int8_t slot, cell, rot; } Move;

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

static int popcount8(int m) { return __builtin_popcount(m); }

/** The pyramid's rows for a number of tiles, as in scripts/tune/tune.mjs. */
static void setup_tiles(const char *masks, const char *diamonds) {
  int by_arrows[9] = { 0 };
  char buffer[512];
  strncpy(buffer, diamonds, sizeof buffer - 1); buffer[sizeof buffer - 1] = 0;
  int k = 1;
  for (char *part = strtok(buffer, ","); part && k <= 8; part = strtok(NULL, ",")) by_arrows[k++] = atoi(part);
  strncpy(buffer, masks, sizeof buffer - 1); buffer[sizeof buffer - 1] = 0;
  tile_count = 0;
  for (char *part = strtok(buffer, ","); part && tile_count < MAX_TILES; part = strtok(NULL, ",")) {
    tile_mask[tile_count] = (uint8_t)atoi(part);
    tile_crowns[tile_count] = (uint8_t)by_arrows[popcount8(tile_mask[tile_count])];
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

/** Every move for the player to act, in the order of src/engine.js. A cell of -1 discards the tile. */
static int legal_moves(const State *s, Move *out) {
  int8_t slots[MAX_TILES], cells[CELLS];
  int ns = open_slots(s, slots);
  if (!ns) { out[0] = (Move){ -1, -1, 0 }; return 1; }
  int nc = legal_cells(s, s->turn, cells);
  int n = 0;
  if (!nc) { for (int i = 0; i < ns; i++) out[n++] = (Move){ slots[i], -1, 0 }; return n; }
  for (int i = 0; i < ns; i++) {
    uint8_t base = tile_mask[s->pyramid[slots[i]]], seen[4];
    int ks = 0;
    for (int rot = 0; rot < 4; rot++) {
      uint8_t m = turned(base, rot);
      int twin = 0;
      for (int j = 0; j < ks; j++) if (seen[j] == m) twin = 1;
      if (twin) continue;
      seen[ks++] = m;
      for (int c = 0; c < nc; c++) out[n++] = (Move){ slots[i], cells[c], (int8_t)rot };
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
        s->hash ^= zob_tile[c][1 - s->turn][s->mask[c]] ^ zob_tile[c][s->turn][s->mask[c]];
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

/** The second player wins ties. */
static int winner(const State *s) { return lead(s, 0) > 0 ? 0 : 1; }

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

static double settled(const State *s, int player) { return lead(s, player) + (winner(s) == player ? WON : -WON); }

// ---------- Search ----------

enum { KIND_EXACT, KIND_AT_LEAST, KIND_AT_MOST };
typedef struct { uint64_t hash; float value; int16_t depth; uint8_t kind, age; Move move; } Entry;
#ifdef __EMSCRIPTEN__
#define TABLE_BITS 20 // a browser tab, and a few of these at once
#else
#define TABLE_BITS 21
#endif
static Entry *table;
static uint8_t table_age;

typedef struct { double deadline; long nodes, count; } Limit;
static jmp_buf out_of_time;

typedef struct { Move move; State next; double quick; } Reply;
#define MAX_PLY 32
static Reply (*arena)[MAX_MOVES]; // one list of replies per ply of the search, so nothing is allocated while it runs

static void sort_replies(Reply *list, int n) {
  // Insertion sort keeps equal moves in their first order, as the JavaScript sort does.
  for (int i = 1; i < n; i++) {
    if (list[i].quick <= list[i - 1].quick) continue;
    Reply r = list[i];
    int j = i;
    while (j > 0 && list[j - 1].quick < r.quick) { list[j] = list[j - 1]; j--; }
    list[j] = r;
  }
}

static double look(const State *s, int depth, double alpha, double beta, int width, Limit *limit, int ply) {
  if (s->left == 0) return settled(s, s->turn);
  Entry *slot = &table[s->hash & ((1u << TABLE_BITS) - 1)];
  Entry *known = slot->hash == s->hash && slot->age == table_age ? slot : NULL;
  if (known && known->depth >= depth) {
    if (known->kind == KIND_EXACT) return known->value;
    if (known->kind == KIND_AT_LEAST && known->value >= beta) return known->value;
    if (known->kind == KIND_AT_MOST && known->value <= alpha) return known->value;
  }
  if (depth == 0) { limit->count++; return judge(s, s->turn); }
  if ((limit->nodes && limit->count > limit->nodes) || (limit->deadline && (limit->count & 1023) < 64 && now_ms() > limit->deadline)) longjmp(out_of_time, 1);
  Move moves[MAX_MOVES];
  int n = legal_moves(s, moves);
  Reply *replies = arena[ply];
  for (int i = 0; i < n; i++) {
    replies[i].move = moves[i];
    replies[i].next = *s;
    apply_move(&replies[i].next, moves[i]);
    const State *next = &replies[i].next;
    replies[i].quick = next->left == 0 ? -settled(next, next->turn) : -judge(next, next->turn);
  }
  limit->count += n;
  sort_replies(replies, n);
  const double floor_value = alpha;
  double best = -INFINITY;
  Move best_move = replies[0].move;
  if (depth == 1) {
    best = replies[0].quick;
  } else {
    int followed = width && width < n ? width : n;
    // The move that was best here in a shallower round goes first: it usually still is, and cuts the rest short.
    if (known) {
      for (int i = 1; i < n; i++) {
        if (replies[i].move.slot != known->move.slot || replies[i].move.cell != known->move.cell || replies[i].move.rot != known->move.rot) continue;
        Reply first = replies[i];
        memmove(&replies[1], &replies[0], sizeof(Reply) * (size_t)i);
        replies[0] = first;
        if (i >= followed && followed < n) followed++;
        break;
      }
    }
    for (int i = 0; i < followed; i++) {
      double value = -look(&replies[i].next, depth - 1, -beta, -alpha, width, limit, ply + 1);
      if (value > best) { best = value; best_move = replies[i].move; }
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
  }
  *slot = (Entry){ s->hash, (float)best, (int16_t)depth,
    (uint8_t)(depth == 1 ? KIND_EXACT : best >= beta ? KIND_AT_LEAST : best <= floor_value ? KIND_AT_MOST : KIND_EXACT), table_age, best_move };
  return best;
}

/** One round of the search at a fixed depth. False if the time or the node count ran out: the round is thrown away. */
static int search_round(const State *s, const Move *order, int n, int depth, int width, Limit *limit, double *values, Move *best, int *nbest, double *best_value) {
  if (setjmp(out_of_time)) return 0;
  double top = -INFINITY;
  int count = 0;
  for (int i = 0; i < n; i++) {
    State next = *s;
    apply_move(&next, order[i]);
    // A window just below the best so far: equal moves are still found, worse ones are cut early.
    double value = -look(&next, depth - 1, -INFINITY, -(top - 0.001), width, limit, 0);
    values[i] = value;
    if (value > top) { top = value; count = 0; best[count++] = order[i]; } else if (value == top) best[count++] = order[i];
  }
  *nbest = count;
  *best_value = top;
  return 1;
}

/**
 * Looks deeper round after round, up to `max_depth` moves ahead (0 = to the end of the game), until the time or
 * the count of judged positions runs out. Rounds go two moves deeper at a time; a depth of 1 is a single round.
 */
static Move search_deep(const State *s, long nodes, double ms, int max_depth, int *reached) {
  Limit limit = { ms > 0 ? now_ms() + ms : 0, nodes, 0 };
  table_age++;
  if (!table_age) { memset(table, 0, sizeof(Entry) << TABLE_BITS); table_age = 1; }
  static Move order[MAX_MOVES], best[MAX_MOVES];
  static double points[MAX_MOVES], values[MAX_MOVES];
  int n = legal_moves(s, order);
  // Moves with the most points right now first: the tile, its diamonds, and every flipped tile twice.
  for (int i = 0; i < n; i++) {
    points[i] = 0;
    if (order[i].cell < 0) continue;
    int id = s->pyramid[order[i].slot];
    int8_t hit[DIRS];
    int flips = captures(s, order[i].cell, turned(tile_mask[id], order[i].rot), s->turn, hit);
    points[i] = 1 + tile_crowns[id];
    for (int j = 0; j < flips; j++) points[i] += 2 * (1 + s->crowns[hit[j]]);
  }
  for (int i = 1; i < n; i++) for (int j = i; j > 0 && points[j - 1] < points[j]; j--) {
    double p = points[j]; points[j] = points[j - 1]; points[j - 1] = p;
    Move m = order[j]; order[j] = order[j - 1]; order[j - 1] = m;
  }
  Move choice = order[0];
  int left = s->left;
  int done = 0;
  int cap = max_depth > 0 && max_depth < left ? max_depth : left;
  for (int depth = cap < 2 ? 1 : 2; depth <= cap; depth = (depth + 2 < cap ? depth + 2 : cap) + (depth == cap ? 1 : 0)) {
    int nbest = 0;
    double best_value = 0;
    if (!search_round(s, order, n, depth, left <= EXACT_LEFT ? 0 : WIDTH, &limit, values, best, &nbest, &best_value)) break;
    choice = best[rnd() % (uint64_t)nbest];
    done = depth;
    for (int i = 1; i < n; i++) for (int j = i; j > 0 && values[j - 1] < values[j]; j--) {
      double v = values[j]; values[j] = values[j - 1]; values[j - 1] = v;
      Move m = order[j]; order[j] = order[j - 1]; order[j - 1] = m;
    }
    if (fabs(best_value) >= WON / 2 && depth >= left) break;
  }
  if (reached) *reached = done;
  return choice;
}

static Move search_move(const State *s, long nodes, double ms, int *reached) { return search_deep(s, nodes, ms, 0, reached); }

// ---------- The simple levels of the site (chooseMove in src/bot.js) ----------

static double plain(const State *s, int player) { return s->left == 0 ? lead(s, player) + (winner(s) == player ? 100 : -100) : lead(s, player); }

/** depth 0 = random, 1 = most points now, 2 = most points after the opponent's best reply. Equal moves at random. */
static Move choose_move(const State *s, int depth) {
  static Move moves[MAX_MOVES], best[MAX_MOVES], replies[MAX_MOVES];
  int n = legal_moves(s, moves), nbest = 0;
  if (depth == 0) return moves[rnd() % (uint64_t)n];
  double top = -INFINITY;
  for (int i = 0; i < n; i++) {
    State next = *s;
    apply_move(&next, moves[i]);
    double value = plain(&next, s->turn);
    if (depth >= 2 && next.left > 0) {
      value = INFINITY;
      int nr = legal_moves(&next, replies);
      for (int j = 0; j < nr; j++) {
        State after = next;
        apply_move(&after, replies[j]);
        double v = plain(&after, s->turn);
        if (v < value) value = v;
      }
    }
    if (value > top) { top = value; nbest = 0; best[nbest++] = moves[i]; } else if (value == top) best[nbest++] = moves[i];
  }
  return best[rnd() % (uint64_t)nbest];
}

#ifdef LAMP
// The search of lamp.hpp, linked in by build.sh: the game's own bot. l6 is that search six moves deep.
void lamp_setup(const int *masks, const int *diamonds);
int lamp_move(const int *owner, const int *mask, const int *diamonds, const int *pyramid, int turn, int depth, double ms);
static Move lamp_search(const State *s, int depth) {
  int owner[CELLS], mask[CELLS], diamonds[CELLS], pyramid[MAX_TILES];
  for (int i = 0; i < CELLS; i++) { owner[i] = s->owner[i]; mask[i] = s->mask[i]; diamonds[i] = s->crowns[i]; }
  for (int i = 0; i < tile_count; i++) pyramid[i] = s->pyramid[i];
  int packed = lamp_move(owner, mask, diamonds, pyramid, s->turn, depth, 0);
  Move m = { (int8_t)(packed / 10000 - 1), (int8_t)(packed / 100 % 100 - 1), (int8_t)(packed % 100) };
  // The referee is this file: a move its rules do not know ends the run.
  static Move legal[MAX_MOVES];
  int n = legal_moves(s, legal), fine = 0;
  for (int i = 0; i < n && !fine; i++) fine = legal[i].slot == m.slot && legal[i].cell == m.cell
    && (m.cell < 0 || turned(tile_mask[s->pyramid[m.slot]], legal[i].rot) == turned(tile_mask[s->pyramid[m.slot]], m.rot));
  if (!fine) { fprintf(stderr, "illegal move by the search: %d %d %d\n", m.slot, m.cell, m.rot); exit(3); }
  return m;
}
#endif

/** A player by name: easy, medium, hard as on the site, or a number: the search with that many judged positions a move. */
static Move player_move(const char *who, const State *s) {
  if (!strcmp(who, "random")) return choose_move(s, 0);
  if (!strcmp(who, "easy")) return choose_move(s, (double)(rnd() >> 11) / 9007199254740992.0 < 0.4 ? 0 : 1);
  if (!strcmp(who, "medium")) return choose_move(s, 1);
  if (!strcmp(who, "hard")) return choose_move(s, 2);
#ifdef LAMP
  if (who[0] == 'l') return lamp_search(s, atoi(who + 1));
#endif
  if (who[0] == 'd') { // d4: the search, four moves deep; d8t5000: eight deep, in at most 5000 ms a move
    const char *t = strchr(who, 't');
    return search_deep(s, 0, t ? atof(t + 1) : 0, atoi(who + 1), NULL);
  }
  return search_move(s, atol(who), 0, NULL);
}

// ---------- Commands ----------

static void shuffle_deal(int8_t *deal) {
  for (int i = 0; i < tile_count; i++) deal[i] = (int8_t)i;
  for (int i = tile_count - 1; i > 0; i--) { int j = (int)(rnd() % (uint64_t)(i + 1)); int8_t t = deal[i]; deal[i] = deal[j]; deal[j] = t; }
}

static int cmd_selfplay(long nodes, double ms, int games, uint64_t seed, int max_depth, int lamp) {
  long first = 0, ties = 0, diff = 0, flips = 0, discards = 0, lead_changes = 0, depth_sum = 0, moves = 0;
  double t0 = now_ms();
  for (int g = 0; g < games; g++) {
    rng_state = (seed + (uint64_t)g * 7919ULL) * 0x2545F4914F6CDD1DULL + 1442695040888963407ULL;
    for (int i = 0; i < 8; i++) rnd();
    int8_t deal[MAX_TILES];
    shuffle_deal(deal);
    State s;
    start_game(&s, deal);
    int leader = 0;
    while (s.left > 0) {
      int reached = max_depth;
      Move m;
#ifdef LAMP
      if (lamp) m = lamp_search(&s, max_depth); else
#endif
      m = search_deep(&s, nodes, ms, max_depth, &reached);
      (void)lamp;
      depth_sum += reached; moves++;
      if (m.slot >= 0 && m.cell < 0) discards++;
      flips += apply_move(&s, m);
      int now = lead(&s, 0);
      int sign = (now > 0) - (now < 0);
      if (sign && leader && sign != leader) lead_changes++;
      if (sign) leader = sign;
    }
    int d = lead(&s, 0);
    if (d > 0) first++;
    if (d == 0) ties++;
    diff += d;
  }
  printf("{\"games\":%d,\"first\":%ld,\"ties\":%ld,\"diff\":%ld,\"flips\":%ld,\"discards\":%ld,\"leadChanges\":%ld,\"depth\":%.2f,\"sec\":%.2f}\n",
    games, first, ties, diff, flips, discards, lead_changes, moves ? (double)depth_sum / moves : 0, (now_ms() - t0) / 1000);
  return 0;
}

/** `a` against `b`, `a` moving first, on deals numbered from `seed`: how often the first player won, and the ties. */
static int cmd_duel(const char *a, const char *b, int games, uint64_t seed) {
  long first = 0, ties = 0, diff = 0;
  double t0 = now_ms();
  for (int g = 0; g < games; g++) {
    rng_state = (seed + (uint64_t)g * 7919ULL) * 0x2545F4914F6CDD1DULL + 1442695040888963407ULL;
    for (int i = 0; i < 8; i++) rnd();
    int8_t deal[MAX_TILES];
    shuffle_deal(deal);
    State s;
    start_game(&s, deal);
    while (s.left > 0) apply_move(&s, player_move(s.turn == 0 ? a : b, &s));
    int d = lead(&s, 0);
    if (d > 0) first++;
    if (d == 0) ties++;
    diff += d;
  }
  printf("{\"a\":\"%s\",\"b\":\"%s\",\"from\":%llu,\"games\":%d,\"first\":%ld,\"ties\":%ld,\"diff\":%ld,\"sec\":%.1f}\n", a, b, (unsigned long long)seed, games, first, ties, diff, (now_ms() - t0) / 1000);
  return 0;
}

/** Reads a position: the turn, 25 cells as owner:mask:crowns (or -), then the slots as tile ids (or -). */
static int read_position(State *s) {
  int turn;
  if (scanf("%d", &turn) != 1) return 0;
  memset(s->owner, -1, sizeof s->owner);
  memset(s->mask, 0, sizeof s->mask);
  memset(s->crowns, 0, sizeof s->crowns);
  s->hash = turn ? zob_turn : 0;
  s->turn = (int8_t)turn;
  char word[32];
  for (int cell = 0; cell < CELLS; cell++) {
    if (scanf("%31s", word) != 1) return 0;
    if (word[0] == '-') continue;
    int owner, mask, crowns;
    if (sscanf(word, "%d:%d:%d", &owner, &mask, &crowns) != 3) return 0;
    s->owner[cell] = (int8_t)owner; s->mask[cell] = (uint8_t)mask; s->crowns[cell] = (uint8_t)crowns;
    s->hash ^= zob_tile[cell][owner][mask];
  }
  s->left = 0;
  for (int i = 0; i < tile_count; i++) {
    if (scanf("%31s", word) != 1) return 0;
    s->pyramid[i] = word[0] == '-' ? -1 : (int8_t)atoi(word);
    if (s->pyramid[i] >= 0) { s->left++; s->hash ^= zob_slot[i]; }
  }
  return 1;
}

static int cmd_move(long nodes, double ms, uint64_t seed) {
  rng_state = seed * 0x2545F4914F6CDD1DULL + 1442695040888963407ULL;
  for (int i = 0; i < 8; i++) rnd();
  State s;
  while (read_position(&s)) {
    int reached = 0;
    Move m = search_move(&s, nodes, ms, &reached);
    printf("%d %d %d %d\n", m.slot, m.cell, m.rot, reached);
    fflush(stdout);
  }
  return 0;
}

/**
 * Checking against the JavaScript engine. Each line of stdin is a deal (tile ids in slot order) and a number k;
 * the game is played by always taking legal move number (k * (ply + 1)) mod the count of legal moves.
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
    for (int ply = 0; s.left > 0; ply++) {
      Move moves[MAX_MOVES];
      int n = legal_moves(&s, moves);
      flips += apply_move(&s, moves[((long)k * (ply + 1)) % n]);
      if (s.left > 0) view += judge(&s, 0);
    }
    printf("%d %ld %.2f ", lead(&s, 0), flips, view);
    for (int cell = 0; cell < CELLS; cell++) printf(s.owner[cell] < 0 ? "-" : "%d:%d ", s.owner[cell], s.mask[cell]);
    printf("\n");
  }
}

#ifdef __EMSCRIPTEN__
// ---------- In the browser (built by scripts/fast/build-wasm.sh, used by src/fast.js) ----------
#include <emscripten.h>

// The page writes a position here: the turn, then owner (-1 for empty), mask and diamonds of each of the 25 cells,
// then the tile id in each pyramid slot (-1 once taken).
static int32_t wire[1 + CELLS * 3 + MAX_TILES];

EMSCRIPTEN_KEEPALIVE int32_t *fast_wire(void) { return wire; }

EMSCRIPTEN_KEEPALIVE void fast_setup(const char *tiles, const char *diamonds) {
  if (!table) {
    setup_board();
    table = calloc((size_t)1 << TABLE_BITS, sizeof(Entry));
    arena = malloc(sizeof(Reply[MAX_MOVES]) * MAX_PLY);
  }
  setup_tiles(tiles, diamonds);
  memset(table, 0, sizeof(Entry) << TABLE_BITS);
}

/**
 * The best move looking `depth` moves ahead (0 = as far as the time allows), in at most `ms` milliseconds,
 * packed as (slot + 1) * 10000 + (cell + 1) * 100 + rot. The depth that was reached is left in wire[0].
 */
EMSCRIPTEN_KEEPALIVE int fast_move(int depth, double ms, double seed) {
  State s;
  memset(s.owner, -1, sizeof s.owner);
  memset(s.mask, 0, sizeof s.mask);
  memset(s.crowns, 0, sizeof s.crowns);
  s.turn = (int8_t)wire[0];
  s.hash = s.turn ? zob_turn : 0;
  for (int cell = 0; cell < CELLS; cell++) {
    const int32_t *at = &wire[1 + cell * 3];
    if (at[0] < 0) continue;
    s.owner[cell] = (int8_t)at[0]; s.mask[cell] = (uint8_t)at[1]; s.crowns[cell] = (uint8_t)at[2];
    s.hash ^= zob_tile[cell][at[0]][at[1] & 255];
  }
  s.left = 0;
  for (int i = 0; i < tile_count; i++) {
    s.pyramid[i] = (int8_t)wire[1 + CELLS * 3 + i];
    if (s.pyramid[i] >= 0) { s.left++; s.hash ^= zob_slot[i]; }
  }
  rng_state = ((uint64_t)seed + 1) * 0x2545F4914F6CDD1DULL + 1442695040888963407ULL;
  for (int i = 0; i < 8; i++) rnd();
  int reached = 0;
  Move m = search_deep(&s, 0, ms, depth, &reached);
  wire[0] = reached;
  return (m.slot + 1) * 10000 + (m.cell + 1) * 100 + m.rot;
}
#endif

int main(int argc, char **argv) {
  if (argc < 4) { fprintf(stderr, "usage: castles selfplay|move|replay <tiles> <diamonds> ...\n"); return 2; }
  setup_board();
  setup_tiles(argv[2], argv[3]);
  table = calloc((size_t)1 << TABLE_BITS, sizeof(Entry));
  arena = malloc(sizeof(Reply[MAX_MOVES]) * MAX_PLY);
#ifdef LAMP
  if (tile_count == 20) {
    int masks[20], by[5] = { 0, 0, 0, 0, 0 };
    for (int i = 0; i < 20; i++) masks[i] = tile_mask[i];
    sscanf(argv[3], "%d,%d,%d,%d,%d", &by[0], &by[1], &by[2], &by[3], &by[4]);
    lamp_setup(masks, by);
  }
#endif
  if (!strcmp(argv[1], "replay")) return cmd_replay();
  if (!strcmp(argv[1], "selfplay") && argc >= 8) return cmd_selfplay(atol(argv[4]), atof(argv[5]), atoi(argv[6]), strtoull(argv[7], NULL, 10), argc >= 9 ? atoi(argv[8]) : 0, argc >= 10 && !strcmp(argv[9], "lamp"));
  if (!strcmp(argv[1], "duel") && argc >= 8) return cmd_duel(argv[4], argv[5], atoi(argv[6]), strtoull(argv[7], NULL, 10));
  if (!strcmp(argv[1], "move") && argc >= 7) return cmd_move(atol(argv[4]), atof(argv[5]), strtoull(argv[6], NULL, 10));
  fprintf(stderr, "bad arguments\n");
  return 2;
}
