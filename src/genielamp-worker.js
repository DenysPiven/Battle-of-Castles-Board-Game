// GenieLamp Fast or Max off the page's own thread: loads the engine and its network once, then answers positions.
// Every finished depth is told at once, so the page can end this worker at any moment and keep the last answer.
const here = new URL(self.location.href);
const name = here.searchParams.get('engine');
const rules = Number(here.searchParams.get('rules') ?? 0); // 1 the chain reaction, 2 the relay, 3 both: another engine, and networks of their own
const first = here.searchParams.get('set') === 'square1'; // the first tile set: networks of its own, and a flipped tile stays as it lay
const folder = `${first ? 'v1/' : ''}${rules ? 'advanced/' : ''}`;
const network = `${['', 'chain-', 'relay-', 'chain-relay-'][rules]}${name}.net`;
const at = (file) => new URL(`../engines/${folder}${file}${here.searchParams.has('v') ? `?v=${here.searchParams.get('v')}` : ''}`, here).href;
let job = 0;

function parse(line) {
  const w = line.split(' ');
  const value = (key, n = 1) => Number(w[w.indexOf(key) + n]);
  // Turns by direction from the placed tile, under the advanced rules by cell; on the first tile set nobody turns them.
  const spins = first ? 0 : value('move', 4);
  return {
    move: { slot: value('move'), cell: value('move', 2), rot: value('move', 3), spins },
    points: value('points'), depth: value('depth'), certain: value('certain') === 1, ms: value('ms'),
  };
}

const ready = (async () => {
  const [{ default: create }, response] = await Promise.all([import(at(`genielamp-${name}.mjs`)), fetch(at(network))]);
  if (!response.ok) throw new Error(`no network: ${response.status}`);
  const net = new Uint8Array(await response.arrayBuffer());
  const engine = await create({
    locateFile: (file) => at(file),
    tell: (line) => self.postMessage({ job, info: parse(line) }),
  });
  if (net.length !== engine._netSize()) throw new Error('the network does not fit the engine');
  engine.HEAPU8.set(net, engine._netRoom());
  if (rules) engine._rules(rules);
  engine._start(name === 'max' ? 22 : 21); // the table: 16 bytes an entry (12 for the first tile set), at most 64 MB for Max and 32 MB for Fast, so a phone holds it
  return engine;
})();

self.onmessage = async ({ data }) => {
  try {
    const engine = await ready;
    job = data.job;
    const line = engine.ccall('think', 'string', ['string', 'string', 'number', 'number'], [data.cells, data.tiles, data.turn, data.ms]);
    if (line.startsWith('error')) throw new Error(line);
    self.postMessage({ job, answer: parse(line) });
  } catch (error) {
    self.postMessage({ job: data.job, failed: String(error?.message ?? error) });
  }
};
