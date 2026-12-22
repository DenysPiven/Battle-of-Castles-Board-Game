"""Draws docs/bots/Level-Matrix.png from docs/bots/levels.jsonl: who wins when one level moves first against another.
A level score is a win for the second player, so each cell is the first player's wins and the rest is the second's.
python3 scripts/fast/draw-matrix.py   (needs matplotlib)
"""
import json
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np

DATA = Path(__file__).resolve().parent.parent.parent / 'docs' / 'bots'
LEVELS = ['easy', 'medium', 'hard', 'expert']
NAMES = {'easy': 'Easy\n2 deep', 'medium': 'Medium\n4 deep', 'hard': 'Hard\n6 deep', 'expert': 'Expert\n8 deep, 5 s', 'super': 'Super expert\n8 deep, 15 s'}

won, played = {}, {}
for line in open(DATA / 'levels.jsonl'):
    r = json.loads(line)
    key = (r['a'], r['b'])
    won[key] = won.get(key, 0) + r['first']
    played[key] = played.get(key, 0) + r['games']
grid = np.array([[100 * won[(a, b)] / played[(a, b)] if (a, b) in played else np.nan for b in LEVELS] for a in LEVELS])
per_cell = max(played.values()) if played else 0

fig, ax = plt.subplots(figsize=(7.8, 7.6))
ax.imshow(np.ma.masked_invalid(grid), cmap='RdBu', vmin=0, vmax=100)
ax.set_title(f'Who wins, %: first player / second player\nSquares, the levels of the site, {per_cell} games per cell.\nA level score is a win for the second player', fontsize=10.5)
n = len(LEVELS)
ax.set_xticks(range(n)); ax.set_yticks(range(n))
ax.set_xticklabels([NAMES[b] for b in LEVELS], fontsize=10.5)
ax.set_yticklabels([NAMES[b] for b in LEVELS], fontsize=10.5)
ax.set_xlabel('moves second', fontsize=11); ax.set_ylabel('moves first', fontsize=11)
for i in range(n):
    for j in range(n):
        v = grid[i, j]
        if np.isnan(v):
            continue
        colour = 'white' if (v < 22 or v > 78) else 'black'
        ax.text(j, i - 0.06, f'{v:.0f}', ha='center', va='center', fontsize=22, color=colour, fontweight='bold')
        ax.text(j, i + 0.24, f'second: {100 - v:.0f}', ha='center', va='center', fontsize=10, color=colour)
plt.tight_layout(); plt.savefig(DATA / 'Level-Matrix.png', dpi=110); plt.close(fig)
