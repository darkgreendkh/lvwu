"""Draws the two tile surfaces no photo set here covers: hand-made glazed wall tiles and honed stone floor tiles.
Writes public/assets/textures/<name>_{color,normal,arm}.webp, seamless, like prepare_textures.py."""
from concurrent.futures import ProcessPoolExecutor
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


SETS = [
    ('zellige', 1024, 8, 0.84, 0.0025, (0.86, 0.84, 0.79), (0.72, 0.69, 0.64), 0.035, 0.0016, 0.00022, 0.2, 0.018),
    ('stone-tile', 2048, 4, 1.8, 0.003, (0.60, 0.575, 0.53), (0.47, 0.45, 0.42), 0.03, 0.0003, 0.00005, 0.62, 0.05),
]

if __name__ == '__main__':
    with ProcessPoolExecutor(2) as pool: list(pool.map(tiles, *zip(*SETS)))
    print('tiles drawn')
