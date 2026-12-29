"""Puts the plant pictures Blender rendered (build/plants) into the atlases the page loads. Usage: pack_plants.py <season> cards|far"""
import os, sys
from concurrent.futures import ThreadPoolExecutor
import cv2
import numpy as np
from PIL import Image


def bleed(im):
    """Spreads leaf colour into the see-through part, so edges stay green at a distance."""
    a = np.asarray(im, np.float32) / 255
    al = a[..., 3:]
    levels = [np.concatenate([a[..., :3] * al, al], 2)]
    while levels[-1].shape[0] > 1: levels.append(cv2.resize(levels[-1], None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA))
    fill = levels[-1][..., :3] / np.maximum(levels[-1][..., 3:], 1e-6)
    for l in levels[-2::-1]:
        fill = cv2.resize(fill.astype(np.float32), (l.shape[1], l.shape[0]), interpolation=cv2.INTER_LINEAR).reshape(l.shape[0], l.shape[1], 3)
        w = np.minimum(1, l[..., 3:] * 1.5)
        fill = fill * (1 - w) + l[..., :3] / np.maximum(l[..., 3:], 1e-6) * w
    return np.concatenate([fill, al], 2)


season, kind = sys.argv[1:]
cards = kind == 'cards'
n, cols, rows, size = (16, 4, 4, 1024) if cards else (30, 6, 5, 512)


def load(job):
    i, ch = job
    file = f"build/plants/{season}/{'card' if cards else 'far'}{i}_{ch}.png"
    # Not every tile is used in every season.
    if not os.path.exists(file): return i, 0
    im = bleed(Image.open(file).convert('RGBA'))
    if ch == 'normal' and not cards:
        # Which way a spot faces needs two numbers only; the third says how open it is to the sky, 1 for the tree's most open leaves.
        o = bleed(Image.open(file.replace('normal', 'open')).convert('RGBA'))
        im[..., 2] = o[..., 0] / np.percentile(o[..., 0][o[..., 3] > 0.5], 97)
    return i, im


os.makedirs(f'public/assets/plants/{season}', exist_ok=True)
for ch in ('color', 'normal'):
    sheet = np.zeros((rows * size, cols * size, 4), np.float32)
    with ThreadPoolExecutor(6) as pool:
        for i, im in pool.map(load, [(i, ch) for i in range(n)]):
            x, y = i % cols, i // cols
            sheet[y * size:(y + 1) * size, x * size:(x + 1) * size] = im
    im = Image.fromarray((sheet.clip(0, 1) * 255 + 0.5).astype(np.uint8))
    name = f"public/assets/plants/{season}/{'cards' if cards else 'far'}_{ch}.webp"
    (im if ch == 'color' else im.convert('RGB')).save(name, quality=88, method=4, exact=True)
    print(name, im.size)
