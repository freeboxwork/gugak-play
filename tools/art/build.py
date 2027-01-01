"""생성한 원본 그림(raw/art)을 잘라 웹용 WebP(public/art)로 만든다. 실행: python tools/art/build.py"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[2]
RAW, OUT = ROOT / 'raw/art', ROOT / 'public/art'
OUT.mkdir(parents=True, exist_ok=True)


def save(im, name, width=None, q=84):
    if width and im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(OUT / f'{name}.webp', quality=q, method=6, alpha_quality=90)
    print(name, im.size, (OUT / f'{name}.webp').stat().st_size // 1024, 'KB')


def trim(im, pad=2):
    a = np.asarray(im.convert('RGBA'))[..., 3] > 24
    ys, xs = np.where(a.any(1))[0], np.where(a.any(0))[0]
    return im.crop((max(xs[0] - pad, 0), max(ys[0] - pad, 0), min(xs[-1] + 1 + pad, im.width), min(ys[-1] + 1 + pad, im.height)))


def cell(im, cx, cy, inset=0):
    w, h = im.width // 2, im.height // 2
    return im.crop((cx * w + inset, cy * h + inset, (cx + 1) * w - inset, (cy + 1) * h - inset))


def seamless(im):
    """반 칸 밀린 사본과 가장자리에서 섞어 이음새를 없앤다."""
    x = np.asarray(im.convert('RGB')).astype(float)
    h, w, _ = x.shape
    y = np.roll(x, (h // 2, w // 2), (0, 1))
    u, v = np.abs(np.linspace(-1, 1, w)), np.abs(np.linspace(-1, 1, h))
    m = np.clip((np.maximum.outer(v, u) - .62) / .3, 0, 1)
    m = (m * m * (3 - 2 * m))[..., None]
    return Image.fromarray((x * (1 - m) + y * m).clip(0, 255).astype('uint8'))


def mirror(im, both=False):
    t = Image.new(im.mode, (im.width * 2, im.height * (2 if both else 1)))
    t.paste(im, (0, 0)); t.paste(ImageOps.mirror(im), (im.width, 0))
    if both:
        t.paste(ImageOps.flip(t.crop((0, 0, t.width, im.height))), (0, im.height))
    return t


L = lambda n: Image.open(RAW / f'{n}.png')
save(L('ilwol').convert('RGB'), 'ilwol', 1774, 80)
e = L('eaves').convert('RGB')  # 서까래와 도리는 무늬 간격이 달라 따로 자른다. 대칭인 곳에서 잘라 뒤집어 붙이면 끝없이 이어진다
save(mirror(e.crop((205, 0, 1972, 472))), 'rafters', 2200, 80)
save(mirror(e.crop((296, 472, 1891, 724))), 'beam', 2000, 80)
save(trim(L('plaque')), 'plaque', 1100, 88)
save(L('najeon').convert('RGB'), 'najeon', 1672, 84)
save(L('soundboard').convert('RGB'), 'soundboard', 1774, 82)
save(trim(L('bamboo')), 'bamboo', 2000, 86)
save(trim(L('janggu')), 'janggu', 1300, 86)
p = L('sheet_perc')
for n, c in {'kkwaenggwari': (0, 0), 'jing': (1, 0), 'jwago': (0, 1)}.items():
    save(trim(cell(p, *c)), n, 560, 86)
p = L('sheet_props')
for n, c, w in [('anjok', (0, 0), 160), ('norigae', (1, 0), 200), ('hopae', (0, 1), 260), ('najeon-button', (1, 1), 360)]:
    save(trim(cell(p, *c)), n, w, 88)
t = L('sheet_tex').convert('RGB')
save(seamless(cell(t, 0, 0, 10)), 'hanji', 600, 78)
save(mirror(cell(t, 1, 0, 10)), 'maru', 1100, 78)
save(mirror(cell(t, 0, 1, 10), True), 'bidan', 1000, 78)
save(seamless(cell(t, 1, 1, 10)), 'noerok', 600, 78)
