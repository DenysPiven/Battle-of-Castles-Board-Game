// The bot under the advanced rules, the chain reaction and the relay. The search is that of lamp.hpp; positions, moves
// and gains are worked out anew, because under these rules a move reaches tiles far from its cell.
//   chain: a tile that is flipped, and laid any way by the free turn, attacks at once with its arrows.
//   relay: an own tile that an attacking arrow points at attacks too, as it lies.
// For the site it is src/attack-wasm.js (build-wasm.sh). Natively it is scripts/fast/attack (build.sh), for check-attack.mjs.
#include "lamp.hpp"
#include <cstdlib>
using namespace lamp;
static bool CHAIN, RELAY;
// Outcomes kept of one placement (the flipped tiles may be turned in very many ways): in the tree, with two tiles left, at the
// board itself; and how many half-worked-out ones are followed when only the most points count.
constexpr int NARROW = 4, LAST = 100, BROAD = 10; static int WIN = 24;
static u32 POINTS[CELLS][256];      // cells the arrows of a tile on this cell point at
static u64 KEY[CELLS][2][256];
constexpr u32 CAST = 1u << CASTLE[0] | 1u << CASTLE[1];
struct Move { int slot = -1, cell = 0, rot = 0; u32 flips = 0; u64 spins = 0; int gain = 0, rank = 0; u32 id = 0; };
struct Pos { u32 own[2]; u32 pyr, open; u64 tiles, slots; u8 arrows[CELLS], value[CELLS]; int lead, turn, left;
  u64 name() const { return tiles ^ slots ^ (turn ? T.side : 0); } };
struct End { u32 flips; u64 spins; int gain, score; };
struct Node { u32 flips, waiting, relayed; u64 spins; int gain, score; };

struct Seer {
  int narrow = NARROW, last = LAST; // how many ways of turning the flipped tiles are looked at
  Pos pos[PLIES]; int ply = 0; u8 kind[SLOTS]; Pos& at() { return pos[ply]; }
  /** Lays out a position: the owner of every cell (-1: empty), the arrows and the diamonds on it, the tile in every slot of the pyramid (-1: taken). */
  void load(const int* owner, const int* mask, const int* diamonds, const int* pyramid, int turn) {
    ply = 0; Pos& p = pos[0]; memset(&p, 0, sizeof p); int points[2] = {0, 0}; p.turn = turn;
    for (int c = 0; c < CELLS; c++) if (owner[c] >= 0) { p.own[owner[c]] |= 1u << c; p.arrows[c] = u8(mask[c]); p.value[c] = u8(1 + diamonds[c]); p.tiles ^= KEY[c][owner[c]][mask[c]]; points[owner[c]] += p.value[c]; }
    for (int s = 0; s < SLOTS; s++) if (pyramid[s] >= 0) { kind[s] = u8(T.kindOf[pyramid[s]]); p.pyr |= 1u << s; p.slots ^= T.tile[s][kind[s]]; p.left++; }
    p.open = openOf(p.pyr); p.lead = points[turn] - points[1 - turn];
  }
  void forget() { std::fill(table.begin(), table.end(), Entry{}); std::fill(known.begin(), known.end(), Known{}); }
  bool blocked(int who) { const Pos& p = at(); for (u32 e = FULL & ~(p.own[0] | p.own[1]); e; e &= e - 1) if (T.beside[low(e)] & p.own[who]) return false; return true; }
  bool over() { return !at().left || blocked(at().turn); }
  void make(const Move& m) {
    pos[ply + 1] = pos[ply]; ply++; Pos& p = at(); const int me = p.turn, k = kind[m.slot], c = m.cell; const u8 a = T.lies[k][m.rot];
    p.own[me] |= m.flips | 1u << c; p.own[1 - me] &= ~m.flips; p.arrows[c] = a; p.value[c] = u8(T.worth[k]); p.tiles ^= KEY[c][me][a];
    for (u32 f = m.flips; f; f &= f - 1) { const int n = low(f); p.tiles ^= KEY[n][1 - me][p.arrows[n]]; p.arrows[n] = u8(spun(p.arrows[n], int(m.spins >> (2 * n) & 3))); p.tiles ^= KEY[n][me][p.arrows[n]]; }
    const u32 rest = p.pyr & ~(1u << m.slot); u32 free = p.open & ~(1u << m.slot); for (u32 x = T.covers[m.slot] & rest; x; x &= x - 1) if (!(T.coveredBy[low(x)] & rest)) free |= 1u << low(x);
    p.pyr = rest; p.open = free; p.slots ^= T.tile[m.slot][k]; p.lead = -(p.lead + m.gain); p.turn ^= 1; p.left--;
  }
  void undo() { ply--; }

