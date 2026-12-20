// The bot's thinking, off the page's own thread, so the page keeps moving while the expert takes its time.
// The page sends a position without its board description (that holds functions) and the board's name instead.
const version = self.location.search;
const loaded = Promise.all([import(`./engine.js${version}`), import(`./bot.js${version}`)]);

self.onmessage = async ({ data }) => {
  const [{ VARIANTS }, { levelMove }] = await loaded;
  const state = { ...data.state, v: VARIANTS[data.variant] };
  self.postMessage({ job: data.job, move: levelMove(state, data.level) });
};
