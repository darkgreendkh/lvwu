"""Pictures for the two people who walk here: cloth drawn thread by thread, skin and hair from MakeHuman's (CC0).
usage: python scripts/person_pictures.py [cloth|skin|hair]...   -> public/assets/person/*.webp"""
import os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'assets', 'person')


def save(a, name, quality=88):
    """Rows from the top down, 0 to 1."""
    os.makedirs(OUT, exist_ok=True); a = np.clip(np.asarray(a) * 255 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(a).save(os.path.join(OUT, f'{name}.webp'), quality=quality, method=6)


def noise(rng, n, cells, octaves=3, fall=0.55, long=1.0):
    """Seamless smooth noise, about -1..1. `long` stretches it along the rows."""
    f = np.fft.fftfreq(n) * n; fx, fy = np.meshgrid(f * long, f); r = np.hypot(fx, fy); out = np.zeros((n, n))
    for o in range(octaves):
        c = cells * 2 ** o; b = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * np.exp(-((r - c) / (0.5 * c)) ** 2)).real; out += b / b.std() * fall ** o
    return out / 2.2


def blur(a, px):
    """Seamless."""
    n = a.shape[0]; f = np.fft.fftfreq(n); fx, fy = np.meshgrid(f, f)
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * px) ** 2 * (fx ** 2 + fy ** 2))).real


class Yarn:
    """Yarn laid over a square that repeats: how high it stands, how light it is."""

    def __init__(self, n, size, seed):
        self.n, self.size, self.rng = n, size, np.random.default_rng(seed); self.h = np.full((n, n), -1.0); self.tone = np.ones((n, n)); self.k = n / size

    def leg(self, a, b, wide, high, z, tone=1.0, twist=1.0, bow=0.0):
        """One visible piece of yarn from `a` to `b`, metres from the bottom left: fat in the middle, sinking at both ends."""
        a, b = np.array(a) * self.k, np.array(b) * self.k; w = wide * self.k; d = b - a; long = np.hypot(*d); d /= long; m = (a + b) / 2; r = int(long / 2 + w) + 2; cx, cy = np.floor(m).astype(int)
        y, x = np.mgrid[cy - r:cy + r + 1, cx - r:cx + r + 1]; u = ((x + .5 - m[0]) * d[0] + (y + .5 - m[1]) * d[1]) / (long / 2); v = ((y + .5 - m[1]) * d[0] - (x + .5 - m[0]) * d[1]) / w - bow * (1 - u * u)
        full = np.sqrt(np.clip(1 - np.abs(u) ** 3, 0, 1)); q = 1 - (v / np.maximum(0.35 + 0.65 * full, 1e-3)) ** 2; inside = (np.abs(u) < 1) & (q > 0)
        # Two plies turned round each other show as slanting ridges.
        ply = np.cos((u * long / w * 0.9 + v * twist * 1.5) * np.pi / 1.1); h = z + high * (np.sqrt(np.clip(q, 0, 1)) * (0.55 + 0.45 * full) + 0.10 * ply * np.sqrt(np.clip(q, 0, 1)))
        i, j = y % self.n, x % self.n; over = inside & (h > self.h[i, j]); self.h[i[over], j[over]] = h[over]; self.tone[i[over], j[over]] = (tone * (1 + 0.05 * ply))[over]

    def stitch(self, x, y, w, hgt, z=0.0, turn=0.0, thick=1.0, high=0.0011):
        """The V of a knitted stitch, its point at (x, y)."""
        r = self.rng; t = 1 + r.normal(0, 0.035); c, s = np.cos(turn), np.sin(turn); at = lambda px, py: (x + px * c - py * s, y + px * s + py * c); jx, jy = r.normal(0, 0.02 * w, 2)
        for k in (-1, 1): self.leg(at(k * 0.10 * w + jx, -0.10 * hgt + jy), at(k * 0.36 * w + jx, 1.22 * hgt + jy), 0.245 * w * thick, high * w / 0.004, z, t * (1 + r.normal(0, 0.02)), k * 1.0, k * 0.10)

    def finish(self, name, tone=0.86, fuzz=0.05, rough=0.92, deep=0.0011, floor=0.45):
        n = self.n; h = np.where(self.h < -0.5, self.h[self.h > -0.5].min() - 0.0002, self.h); h = blur(h, 0.7) + noise(self.rng, n, n / 9, 2) * deep * 0.05; step = self.size / n
        nor = np.stack([-(np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * step), -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * step), np.ones_like(h)], -1); nor /= np.linalg.norm(nor, axis=2, keepdims=True)
        # Down between the threads it is darker.
        ao = np.clip(1 + (h - blur(h, 0.0016 * self.k)) / deep * 0.55, floor, 1.12); near = np.clip(1 + (h - blur(h, 0.0045 * self.k)) / deep * 0.25, 0.6, 1.1); ao = np.clip(ao * near, 0.22, 1.1)
        c = tone * blur(self.tone, 0.5) * (1 + noise(self.rng, n, n / 5, 2) * fuzz + noise(self.rng, n, 6, 3) * 0.02)
        write(name, c * (0.35 + 0.65 * ao), nor, ao, np.full((n, n), rough))


