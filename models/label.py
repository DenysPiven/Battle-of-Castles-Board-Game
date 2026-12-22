"""Fills the print kit: a complete set of print files per language, and the two labelled pictures of the parts.

Run after models/render.py:  python models/label.py
The kit is handed to a Ukrainian-speaking printer, so the labels are Ukrainian.
"""
import shutil
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'models' / 'out' / 'square'
KIT = ROOT / 'print-kit'
BOLD = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
REGULAR = '/System/Library/Fonts/Supplemental/Arial.ttf'
big, head = ImageFont.truetype(BOLD, 44), ImageFont.truetype(BOLD, 30)
body, small = ImageFont.truetype(REGULAR, 27), ImageFont.truetype(REGULAR, 24)
INK = (24, 26, 30)
LEGEND = [('box', (46, 50, 58), 'темно-сірий', 'корпус піддона і кришки, малюнки на жовтому'),
          ('light', (226, 214, 184), 'світлий, кремовий', 'написи, правила, QR-коди, малюнки на синьому'),
          ('blue', (40, 96, 200), 'синій', 'нижня половина фішок, пів логотипа'),
          ('yellow', (214, 160, 48), 'жовтий', 'верхня половина фішок, пів логотипа')]


# One folder per language, each with everything to print: the pieces are the same, the tray and the lid differ.
shutil.rmtree(KIT / 'print-files', ignore_errors=True)
for folder, suffix in (('english', ''), ('ukrainian', '-uk')):
    (KIT / 'print-files' / folder).mkdir(parents=True)
    for part, source in (('tray', f'tray{suffix}'), ('lid', f'lid{suffix}'), ('pieces', 'pieces')):
        shutil.copy(SOURCE / f'{source}.3mf', KIT / 'print-files' / folder / f'{part}.3mf')
(KIT / 'optional-tests').mkdir(exist_ok=True)
for test in ('fit-test.stl', 'snap-test.stl'):
    shutil.copy(SOURCE / test, KIT / 'optional-tests' / test)


def make(source, target, title, sub, captions):
    image = Image.open(SOURCE / source).convert('RGB')
    draw = ImageDraw.Draw(image)
    draw.text((60, 24), title, font=big, fill=INK)
    draw.text((60, 78), sub, font=body, fill=INK)
    for x, y, first, second in captions:
        draw.text((x, y), first, font=head, fill=INK)
        if second:
            draw.text((x, y + 34), second, font=small, fill=INK)
    x, y = 880, 930
    draw.text((x, y), '4 котушки на всі три друки', font=head, fill=INK)
    y += 40
    draw.text((x, y), 'Назва частини у файлах .3mf — колір', font=small, fill=INK)
    y += 52
    for name, colour, word, where in LEGEND:
        draw.rounded_rectangle((x, y, x + 56, y + 56), 8, fill=colour, outline=INK, width=2)
        draw.text((x + 74, y - 2), f'{name} — {word}', font=head, fill=INK)
        draw.text((x + 74, y + 34), where, font=small, fill=INK)
        y += 84
    image.save(KIT / target)


make('print-side-a.png', '1-as-printed-top-side.png', '1. Як деталі лежать на столі принтера (вид згори)',
     'Три окремі друки. Цей бік після друку дивиться вгору. На картинці англійський набір; український такий самий.',
     [(230, 122, 'tray.3mf — піддон', 'комірками вгору; у комірках малюнки-ямки'),
      (880, 122, 'lid.3mf — кришка', 'відкритим боком вгору, правила всередині'),
      (230, 800, 'pieces.3mf — 20 тайлів і 2 замки, жовтим боком вгору', '')])
make('print-side-b.png', '2-flipped-bed-side.png', '2. Ті самі деталі, перевернуті (бік, що лежав на столі)',
     'Цей бік друкується першим шаром.',
     [(230, 116, 'tray.3mf — дно піддона', 'текст, малюнок партії, два QR-коди'),
      (880, 116, 'lid.3mf — верх кришки', 'логотип і назва'),
      (230, 800, 'pieces.3mf — ті самі фішки, синім боком', '')])
