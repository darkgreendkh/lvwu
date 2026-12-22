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
        xs = np.where(lum > lum.max() * 0.3)[1]
        az = np.radians(c['sun']['azimuthDeg'])
        want = np.arctan2(-np.cos(az), np.sin(az)) / (2 * np.pi) + 0.5
        im = np.roll(im, int(round(want * w - xs.mean())), 1)
        lum = np.roll(lum, int(round(want * w - xs.mean())), 1)
        im *= np.minimum(1, 4.0 / np.maximum(lum, 1e-6))[..., None]
    # Below the horizon: the lit ground, for light bounced up onto things.
    ground = np.array(c['below'][::-1], np.float32)
    k = np.clip((np.arange(h) - h / 2 + 6) / 24, 0, 1)[:, None, None]
    im = (im * (1 - k) + ground * k).astype(np.float32)
    # Clouds without sun have no fine edges.
    if not c['sun']['intensity']: im = cv2.resize(im, (2048, 1024), interpolation=cv2.INTER_AREA)
    file = f"public/assets/sky/{c['sky']}.hdr"
    cv2.imwrite(file, im)
    print(name, round(os.path.getsize(file) / 1e6, 1), 'MB', im.max(), 'horizon', im[int(im.shape[0] * 0.46):int(im.shape[0] * 0.495)].mean((0, 1))[::-1].round(3))
