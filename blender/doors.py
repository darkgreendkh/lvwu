"""Door leaves, centred on x, standing on y = 0, thin along z. Hung and moved by the web page (src/world/Door.ts)."""
from lib import *


def handle(x, s, mat='black-metal'):
    p = []
    for z in (-1, 1):
        p += [lathe([(0, 0), (0.024, 0), (0.024, 0.007), (0, 0.008)], (x, 1.0, z * 0.0225), mat, segs=20, rot=(90 * z, 0, 0)),
              tube([(x, 1.0, z * 0.022), (x, 1.0, z * 0.055), (x - s * 0.02, 1.0, z * 0.062), (x - s * 0.12, 1.0, z * 0.06)], 0.008, mat, smooth_path=5)]
    return p


def leaf(w, h, front):
    """Oak door: vertical boards on the front door, flat framed panels indoors."""
    p, mat = [], 'walnut' if front else 'oak'
    p.append(box((w - 0.004, h, 0.034), (0, h / 2, 0), mat, bevel=0.002, grain='y'))
    if front:
        n = 7
        for z in (-1, 1):
            for i in range(n): p.append(box((w / n - 0.004, h - 0.01, 0.012), (-w / 2 + w / n * (i + 0.5), h / 2, z * 0.018), mat, bevel=0.003, grain='y'))
    else:
        for z in (-1, 1):
            for s in (-1, 1): p.append(box((0.10, h, 0.011), (s * (w / 2 - 0.05), h / 2, z * 0.018), mat, bevel=0.002, grain='y'))
            for y, t in ((0.09, 0.18), (h * 0.44, 0.12), (h - 0.06, 0.12)): p.append(box((w - 0.2, t, 0.011), (0, y, z * 0.018), mat, bevel=0.002, grain='x'))
    return p


def slider(w, h):
    f, p = 0.062, []
    for s in (-1, 1): p.append(box((f, h, 0.045), (s * (w / 2 - f / 2), h / 2, 0), 'frame', bevel=0.004))
    for y in (f / 2, h - f / 2): p.append(box((w - 2 * f, f, 0.045), (0, y, 0), 'frame', bevel=0.004))
    for z in (-1, 1): p.append(box((0.018, 0.34, 0.022), (-w / 2 + f / 2, 1.05, z * 0.034), 'black-metal', bevel=0.005))
    p.append(box((w - 2 * f + 0.01, h - 2 * f + 0.01, 0.008), (0, h / 2, 0), 'glass', bevel=0))
    return p


def glazed(w, h, mat):
    """A slim leaf of glass with a bar across; the same from both sides and either way round."""
    f, foot, p = 0.07, 0.13, []
    for s in (-1, 1): p.append(box((f, h, 0.045), (s * (w / 2 - f / 2), h / 2, 0), mat, bevel=0.004, grain='y'))
    for y, t in ((foot / 2, foot), (0.95, 0.045), (h - f / 2, f)): p.append(box((w - 2 * f, t, 0.043), (0, y, 0), mat, bevel=0.004, grain='x'))
    p.append(box((w - 2 * f + 0.01, h - foot - f + 0.01, 0.008), (0, (h + foot - f) / 2, 0), 'glass', bevel=0))
    return p


def build():
    out = []
    for d in HOUSE['doors']:
        w, h = d['width'] - 0.01, d['height'] - 0.01
        if d['type'] == 'slider': out.append(join('slider', slider(d['width'] / 2 - 0.01, h)))
        elif d['type'] == 'double': out.append(join(d['id'], glazed(d['width'] / 2 - 0.01, h, 'frame') + handle(d['width'] / 4 - 0.04, 1, 'brass')))
        else:
            s = 1 if d['hinge'] == 'start' else -1
            if d.get('glazed'): out.append(join(d['id'], glazed(w, h, 'glasshouse-frame') + handle(s * (w / 2 - 0.035), s, 'brass')))
            else: out.append(join(d['id'], leaf(w, h, d['id'] == 'entry') + handle(s * (w / 2 - 0.065), s)))
    return out