  // ---- What a placement does ----
  u32 mine, prey, empty, hot; u32 answered[CELLS]; const Pos* now; // of the player looked at
  void look(int me) {
    const Pos& p = at(); now = &p; mine = p.own[me]; prey = p.own[1 - me] & ~CAST; empty = FULL & ~(p.own[0] | p.own[1]); hot = 0;
    for (u32 e = empty; e; e &= e - 1) if (T.beside[low(e)] & p.own[1 - me]) hot |= 1u << low(e);
    memset(answered, 0, sizeof answered); for (u32 x = prey; x; x &= x - 1) { const int c = low(x); for (u32 y = POINTS[c][p.arrows[c]]; y; y &= y - 1) answered[low(y)] |= 1u << c; }
  }
  /** The arrows `mask` on `c` strike: new flips, and through own tiles further. */
  void strike(int c, u32 mask, Node& n) const {
    u32 todo = 0; int from = c; u32 m = mask;
    for (;;) {
      const u32 to = POINTS[from][m]; for (u32 h = to & prey & ~answered[from] & ~n.flips; h; h &= h - 1) { const int t = low(h); n.flips |= 1u << t; n.gain += 2 * now->value[t]; if (CHAIN) n.waiting |= 1u << t; }
      if (RELAY) { const u32 r = to & mine & ~CAST & ~n.relayed; n.relayed |= r; todo |= r; }
      if (!todo) return; from = low(todo); todo &= todo - 1; m = now->arrows[from];
    }
  }
  /** How well a flipped tile on `t` guards itself: its arrows at cells the opponent can place on, at other empty ones, at enemy tiles. */
  int guards(int t, u32 m, int cell, u32 flips) const { const u32 to = POINTS[t][m], e = empty & ~(1u << cell); return 4 * pop(to & e & hot) + 2 * pop(to & e) + (CHAIN || RELAY ? pop(to & prey & ~flips) : 0); }
  End ends[256];
  /** The outcomes of laying arrows `mask` on `cell`, the best by rule of thumb first, at most `width`; all of them when `width` is 0 and there are fewer than 256. */
  int spread(int cell, u32 mask, int worth, int width) {
    Node first{0, 0, 0, 0, worth, 0}; strike(cell, mask, first);
    if (!first.flips) { ends[0] = {0, 0, worth, 0}; return 1; }
    if (!CHAIN) { first.waiting = first.flips; }
    static thread_local std::vector<Node> now_, next_; now_.assign(1, first); int count = 0; const int room = width ? width : 255;
    const auto better = [](const Node& a, const Node& b) { return a.gain * 40 + a.score > b.gain * 40 + b.score; };
    while (!now_.empty()) {
      next_.clear();
      for (const Node& n : now_) {
        if (!n.waiting) { // done: keep the best ones
          const End e{n.flips, n.spins, n.gain, n.gain * 40 + n.score}; int q = count < room ? count++ : ends[room - 1].score < e.score ? room - 1 : -1; if (q < 0) continue;
          for (; q > 0 && ends[q - 1].score < e.score; q--) ends[q] = ends[q - 1]; ends[q] = e; continue;
        }
        const int t = low(n.waiting); u32 seen[4]; int c = 0;
        for (int r = 0; r < 4; r++) {
          const u32 m = u32(spun(now->arrows[t], r)); if (!FREE_TURN && r) break; const u32 face = CHAIN || RELAY ? m : POINTS[t][m] & empty & ~(1u << cell); bool same = false; for (int q = 0; q < c; q++) same |= seen[q] == face; if (same) continue; seen[c++] = face;
          Node x = n; x.waiting &= ~(1u << t); x.spins |= u64(r) << (2 * t); if (CHAIN) strike(t, m, x); x.score += guards(t, m, cell, x.flips); next_.push_back(x);
        }
      }
      const size_t keep = size_t(width ? std::max(width + (width > 2 ? width : 0), 1) : 4000);
      if (next_.size() > keep) { std::nth_element(next_.begin(), next_.begin() + long(keep), next_.end(), better); next_.resize(keep); }
      std::swap(now_, next_);
    }
    return count;
  }
  // The moves of the player to act.
  void generate(std::vector<Move>& out, int width) {
    out.clear(); const Pos p = at(); look(p.turn); int list[SLOTS], count = 0; u32 plain = 0;
    for (u32 m = p.open; m; m &= m - 1) { const int s = low(m); if (!(T.covers[s] & p.pyr)) { if (plain >> kind[s] & 1) continue; plain |= 1u << kind[s]; } list[count++] = s; }
    for (u32 e = empty; e; e &= e - 1) { const int cell = low(e); if (!(T.beside[cell] & mine)) continue;
      for (int i = 0; i < count; i++) { const int k = kind[list[i]]; u32 seen[4]; int c = 0;
        for (int r = 0; r < T.turnCount[k]; r++) { const int rot = T.turns[k][r]; const u32 m = T.lies[k][rot];
          const u32 face = CHAIN || RELAY ? m : POINTS[cell][m] & (empty | (prey & ~answered[cell])); bool same = false; for (int q = 0; q < c; q++) same |= seen[q] == face; if (same) continue; seen[c++] = face;
          const int n = spread(cell, m, T.worth[k], width);
          for (int j = 0; j < n; j++) { Move v; v.slot = list[i]; v.cell = cell; v.rot = rot; v.flips = ends[j].flips; v.spins = ends[j].spins; v.gain = ends[j].gain; v.rank = j; v.id = u32(((u64(v.slot | cell << 5 | rot << 10) + 1) * 0x9fb21c651e98df25ull ^ (v.spins * 0xd6e8feb86659fd93ull)) >> 32) | 1; out.push_back(v); } } } }
  }
  /** The most points one placement can win for `who`, and the second most over cells. */
  void gains(int width, int& top, int& up, int& room) {
    const Pos& p = at(); top = up = room = 0; int plain = 0; u32 kinds = 0; for (u32 m = p.open; m; m &= m - 1) { const int k = kind[low(m)]; kinds |= 1u << k; plain = std::max(plain, T.worth[k]); }
    for (u32 e = empty; e; e &= e - 1) { const int cell = low(e); if (!(T.beside[cell] & mine)) continue; room++; int best = plain; const u32 can = (prey & ~answered[cell]) | (RELAY ? mine & ~CAST : 0);
      if (T.around[cell] & can) for (u32 ks = kinds; ks; ks &= ks - 1) { const int k = low(ks); for (int r = 0; r < T.turnCount[k]; r++) { const u32 m = T.lies[k][T.turns[k][r]]; if (!(POINTS[cell][m] & can)) continue;
        if (!CHAIN) { Node n{0, 0, 0, 0, T.worth[k], 0}; strike(cell, m, n); best = std::max(best, n.gain); } else best = std::max(best, quick(cell, m, T.worth[k], width)); } }
      if (best > top) { up = top; top = best; } else if (best > up) up = best; }
  }
  /** The most points a chain can win: states with the same flips are one; the best `width` states go on. */
  int most(int cell, u32 m, int worth, size_t width) {
    Node first{0, 0, 0, 0, worth, 0}; strike(cell, m, first); static thread_local std::vector<Node> a, b; a.assign(1, first); int best = worth; const int all = limit(cell, m, worth);
    while (!a.empty()) { b.clear();
      for (const Node& n : a) { best = std::max(best, n.gain); if (best >= all) return best; if (!n.waiting) continue; const int t = low(n.waiting); u32 seen[4]; int c = 0;
        for (int r = 0; r < (FREE_TURN ? 4 : 1); r++) { const u32 f = u32(spun(now->arrows[t], r)); bool same = false; for (int q = 0; q < c; q++) same |= seen[q] == f; if (same) continue; seen[c++] = f; Node x = n; x.waiting &= ~(1u << t); strike(t, f, x); b.push_back(x); } }
      std::sort(b.begin(), b.end(), [](const Node& p, const Node& q) { return p.gain != q.gain ? p.gain > q.gain : p.flips != q.flips ? p.flips < q.flips : p.waiting != q.waiting ? p.waiting < q.waiting : p.relayed < q.relayed; });
      b.erase(std::unique(b.begin(), b.end(), [](const Node& p, const Node& q) { return p.flips == q.flips && p.waiting == q.waiting && p.relayed == q.relayed; }), b.end());
      if (b.size() > width) b.resize(width); std::swap(a, b); }
    return best;
  }
  int quick(int cell, u32 m, int worth, int width) {
    if (width > 1) return most(cell, m, worth, size_t(width));
    Node n{0, 0, 0, 0, worth, 0}; strike(cell, m, n);
    while (n.waiting) { const int t = low(n.waiting); n.waiting &= n.waiting - 1; Node best = n; for (int r = 0; r < (FREE_TURN ? 4 : 1); r++) { Node x = n; strike(t, u32(spun(now->arrows[t], r)), x); if (x.gain > best.gain) best = x; } n = best; }
    return n.gain;
  }
  /** No placement of `m` on `cell` can win more than this: every tile the blow could get to, however turned. */
  int limit(int cell, u32 m, int worth) const {
    u32 got = 0, seen = 1u << cell, todo = 0; int v = worth; const u32 own = RELAY ? mine & ~CAST : 0; const u32 first = POINTS[cell][m]; u32 hit = first & prey & ~answered[cell], pass = first & own;
    for (;;) { hit &= ~got; got |= hit; for (u32 h = hit; h; h &= h - 1) v += 2 * now->value[low(h)]; todo |= (CHAIN ? hit : 0) | (pass & ~seen); seen |= hit | pass; if (!todo) return v; const int c = low(todo); todo &= todo - 1; const u32 to = mine >> c & 1 ? POINTS[c][now->arrows[c]] : T.around[c]; hit = to & prey & ~answered[c]; pass = to & own; }
  }
  /** The most points one placement can win. Right between `lo` and `hi`; at `hi` or more it stops, at `lo` or less it says no more than `lo`. */
  int bestGain(int lo = 0, int hi = 1000) {
    look(at().turn); if (!CHAIN) { int a, b, c; gains(WIN, a, b, c); return a; }
    const Pos& p = at(); int top = 0, plain = 0; u32 kinds = 0; bool room = false; for (u32 m = p.open; m; m &= m - 1) { const int k = kind[low(m)]; kinds |= 1u << k; plain = std::max(plain, T.worth[k]); }
    struct Try { int most, cell, worth; u32 mask; }; static thread_local std::vector<Try> v; v.clear();
    for (u32 e = empty; e; e &= e - 1) { const int cell = low(e); if (!(T.beside[cell] & mine)) continue; room = true; const u32 can = (prey & ~answered[cell]) | (RELAY ? mine & ~CAST : 0); if (!(T.around[cell] & can)) continue;
      for (u32 ks = kinds; ks; ks &= ks - 1) { const int k = low(ks); u32 seen[4]; int c = 0; for (int r = 0; r < T.turnCount[k]; r++) { const u32 m = T.lies[k][T.turns[k][r]], face = POINTS[cell][m] & can; if (!face) continue; bool same = false; for (int q = 0; q < c; q++) same |= seen[q] == face; if (same) continue; seen[c++] = face; const int u = limit(cell, m, T.worth[k]); if (u > plain) v.push_back({u, cell, T.worth[k], m}); } } }
    if (!room) return 0; top = plain; std::sort(v.begin(), v.end(), [](const Try& a, const Try& b) { return a.most > b.most; });
    for (const Try& t : v) { if (top >= hi || t.most <= top) return top; top = std::max(top, quick(t.cell, t.mask, t.worth, 1)); }
    for (const Try& t : v) { if (top >= hi || t.most <= top) return top; if (t.most <= lo) return std::max(top, lo); top = std::max(top, quick(t.cell, t.mask, t.worth, WIN)); }
    return top;
  }
  void features(int* x) {
    const Pos& p = at(); int top[2], up[2], room[2], risk[2], loose[2], ground[2];
    for (int who = 0; who < 2; who++) {
      look(who); gains(1, top[who], up[who], room[who]); u32 near = 0, some = 0; int alone = 0;
      for (u32 e = empty; e; e &= e - 1) { const int c = low(e); const u32 h = T.around[c] & prey & ~answered[c]; some |= h; if (!(T.beside[c] & mine)) continue; near |= h; if (!(hot >> c & 1)) alone++; }
      const auto sum = [&](u32 m) { int v = 0; for (; m; m &= m - 1) v += p.value[low(m)]; return v; }; risk[1 - who] = sum(near); loose[1 - who] = sum(some); ground[who] = alone;
    }
    const int me = p.turn, it = 1 - me; const int f[HAND] = {p.left & 1, top[me], top[it], up[me], up[it], room[me] - room[it], room[me] == 0, room[it] == 0, risk[me], risk[it], loose[me] - loose[it], ground[me] - ground[it]}; memcpy(x, f, sizeof f);
  }
  struct Known { u64 name = ~0ull; int value = 0; }; std::vector<Known> known = std::vector<Known>(1 << 16);
  int judge() {
    const Pos& p = at(); const u64 h = p.name(); Known& k = known[h & 0xffff];
    if (k.name != h) { int x[HAND]; features(x); float late = 0, early = 0; for (int i = 0; i < HAND; i++) { late += x[i] * W[i][0]; early += x[i] * W[i][1]; } k = {h, int((late * (SLOTS - p.left) + early * p.left) / SLOTS)}; }
    return p.lead * POINT + k.value;
  }

