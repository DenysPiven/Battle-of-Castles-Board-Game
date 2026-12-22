"""Draws docs/bots/*.png: who wins when one bot moves first against another, on squares.
A level score is a win for the second player, so each cell is first player's wins and the rest is the second's.
python3 scripts/study/draw-matrix.py   (needs matplotlib)
"""
import json
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np

DATA = Path(__file__).resolve().parent.parent.parent / 'docs' / 'bots'


def counted(*names):
    """Share of first-player wins for every pair, summed over files of game counts."""
    acc = {}
    for name in names:
        for line in open(DATA / name):
            r = json.loads(line)
            key = (r['a'], r['b'])
            won, played = acc.get(key, (0, 0))
            acc[key] = (won + r['first'], played + r['to'] - r['from'])
    return {key: 100 * won / played for key, (won, played) in acc.items()}


def draw(bots, cell, title, path, size, big, small=None):
    n = len(bots)
    grid = np.array([[cell.get((a, b), np.nan) for b in bots] for a in bots])
    fig, ax = plt.subplots(figsize=size)
    ax.imshow(np.ma.masked_invalid(grid), cmap='RdBu', vmin=0, vmax=100)
    ax.set_title(title, fontsize=10.5)
    ax.set_xticks(range(n)); ax.set_yticks(range(n))
    ax.set_xticklabels([b.capitalize() for b in bots], fontsize=12, rotation=0 if n < 6 else 45, ha='center' if n < 6 else 'right')
    ax.set_yticklabels([b.capitalize() for b in bots], fontsize=12)
    ax.set_xlabel('moves second', fontsize=11); ax.set_ylabel('moves first', fontsize=11)
    for i in range(n):
        for j in range(n):
            v = grid[i, j]
            if np.isnan(v):
                continue
            colour = 'white' if (v < 22 or v > 78) else 'black'
            ax.text(j, i - (0.06 if small else 0), f'{v:.0f}', ha='center', va='center', fontsize=big, color=colour, fontweight='bold' if small or i == j else 'normal')
            if small:
                ax.text(j, i + 0.24, f'second: {100 - v:.0f}', ha='center', va='center', fontsize=small, color=colour)
    plt.tight_layout(); plt.savefig(DATA / path, dpi=110); plt.close(fig)


site = counted('expert.jsonl', 'site100.jsonl')
draw(['easy', 'medium', 'hard', 'expert'], site,
     'Who wins, %: first player / second player\nSquares, the four bots of the site, 100 games per cell.\nA level score is a win for the second player',
     'Bot-Matrix-Site.png', (7.6, 7.4), 22, 10)

every = {(r['a'], r['b']): r['first'] for r in map(json.loads, open(DATA / 'cells.jsonl'))}
every.update(counted('expert.jsonl'))
draw(['random', 'easy', 'medium', 'hard', 'expert', 'collector', 'guard', 'raider', 'blocker', 'planner', 'master'], every,
     'First player wins, % (the rest is the second player; a level score is a win for the second player)\nSquares, every bot against every bot: 500 games per cell, 100 where Expert plays (5 s a move)',
     'Bot-Matrix-All.png', (11.5, 10.6), 12)
