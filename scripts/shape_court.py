"""Shapes the hillside between the court and the wood above it: one soft slope, with the way up laid into it.
node scripts/export-layout.mjs bare   -> build/bare.json, the land as it was;   python scripts/shape_court.py   -> layout/court-ground.json"""
import json
import numpy as np
from scipy.sparse import diags, kron, identity
from scipy.sparse.linalg import spsolve

COURT = json.load(open('layout/court.json')); BARE = json.load(open('build/bare.json')); Y = COURT['level']
ease = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
wob = lambda x, z, s: np.sin(x * 1.3 * s + 1) * np.cos(z * 1.1 * s + .4) * .5 + np.sin((x + z) * 2.3 * s) * .3 + np.sin((x - 2 * z) * .7 * s + 2) * .2


def nearest(line, x, z):
    """How far off the line is, and how high it is there."""
    best, high = np.full(x.shape, 99.0), np.zeros(x.shape)
    for (ax, az, ay), (bx, bz, by) in zip(line, line[1:]):
        dx, dz = bx - ax, bz - az; t = np.clip(((x - ax) * dx + (z - az) * dz) / max(1e-9, dx * dx + dz * dz), 0, 1); d = np.hypot(x - ax - t * dx, z - az - t * dz); near = d < best; best = np.where(near, d, best); high = np.where(near, ay + (by - ay) * t, high)
    return best, high


n, m, st = BARE['nx'], BARE['nz'], BARE['step']; x, z = np.meshgrid(BARE['x0'] + st * np.arange(n), BARE['z0'] + st * np.arange(m)); now = np.array(BARE['heights']).reshape(m, n)
p = COURT['plan']; court = np.hypot(np.maximum(np.abs(x - p['at'][0]) - p['half'][0], 0), np.maximum(np.abs(z - p['at'][1]) - p['half'][1], 0)) - p['round']
top = -32.8 + 5.3 * ease(-3.5, 4.5, x)          # above this the land stays: the plateau of the bamboo and the tea house
free = (court > 0) & (z > top) & (np.abs(x - .3) < 17.2 - 1.6 * ease(-26, -33, z)) & (z < -7.0); level = (court <= 0) & (z < -7.0)
away, high = nearest([q for q in BARE['main'] if q[1] > -33], x, z); way = free & (away < .80) & (z < -18.7)
bend = lambda k: diags([1, -2, 1], [-1, 0, 1], shape=(k, k)); lean = lambda k: diags([-1, 1], [0, 1], shape=(k - 1, k))
L = kron(identity(m), bend(n)) + kron(bend(m), identity(n)); G = [kron(identity(m), lean(n)), kron(lean(m), identity(n))]
w = np.where(free, 0.0, 1e4) + np.where(way, 30.0, 0); goal = np.where(level, Y, now); goal = np.where(way, high, goal)
h = spsolve((L.T @ L + .035 * sum(g.T @ g for g in G) + diags(w.ravel())).tocsc(), (w * goal).ravel()).reshape(m, n)
h = np.where(free, np.maximum(h + (.10 * wob(x, z, .55) + .04 * wob(z, x, 1.3)) * ease(.8, 2.2, away) * ease(.3, 2.5, court) * ease(0, 2.0, z - top), Y - .02), goal)
json.dump({k: BARE[k] for k in ('x0', 'z0', 'step', 'nx', 'nz')} | {'heights': [round(float(v), 3) for v in h.ravel()]}, open('layout/court-ground.json', 'w'), separators=(',', ':'))
s = np.degrees(np.arctan(np.hypot(*np.gradient(h, st)))); line = np.array([q for q in BARE['main'] if q[1] > -31.5]); run = np.hypot(*np.diff(line[:, :2], axis=0).T); up = np.degrees(np.arctan2(np.diff(line[:, 2]), run))
print('slope: steepest', round(float(s[free].max()), 1), 'over 40:', round(float((s[free] > 40).mean()), 3), '| way', round(run.sum(), 1), 'm, steepest', round(up.max(), 1), '| off the way by', round(float(np.abs(h - high)[way].max()), 3), '| rim', round(float(np.abs(h - now)[[0, 1, -1]].max()), 3), round(float(np.abs(h - now)[:, [0, 1, 2, -3, -2, -1]].max()), 3))