def write(name, tone, nor, ao, rough):
    """Rows here run upward, in a picture downward."""
    f = lambda a: a[::-1]
    save(np.repeat(f(tone)[..., None], 3, 2) if tone.ndim == 2 else f(tone), f'{name}_color', 88); save(f(nor) * 0.5 + 0.5, f'{name}_normal', 90); save(np.stack([f(np.clip(ao, 0, 1)), f(rough), np.zeros_like(rough)], -1)[::2, ::2], f'{name}_arm', 85)


def knit():
    """Smooth knitting for spring and autumn: 4 mm a stitch."""
    y = Yarn(1024, 0.216, 3); nx, ny = 54, 72; w, h = 0.216 / nx, 0.216 / ny
    for j in range(ny):
        for i in range(nx): y.stitch((i + 0.5) * w, j * h, w, h)
    y.finish('knit')


def jersey():
    """What T-shirts are made of: cotton knitted very fine, 1.1 mm a stitch, washed soft."""
    y = Yarn(1024, 0.0704, 8); nx, ny = 64, 88; w, h = 0.0704 / nx, 0.0704 / ny
    for j in range(ny):
        for i in range(nx): y.stitch((i + 0.5) * w, j * h, w, h, thick=1.06, high=0.0010)
    y.finish('jersey', tone=0.93, fuzz=0.025, rough=0.88, deep=0.00055, floor=0.62)


def rib():
    """Ribs: every other column stands back."""
    y = Yarn(512, 0.108, 4); nx, ny = 20, 36; w, h = 0.108 / nx, 0.108 / ny
    for j in range(ny):
        for i in range(nx):
            y.stitch((i + 0.5) * w, j * h, w * 0.80, h, high=0.0015); y.leg(((i + 0.86) * w, (j + 0.5) * h), ((i + 1.14) * w, (j + 0.5) * h), h * 0.42, 0.0006, -0.0012, 0.95)
    y.finish('rib', deep=0.0014, floor=0.3)


def cable():
    """Thick knitting for winter: cables between plain columns, 7 mm a stitch."""
    size = 0.252; y = Yarn(1024, size, 5); w, h = 0.0070, size / 44; back = lambda x, j, z=-0.0026: (y.leg((x - 0.46 * w, (j + 0.32) * h), (x + 0.46 * w, (j + 0.32) * h), h * 0.42, 0.0014, z, 0.97, bow=0.25), y.leg((x + 0.04 * w, (j + 0.86) * h), (x + 0.96 * w, (j + 0.86) * h), h * 0.42, 0.0014, z, 0.97, bow=-0.25))
    # Thirty-six columns: two cables of six with the bumpy back of the stitch beside them, and smooth ones between.
    kinds = ''.join(['..', 'CCCCCC', '..', 'kk', 'mmmm', 'kk']) * 2
    for i, k in enumerate(kinds):
        x = (i + 0.5) * w
        for j in range(44):
            if k == 'k': y.stitch(x, j * h, w, h, 0.0004, high=0.0011)
            elif k == '.' : back(x, j)
            elif k == 'm': (y.stitch(x, j * h, w, h, 0, high=0.0011) if (i + j) % 2 else back(x, j, -0.0008))
    for start in (2, 20):
        for i in range(start, start + 6): [back((i + 0.5) * w, j, -0.0040) for j in range(44)]
        mid = (start + 3) * w; long = size / 4
        for strand in (0, 1):
            for j in range(48):
                p = j * h * 44 / 48; a = 2 * np.pi * (p / long / 2 + strand / 2); off = np.sin(a) * 1.5 * w; slope = np.cos(a) * 1.5 * w * np.pi / long; z = 0.0016 + 0.0022 * np.cos(a)
                for c in (-1, 0, 1): y.stitch(mid + off + c * w * 0.92, p, w * 0.95, h, z - 0.0007 * c * c, -np.arctan(slope), high=0.0012)
    y.finish('cable', deep=0.0022, floor=0.3)


