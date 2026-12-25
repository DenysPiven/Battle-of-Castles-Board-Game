// A tile-set search that learns from everything it has measured, instead of looking only at the neighbours of one set.
//   1. sample: many random sets are played against themselves, cheaply;
//   2. a model is fitted that tells, from the tiles of a set, how its games will go;
//   3. the sets the model expects to score best are found (that costs no games) and played for real, more deeply;
//      what they show goes back into the model, and step 3 repeats;
//   4. the best of them are compared with a reference set on the same shuffles, in batches, only until the
//      difference is clear or the games run out.
// node scripts/fast/model.mjs [samples] [rounds] [seed] [reference masks] [reference diamonds per tile]
// Every measurement is kept in training/model-data.jsonl, so a second run starts from what the first one learned.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { VARIANTS } from '../../src/engine.js';
import { brief, measure, pool, rate } from './measure.mjs';
import { arrowCount, canonical, catalogue, key, neighbour, sameness, seeded } from './tiles.mjs';

const base = VARIANTS.square;
const SAMPLES = Number(process.argv[2] ?? 3000);
const ROUNDS = Number(process.argv[3] ?? 4);
const rng = seeded(Number(process.argv[4] ?? 1));
const given = (text) => text.split(',').map(Number);
const reference = process.argv[5]
  ? { masks: given(process.argv[5]).map((m) => canonical(m, base)), gems: given(process.argv[6]) }
  : { masks: VARIANTS.square.tiles.map((t) => canonical(t.mask, base)), gems: VARIANTS.square.tiles.map((t) => t.crowns) };
const CHEAP = { games: 200, depth: 4 };
const DEEP = { games: 300, depth: 6 };
const PROPOSALS = 60; // sets played for real in every round
const FINALISTS = 10;
const DUEL = { depth: 8, batch: 100, most: 2000, sure: 2.6 }; // `sure`: how many standard errors count as clear
const DEEP_WEIGHT = 6; // a deeper measurement counts for so many cheap ones
pool.own = true;
pool.processes = Number(process.env.CORES ?? 10);

const pictures = catalogue(base, 5);
const place = new Map(pictures.map((m, i) => [m, i]));
// NEAR=1 studies only the sets a few tiles away from the reference: sampled around it, played deep at once, and the
// model's walks may not leave that neighbourhood, where alone it has seen anything.
const NEAR = Number(process.env.NEAR ?? 0);
const REACH = 6; // tiles that may differ from the reference
const DATA = new URL(NEAR ? '../../training/model-near.jsonl' : '../../training/model-data.jsonl', import.meta.url);
mkdirSync(new URL('../../training/', import.meta.url), { recursive: true });
const pick = (list) => list[Math.floor(rng() * list.length)];
const sorted = (set) => { const order = set.masks.map((_, i) => i).sort((a, b) => arrowCount(set.masks[a]) - arrowCount(set.masks[b]) || set.masks[a] - set.masks[b] || set.gems[b] - set.gems[a]); return { masks: order.map((i) => set.masks[i]), gems: order.map((i) => set.gems[i]) }; };

/** A random set: a few pictures, each some times over; simpler pictures more often; diamonds on a random share. */
function randomSet() {
  const lean = 0.5 + 2.5 * rng(); // how strongly few arrows are preferred
  const weight = pictures.map((m) => Math.exp(-lean * (arrowCount(m) - 1)));
  const total = weight.reduce((a, b) => a + b, 0);
  const draw = () => { let x = rng() * total; for (let i = 0; i < pictures.length; i++) { x -= weight[i]; if (x <= 0) return pictures[i]; } return pictures[0]; };
  const kinds = Array.from({ length: 3 + Math.floor(rng() * 12) }, draw);
  const masks = Array.from({ length: 20 }, () => pick(kinds));
  const share = rng(), cut = 1 + Math.floor(rng() * 5), twice = rng() < 0.3 ? 0.2 * rng() : 0;
  const gems = masks.map((m) => (arrowCount(m) <= cut && rng() < share ? (rng() < twice ? 2 : 1) : rng() < 0.05 ? 1 : 0));
  return { masks, gems };
}
/** A set some steps away from a known one. */
function nearSet(from, most = 8) {
  let set = from;
  for (let n = 1 + Math.floor(rng() * most); n > 0; n--) set = neighbour(base, set, pictures, rng);
  return set;
}

/** How many tiles of a set are not in another. */
function apart(a, b) {
  const left = new Map();
  a.masks.forEach((m, i) => { const k = `${m}:${a.gems[i]}`; left.set(k, (left.get(k) ?? 0) + 1); });
  let same = 0;
  b.masks.forEach((m, i) => { const k = `${m}:${b.gems[i]}`; if (left.get(k) > 0) { left.set(k, left.get(k) - 1); same++; } });
  return a.masks.length - same;
}

