"""Sky photos for the scenes in layout/scenes.json -> build/sky/<sky>.hdr, packed in public/assets/sky. Usage: prepare_sky.py [scene ...]
Clear skies lose their sun disc (the game's own sun replaces it) and are turned so the glow sits where that sun stands.
A moonlit sky is the same blue sky, only far darker: night scenes use the day photos, dimmed by `gain`, paler, with the Milky Way added.
Moon and stars are drawn by the game (src/outdoors/nightsky.ts)."""
import json, os, sys
import cv2, numpy as np
import pack

scenes = json.load(open('layout/scenes.json'))
os.makedirs('public/assets/sky', exist_ok=True); os.makedirs('build/sky', exist_ok=True)


def fbm(p, seed, octaves=5):
    """Soft noise over points on the unit sphere, about 0..1."""
    r = np.random.default_rng(seed); out = 0; total = 0
    for o in range(octaves):
        n = 48; g = r.random((n, n, n), np.float32); q = p * 2.6 * 2 ** o + 40.0
        i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f); v = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                    v = v + w * g[(i[..., 0] + dx) % n, (i[..., 1] + dy) % n, (i[..., 2] + dz) % n]
        out = out + v / 2 ** o; total += 1 / 2 ** o
    return out / total


def milky_way(h, w):
    """Glow of the band of stars, r, g, b. It rises in the west-south-west, clear of the moon, and passes overhead."""
    lat = (0.5 - (np.arange(h) + 0.5) / h) * np.pi; lon = ((np.arange(w) + 0.5) / w - 0.5) * 2 * np.pi
    d = np.stack(np.broadcast_arrays(np.cos(lat)[:, None] * np.cos(lon), np.sin(lat)[:, None], np.cos(lat)[:, None] * np.sin(lon)), -1).astype(np.float32)
    # The band's plane holds these two directions (x east, y up, z south); its core lies along the first.
    core = np.array([-0.86, 0.33, 0.38]); core /= np.linalg.norm(core); up = np.array([0.10, 0.95, -0.30]); up -= core * up.dot(core); up /= np.linalg.norm(up)
    b = d @ np.cross(core, up).astype(np.float32); near = d @ core.astype(np.float32)
    cloud = fbm(d * 1.4, 11, 6); lanes = fbm(d * 2.6, 12, 6)
    wide = 0.13 + 0.09 * np.clip(near, 0, 1) ** 3
    glow = np.exp(-(b / wide) ** 2) * (0.30 + 1.9 * np.clip(cloud - 0.36, 0, 1)) * (0.40 + 0.45 * np.clip(near, 0, 1) ** 2)
    # Dust along the middle.
    dust = np.exp(-((b + (cloud - 0.5) * 0.10) / 0.045) ** 2) * np.clip((lanes - 0.40) * 5, 0, 1)
    glow = glow * (1 - 0.75 * dust)
    warm = np.clip(near, 0, 1)[..., None] ** 2
    low = np.clip(np.sin(lat)[:, None] / 0.30, 0, 1)
    return (glow * low)[..., None] * (np.array([0.80, 0.90, 1.12]) * (1 - warm) + np.array([0.90, 0.93, 1.02]) * warm)


LUM = np.array([0.0722, 0.7152, 0.2126], np.float32)


