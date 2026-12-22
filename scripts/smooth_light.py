"""Averages baked light between texels that are close in the room and face the same way, wherever they sit in the light texture.
Removes grain and the seams between patches. Usage: smooth_light.py <in.npz> <out.npy> (called by blender/bake.py)"""
import sys
import numpy as np
from scipy.spatial import cKDTree

d = np.load(sys.argv[1])
light, pos, nor = d['light'], d['pos'], d['nor']
size = light.shape[0]
mask = light.sum(2) > 0
nor = nor * 2 - 1
nor /= np.maximum(np.linalg.norm(nor, axis=2, keepdims=True), 1e-6)
# 5 cm apart counts as much as facing 30 degrees away.
key = np.concatenate([pos[mask] / 0.05, nor[mask] * 2], 1).astype(np.float32)
val = light[mask]
# A few extreme samples must not colour their whole neighbourhood.
lum = val.mean(1, keepdims=True)
val = val * np.minimum(1, np.percentile(lum, 99.7) / np.maximum(lum, 1e-6))
dist, idx = cKDTree(key, balanced_tree=False, compact_nodes=False).query(key, k=24, distance_upper_bound=1.6, workers=-1)
w = np.where(np.isfinite(dist), np.exp(-dist ** 2 * 1.2), 0).astype(np.float32)
idx = np.where(np.isfinite(dist), idx, 0)
w /= w.sum(1, keepdims=True)
# Repeating the small step reaches about 10 cm while still respecting corners.
for _ in range(4): val = np.einsum('nkc,nk->nc', val[idx], w)
light[mask] = val
np.save(sys.argv[2], light.astype(np.float32))
print('smoothed', mask.sum(), 'texels, neighbours used', round(float((w > 0).sum(1).mean()), 1))
