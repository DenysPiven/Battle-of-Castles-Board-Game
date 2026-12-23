"""Draws docs/bots/First-Move.png from docs/bots/first-move.jsonl: how often the first player wins when both
sides search equally deep, by depth. Even depths only: an odd depth plays the first seat badly.
python3 scripts/fast/draw-first-move.py   (needs matplotlib)
"""
import json
import math
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

DATA = Path(__file__).resolve().parent.parent.parent / 'docs' / 'bots'

won, played = {}, {}
for line in open(DATA / 'first-move.jsonl'):
    r = json.loads(line)
    depth = int(r['a'][1:])
    won[depth] = won.get(depth, 0) + r['first']
    played[depth] = played.get(depth, 0) + r['games']
depths = sorted(played)
share = [100 * won[d] / played[d] for d in depths]
spread = [196 * math.sqrt(won[d] / played[d] * (1 - won[d] / played[d]) / played[d]) for d in depths]

fig, ax = plt.subplots(figsize=(7.2, 4.6))
ax.axhline(50, color='#999999', linewidth=1, linestyle='--')
ax.errorbar(depths, share, yerr=spread, color='#2f5fb3', marker='o', markersize=7, linewidth=2, capsize=5)
for d, v in zip(depths, share):
    ax.annotate(f'{v:.0f}%', (d, v), textcoords='offset points', xytext=(10, 8), fontsize=11)
ax.set_xticks(depths)
ax.set_ylim(40, 100)
ax.set_xlabel('moves both players look ahead')
ax.set_ylabel('first player wins, %')
ax.set_title(f'First-move advantage between equal players, squares\n{min(played.values())} games per point, bars: 95% range', fontsize=10.5)
ax.spines[['top', 'right']].set_visible(False)
plt.tight_layout(); plt.savefig(DATA / 'First-Move.png', dpi=110); plt.close(fig)