def low_sun(c):
    """An evening or morning sky: the bare air reckoned by Blender (blender/sky_air.py), under clouds shaped like those of a photo but lit anew,
    from the side and from below, by the sun that stands low. b, g, r."""
    h, w = 2048, 4096
    air = cv2.resize(cv2.imread(f"build/air/{c['sky']}.hdr", cv2.IMREAD_UNCHANGED), (w, h), interpolation=cv2.INTER_CUBIC)
    lum = air @ LUM; lum = np.minimum(lum, np.percentile(lum[:h // 2], 99.6))
    air = air / np.maximum(air @ LUM, 1e-6)[..., None] * lum[..., None]
    az = np.radians(c['sun']['azimuthDeg']); want = np.arctan2(-np.cos(az), np.sin(az)) / (2 * np.pi) + 0.5
    air = np.roll(air, int(round(want * w - np.argmax(cv2.GaussianBlur(lum, (0, 0), 20)[:h // 2].max(0)))), 1)
    # Scaled to the light it is to give on open ground.
    lat = (0.5 - (np.arange(h) + 0.5) / h) * np.pi; lon = ((np.arange(w) + 0.5) / w - 0.5) * 2 * np.pi
    share = np.where(lat > 0, np.cos(lat) * np.sin(lat), 0)
    air *= c['air']['light'] / ((air.mean(1) * share[:, None]).sum(0) / share.sum() @ LUM)
    el = np.radians(max(3, c['air'].get('sunAt', c['sun']['elevationDeg'])))
    off = np.degrees(np.arccos(np.clip(np.sin(lat)[:, None] * np.sin(el) + np.cos(lat)[:, None] * np.cos(el) * np.cos(lon - (want - 0.5) * 2 * np.pi), -1, 1))).astype(np.float32)
    photo = cv2.imread(f"assets/raw/{c['photo']}/{c['photo']}_4k.hdr", cv2.IMREAD_UNCHANGED); photo = cv2.resize(photo, (w, h), interpolation=cv2.INTER_AREA) if photo.shape[1] != w else photo
    photo = np.roll(photo, round(c['clouds']['turn'] / 360 * w), 1)
    # The photo's own sun: a gap in the clouds takes its place.
    pl = photo @ LUM; ys, xs = np.nonzero(pl > pl.max() * 0.3); plat, plon = lat[int(ys.mean())], lon[int(np.median(xs))]
    hole = np.degrees(np.arccos(np.clip(np.sin(lat)[:, None] * np.sin(plat) + np.cos(lat)[:, None] * np.cos(plat) * np.cos(lon - plon), -1, 1))).astype(np.float32)
    # A cloud is whiter than the clear air round about it; near the photo's own sun everything is white, so compare with what is close by.
    small = cv2.resize(photo, (1024, 512), interpolation=cv2.INTER_AREA)
    white = np.minimum(photo[..., 2] / np.maximum(photo[..., 0], 1e-4), 1.1); low = np.minimum(small[..., 2] / np.maximum(small[..., 0], 1e-4), 1.1)
    wide = lambda a, f: cv2.resize(f(np.tile(a, (1, 3)))[:, 1024:2048], (w, h), interpolation=cv2.INTER_CUBIC)
    clear = wide(low, lambda a: cv2.GaussianBlur(cv2.erode(cv2.GaussianBlur(a, (0, 0), 2), np.ones((61, 61))), (0, 0), 24))
    thick = np.clip((white - clear - 0.05) / 0.30, 0, 1); thick = thick * thick * (3 - 2 * thick)
    pl = np.log(np.maximum(photo @ LUM, 1e-4)); mean = wide(cv2.resize(pl, (1024, 512), interpolation=cv2.INTER_AREA), lambda a: cv2.GaussianBlur(a, (0, 0), 14)); body = np.clip((pl - mean) / 0.8, -1, 1)
    up = np.degrees(lat)[:, None]
    a = thick * c['clouds']['amount'] * np.clip((up - 1) / 6, 0, 1) * np.clip((hole + 1.5 * body - 2.5) / 3, 0, 1)
    # Toward the sun gold, farther round rose, away from it the colour of the dimming air. Thin edges shine, thick middles stay grey-violet.
    toward = np.exp(-(off / 38) ** 1.4)[..., None]; round_ = np.exp(-(off / 95) ** 2)[..., None]
    sun = np.array(c['sun']['color'], np.float32)[::-1]; base = c['air']['light'] * 2.1
    lit = (np.array([0.44, 0.46, 0.74], np.float32) * (1 - round_) + round_ * (sun * 0.8 + np.array([0.34, 0.14, 0.14], np.float32)) * 1.6 + toward * sun * 3.4) * base
    shade = (np.array([0.46, 0.33, 0.37], np.float32) * 0.85 + 0.5 * toward * sun) * base
    edge = np.clip(0.62 + 0.65 * body - 0.55 * np.clip(thick - 0.55, 0, 1), 0, 1)[..., None]
    cloud = shade * (1 - edge) + lit * edge
    a = a[..., None]
    return (air * (1 - a) + cloud * a).astype(np.float32)


for name in sys.argv[1:] or scenes:
    c = scenes[name]
    im = low_sun(c) if 'air' in c else cv2.imread(f"assets/raw/{c['photo']}/{c['photo']}_4k.hdr", cv2.IMREAD_UNCHANGED)
    h, w, _ = im.shape
    if c['sun']['intensity'] and 'air' not in c:
        lum = im @ np.array([0.0722, 0.7152, 0.2126], np.float32)
        ys, xs = np.where(lum > lum.max() * 0.3)
        az = np.radians(c['sun']['azimuthDeg'])
        want = np.arctan2(-np.cos(az), np.sin(az)) / (2 * np.pi) + 0.5
        im = np.roll(im, int(round(want * w - xs.mean())), 1)
        lum = np.roll(lum, int(round(want * w - xs.mean())), 1)
        im *= np.minimum(1, 4.0 / np.maximum(lum, 1e-6))[..., None]
        # A photo taken under a much higher sun: draw the whole sky down so its glow meets this one. Only for skies without clouds, which would stretch.
        if c.get('lower'):
            was, now = 90 - ys.mean() / h * 180, c['sun']['elevationDeg']
            up = 90 - (np.arange(h) + 0.5) / h * 180
            bend = np.log(was / 90) / np.log(now / 90)
            src = np.where(up > 0, 90 * (np.maximum(up, 0) / 90) ** bend, up)
            im = cv2.remap(im, np.tile(np.arange(w, dtype=np.float32), (h, 1)), np.tile(((90 - src) / 180 * h - 0.5).astype(np.float32)[:, None], (1, w)), cv2.INTER_LINEAR)
            print(f'  glow from {was:.0f} down to {now} degrees')
    if c.get('night'):
        im = cv2.resize(im, (2048, 1024), interpolation=cv2.INTER_AREA); h, w, _ = im.shape
        lum = (im @ np.array([0.0722, 0.7152, 0.2126], np.float32))[..., None]
        # The moon's glow is gentler than the sun's.
        if c['sun']['intensity']: im = im / np.maximum(lum, 1e-6) * np.where(lum > 0.9, 0.9 + (lum - 0.9) / (1 + (lum - 0.9) / 0.8), lum); lum = (im @ np.array([0.0722, 0.7152, 0.2126], np.float32))[..., None]
        im = im * 0.45 + lum * 0.55
        if c['sun']['intensity']:
            # Where the sun's disc was cut out: one smooth glow, for the moon to stand in.
            lat = (0.5 - (np.arange(h) + 0.5) / h) * np.pi; lon = ((np.arange(w) + 0.5) / w - 0.5) * 2 * np.pi; el = np.radians(c['sun']['elevationDeg'])
            off = np.degrees(np.arccos(np.clip(np.sin(lat)[:, None] * np.sin(el) + np.cos(lat)[:, None] * np.cos(el) * np.cos(lon - (want - 0.5) * 2 * np.pi), -1, 1)))
            soft = cv2.GaussianBlur(im, (0, 0), 14); k = np.clip((9 - off) / 6, 0, 1)[..., None]; k = k * k * (3 - 2 * k)
            im = im * (1 - k) + soft * (1 + 0.5 * np.exp(-(off / 2.5) ** 2))[..., None] * k
    # Overcast skies may be turned, so that two scenes can share a photo; `gain` (one number or r, g, b) brings a photo to the brightness of the others.
    if c.get('turn'): im = np.roll(im, round(c['turn'] / 360 * w), 1)
    if c.get('gain'): im = im * np.broadcast_to(np.array(c['gain'], np.float32), 3)[::-1]
    if c.get('milkyway'): im = im + (milky_way(h, w) * c['milkyway'])[..., ::-1].astype(np.float32)
    # Falling snow hides the clouds: the same light, evened out.
    if c.get('flat'):
        rows = im[:h // 2]; soft = cv2.GaussianBlur(np.tile(rows, (1, 3, 1)), (0, 0), h * 0.06)[:, w:2 * w]
        lum = (soft @ np.array([0.0722, 0.7152, 0.2126], np.float32))[..., None]
        even = np.repeat(lum * (1 - c['flat']) + lum.mean() * c['flat'], 3, 2) * np.array([1.16, 1.0, 0.88] if c.get('night') else [1.05, 1.0, 0.965], np.float32)
        im[:h // 2] = rows * (1 - c['flat']) + even * c['flat']
    # Below the horizon: the lit ground, for light bounced up onto things.
    ground = np.array(c['below'][::-1], np.float32)
    k = np.clip((np.arange(h) - h / 2 + 6) / 24, 0, 1)[:, None, None]
    im = (im * (1 - k) + ground * k).astype(np.float32)
    # Clouds without sun have no fine edges.
    if not c['sun']['intensity'] and not c.get('night'): im = cv2.resize(im, (2048, 1024), interpolation=cv2.INTER_AREA)
    file = f"build/sky/{c['sky']}.hdr"
    cv2.imwrite(file, im); pack.pack_sky(file)
    lat = np.pi * (np.arange(len(im)) + 0.5) / len(im); share = (np.sin(lat) * np.maximum(np.cos(lat), 0))[:, None]
    print('  light on open ground', ((im.mean(1) * share).sum(0) / share.sum())[::-1].round(3))
    print(name, round(os.path.getsize(file) / 1e6, 1), 'MB', im.max(), 'horizon', im[int(im.shape[0] * 0.46):int(im.shape[0] * 0.495)].mean((0, 1))[::-1].round(3))
