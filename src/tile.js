/** SVG markup for one tile. `owner` is 0, 1 or null (neutral, as in the pyramid). */
export function tileSvg(mask, crowns, owner, castle = false) {
  const arrows = [];
  for (let d = 0; d < 8; d++) {
    if (mask & (1 << d)) arrows.push(`<path class="mark" d="M50 7 L62 24 L38 24 Z" transform="rotate(${d * 45} 50 50)"/>`);
  }
  const crownMarks = Array.from({ length: crowns }, (_, i) => {
    const x = 50 + (i - (crowns - 1) / 2) * 16;
    return `<path class="mark" d="M${x} 42 L${x + 6} 50 L${x} 58 L${x - 6} 50 Z"/>`;
  });
  const keep = castle
    ? '<path class="mark" d="M30 72 V34 H38 V42 H46 V34 H54 V42 H62 V34 H70 V72 Z"/>'
    : '';
  const ownerAttr = owner === null ? '' : ` data-owner="${owner}"`;
  return `<svg class="tile"${ownerAttr} viewBox="0 0 100 100" aria-hidden="true">
    <rect class="face" x="3" y="3" width="94" height="94" rx="14"/>
    <rect class="rim" x="7" y="7" width="86" height="86" rx="11"/>
    ${arrows.join('')}${crownMarks.join('')}${keep}</svg>`;
}
