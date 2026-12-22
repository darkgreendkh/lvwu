"""Puts the plant pictures Blender rendered (build/plants) into the atlases the page loads. Usage: pack_plants.py cards|far"""
import sys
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


kind = sys.argv[1]
n, cols, rows, size = (4, 2, 2, 1024) if kind == 'cards' else (6, 3, 2, 1024)
for ch in ('color', 'normal'):
    sheet = np.zeros((rows * size, cols * size, 4), np.float32)
    for i in range(n):
        im = Image.open(f"build/plants/{'card' if kind == 'cards' else 'far'}{i}_{ch}.png").convert('RGBA')
        x, y = (i % cols, i // cols) if kind == 'cards' else (i // 2, i % 2)
        sheet[y * size:(y + 1) * size, x * size:(x + 1) * size] = bleed(im)
    im = Image.fromarray((sheet.clip(0, 1) * 255 + 0.5).astype(np.uint8))
    name = f"public/assets/plants/{'cards' if kind == 'cards' else 'far'}_{ch}.webp"
    (im if ch == 'color' else im.convert('RGB')).save(name, quality=90, method=4, exact=True)
    print(name, im.size)
