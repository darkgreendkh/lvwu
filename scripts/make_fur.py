"""Draws the picture for the cat's long hair: four locks side by side, roots on top, single hairs with gaps between them -> public/assets/house/cat-hair.webp"""
import numpy as np
from PIL import Image

W, H = 1024, 512; r = np.random.default_rng(4); alpha = np.zeros((H, W), np.float32); grey = np.full((H, W), .7, np.float32); y = np.arange(H) / (H - 1); X = np.arange(W) + .5
for k in range(4):
    for _ in range(70):
        # A hair starts anywhere across the lock and leans toward its tip.
        u = r.uniform(-1, 1); long = r.uniform(.55, 1) * (1 - .25 * u * u); tip = u * r.uniform(.15, .55) + r.normal(0, .10); bend = r.normal(0, .10); t = np.minimum(1, y / long)
        c = (k + .5) * W / 4 + (u * (1 - t) + tip * t + bend * np.sin(t * 3.1)) * W / 4 * .44; w = (1.9 * (1 - t) ** .6 + .35) * (y < long); g = r.uniform(.55, 1.0)
        for row in range(int(H * long)):
            x0, x1 = int(max(k * W / 4 + 3, c[row] - 4)), int(min((k + 1) * W / 4 - 3, c[row] + 5))
            if x1 <= x0: continue
            d = np.clip(w[row] + .5 - abs(X[x0:x1] - c[row]), 0, 1); grey[row, x0:x1] = grey[row, x0:x1] * (1 - d) + g * d; alpha[row, x0:x1] = np.maximum(alpha[row, x0:x1], d)
Image.fromarray((np.stack([grey, grey, grey, alpha], 2) * 255).astype(np.uint8), 'RGBA').save('public/assets/house/cat-hair.webp', lossless=True, exact=True)
