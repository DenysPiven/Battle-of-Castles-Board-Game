"""Draws the picture shown for the film on a video site: a frame of the game with the title beside it.

  python film/thumbnail.py [frame]   ->  film/out/Battle-of-Castles-Thumbnail.png (1280 x 720)
"""
import sys
from pathlib import Path

import matplotlib
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
frame = int(sys.argv[1]) if len(sys.argv) > 1 else 2330
SERIF = str(Path(matplotlib.get_data_path()) / 'fonts' / 'ttf' / 'DejaVuSerif-Bold.ttf')
SANS = str(Path(matplotlib.get_data_path()) / 'fonts' / 'ttf' / 'DejaVuSans-Bold.ttf')
W, H = 1280, 720
DARK, BONE, BLUE, YELLOW = (20, 25, 31), (239, 232, 214), (44, 111, 216), (227, 178, 58)

shot = Image.open(HERE / 'out' / 'frames' / f'f{frame:04d}.png').convert('RGB')
# The board fills the right of the picture; the strip of the lid at the left edge of the frame is cut off.
board = shot.crop((250, 0, 1920, 1080)).resize((round(1670 * H / 1080), H), Image.LANCZOS)
image = Image.new('RGB', (W, H), DARK)
image.paste(board, (W - board.width + 215, 0))
# A dark side for the title, fading into the picture.
fade = Image.new('L', (W, H), 0)
pixels = fade.load()
for x in range(W):
    alpha = 255 if x < 505 else max(0, round(255 * (1 - (x - 505) / 70)))
    for y in range(H):
        pixels[x, y] = alpha
image.paste(Image.new('RGB', (W, H), DARK), (0, 0), fade)

draw = ImageDraw.Draw(image)
x = 64
# The logo: a castle, half blue and half yellow.
left, top, wide, high, notch = x, 120, 124, 92, 26
for n, colour in enumerate((BLUE, YELLOW)):
    x0 = left + n * wide // 2
    draw.rectangle((x0, top + notch, x0 + wide // 2, top + high), fill=colour)
for n in range(3):
    x0 = left + n * (wide - 32) // 2
    draw.rectangle((x0, top, x0 + 32, top + notch), fill=BLUE if n == 0 else YELLOW if n == 2 else None)
draw.rectangle((left + wide // 2 - 16, top, left + wide // 2, top + notch), fill=BLUE)
draw.rectangle((left + wide // 2, top, left + wide // 2 + 16, top + notch), fill=YELLOW)
draw.text((x, 262), 'БИТВА', font=ImageFont.truetype(SERIF, 54), fill=BONE)
draw.text((x - 4, 322), 'ЗАМКІВ', font=ImageFont.truetype(SERIF, 86), fill=BONE)
draw.rectangle((x, 446, x + 400, 450), fill=BONE)
small = ImageFont.truetype(SANS, 31)
draw.text((x, 482), 'стратегія для двох', font=small, fill=BONE)
draw.text((x, 528), 'вся гра за 2 хвилини', font=small, fill=YELLOW)
image.save(HERE / 'out' / 'Battle-of-Castles-Thumbnail.png')