  // ---- The search, as in lamp.hpp ----
  struct Entry { u32 name = 0; i32 value = 0; u32 info = 0, move = 0; }; std::vector<Entry> table; u32 mask, age = 0; u64 nodes = 0; double deadline = 1e300; bool stopped = false; int worthNow = 0, depthDone = 0;
  explicit Seer(int bits = 18) : table(size_t(1) << bits), mask((1u << (bits - 1)) - 1) { for (int d = 1; d < 64; d++) for (int n = 1; n < 64; n++) less[d][n] = u8(0.4 + std::log(d) * std::log(n) / 1.8); }
  u8 less[64][64] = {}; static int depthOf(u32 i) { return i >> 15 & 255; }
  const Entry* find(u64 h) const { const Entry* e = &table[size_t(u32(h) & mask) * 2]; const u32 b = u32(h >> 32); for (int i = 0; i < 2; i++) if (e[i].info && e[i].name == b) return e + i; return nullptr; }
  void keep(u64 h, int depth, int bound, int relative, u32 move) { Entry* to = &table[size_t(u32(h) & mask) * 2]; const u32 b = u32(h >> 32);
    if (to[0].info && to[0].name == b) { if (depth < PROVEN && depthOf(to[0].info) >= PROVEN) return; } else if (to[1].info && to[1].name == b) { if (depth < PROVEN && depthOf(to[1].info) >= PROVEN) return; to++; } else if (to[0].info && to[0].info >> 23 == age && depthOf(to[0].info) > depth) to++;
    *to = {b, relative, u32(bound) << 13 | u32(depth) << 15 | age << 23, move}; }
  static bool settles(int bound, int v, int alpha, int beta) { return bound == EXACT || (bound == AT_LEAST && v >= beta) || (bound == AT_MOST && v <= alpha); }
  i32 history[2][8192] = {}; u32 killers[PLIES][2]; std::vector<Move> lists[PLIES];
  int spot(const Move& m) const { return kind[m.slot] << 8 | m.rot << 5 | m.cell; }
  void nudge(const Move& m, int by) { i32& h = history[at().turn][spot(m)]; h += by - (h * std::abs(by) >> 12); }
  void praise(const Move& m, int depth) { nudge(m, std::min(1200, 40 * depth * depth)); if (killers[ply][0] != m.id) { killers[ply][1] = killers[ply][0]; killers[ply][0] = m.id; } }
  static void pick(std::vector<Move>& v, size_t i) { size_t b = i; for (size_t j = i + 1; j < v.size(); j++) if (v[j].rank > v[b].rank) b = j; if (b != i) std::swap(v[i], v[b]); }
  bool ended(int& v) { const Pos& p = at(); if (!p.left) return false; const int now = p.lead * POINT; if (blocked(p.turn)) { v = now; return true; } if (p.left >= 2 && blocked(1 - p.turn)) { v = now + POINT * bestGain(); return true; } return false; }
  int solve(int alpha, int beta) {
    if ((++nodes & 63) == 0 && Engine::clock() > deadline) stopped = true; if (stopped) return 0; if (int v; ended(v)) return v; const Pos& p = at(); const int left = p.left, now = p.lead * POINT; if (!left) return now; if (left == 1) return now + POINT * (alpha < -INF / 2 || beta > INF / 2 ? bestGain() : bestGain((alpha - now) / POINT - 1, (beta - now) / POINT + 1));
    const u64 h = p.name(); u32 tableMove = 0; if (const Entry* e = find(h)) { tableMove = e->move; if (depthOf(e->info) >= PROVEN && settles(e->info >> 13 & 3, e->value + now, alpha, beta)) return e->value + now; }
    auto& v = lists[ply]; generate(v, left == 2 ? last : narrow); const int floor = alpha; int best = -INF; u32 bestId = 0;
    for (auto& m : v) m.rank = m.id == tableMove ? 1000000000 : m.gain * 4096 + history[p.turn][spot(m)];
    for (size_t i = 0; i < v.size(); i++) { pick(v, i); const Move m = v[i]; if (left == 2) { const int most = now + POINT * m.gain; if (m.id != tableMove && most <= std::max(best, alpha)) { best = std::max(best, most); break; } }
      make(m); int got; if (i == 0 || beta - alpha <= 1) got = -solve(-beta, -alpha); else { got = -solve(-alpha - 1, -alpha); if (got > alpha && got < beta) got = -solve(-beta, -alpha); } undo(); if (stopped) return 0;
      if (got > best) { best = got; bestId = m.id; } alpha = std::max(alpha, best); if (alpha >= beta) { praise(m, left); break; } }
    keep(h, PROVEN + left, best >= beta ? AT_LEAST : best <= floor ? AT_MOST : EXACT, best - now, bestId); return best;
  }
  int search(int depth, int alpha, int beta) {
    if (int v; ended(v)) return v; const Pos& p = at(); const int left = p.left; if (left <= 2 || (left <= 4 && depth >= left - 1)) return solve(alpha, beta);
    if ((++nodes & 63) == 0 && Engine::clock() > deadline) stopped = true; if (stopped) return 0; if (depth <= 0) return judge();
    const int now = p.lead * POINT; const bool wide = beta - alpha > 1; const u64 h = p.name(); u32 tableMove = 0;
    if (const Entry* e = find(h)) { const int deep = depthOf(e->info); tableMove = e->move; if ((deep >= PROVEN || (deep >= depth && !wide)) && settles(e->info >> 13 & 3, e->value + now, alpha, beta)) return e->value + now; }
    const int guess = !wide && depth <= 3 ? judge() : 0; if (!wide && depth <= 3 && guess - 260 * depth >= beta) return guess;
    if (depth >= 4 && !tableMove) depth--;
    auto& v = lists[ply]; generate(v, narrow); const u32 k0 = killers[ply][0], k1 = killers[ply][1];
    for (auto& m : v) m.rank = m.id == tableMove ? 1000000000 : m.gain * 2048 - (m.rank ? 1500 : 0) + history[p.turn][spot(m)] + (m.id == k0 ? 5000 : m.id == k1 ? 4000 : 0);
    const int floor = alpha; int best = -INF; u32 bestId = 0;
    for (size_t i = 0; i < v.size(); i++) { pick(v, i); const Move m = v[i]; const int n = int(i);
      if (!wide && n > 0 && depth <= 3 && n >= 8 + 8 * depth * depth) break;
      if (!wide && n > 0 && depth <= 3) { const int hope = guess + POINT * m.gain + 180 * depth; if (hope <= alpha) { best = std::max(best, hope); continue; } }
      int cut = 0; if (n >= 3 && depth >= 3) { cut = less[std::min(63, depth)][std::min(63, n)] - wide - (m.id == k0 || m.id == k1) - (history[p.turn][spot(m)] > 1500); cut = std::max(0, std::min(cut, depth - 2)); }
      make(m); int got; if (n == 0) got = -search(depth - 1, -beta, -alpha); else { got = -search(depth - 1 - cut, -alpha - 1, -alpha); if (cut && got > alpha) got = -search(depth - 1, -alpha - 1, -alpha); if (wide && got > alpha && got < beta) got = -search(depth - 1, -beta, -alpha); } undo(); if (stopped) return 0;
      if (got > best) { best = got; bestId = m.id; } alpha = std::max(alpha, best);
      if (alpha >= beta) { praise(m, depth); for (size_t j = 0; j < i && j < 24; j++) nudge(v[j], -std::min(600, 15 * depth * depth)); break; } }
    keep(h, depth, best >= beta ? AT_LEAST : best <= floor ? AT_MOST : EXACT, best - now, bestId); return best;
  }
  Move think(int most, double ms = 0) {
    nodes = 0; deadline = ms > 0 ? Engine::clock() + ms : 1e300; stopped = false; depthDone = 0;
    age = (age + 1) & 63; for (auto& k : killers) k[0] = k[1] = 0; for (auto& s : history) for (auto& h : s) h >>= 2; std::vector<Move> alive; generate(alive, at().left <= 3 ? 250 : BROAD);
    std::stable_sort(alive.begin(), alive.end(), [](const Move& a, const Move& b) { return a.gain * 2048 - a.rank > b.gain * 2048 - b.rank; }); Move choice = alive[0]; int worth = at().lead * POINT; worthNow = worth;
    for (int depth = 1; depth <= std::min(most, at().left + 6); depth++) { int slack = 80, lo = depth >= 4 ? worth - slack : -INF, hi = depth >= 4 ? worth + slack : INF;
      for (;;) { int alpha = lo, best = -INF; size_t top = 0;
        for (size_t n = 0; n < alive.size(); n++) { make(alive[n]); int got; if (n == 0) got = -search(depth - 1, -hi, -alpha); else { const int cut = depth >= 4 && n >= 6 ? std::min(depth - 2, less[depth][std::min<size_t>(63, n)] >> 1) : 0; got = -search(depth - 1 - cut, -alpha - 1, -alpha); if (cut && got > alpha) got = -search(depth - 1, -alpha - 1, -alpha); if (got > alpha && got < hi) got = -search(depth - 1, -hi, -alpha); } undo(); if (stopped) { worthNow = worth; return choice; }
          if (got > best) { best = got; top = n; } if (got > alpha) { alpha = got; choice = alive[n]; worth = got; } if (alpha >= hi) break; }
        std::rotate(alive.begin(), alive.begin() + long(top), alive.begin() + long(top) + 1);
        if (best <= lo && lo > -INF) { slack *= 3; lo = slack > 2000 ? -INF : best - slack; hi = std::min(hi, best + 81); continue; }
        if (best >= hi && hi < INF) { slack *= 3; hi = slack > 2000 ? INF : best + slack; continue; } break; } depthDone = depth; }
    worthNow = worth; return choice;
  }
};

