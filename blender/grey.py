"""A small writer for pictures of one channel: Blender itself keeps three times the same."""
import struct
import zlib

import numpy as np


def save_grey(file, a, levels=64):
    """a: rows from the top, 0..1. `levels`: as many shades as the picture is good for; fewer pack far better."""
    a = np.round(np.round(np.clip(a, 0, 1) * levels) * 255 / levels).astype(np.int16); h, w = a.shape
    left = np.pad(a, ((0, 0), (1, 0)))[:, :-1]; up = np.pad(a, ((1, 0), (0, 0)))[:-1]; corner = np.pad(a, ((1, 0), (1, 0)))[:-1, :-1]
    p = left + up - corner; pa, pb, pc = abs(p - left), abs(p - up), abs(p - corner)
    guess = np.where((pa <= pb) & (pa <= pc), left, np.where(pb <= pc, up, corner))
    ways = np.stack([a, a - left, a - up, a - (left + up) // 2, a - guess]).astype(np.uint8)
    best = np.minimum(ways, 256 - ways.astype(np.int16)).sum(2).argmin(0)
    rows = np.concatenate([best[:, None].astype(np.uint8), ways[best, np.arange(h)]], 1)
    chunk = lambda kind, data: struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    # With few shades the plain rows often pack better than any guess.
    plain = np.concatenate([np.zeros((h, 1), np.uint8), ways[0]], 1); data = min((zlib.compress(r.tobytes(), 9) for r in (rows, plain)), key=len)
    with open(file, 'wb') as f: f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>2I5B', w, h, 8, 0, 0, 0, 0)) + chunk(b'IDAT', data) + chunk(b'IEND', b''))
