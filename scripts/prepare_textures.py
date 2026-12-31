"""assets/raw photos -> public/assets/textures/<name>_{color,normal,arm}.webp, wood grain always along V.

Usage: prepare_textures.py [name ...]. Blender and the web page both read the results, so a reference render and the game use the same surfaces.
"""
import glob, json, os, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageFilter

OUT = 'public/assets/textures'
to_lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
to_srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)


def load(src, keys, res, mode='RGB'):
    path = next(p for k in keys for p in sorted(glob.glob(f'assets/raw/{src}/*')) if k in p)
    return np.asarray(Image.open(path).convert(mode).resize(res, Image.LANCZOS), np.float32) / 255


def save(a, name, q):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=4)


def one(item):
    name, t = item
    tall = isinstance(t['size'], list) and t['size'][1] > t['size'][0]
    r = t.get('res', 2048)
    res = (r, r * 2 if tall else r)
    color = to_lin(load(t['src'], ['_diff', '_albedo'], res))
    normal = load(t['src'], ['_nor_gl'], res)
    if 'slope' in t:
        # Two in one, for the ground's shader has no texture to spare: another photo's slope in red and green, this one's brightness in blue
        # (0.5 = average), with its ripples lit from one side.
        lum = color @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        lum = lum / lum.mean() * (1 + 0.9 * (normal[..., 0] - normal[..., 0].mean()) * 2)
        save(np.concatenate([load(t['slope'], ['_nor_gl'], res)[..., :2], (lum * 0.5)[..., None]], -1), f'{name}_normal', t.get('fine', 92))
        return name
    arm = load(t['src'], ['_arm'], tuple(v // 2 for v in res))
    lum = (color @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    if 'clean' in t:
        # Bits of dirt in the photo: nothing may be much darker than what surrounds it.
        around = np.asarray(Image.fromarray((np.clip(to_srgb(lum[..., 0]), 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r / 12)), np.float32) / 255
        floor = to_lin(around)[..., None] * t['clean']
        soft = np.logaddexp(lum / 0.02, floor / 0.02) * 0.02
        color = color * (soft / np.maximum(lum, 1e-3)); lum = soft
        color = lum + (color - lum) * np.clip(1 - 3 * (soft / floor - 1.05 < 0), 0, 1)
    if t.get('gray'): color = np.repeat(lum, 3, 2)
    if 'mean' in t: color = color * (to_lin(np.array(t['mean'])) / color.mean((0, 1)))
    if 'sat' in t:
        lum = (color @ np.array([0.2126, 0.7152, 0.0722]))[..., None]
        color = lum + (color - lum) * t['sat']
    if t.get('grain') == 'u':
        # Quarter turn left; a tangent-space normal turns with its picture.
        color, arm = np.rot90(color), np.rot90(arm)
        n = np.rot90(normal)
        normal = np.stack([1 - n[..., 1], n[..., 0], n[..., 2]], -1)
    save(to_srgb(np.clip(color, 0, 1)), f'{name}_color', 90)
    save(normal, f'{name}_normal', t.get('fine', 93))
    save(arm, f'{name}_arm', 88)
    return name


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    with ThreadPoolExecutor(6) as pool:
        photos = [t for t in json.load(open('layout/textures.json')).items() if 'src' in t[1] and (len(sys.argv) < 2 or t[0] in sys.argv[1:])]     # the rest: make_tiles.py
        for n in pool.map(one, photos): print(n, end=' ', flush=True)
    print(round(sum(os.path.getsize(f) for f in glob.glob(OUT + '/*')) / 1e6, 1), 'MB')