// What the model sees of a set: how many tiles of each picture, diamonds by number of arrows, and a few sums.
function features(set) {
  const f = new Array(pictures.length).fill(0);
  const byArrows = [0, 0, 0, 0, 0], gemsBy = [0, 0, 0, 0, 0], twoBy = [0, 0, 0, 0, 0];
  set.masks.forEach((m, i) => {
    f[place.get(m)] += 1 / 20;
    const a = arrowCount(m) - 1;
    byArrows[a] += 1 / 20;
    if (set.gems[i] > 0) gemsBy[a] += 1 / 20;
    if (set.gems[i] > 1) twoBy[a] += 1 / 20;
  });
  const pairs = [];
  for (let a = 0; a < 5; a++) for (let b = a; b < 5; b++) pairs.push(byArrows[a] * byArrows[b]);
  const gemPairs = [];
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) gemPairs.push(gemsBy[a] * byArrows[b]);
  // With an odd number of points in the box a finished game cannot be a tie, and ties are what the second player
  // lives on: the two kinds of sets play so differently that each gets its own share of the sums.
  const odd = set.gems.reduce((a, b) => a + b, 0) % 2;
  const parity = [1, ...byArrows, ...gemsBy].map((v) => v * odd);
  return [1, ...f, ...gemsBy, ...twoBy, ...pairs, ...gemPairs, sameness(set.masks), ...parity];
}

/** Ridge regression: the weights that fit `rows` best without growing large. */
function fit(rows, targets, weights, ridge = 0.002) {
  const n = rows[0].length;
  const a = Array.from({ length: n }, () => new Float64Array(n + 1));
  rows.forEach((x, r) => { const w = weights[r]; for (let i = 0; i < n; i++) { if (!x[i]) continue; const wx = w * x[i]; for (let j = 0; j < n; j++) a[i][j] += wx * x[j]; a[i][n] += wx * targets[r]; } });
  const scale = weights.reduce((s, w) => s + w, 0);
  for (let i = 1; i < n; i++) a[i][i] += ridge * scale / 100;
  a[0][0] += 1e-9;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    if (Math.abs(a[c][c]) < 1e-12) continue;
    for (let r = 0; r < n; r++) { if (r === c) continue; const k = a[r][c] / a[c][c]; if (k) for (let j = c; j <= n; j++) a[r][j] -= k * a[c][j]; }
  }
  return a.map((row, i) => (Math.abs(row[i]) < 1e-12 ? 0 : row[n] / row[i]));
}
const dot = (w, x) => { let s = 0; for (let i = 0; i < w.length; i++) s += w[i] * x[i]; return s; };
const TOLD = ['first', 'ties', 'flips', 'leadChanges', 'blocked'];

const data = [];
// Rows without `blocked` were measured before the game ended with a player who has nowhere to place: left out.
if (existsSync(DATA)) for (const line of readFileSync(DATA, 'utf8').split('\n')) if (line.includes('"blocked"')) data.push(JSON.parse(line));
const seen = new Set(data.map((d) => `${key(d)}|${d.depth}`));
async function play(sets, how, fresh) {
  const todo = sets.filter((set) => !seen.has(`${key(set)}|${how.depth}`));
  const results = await Promise.all(todo.map(async (set) => {
    const s = await measure(set, fresh, how);
    const row = { masks: set.masks, gems: set.gems, depth: how.depth, games: how.games, ...Object.fromEntries(TOLD.map((k) => [k, s[k]])), score: s.score };
    appendFileSync(DATA, `${JSON.stringify(row)}\n`);
    seen.add(`${key(set)}|${how.depth}`);
    data.push(row);
    return row;
  }));
  return results;
}

function learn() {
  const rows = data.map(features);
  const weights = data.map((d) => (d.depth >= DEEP.depth ? DEEP_WEIGHT : 1) * d.games / 200);
  // The cheap games are shallower, and a set plays a little differently at depth: one more input tells them apart.
  const withDepth = rows.map((x, i) => [...x, data[i].depth >= DEEP.depth ? 1 : 0]);
  const models = Object.fromEntries(TOLD.map((k) => [k, fit(withDepth, data.map((d) => d[k]), weights)]));
  return (set) => {
    const x = [...features(set), 1];
    const stats = Object.fromEntries(TOLD.map((k) => [k, dot(models[k], x)]));
    stats.first = Math.min(1, Math.max(0, stats.first));
    stats.ties = Math.min(1 - stats.first, Math.max(0, stats.ties));
    stats.diff = 0;
    stats.pictures = (1 - sameness(set.masks)) ** 2;
    stats.gems = set.gems.filter((n) => n > 0).length / set.gems.length;
    return rate(stats);
  };
}

/** The sets the model likes best: many short walks, each keeping a change that the model scores higher. */
function propose(expect, starts, count) {
  const found = new Map();
  for (const start of starts) {
    let here = start, worth = expect(here).score, heat = 3;
    for (let step = 0; step < 4000; step++, heat *= 0.9988) {
      const next = neighbour(base, here, pictures, rng);
      if (NEAR && apart(next, reference) > REACH) continue;
      const got = expect(next).score;
      if (got > worth || rng() < Math.exp((got - worth) / heat)) { here = next; worth = got; }
    }
    if (!seen.has(`${key(here)}|${DEEP.depth}`)) found.set(key(here), { set: here, worth });
  }
  return [...found.values()].sort((a, b) => b.worth - a.worth).slice(0, count).map((f) => f.set);
}

