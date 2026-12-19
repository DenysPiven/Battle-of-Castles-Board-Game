const CASTLE_PATH = 'M30 72 V34 H38 V42 H46 V34 H54 V42 H62 V34 H70 V72 Z';

const crownMarks = (crowns, y) =>
  Array.from({ length: crowns }, (_, i) => {
    const x = 50 + (i - (crowns - 1) / 2) * 16;
    return `<path class="mark" d="M${x} ${y - 8} L${x + 6} ${y} L${x} ${y + 8} L${x - 6} ${y} Z"/>`;
  }).join('');

function squareSvg(mask, crowns, castle) {
  let arrows = '';
  for (let d = 0; d < 8; d++) {
    if (mask & (1 << d)) arrows += `<path class="mark" d="M50 7 L62 24 L38 24 Z" transform="rotate(${d * 45} 50 50)"/>`;
  }
  const keep = castle ? `<path class="mark" d="${CASTLE_PATH}"/>` : '';
  return `viewBox="0 0 100 100" aria-hidden="true">
    <rect class="face" x="3" y="3" width="94" height="94" rx="14"/>
    <rect class="rim" x="7" y="7" width="86" height="86" rx="11"/>
    ${arrows}${crownMarks(crowns, 50)}${keep}</svg>`;
}

// Flat-top hexagon, 100 wide and 86.6 high; arrows sit on the six edges, clockwise from the top one.
const HEX_POINTS = '25,0 75,0 100,43.3 75,86.6 25,86.6 0,43.3';

function hexSvg(mask, crowns, castle) {
  let arrows = '';
  for (let d = 0; d < 6; d++) {
    if (mask & (1 << d)) arrows += `<path class="mark" d="M50 7 L60 21 L40 21 Z" transform="rotate(${d * 60} 50 43.3)"/>`;
  }
  const keep = castle ? `<path class="mark" d="${CASTLE_PATH}" transform="translate(50 43.3) scale(0.8) translate(-50 -53)"/>` : '';
  return `viewBox="0 0 100 86.6" aria-hidden="true">
    <polygon class="face" points="${HEX_POINTS}" transform="translate(50 43.3) scale(0.95) translate(-50 -43.3)"/>
    <polygon class="rim" points="${HEX_POINTS}" transform="translate(50 43.3) scale(0.86) translate(-50 -43.3)"/>
    ${arrows}${crownMarks(crowns, 43.3)}${keep}</svg>`;
}

/** SVG markup for one tile. `owner` is 0, 1 or null (neutral, as in the pyramid). */
export function tileSvg(mask, crowns, owner, castle = false, shape = 'square') {
  const ownerAttr = owner === null ? '' : ` data-owner="${owner}"`;
  const body = shape === 'hex' ? hexSvg(mask, crowns, castle) : squareSvg(mask, crowns, castle);
  return `<svg class="tile"${ownerAttr} ${body}`;
}
