"""Generate platform icons from the lazytune master PNG; requires Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
out = root / 'desktop' / 'icons'
out.mkdir(parents=True, exist_ok=True)
with Image.open(out / 'lazytune-1024.png') as source:
    icon = source.convert('RGBA')
icon.resize((256, 256), Image.Resampling.LANCZOS).save(out / 'icon.png')
icon.save(out / 'icon.ico', sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
icon.save(out / 'icon.icns')
print('Generated platform icons from desktop/icons/lazytune-1024.png')


def curve(a, b, c, e):
    for i in range(25):
        t = i / 24
        points.append(tuple(scale * ((1-t)**3*a[j] + 3*(1-t)**2*t*b[j] + 3*(1-t)*t*t*c[j] + t**3*e[j]) for j in (0,1)))

# A dark edge keeps the native toolbar glyphs visible on both Windows themes.
taskbar = out / 'taskbar'
taskbar.mkdir(exist_ok=True)
for name in ('like', 'liked', 'previous', 'play', 'pause', 'next'):
    scale = 8
    toolbar = Image.new('RGBA', (192, 192))
    td = ImageDraw.Draw(toolbar)

    def shape(coords, filled=True):
        coords = [(x * scale, y * scale) for x, y in coords]
        if filled:
            td.polygon(coords, fill='#DDDDDD')
            td.line(coords + [coords[0]], fill='#252525', width=5, joint='curve')
        else:
            td.line(coords, fill='#252525', width=20, joint='curve')
            td.line(coords, fill='#DDDDDD', width=13, joint='curve')

    if name in ('like', 'liked'):
        points = []
        curve((12, 6), (5, -1), (-1, 8), (5, 13))
        curve((5, 13), (5, 13), (12, 20), (12, 20))
        curve((12, 20), (12, 20), (19, 13), (19, 13))
        curve((19, 13), (25, 8), (19, -1), (12, 6))
        shape([(x / scale, y / scale) for x, y in points], name == 'liked')
    elif name == 'play':
        shape([(8, 4), (20, 12), (8, 20)])
    elif name == 'pause':
        shape([(6, 4), (10, 4), (10, 20), (6, 20)])
        shape([(14, 4), (18, 4), (18, 20), (14, 20)])
    else:
        coords = [(5, 5), (16, 12), (5, 19)]
        bar = [(18, 5), (20, 5), (20, 19), (18, 19)]
        if name == 'previous':
            coords = [(24 - x, y) for x, y in coords]
            bar = [(24 - x, y) for x, y in bar]
        shape(coords)
        shape(bar)
    toolbar.resize((48, 48), Image.Resampling.LANCZOS).save(taskbar / f'{name}.png')
print('Generated Windows taskbar icons')
