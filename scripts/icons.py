"""Make the app icons from one 104x104 pixel drawing in icons/. Needs Pillow.

    python3 scripts/icons.py sunset      (or purple, sky)

Every size is a whole multiple of the drawing's pixels, so the edges stay sharp.
"""
import sys
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parent.parent
art = Image.open(root / 'icons' / f'{sys.argv[1]}.png').convert('RGB')
assert art.size == (104, 104)

def save(img, times, name):
    img.resize((img.width * times, img.height * times), Image.NEAREST).save(root / 'public' / name, optimize=True)

save(art, 5, 'icon-apple-520.png')
save(art.crop((4, 4, 100, 100)), 2, 'icon-192.png')
save(art.crop((4, 4, 100, 100)), 6, 'icon-576.png')

# Android cuts this one to a circle or other shape, so give the drawing more sky on each side (the sky repeats every 4 pixels).
wide = Image.new('RGB', (120, 120))
wide.paste(art, (8, 8))
for y in range(8, 112):
    for x in range(7, -1, -1): wide.putpixel((x, y), wide.getpixel((x + 4, y)))
    for x in range(112, 120): wide.putpixel((x, y), wide.getpixel((x - 4, y)))
for y in range(8):
    wide.paste(wide.crop((0, 8, 120, 9)), (0, y))
    wide.paste(wide.crop((0, 111, 120, 112)), (0, 119 - y))
save(wide, 5, 'icon-maskable-600.png')