static std::unique_ptr<Seer> seer;
static void setup(const int* masks, const int* diamonds, bool freeTurn, bool chain, bool relay) {
  T.lay(masks, diamonds); FREE_TURN = freeTurn; CHAIN = chain; RELAY = relay;
  Rng g(4242); for (int i = 0; i < CELLS; i++) for (int m = 0; m < 256; m++) { POINTS[i][m] = 0; for (int d = 0; d < 8; d++) if (m >> d & 1 && T.next[i][d] >= 0) POINTS[i][m] |= 1u << T.next[i][d]; for (auto& k : KEY[i]) k[m] = g.next(); }
  if (!seer) seer = std::make_unique<Seer>(20); else seer->forget();
}
#ifdef __EMSCRIPTEN__
// ---------- In the browser (used by src/fast.js); the same calls as in lamp.cpp ----------
#include <emscripten.h>
static double spins; // of the last move given: how each flipped tile is turned, by cell, as in src/engine.js
/** Who wins if both sides play their best, 0 or 1; -1 when that takes longer than `ms` or more than three tiles are left. */
static int decide(double ms) {
  Seer& s = *seer; const int turn = s.at().turn, need = turn == 0 ? 1 : 0; if (s.at().left > 3) return -1;
  s.forget(); const int win = WIN; WIN = 100000; s.narrow = s.last = 0; // every way of turning
  s.deadline = Engine::clock() + ms; s.stopped = false; s.nodes = 0; const int value = s.solve(need * POINT - 1, need * POINT);
  const bool cut = s.stopped; WIN = win; s.narrow = NARROW; s.last = LAST; s.forget(); return cut ? -1 : value >= need * POINT ? turn : 1 - turn;
}
static int wire[1 + CELLS * 3 + SLOTS]; // the turn; owner (-1: empty), arrows, diamonds of every cell; the tile in every slot (-1: taken)
static void numbers(const char* text, int* out, int count) { for (int i = 0; i < count; i++) { out[i] = int(strtol(text, const_cast<char**>(&text), 10)); if (*text == ',') text++; } }
static void unpack() { int owner[CELLS], mask[CELLS], diamonds[CELLS]; for (int i = 0; i < CELLS; i++) { owner[i] = wire[1 + i * 3]; mask[i] = wire[2 + i * 3]; diamonds[i] = wire[3 + i * 3]; } seer->load(owner, mask, diamonds, wire + 1 + CELLS * 3, wire[0]); }
extern "C" {
EMSCRIPTEN_KEEPALIVE int* fast_wire() { return wire; }
EMSCRIPTEN_KEEPALIVE void fast_setup(const char* tiles, const char* diamonds, int freeTurn, int chain, int relay) { int masks[SLOTS], by[5], each[SLOTS]; numbers(tiles, masks, SLOTS); numbers(diamonds, by, 5);
  for (int t = 0; t < SLOTS; t++) { const int arrows = pop(u32(masks[t])); each[t] = arrows >= 1 && arrows <= 5 ? by[arrows - 1] : 0; }
  setup(masks, each, freeTurn, chain, relay); }
EMSCRIPTEN_KEEPALIVE int fast_move(int depth, double ms) { unpack(); const Move m = seer->think(depth, ms); spins = double(m.spins); return (m.slot + 1) * 10000 + (m.cell + 1) * 100 + m.rot; }
EMSCRIPTEN_KEEPALIVE double fast_spins() { return spins; }
EMSCRIPTEN_KEEPALIVE int fast_winner(double ms) { unpack(); return decide(ms); }
}
#else
/** attack RULES GAMES SEED [DEPTH]: plays games and prints them, for check-attack.mjs: the tiles in the slots, then every move as slot cell rot spins, then the lead of the first player. */
int main(int c, char** v) {
  if (c < 4) return 2; const int rules = atoi(v[1]), games = atoi(v[2]), depth = c > 4 ? atoi(v[4]) : 0; static const int masks[SLOTS] = {1, 1, 1, 1, 2, 2, 2, 2, 9, 17, 18, 18, 34, 34, 34, 34, 37, 37, 37, 53};
  int each[SLOTS]; for (int i = 0; i < SLOTS; i++) each[i] = pop(u32(masks[i])) <= 2; setup(masks, each, true, rules & 1, rules & 2); Seer& s = *seer; Rng r(u64(atol(v[3])));
  for (int g = 0; g < games; g++) {
    int owner[CELLS], mask[CELLS] = {}, none[CELLS] = {}, pyramid[SLOTS]; for (int& o : owner) o = -1; owner[CASTLE[0]] = 0; owner[CASTLE[1]] = 1; for (int i = 0; i < SLOTS; i++) pyramid[i] = i; for (int i = SLOTS - 1; i > 0; i--) std::swap(pyramid[i], pyramid[r.below(i + 1)]);
    for (int p : pyramid) printf("%d ", p); s.load(owner, mask, none, pyramid, 0);
    while (!s.over()) { Move m; if (depth) m = s.think(depth); else { std::vector<Move> all; s.generate(all, 6); m = all[size_t(r.below(int(all.size())))]; }
      printf("| %d %d %d %llu %d ", m.slot, m.cell, m.rot, (unsigned long long)m.spins, m.gain); s.make(m); s.pos[0] = s.at(); s.ply = 0; }
    printf("| %d\n", s.at().turn == 0 ? s.at().lead : -s.at().lead);
  }
}
#endif