def denim():
    """Twill: the coloured thread runs over three and under one, the pale one shows between."""
    rng = np.random.default_rng(6); n, size = 1024, 0.15; k = n / size; y, x = np.mgrid[0:n, 0:n] + 0.5; warp = 200; per = n / warp; wx = x / per; wy = y / per; col = np.floor(wx); over = (wy + col) % 4 / 4; u = (wx % 1 - 0.5) * 2
    lift = np.clip(np.sin(np.clip(over / 0.74, 0, 1) * np.pi), 0, 1) ** 0.6; thread = np.sqrt(np.clip(1 - u * u, 0, 1)); blue = lift * thread; slub = noise(rng, n, 40, 3, long=1.0); cols = rng.normal(0, 1, warp)[col.astype(int) % warp]
    streak = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * np.exp(-(np.abs(np.fft.fftfreq(n) * n)[:, None] / 5) ** 2)).real; streak /= streak.std()
    h = blue * 0.00022 + (1 - blue) * 0.00004; h = blur(h, 0.6); step = size / n; nor = np.stack([-(np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * step), -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * step), np.ones_like(h)], -1); nor /= np.linalg.norm(nor, axis=2, keepdims=True)
    # Dyed thread worn pale on its ridges; white where the other thread shows.
    dyed = 0.64 + 0.045 * cols + 0.018 * streak + 0.035 * slub; tone = blur(np.where(blue > 0.35, dyed, 1.0 + 0.05 * slub), 0.5); tone = np.clip(tone, 0.3, 1.1)
    write('denim', np.clip(tone * 0.86, 0, 1), nor, 0.75 + 0.25 * blur(blue, 0.6), np.full((n, n), 0.9))


def canvas():
    """Plain weave, for the shoes."""
    rng = np.random.default_rng(7); n, size = 512, 0.064; y, x = np.mgrid[0:n, 0:n] + 0.5; count = 64; per = n / count; i, j = np.floor(x / per).astype(int), np.floor(y / per).astype(int); u, v = (x / per % 1 - 0.5) * 2, (y / per % 1 - 0.5) * 2; up = (i + j) % 2 == 0
    fat = 1 + 0.18 * rng.normal(0, 1, count); a, b = np.where(up, u / fat[i], v / fat[j]), np.where(up, v, u); h = np.sqrt(np.clip(1 - a * a, 0, 1)) * (0.5 + 0.5 * np.cos(b * np.pi / 2)); h = blur(h, 0.6); tone = np.where(up, rng.normal(1, 0.05, count)[i], rng.normal(1, 0.05, count)[j]) * (1 + noise(rng, n, 60, 3) * 0.04); step = size / n; hh = h * 0.0003
    nor = np.stack([-(np.roll(hh, -1, 1) - np.roll(hh, 1, 1)) / (2 * step), -(np.roll(hh, -1, 0) - np.roll(hh, 1, 0)) / (2 * step), np.ones_like(h)], -1); nor /= np.linalg.norm(nor, axis=2, keepdims=True); ao = 0.55 + 0.45 * h
    write('canvas', 0.9 * tone * (0.55 + 0.45 * ao), nor, ao, np.full((n, n), 0.92))


# ---------------------------------------------------------------- skin

TONE = {'woman': (0.905, 0.735, 0.640), 'man': (0.835, 0.660, 0.560)}          # what the skin comes to on the whole, as the screen counts