/** Two sets on the same shuffles, batch after batch, until one is clearly better or the games run out. */
async function duel(a, b, fresh) {
  const gaps = [];
  const sums = [a, b].map(() => ({ first: 0, ties: 0, flips: 0, leadChanges: 0, blocked: 0, diff: 0 }));
  for (let done = 0; done < DUEL.most; done += DUEL.batch) {
    const got = await Promise.all([a, b].map((set) => measure(set, fresh + done * 104729, { games: DUEL.batch, depth: DUEL.depth })));
    got.forEach((s, i) => { for (const k of Object.keys(sums[i])) sums[i][k] += s[k]; });
    gaps.push(got[0].score - got[1].score);
    const n = gaps.length, mean = gaps.reduce((x, y) => x + y, 0) / n;
    const error = n > 3 ? Math.sqrt(gaps.reduce((x, y) => x + (y - mean) ** 2, 0) / (n - 1) / n) : Infinity;
    if (Math.abs(mean) > DUEL.sure * error) break;
  }
  const n = gaps.length, mean = gaps.reduce((x, y) => x + y, 0) / n;
  const error = Math.sqrt(gaps.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, n - 1) / n);
  const whole = sums.map((s, i) => rate({ ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v / n])), pictures: (1 - sameness([a, b][i].masks)) ** 2, gems: [a, b][i].gems.filter((g) => g > 0).length / 20 }));
  return { games: n * DUEL.batch, mean, error, whole };
}

const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const show = (set) => { const s = sorted(set); return s.masks.map((m, i) => names.filter((_, d) => m & (1 << d)).join('+') + '*'.repeat(s.gems[i])).join('  '); };
const line = (set) => { const s = sorted(set); return `masks ${s.masks.join(',')} ${s.gems.join(',')}`; };
const say = (text) => console.log(`${new Date().toISOString().slice(11, 19)} ${text}`);

say(`pictures ${pictures.length}, known measurements ${data.length}, engines ${pool.processes}`);
const cheap = data.filter((d) => d.depth === CHEAP.depth).length;
if (NEAR) {
  const sets = [];
  for (let tries = 0; data.length + sets.length < SAMPLES && tries < 50 * SAMPLES; tries++) { const set = nearSet(reference, REACH); if (apart(set, reference) <= REACH) sets.push(set); }
  for (let at = 0; at < sets.length; at += 100) { await play(sets.slice(at, at + 100), DEEP, 500000 + at); say(`sampled ${Math.min(at + 100, sets.length)} of ${sets.length}`); }
} else if (cheap < SAMPLES) {
  const sets = Array.from({ length: SAMPLES - cheap }, (_, i) => (i % 5 < 3 ? randomSet() : nearSet(i % 5 === 3 ? reference : randomSet())));
  for (let at = 0; at < sets.length; at += 500) { await play(sets.slice(at, at + 500), CHEAP, 500000 + at); say(`sampled ${Math.min(at + 500, sets.length)} of ${sets.length}`); }
}
await play([reference], DEEP, 900000);
let best = [];
for (let round = 1; round <= ROUNDS; round++) {
  const expect = learn();
  const deep = data.filter((d) => d.depth === DEEP.depth).sort((a, b) => b.score - a.score);
  const starts = NEAR
    ? [reference, ...deep.slice(0, 20), ...Array.from({ length: 40 }, () => nearSet(reference, REACH)).filter((set) => apart(set, reference) <= REACH)]
    : [reference, ...deep.slice(0, 20), ...Array.from({ length: 40 }, randomSet)];
  const sets = propose(expect, starts, PROPOSALS);
  const told = sets.map((set) => expect(set));
  const got = await play(sets, DEEP, 900000 + round * 1000);
  const miss = got.length ? Math.sqrt(got.reduce((s, g, i) => s + (100 * (g.first - told[i].first)) ** 2, 0) / got.length) : 0;
  best = data.filter((d) => d.depth === DEEP.depth && key(d) !== key(reference)).sort((a, b) => b.score - a.score).slice(0, FINALISTS);
  say(`round ${round}: ${got.length} sets played; the model was off by ${miss.toFixed(1)} points of the first player's share; best so far ${best[0].score.toFixed(1)} (first ${(100 * best[0].first).toFixed(1)}% ties ${(100 * best[0].ties).toFixed(1)}%)`);
}
say('finalists against the reference, on the same shuffles');
for (const set of best) {
  const d = await duel(set, reference, 7000000);
  const verdict = Math.abs(d.mean) > DUEL.sure * d.error ? (d.mean > 0 ? 'BETTER' : 'worse') : 'no clear difference';
  say(`${verdict}: ${d.mean >= 0 ? '+' : ''}${d.mean.toFixed(1)} +- ${d.error.toFixed(1)} after ${d.games} games each`);
  console.log(`  set       ${brief(d.whole[0])}`);
  console.log(`  reference ${brief(d.whole[1])}`);
  console.log(`  ${show(set)}`);
  console.log(`  ${line(set)}`);
}
say('done');
