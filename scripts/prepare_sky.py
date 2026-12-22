"""The sky photo with its sun disc taken out (the game's own sun replaces it), turned so the glow sits where layout/config put the sun."""
import json, os
import cv2, numpy as np

os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
name = 'kloofendal_48d_partly_cloudy_puresky'
im = cv2.imread(f'assets/raw/{name}/{name}_4k.hdr', cv2.IMREAD_UNCHANGED)
h, w, _ = im.shape
lum = im @ np.array([0.0722, 0.7152, 0.2126], np.float32)
xs = np.where(lum > lum.max() * 0.3)[1]
az = np.radians(json.load(open('build/layout.json'))['sun']['azimuthDeg'])
want = np.arctan2(-np.cos(az), np.sin(az)) / (2 * np.pi) + 0.5
im = np.roll(im, int(round(want * w - xs.mean())), 1)
lum = np.roll(lum, int(round(want * w - xs.mean())), 1)
cap = 4.0
im *= np.minimum(1, cap / np.maximum(lum, 1e-6))[..., None]
# Below the horizon: sunlit grass and woods, for light bounced up onto things.
ground = np.array([0.075, 0.17, 0.13], np.float32)
k = np.clip((np.arange(h) - h / 2 + 6) / 24, 0, 1)[:, None, None]
im = (im * (1 - k) + ground * k).astype(np.float32)
os.makedirs('public/assets/sky', exist_ok=True)
cv2.imwrite('public/assets/sky/sky.hdr', im)
print(os.path.getsize('public/assets/sky/sky.hdr') / 1e6, 'MB', im.max())
