"""Draws docs/bots/Depth-Matrix.png from docs/bots/depths.jsonl: who wins when the search at one depth moves first
against the search at another. A level score is a win for the second player, so each cell is the first player's wins
and the rest is the second's.
python3 scripts/fast/draw-matrix.py   (needs matplotlib)
"""
import json
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np

DATA = Path(__file__).resolve().parent.parent.parent / 'docs' / 'bots'

won, played = {}, {}
for line in open(DATA / 'depths.jsonl'):
    r = json.loads(line)
    key = (int(r['a'][1:]), int(r['b'][1:]))
    won[key] = won.get(key, 0) + r['first']
    played[key] = played.get(key, 0) + r['games']
n = max(max(key) for key in played)
grid = np.array([[100 * won[(a, b)] / played[(a, b)] if (a, b) in played else np.nan for b in range(1, n + 1)] for a in range(1, n + 1)])
counts = sorted(set(played.values()))
per_cell = str(counts[0]) if len(counts) == 1 else f'{counts[0]} to {counts[-1]}'

fig, ax = plt.subplots(figsize=(1.15 * n + 1.6, 1.15 * n + 1.3))
ax.imshow(np.ma.masked_invalid(grid), cmap='RdBu', vmin=0, vmax=100)
ax.set_title(f'First player wins, % (the rest is the second player; a level score is a win for the second player)\nSquares, the search by how many moves ahead it looks, no time limit, {per_cell} games per cell', fontsize=10.5)
ax.set_xticks(range(n)); ax.set_yticks(range(n))
ax.set_xticklabels(range(1, n + 1), fontsize=12)
ax.set_yticklabels(range(1, n + 1), fontsize=12)
ax.set_xlabel('depth of the player who moves second', fontsize=11); ax.set_ylabel('depth of the player who moves first', fontsize=11)
for i in range(n):
    for j in range(n):
        v = grid[i, j]
        if np.isnan(v):
            continue
        ax.text(j, i, f'{v:.0f}', ha='center', va='center', fontsize=17, color='white' if (v < 22 or v > 78) else 'black', fontweight='bold' if i == j else 'normal')
plt.tight_layout(); plt.savefig(DATA / 'Depth-Matrix.png', dpi=110); plt.close(fig)
