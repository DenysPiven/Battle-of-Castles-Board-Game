// The thinking of the expert and of the Super expert, kept ahead of the game. A few workers think at once; every answer is remembered by its
// position, so a position that was thought about earlier (or is half thought through) is answered at once.
// Two kinds of work: answers somebody is waiting for now (the bot's move, the hint), and positions that are only
// likely to come up, given by `ahead` in order of likelihood. Waited-for work takes a worker from the likely kind.
const version = new URL(import.meta.url).search;
const SIZE = typeof Worker === 'undefined' ? 0 : Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1));
const MEMO_ROOM = 2000;

const memo = new Map(); // position -> best move
const jobs = new Map(); // position -> { id, key, state, worker, waiters }
const idle = [];
let wanted = [];
let seq = 0;
let onAnswer = () => {};

const keyOf = (state, level) => JSON.stringify([
  level, state.v.id, Boolean(state.chain), Boolean(state.relay), state.turn, state.pyramid,
  state.board.map((tile) => tile && [tile.owner, tile.mask, tile.id]),
]);

const running = () => [...jobs.values()].filter((job) => job.worker);

function spawn() {
  try { return new Worker(new URL(`./bot-worker.js${version}`, import.meta.url), { type: 'module' }); } catch { return null; }
}

function settle(job, move) {
  jobs.delete(job.key);
  if (move) {
    if (memo.size >= MEMO_ROOM) memo.clear();
    memo.set(job.key, move);
  }
  for (const done of job.waiters.values()) done(move);
}

function start(job) {
  const worker = idle.pop() ?? spawn();
  if (!worker) return false;
  job.worker = worker;
  worker.onmessage = ({ data }) => {
    if (data.job !== job.id) return;
    idle.push(worker);
    settle(job, data.move);
    pump();
    onAnswer();
  };
  worker.onerror = () => { worker.terminate(); settle(job, null); };
  const { v, ...state } = job.state;
  worker.postMessage({ job: job.id, state, variant: v.id, level: job.level });
  return true;
}

function drop(job) {
  job.worker.terminate();
  jobs.delete(job.key);
}

function pump() {
  for (const { state, level } of wanted) {
    if (running().length >= SIZE) return;
    const key = keyOf(state, level);
    if (memo.has(key) || jobs.has(key)) continue;
    const job = { id: ++seq, key, state, level, worker: null, waiters: new Map() };
    jobs.set(key, job);
    if (!start(job)) { jobs.delete(key); return; }
  }
}

/** The remembered best move in this position, if it was thought through already. */
export const recall = (state, level = 'expert') => memo.get(keyOf(state, level)) ?? null;

/** `who` ('bot' or 'hint') no longer waits for an answer. The thinking itself goes on while the position is likely. */
export function unthink(who) {
  for (const job of jobs.values()) job.waiters.delete(who);
}

/**
 * `who` needs the best move in this position now; `done(move)` is called with it, or with null if thinking failed.
 * False when no worker can be had: the caller then thinks some other way.
 */
export function think(state, who, done, level = 'expert') {
  unthink(who);
  const key = keyOf(state, level);
  let job = jobs.get(key);
  if (!job) {
    const busy = running();
    if (busy.length >= SIZE) {
      const spare = busy.filter((other) => !other.waiters.size).pop();
      if (spare) drop(spare);
    }
    job = { id: ++seq, key, state, level, worker: null, waiters: new Map() };
    jobs.set(key, job);
    if (!start(job)) { jobs.delete(key); return false; }
  }
  job.waiters.set(who, done);
  return true;
}

/**
 * The positions likely to come up next, most likely first, each as { state, level } ('expert' or 'super').
 * Thinking about any other unwaited-for position stops.
 */
export function ahead(states, changed = () => {}) {
  wanted = states;
  onAnswer = changed;
  const keep = new Set(states.map(({ state, level }) => keyOf(state, level)));
  for (const job of running()) if (!job.waiters.size && !keep.has(job.key)) drop(job);
  pump();
}
