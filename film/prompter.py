"""Makes the reading aids for the narration from film/script.json:
film/teleprompter.md (the lines with their times) and film/out/prompt/ (a strip of text for every frame, with a bar
that shows how much of the line's time is left), to lay over the film.
python3 film/prompter.py
"""
import json
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
FPS, W, H = 30, 1920, 300
script = json.loads((HERE / 'script.json').read_text())
font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 40)
small = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 26)
out = HERE / 'out' / 'prompt'
out.mkdir(parents=True, exist_ok=True)
clock = lambda s: f'{int(s) // 60}:{int(s) % 60:02d}'

lines, start, frame = ['# Battle of Castles: narration', '', 'Read each line inside its time window. The film has no sound.', ''], 0, 1
for n, item in enumerate(script):
    end = start + item['dur']
    lines += [f"**{clock(start)} – {clock(end)}** ({item['dur']} s) `{item['id']}`", '', item['text'], '']
    wrapped = textwrap.wrap(item['text'], 88)
    nxt = script[n + 1]['text'] if n + 1 < len(script) else ''
    for k in range(round(item['dur'] * FPS)):
        image = Image.new('RGBA', (W, H), (10, 14, 18, 215))
        draw = ImageDraw.Draw(image)
        draw.text((40, 14), f"{clock(start)} – {clock(end)}", font=small, fill=(150, 165, 175, 255))
        for row, text in enumerate(wrapped[:4]):
            draw.text((40, 54 + row * 50), text, font=font, fill=(245, 240, 225, 255))
        if nxt:
            draw.text((40, H - 40), 'далі: ' + textwrap.shorten(nxt, 110, placeholder='…'), font=small, fill=(120, 135, 145, 255))
        done = k / (item['dur'] * FPS)
        draw.rectangle((0, 0, W, 6), fill=(40, 50, 58, 255))
        draw.rectangle((0, 0, int(W * done), 6), fill=(227, 178, 58, 255))
        image.save(out / f'p{frame:04d}.png')
        frame += 1
    start = end
(HERE / 'teleprompter.md').write_text('\n'.join(lines))
print(frame - 1, clock(start))
