"""Draws the surfaces no photo set here covers: hand-made glazed wall tiles, honed stone floor tiles, split granite and cushions of moss.
Writes public/assets/textures/<name>_{color,normal,arm}.webp, seamless, like prepare_textures.py."""
from concurrent.futures import ProcessPoolExecutor
import sys
import numpy as np
from prepare_textures import save

rng = np.random.default_rng(12)


def noise(n, cells, octaves=4, fall=0.5):
    """Seamless smooth noise, about -1..1."""
    f = np.fft.fftfreq(n) * n
    r = np.hypot(*np.meshgrid(f, f))
    out = np.zeros((n, n), np.float32)
    for o in range(octaves):
        c = cells * 2 ** o
        band = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * np.exp(-((r - c) / (0.5 * c)) ** 2)).real
        out += band / band.std() * fall ** o
    return out / 2.2


def tiles(name, n, count, size, grout, base, joint, per_tile, tilt, wave, rough, cloud):
    """`count` tiles a side over `size` metres; `grout` width in metres."""
    px = n / count
    g = grout / size * n / 2
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    i, j = (x // px).astype(int), (y // px).astype(int)
    u, v = x % px, y % px
    wobble = noise(n, 24, 2) * g * 0.35                 # hand-cut edges
    edge = np.minimum(np.minimum(u, px - 1 - u), np.minimum(v, px - 1 - v)) + wobble
    inside = np.clip((edge - g) / 1.5, 0, 1)
    pick = lambda s: (rng.standard_normal((count, count)) * s)[j, i]
    # Height in metres: each tile sits slightly crooked, its glaze is wavy, its edge is rounded.
    round_ = np.clip((edge - g) / (0.004 / size * n), 0, 1)
    h = (u / px - 0.5) * pick(tilt) + (v / px - 0.5) * pick(tilt) + noise(n, count * 1.6, 3) * wave + 0.0014 * (1 - (1 - round_) ** 2)
    h = np.where(inside > 0, h, noise(n, 160, 2) * 0.00012 - 0.0004)
    step = size / n
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * step); dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * step)
    nor = np.stack([-dx, dy, np.ones_like(h)], -1); nor /= np.linalg.norm(nor, axis=2, keepdims=True)
    tone = 1 + pick(per_tile) + noise(n, 5, 5, 0.6) * cloud
    warm = pick(per_tile * 0.18)
    c = np.array(base, np.float32) * tone[..., None] * np.stack([1 + warm, np.ones_like(warm), 1 - warm], -1)
    grainy = np.array(joint, np.float32) * (1 + noise(n, 140, 2) * 0.06)[..., None]
    color = grainy * (1 - inside[..., None]) + c * inside[..., None]
    r = 0.92 * (1 - inside) + (rough + noise(n, 12, 3) * rough * 0.18) * inside
    ao = 0.72 + 0.28 * np.clip(edge / (g * 2.2), 0, 1)
    save(color, f'{name}_color', 90)
    save(nor * 0.5 + 0.5, f'{name}_normal', 93)
    save(np.stack([ao, r, np.zeros_like(r)], -1)[::2, ::2], f'{name}_arm', 88)


def relief(h, step):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * step); dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * step); nor = np.stack([-dx, dy, np.ones_like(h)], -1)
    return nor / np.linalg.norm(nor, axis=2, keepdims=True)


def granite(n=1024, size=0.9):
    """Grains of feldspar, quartz and mica side by side, flamed: a dull, finely pitted face."""
    from scipy.spatial import cKDTree
    m = 52000; p = rng.random((m, 2)) * n; kind = rng.random(m); y, x = np.mgrid[0:n, 0:n]; near = cKDTree(p, boxsize=n).query(np.stack([(x.ravel() + 2.2 * noise(n, 120, 2).ravel()) % n, (y.ravel() + 2.2 * noise(n, 120, 2).ravel()) % n], 1), workers=2)[1].reshape(n, n); k = kind[near]; own = rng.normal(0, 1, m)[near]
    tone = np.select([k < .13, k < .42, k < .80], [.60, .90, 1.06], 1.17) + .035 * own; tone = 1 + (tone - tone.mean()) * .62; tone *= 1 + .040 * noise(n, 5, 4) + .020 * noise(n, 26, 2); warm = np.where((k > .42) & (k < .80), .025, 0) + .012 * noise(n, 4, 3)
    save(np.array([.530, .522, .500], np.float32) * tone[..., None] * np.stack([1 + warm, np.ones_like(warm), 1 - 1.4 * warm], -1), 'granite_color', 88)
    h = noise(n, 90, 4, .62) * .00034 + noise(n, 14, 3) * .0006 - np.where(k < .13, .00022, 0); save(relief(h, size / n) * .5 + .5, 'granite_normal', 80); r = np.clip(.80 + .05 * noise(n, 60, 3), 0, 1); save(np.stack([np.clip(1 + h * 260, .7, 1), r, np.zeros_like(r)], -1)[::2, ::2], 'granite_arm', 88)


def moss(n=1024, size=1.1):
    """Soft cushions of many sizes grown against each other, each a head of tiny stars."""
    from scipy.spatial import cKDTree
    h = np.zeros((n, n), np.float32); y, x = np.mgrid[0:n, 0:n]; at = np.stack([(x.ravel() + 9 * noise(n, 16, 2).ravel()) % n, (y.ravel() + 9 * noise(n, 16, 2).ravel()) % n], 1); tint = 0
    for m, tall in ((70, .018), (420, .009)):
        p = rng.random((m, 2)) * n; d, i = cKDTree(p, boxsize=n).query(at, k=2, workers=2); q = np.clip((d[:, 1] - d[:, 0]) / (n / m ** .5), 0, 1).reshape(n, n); h += tall * np.sqrt(np.clip(1 - (1 - q) ** 2, 0, 1)); tint = tint + rng.normal(0, 1, m)[i[:, 0]].reshape(n, n) * .5
    star = noise(n, 190, 2); h += star * .0011 + noise(n, 70, 2) * .0008; deep = np.clip(h / .026, 0, 1); lit = .52 + .62 * deep + .10 * star; yellow = np.clip(.5 + .28 * tint + .20 * noise(n, 4, 3), 0, 1)[..., None]
    save((np.array([.255, .335, .135]) * (1 - yellow) + np.array([.400, .440, .185]) * yellow).astype(np.float32) * lit[..., None], 'moss-cushion_color', 88); save(relief(h, size / n) * .5 + .5, 'moss-cushion_normal', 78); save(np.stack([.45 + .55 * deep, np.full_like(deep, .97), np.zeros_like(deep)], -1)[::2, ::2], 'moss-cushion_arm', 86)


SETS = [
    ('zellige', 1024, 8, 0.84, 0.0025, (0.86, 0.84, 0.79), (0.72, 0.69, 0.64), 0.035, 0.0016, 0.00022, 0.2, 0.018),
    ('stone-tile', 2048, 4, 1.8, 0.003, (0.60, 0.575, 0.53), (0.47, 0.45, 0.42), 0.03, 0.0003, 0.00005, 0.62, 0.05),
]

if __name__ == '__main__':
    granite(); moss()
    if 'new' not in sys.argv:
        with ProcessPoolExecutor(2) as pool: list(pool.map(tiles, *zip(*SETS)))
    print('tiles drawn')