def skin(who):
    """MakeHuman's skin picture (CC0), only the parts that are ever seen, laid out small; hair painted on the scalp under the strands; lips toned down."""
    import cv2
    from scipy import ndimage
    from scipy.interpolate import LinearNDInterpolator
    sys.path.insert(0, os.path.join(ROOT, 'blender')); import human as H
    h = H.Human(who); k = H.Skin(h); sex = H.WHO[who]['sex']; big = np.asarray(Image.open(H.picture(f'skins/young_asian_{sex}/young_lightskinned_{sex}_diffuse3.png')).convert('RGB'))
    # The lips: a pale line between them goes, and the red becomes a natural one.
    x0, x1, y0, y1 = 1800, 1925, 960, 1130; m = big[y0:y1, x0:x1].copy(); f = m.astype(float); light = f @ [.3, .6, .1]; red = np.clip((f[..., 0] - f[..., 1] - 62) / 40, 0, 1); lip = ndimage.gaussian_filter(red, 4); lip = np.clip(lip * 2.2, 0, 1)
    pale = ((light - ndimage.median_filter(light, 15) > 14) & (lip > 0.5)).astype(np.uint8); m = cv2.inpaint(m, cv2.dilate(pale, np.ones((5, 5), np.uint8)), 4, cv2.INPAINT_TELEA).astype(float); grey = (m @ [.3, .6, .1])[..., None]
    big = big.astype(float); big[y0:y1, x0:x1] = m; lips = np.zeros((2048, 2048)); lips[y0:y1, x0:x1] = lip
    W, HH = k.size; out = np.zeros((HH, W, 3)); mask = np.zeros((HH, W), np.uint8); face_mean = big[800:1300, 1600:1700].mean((0, 1))
    for l, t, r, b, x, y, share in k.moves:
        crop = Image.fromarray(np.clip(big[max(t, 0):b, max(l, 0):min(r, 2048)], 0, 255).astype(np.uint8)); w, hh = int(np.ceil((r - l) * share)), int(np.ceil((b - t) * share)); crop = np.asarray(crop.resize((w, hh), Image.LANCZOS)).astype(float); hh, w = min(hh, HH - y), min(w, W - x); out[y:y + hh, x:x + w] = crop[:hh, :w]
    for part in k.faces.values():
        for _, pic in part: cv2.fillPoly(mask, [np.round(k.spots[pic]).astype(np.int32)], 1)
    # Hands, arms and feet come from other photographs than the face: brought to the same colour.
    head = np.zeros((HH, W), bool); head[:1385, :736] = True; label, count = ndimage.label(mask); front = mask.astype(bool) & head; want = np.array(TONE[who]) * 255; cheeks = np.zeros((HH, W), bool); cheeks[430:950, 440:560] = True; have = np.median(out[cheeks], 0)
    for i in range(1, count + 1):
        q = label == i
        if q.sum() < 400: continue
        own = have if (q & head).sum() > q.sum() / 2 and q.sum() > 200000 else np.median(out[q], 0); own = own * 0.85 + have * 0.15; out[q] = out[q] * (want / own)
    l, t, r, b, x, y, _ = k.moves[0]; lips = lips[t:b, l:r][..., None]; part_ = out[y:y + b - t, x:x + r - l]; grey = part_ @ [.3, .6, .1]; there = lips[..., 0] > 0.6; grey = grey / grey[there].mean(); rose = np.array([196, 118, 108] if who == 'woman' else [172, 116, 101]) * (0.45 + 0.55 * grey[..., None]); share = lips * (0.75 if who == 'woman' else 0.8); out[y:y + b - t, x:x + r - l] = part_ * (1 - share) + rose * share
    # Hair under the hair.
    pairs = {p_: s_ for s_, p_ in ((s_, p_) for part in k.faces.values() for spots, pic in part for s_, p_ in zip(spots, pic))}; pic = np.array([p_ for p_ in pairs if H.base()[1][p_][0] > 0.64 and H.base()[1][p_][1] > 0.145]); spot = np.array([pairs[p_] for p_ in pic]); above = H.hairline(who, h.v[spot]); yy, xx = np.mgrid[0:1385, 0:736]; field = LinearNDInterpolator(k.spots[pic], above, fill_value=-1)(xx + 0.5, yy + 0.5); field = np.where(np.isfinite(field), field, -1)
    # Ears are bare.
    ear = LinearNDInterpolator(k.spots[pic], ears(h, spot).astype(float), fill_value=0)(xx + 0.5, yy + 0.5); rng = np.random.default_rng(9); grain = ndimage.gaussian_filter(rng.standard_normal((1385, 736)), (0.6, 3.0)); grain /= grain.std(); fine = ndimage.gaussian_filter(rng.standard_normal((1385, 736)), (0.6, 1.2)); fine /= fine.std()
    cover = np.clip((field + 0.0015 * grain + 0.0015 * fine) / 0.012, 0, 1) * np.clip(1.2 - ear * 2, 0, 1); cover = cover ** 0.8 * (0.97 if who == 'woman' else 0.93); dark = np.array([34, 27, 24]) * (1 + 0.16 * grain[..., None]); area = out[:1385, :736]; out[:1385, :736] = area * (1 - cover[..., None]) + dark * cover[..., None]
    # Beyond the edges the nearest colour goes on, further out all is one tone.
    away, idx = ndimage.distance_transform_edt(mask == 0, return_indices=True); near = out[idx[0], idx[1]]; far = np.clip((away - 10) / 10, 0, 1)[..., None]; flat = np.array(TONE[who]) * 255; out = near * (1 - far) + flat * far
    save(out / 255, f'{who}-skin_color', 90)
    # Creases and pores, read off the light and dark of the photograph.
    light = out @ [.3, .6, .1]; bump = (ndimage.gaussian_filter(light, 0.8) - ndimage.gaussian_filter(light, 5)) / 255; bump *= np.where(away < 1, 1, 0); bump[:1385, :736] *= 1 - np.clip(cover * 3, 0, 1); gx, gy = np.gradient(ndimage.gaussian_filter(bump, 0.7), axis=1), np.gradient(ndimage.gaussian_filter(bump, 0.7), axis=0); nor = np.stack([-gx * 9, gy * 9, np.ones_like(gx)], -1); nor /= np.linalg.norm(nor, axis=2, keepdims=True); save(nor * 0.5 + 0.5, f'{who}-skin_normal', 88)


