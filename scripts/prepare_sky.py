"""Sky photos for the scenes in layout/scenes.json -> public/assets/sky/<sky>.hdr. Usage: prepare_sky.py [scene ...]
Clear skies lose their sun disc (the game's own sun replaces it) and are turned so the glow sits where that sun stands."""
import json, os, sys
import cv2, numpy as np

scenes = json.load(open('layout/scenes.json'))
os.makedirs('public/assets/sky', exist_ok=True)
for name in sys.argv[1:] or scenes:
    c = scenes[name]
    im = cv2.imread(f"assets/raw/{c['photo']}/{c['photo']}_4k.hdr", cv2.IMREAD_UNCHANGED)
    h, w, _ = im.shape
    if c['sun']['intensity']:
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
    # Overcast skies may be turned, so that two scenes can share a photo; `gain` (one number or r, g, b) brings a photo to the brightness of the others.
    if c.get('turn'): im = np.roll(im, round(c['turn'] / 360 * w), 1)
    if c.get('gain'): im = im * np.broadcast_to(np.array(c['gain'], np.float32), 3)[::-1]
    # Falling snow hides the clouds: the same light, evened out.
    if c.get('flat'):
        rows = im[:h // 2]; soft = cv2.GaussianBlur(np.tile(rows, (1, 3, 1)), (0, 0), h * 0.06)[:, w:2 * w]
        lum = (soft @ np.array([0.0722, 0.7152, 0.2126], np.float32))[..., None]
        even = np.repeat(lum * (1 - c['flat']) + lum.mean() * c['flat'], 3, 2) * np.array([1.05, 1.0, 0.965], np.float32)
        im[:h // 2] = rows * (1 - c['flat']) + even * c['flat']
    # Below the horizon: the lit ground, for light bounced up onto things.
    ground = np.array(c['below'][::-1], np.float32)
    k = np.clip((np.arange(h) - h / 2 + 6) / 24, 0, 1)[:, None, None]
    im = (im * (1 - k) + ground * k).astype(np.float32)
    # Clouds without sun have no fine edges.
    if not c['sun']['intensity']: im = cv2.resize(im, (2048, 1024), interpolation=cv2.INTER_AREA)
    file = f"public/assets/sky/{c['sky']}.hdr"
    cv2.imwrite(file, im)
    lat = np.pi * (np.arange(len(im)) + 0.5) / len(im); share = (np.sin(lat) * np.maximum(np.cos(lat), 0))[:, None]
    print('  light on open ground', ((im.mean(1) * share).sum(0) / share.sum())[::-1].round(3))
    print(name, round(os.path.getsize(file) / 1e6, 1), 'MB', im.max(), 'horizon', im[int(im.shape[0] * 0.46):int(im.shape[0] * 0.495)].mean((0, 1))[::-1].round(3))
