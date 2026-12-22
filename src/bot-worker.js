// The bot's thinking, off the page's own thread, so the page keeps moving while the expert takes its time.
// The page sends a position without its board description (that holds functions) and the board's name instead.
const version = self.location.search;
const loaded = Promise.all([import(`./engine.js${version}`), import(`./bot.js${version}`)]);

self.onmessage = async ({ data }) => {
  const [{ VARIANTS }, { levelMove, solve }] = await loaded;
  const state = { ...data.state, v: VARIANTS[data.variant] };
  if (data.solve) { self.postMessage({ job: data.job, winner: solve(state) }); return; }
  // Every level is the C search at its own depth; where that cannot be had, the JavaScript bot of that level answers.
  try {
    const { fastKnows, fastMove } = await import(`./fast.js${version}`);
    if (fastKnows(state)) { self.postMessage({ job: data.job, move: await fastMove(state, data.level) }); return; }
  } catch { /* no WebAssembly here */ }
  self.postMessage({ job: data.job, move: levelMove(state, data.level) });
};