def ears(h, spot):
    """Which of these spots are on an ear: they stand off from the skull."""
    v = h.v[spot]; side = np.abs(v[:, 0]); return (side > 0.0665) & (v[:, 1] > 1.44) & (v[:, 1] < 1.522) & (v[:, 2] > -0.040) & (v[:, 2] < 0.022)


def hair():
    """Strands for the hair, root at the top, thinner from left to right; below them the brows and lashes of MakeHuman's pack (CC0). Red, green, blue: how light; alpha: where there is hair."""
    import cv2
    sys.path.insert(0, os.path.join(ROOT, 'blender')); import human as H
    rng = np.random.default_rng(10); n, ss = 1024, 3; tone, alpha, side = np.zeros((n, n)), np.zeros((n, n)), np.zeros((n, n))
    for col, (count, thick, reach, wave) in enumerate(((150, 2.6, (0.90, 1.0), 2.0), (84, 2.1, (0.74, 1.0), 4.0), (34, 1.7, (0.60, 1.0), 7.0), (9, 1.5, (0.55, 1.0), 12.0))):
        w, h = 256 * ss, 752 * ss; A, T, X = np.zeros((h, w), np.float32), np.zeros((h, w), np.float32), np.zeros((h, w), np.float32); clumps = rng.uniform(24, 232, max(3, count // 9))
        for i in range(count):
            x0 = 10 + 236 * (i + rng.uniform(0, 1)) / count; to = clumps[np.argmin(np.abs(clumps - x0 + rng.normal(0, 12)))]; pull = rng.uniform(0.15, 0.75) * (0.4 if col == 0 else 1.0); a, b = rng.uniform(0, 0.07), rng.uniform(*reach); q = np.linspace(a, b, 40); g = (q - a) / (b - a); ph, fr = rng.uniform(0, 6.3), rng.uniform(0.6, 1.6)
            x = x0 + (to - x0) * pull * g ** 1.6 + wave * np.sin(ph + fr * 6.3 * g) * g; light = rng.uniform(0.55, 1.0); wd = thick * rng.uniform(0.7, 1.25)
            tilt = float(rng.uniform(-0.55, 0.55))
            for k in range(39):
                fat = max(1, int(round(wd * ss * (min(1, g[k] * 9 + 0.35) * (1 - g[k] ** 5) + 0.12)))); p, r = ((int(round(x[m] * ss)), int(round(q[m] * h))) for m in (k, k + 1))
                for layer, value in ((A, 1.0), (T, float(light * (0.82 + 0.18 * g[k]))), (X, tilt)): cv2.line(layer, p, r, value, fat)
        f = lambda z: cv2.resize(z, (256, 752), interpolation=cv2.INTER_AREA); alpha[4:756, col * 256:col * 256 + 256] = f(A); tone[4:756, col * 256:col * 256 + 256] = f(T) / np.maximum(f(A), 1e-3); side[4:756, col * 256:col * 256 + 256] = f(X)
    # Each strand is round: its two sides look two ways.
    ridge = cv2.GaussianBlur(alpha * tone, (0, 0), 0.8); gx = np.gradient(ridge, axis=1); nx = np.clip(-gx * 2.4 + side * 0.35, -0.85, 0.85)
    rgba = np.concatenate([np.repeat(tone[..., None], 3, 2), alpha[..., None]], 2)
    for who in ('woman', 'man'):
        out, nn = rgba.copy(), nx.copy(); look = H.WHO[who]; brow = Image.open(H.picture(f"eyebrows/{look['brows']}/{look['brows']}.png")).convert('RGBA'); lash = Image.open(H.picture(f"eyelashes/{look['lashes']}/{look['lashes']}.png")).convert('RGBA')
        brow = np.asarray(brow.resize((512, 256), Image.LANCZOS)) / 255.; lash = np.asarray(lash.resize((512, 256), Image.LANCZOS)) / 255.; out[768:, :512, 3] = brow[..., 3]; out[768:, 512:, 3] = lash[..., 3]; out[768:, :, :3] = 0.8; nn[760:] = 0
        # Colour goes on beyond the strands, or their edges would be pale.
        a = out[..., 3]; wide = cv2.GaussianBlur(out[..., 0] * a, (0, 0), 4) / np.maximum(cv2.GaussianBlur(a, (0, 0), 4), 1e-3); solid = np.clip(a * 3, 0, 1); out[..., :3] = (out[..., 0] * solid + np.where(wide > 0, wide, 0.75) * (1 - solid))[..., None]
        save(out, f'{who}-hair_color', 88)
    nor = np.stack([nx, np.zeros_like(nx), np.sqrt(1 - nx ** 2)], -1); save(nor * 0.5 + 0.5, 'hair_normal', 86)


def eye():
    """An eye from the front: dark brown iris, a white that is not quite white, shaded by the upper lid. From MakeHuman's (CC0)."""
    from scipy import ndimage
    sys.path.insert(0, os.path.join(ROOT, 'blender')); import human as H
    a = np.asarray(Image.open(H.picture('eyes/materials/brown_eye.png')).convert('RGB').resize((1024, 1024))).astype(float) / 255; cx, cy, r = 723, 307, 290; crop = a[cy - r:cy + r, cx - r:cx + r]; im = np.asarray(Image.fromarray((crop * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS)) / 255.
    y, x = (np.mgrid[0:512, 0:512] + 0.5) / 256 - 1; d = np.hypot(x, y); ring = 118 / 290; iris = np.clip((ring * 1.04 - d) / 0.02, 0, 1)[..., None]; light = im @ [.5, .4, .1]; brown = light[..., None] ** 0.9 * np.array([0.62, 0.40, 0.26]) * 1.05; brown = brown * (1 - 0.55 * np.clip((d - ring * 0.80) / (ring * 0.2), 0, 1))[..., None]; white = np.clip(im * np.array([0.93, 0.90, 0.88]) * 1.22, 0, 0.90) * (1 - 0.35 * np.clip((d - 0.55) / 0.45, 0, 1))[..., None]
    out = white * (1 - iris) + brown * iris; pupil = np.clip((ring * 0.33 - d) / 0.02, 0, 1)[..., None]; out = out * (1 - pupil) + 0.012 * pupil; out *= (1 - 0.45 * np.clip((-y - 0.02) / 0.42, 0, 1) - 0.10 * np.clip((y - 0.2) / 0.3, 0, 1))[..., None]
    save(np.asarray(Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS)) / 255., 'eye_color', 92)


def woman_skin(): skin('woman')
def man_skin(): skin('man')


JOBS = {'cloth': (knit, jersey, rib, cable, denim, canvas), 'skin': (woman_skin, man_skin), 'hair': (hair, eye)}

if __name__ == '__main__':
    jobs = [f for k in (sys.argv[1:] or JOBS) for f in JOBS[k]]
    with ProcessPoolExecutor(6) as pool: [r.result() for r in [pool.submit(f) for f in jobs]]
    print('drawn:', ', '.join(f.__name__ for f in jobs))
