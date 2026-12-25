"""Paints the four leaves of the creeper, two by two on one picture, and their relief.
python scripts/make_ivy.py   -> public/assets/textures/ivy_mask.webp, ivy_normal.webp      (numpy, scipy, cv2)
Not colours but what makes them (src/world/Creeper.ts mixes them by the season): red how light, green vein, blue how near the rim or in a blotch; alpha the leaf itself.
A leaf hangs from (0, 0.14) with its tip at (0, 1); a cell shows x -0.625..0.625, y -0.16..1.09."""
import cv2, numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter, distance_transform_edt

CELL, MORE = 512, 3; N = CELL * MORE; WIDE = 1.25; ROOT = np.array([0, 0.14])
# Half an outline: degrees from the tip, distance from the root. Three-lobed, deep-lobed, hardly lobed as on young shoots, and broad.
SHAPES = [
    [(0, .86), (9, .72), (20, .60), (30, .535), (37, .53), (46, .61), (54, .655), (61, .59), (76, .48), (96, .43), (120, .37), (143, .28), (163, .15), (180, .05)],
    [(0, .86), (8, .70), (18, .53), (28, .435), (35, .44), (45, .56), (54, .66), (61, .585), (76, .45), (96, .385), (118, .35), (143, .27), (163, .14), (180, .05)],
    [(0, .86), (9, .74), (20, .665), (32, .61), (42, .585), (51, .585), (59, .55), (72, .49), (92, .43), (118, .37), (143, .29), (163, .16), (180, .05)],
    [(0, .84), (10, .71), (21, .61), (30, .57), (38, .575), (46, .63), (53, .645), (62, .575), (78, .50), (98, .46), (122, .40), (143, .30), (163, .16), (180, .05)]]


def px(p): return (np.asarray(p, float) + (0.625, 0.16)) / WIDE * N
def ray(a, r): a = np.radians(a); return ROOT + r * np.stack([np.sin(a), np.cos(a)], -1)


def outline(shape, rng):
    at, out = np.linspace(-180, 180, 2400), []
    for sign in (-1, 1):
        ks, rs = np.array(shape, float).T; rs = rs * (1 + rng.normal(0, .025, len(rs))); rs[0] = shape[0][1]; ks[1:-1] = ks[1:-1] * (1 + rng.normal(0, .012, len(ks) - 2))
        t = np.abs(at[at * sign >= 0]); r = PchipInterpolator(ks, rs)(t)
        # Teeth: they lean toward the tip of their lobe, each a little different, none in the notch at the stalk.
        n, start = 17, rng.random(); ph = t / 165 * n * (1 + .10 * np.sin(t / 23 + start * 6)) + start; k = np.floor(ph).astype(int); f = ph - k; tall = rng.uniform(.6, 1.25, n * 2)[k % (n * 2)]
        tip = np.where(t < 34, 0, 1); lean = np.where((t < 34) | (t > 54), f, 1 - f)
        saw = np.where(lean < .30, lean / .30, 1 - (lean - .30) / .70) ** 1.25
        fade = np.clip(t / 5, 0, 1) * np.clip((168 - t) / 30, 0, 1)
        out.append((t * sign, r + (.042 * tall * (saw - .5)) * fade * (.45 + r)))
    a = np.concatenate([o[0] for o in out]); r = np.concatenate([o[1] for o in out]); i = np.argsort(a, kind='stable'); return a[i], r[i]


def vein(p0, a, long, bend, n=28):
    """From `p0` at `a` degrees, bending `bend` degrees on its way."""
    t = np.linspace(0, 1, n); d = np.radians(a + bend * t); step = long / (n - 1)
    return np.vstack([p0, p0 + np.cumsum(np.stack([np.sin(d), np.cos(d)], -1)[1:] * step, 0)])


def draw(to, line, w0, w1):
    q = px(line)
    for i in range(len(q) - 1): cv2.line(to, tuple(int(v * 16) for v in q[i]), tuple(int(v * 16) for v in q[i + 1]), 255, max(1, round(N / WIDE * (w0 + (w1 - w0) * i / len(q)))), cv2.LINE_AA, 4)


def noise(rng, soft): v = gaussian_filter(rng.normal(size=(N // 4, N // 4)), soft / 4); return cv2.resize(((v - v.mean()) / v.std()).astype(np.float32), (N, N), interpolation=cv2.INTER_CUBIC)


def leaf(k):
    rng = np.random.default_rng(40 + k); a, r = outline(SHAPES[k], rng); mask = np.zeros((N, N), np.uint8); cv2.fillPoly(mask, [np.round(px(ray(a, r[:, None])) * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    main, side, fine = (np.zeros((N, N), np.uint8) for _ in range(3)); reach = lambda deg: np.interp(deg, a, r)
    # Five main veins fan out from the stalk; side veins leave them in turn, bow toward the tip and end in a tooth.
    for deg, w in ((0, .0125), (-53, .0100), (53, .0100), (-104, .0062), (104, .0062)):
        deg += rng.normal(0, 1.5); long = reach(deg) * .97; bend = rng.normal(0, 3); line = vein(ROOT, deg, long, bend); draw(main, line, w, .0022)
        s = 1 if rng.random() < .5 else -1; at = .17 if abs(deg) < 9 else .24
        while at < .93:
            p = line[int(at * 27)]; turn = 44 * s * (1 - .25 * at)
            for reach_ in np.arange(.03, .7, .01):
                e = p + reach_ * np.array([np.sin(np.radians(deg + turn * .8)), np.cos(np.radians(deg + turn * .8))]); q = px(e).astype(int)
                if not (0 <= q[0] < N and 0 <= q[1] < N) or mask[q[1], q[0]] < 128: break
            # In the bays between two lobes they stay short of the next main vein's own.
            v = vein(p, deg + turn, min(reach_ * .96, .36 if abs(deg) < 9 else .30), -turn * .35); draw(side, v, .0050 if abs(deg) < 90 else .0040, .0014)
            for f in (.35, .6): 
                b = v[int(f * 27)]; draw(fine, vein(b, deg + turn * .8 + 48 * (1 if rng.random() < .5 else -1), .07 * rng.uniform(.7, 1.3), rng.normal(0, 12)), .0024, .0012)
            s = -s; at += rng.uniform(.062, .088) if abs(deg) < 9 else rng.uniform(.085, .125) if abs(deg) < 90 else rng.uniform(.13, .19)
    # The net between them: borders of small cells.
    cells = 1500; pts = rng.random((cells, 2)) * N; seed = np.full((N // 2, N // 2), 1, np.uint8); lab = np.zeros((N // 2, N // 2), np.int32)
    for i, (x, y) in enumerate(pts): seed[int(y / 2), int(x / 2)] = 0; lab[int(y / 2), int(x / 2)] = i
    _, (iy, ix) = distance_transform_edt(seed, return_indices=True); own = lab[iy, ix]; edge = ((own != np.roll(own, 1, 0)) | (own != np.roll(own, 1, 1))).astype(np.uint8) * 255
    net = gaussian_filter(cv2.resize(edge, (N, N), interpolation=cv2.INTER_AREA).astype(np.float32) / 255, 2.2)
    m, s, f = (v.astype(np.float32) / 255 for v in (main, side, fine)); inside = distance_transform_edt(mask > 127) / (N / WIDE)
    veins = np.clip(m + .8 * s + .42 * f + .16 * net, 0, 1)
    far = distance_transform_edt((main < 100) & (side < 100)) / (N / WIDE)
    # Leaf between the veins stands up in cushions, the veins lie in grooves with a fine ridge.
    dome = np.minimum(far / .032, 1); dome = dome * (2 - dome)
    height = .0060 * gaussian_filter(dome, 6) - .0040 * gaussian_filter(m, 5) - .0016 * gaussian_filter(s, 3) - .0008 * net + .0007 * noise(rng, 14) + .0028 * noise(rng, 90) - .008 * np.exp(-inside / .012)
    light = .86 + .11 * dome + .028 * noise(rng, 26) + .040 * noise(rng, 100) - .07 * net * (1 - m); light *= 1 - .10 * np.exp(-far / .010) * (1 - np.clip(m + s, 0, 1))
    rim = np.clip(.95 * np.exp(-inside / .030) + .28 * np.clip(noise(rng, 45) - .7, 0, 1.5) + .75 * np.clip(noise(rng, 9) - 2.3, 0, 1), 0, 1)
    # Beyond its edge everything goes on, or a pale line would run round the leaf from afar.
    out = np.stack([np.clip(light, 0, 1), veins, rim], -1).astype(np.float32); _, (iy, ix) = distance_transform_edt(inside < .004, return_indices=True); out, height = out[iy, ix], height[iy, ix]
    height = gaussian_filter(height, 1.2); gy, gx = np.gradient(height * N / WIDE); n = np.stack([-gx, gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    small = lambda v: cv2.resize(v.astype(np.float32), (CELL, CELL), interpolation=cv2.INTER_AREA)
    return np.dstack([small(out), small(mask / 255)]), small(n * .5 + .5)


four = [leaf(k) for k in range(4)]; both = [np.vstack([np.hstack([four[0][i], four[1][i]]), np.hstack([four[2][i], four[3][i]])]) for i in (0, 1)]
for name, v, q in (('mask', both[0], 92), ('normal', both[1], 90)):
    b = np.clip(v * 255 + .5, 0, 255).astype(np.uint8); b = cv2.cvtColor(b, cv2.COLOR_RGBA2BGRA if b.shape[2] == 4 else cv2.COLOR_RGB2BGR)
    Image.fromarray(cv2.cvtColor(b, cv2.COLOR_BGRA2RGBA if b.shape[2] == 4 else cv2.COLOR_BGR2RGB)).save(f'public/assets/textures/ivy_{name}.webp', quality=q, method=6, exact=True, alpha_quality=95)
