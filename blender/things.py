"""Signs of life: what people leave by doors, on ledges, on the deck and the jetty."""
from furniture import *

GROUNDS = json.load(open(path('layout/grounds.json'), encoding='utf8'))


def at_place(parts, at, turn=0):
    return [move(o, at, turn) for o in flat(parts)]


def boots(at, turn=0):
    p = []
    for s, lean in ((-1, 5), (1, -8)):
        one = [tube([(0, 0.30, 0.0), (0, 0.18, 0.004), (0, 0.075, 0.0), (0, 0.058, -0.06), (0, 0.05, -0.155)], [0.058, 0.05, 0.053, 0.048, 0.036], 'rubber', segs=20, smooth_path=6),
               lathe([(0.05, 0.3015), (0, 0.3015)], (0, 0, 0), 'soot', segs=20), lathe([(0.058, 0.288), (0.061, 0.292), (0.061, 0.3), (0.05, 0.302)], (0, 0, 0), 'rubber', segs=20),
               slab((0.098, 0.016, 0.275), (0, 0.008, -0.068), 'soot', radius=0.045, bevel=0.003)]
        p += at_place(one, (s * 0.068, 0, 0.012 * s), lean)
    return at_place(p, at, turn)


def slippers(at, turn=0, mat='wool-grey'):
    p = []
    for s, lean, dz in ((-1, 9, 0), (1, -14, 0.05)):
        one = [slab((0.092, 0.014, 0.255), (0, 0.007, 0), 'linen-sand', radius=0.044, bevel=0.004, grain='z'), loft([(0.047, 0.072, 0.0), (0.0475, 0.072, 0.012), (0.042, 0.064, 0.03), (0.026, 0.044, 0.044), (0, 0, 0.049)], (0, 0.012, -0.055), mat, segs=28, power=2.2)]
        p += at_place(one, (s * 0.065, 0, dz), lean)
    return at_place(p, at, turn)


def lantern(at, h=0.34, turn=0):
    w = h * 0.42
    p = [slab((w, 0.016, w), (0, 0.014, 0), 'black-metal', radius=0.008), slab((w, 0.012, w), (0, h * 0.72, 0), 'black-metal', radius=0.008)]
    for x in (-1, 1):
        for z in (-1, 1): p += [box((0.009, h * 0.72, 0.009), (x * (w / 2 - 0.008), h * 0.36, z * (w / 2 - 0.008)), 'black-metal', bevel=0.001), lathe([(0.008, 0), (0.008, 0.007)], (x * (w / 2 - 0.015), 0, z * (w / 2 - 0.015)), 'black-metal', segs=10)]
    p += [lathe([(w * 0.5, 0), (w * 0.22, h * 0.13), (w * 0.1, h * 0.14), (w * 0.1, h * 0.17), (0, h * 0.175)], (0, h * 0.725, 0), 'black-metal', segs=4, rot=(0, 45, 0)),
          tube([(-w * 0.12, h * 0.89, 0), (-w * 0.2, h * 0.98, 0), (0, h * 1.06, 0), (w * 0.2, h * 0.98, 0), (w * 0.12, h * 0.89, 0)], 0.003, 'black-metal', segs=6, smooth_path=5),
          lathe([(0, 0), (w * 0.24, 0), (w * 0.24, h * 0.3), (w * 0.2, h * 0.305), (0, h * 0.295)], (0, 0.022, 0), 'wax', segs=24), tube([(0, h * 0.35, 0), (0.001, h * 0.39, 0)], 0.001, 'soot', segs=5)]
    return at_place(p, at, turn)


def watering_can(at, turn=0):
    p = [lathe([(0, 0), (0.098, 0), (0.1, 0.006), (0.094, 0.17), (0.098, 0.176), (0.09, 0.176), (0.088, 0.16), (0.09, 0.02), (0, 0.018)], (0, 0, 0), 'rubber', segs=36)]
    p += [tube([(0.09, 0.05, 0), (0.17, 0.11, 0), (0.25, 0.235, 0)], [0.02, 0.014, 0.011], 'rubber', segs=14, smooth_path=5), lathe([(0.011, 0), (0.034, 0.03), (0.033, 0.034), (0, 0.036)], (0.245, 0.228, 0), 'brass', segs=24, rot=(0, 0, -38))]
    p += [tube([(-0.09, 0.05, 0), (-0.16, 0.10, 0), (-0.13, 0.21, 0), (-0.03, 0.26, 0), (0.06, 0.225, 0), (0.09, 0.165, 0)], 0.007, 'rubber', segs=10, smooth_path=6)]
    return at_place(p, at, turn)


def rope_coil(at, r=0.19):
    pts = []
    for k in range(3):
        n = 5 - k
        for i in range(n * 36 + 1):
            a = 6.28318 * i / 36; t = i / (n * 36)
            q = r - 0.021 * n * (t if k % 2 == 0 else 1 - t) + 0.003 * math.sin(a * 2.3 + k)
            pts.append((q * math.cos(a), 0.011 + 0.019 * k, q * math.sin(a)))
    pts += [(r * 0.95, 0.045, 0.06), (r * 1.25, 0.012, 0.16), (r * 1.7, 0.011, 0.20), (r * 2.2, 0.011, 0.12)]
    return at_place([tube(pts, 0.0105, 'cord', segs=7)], at)


def bucket(at, turn=0):
    r, h = 0.135, 0.24
    p = [pot(r, h, (0, 0, 0), 'steel', wall=0.004, lip=0.9, foot=0.74, segs=40), lathe([(r, h - 0.01), (r + 0.006, h - 0.004), (r, h + 0.002)], (0, 0, 0), 'steel', segs=40)]
    p += [tube([(-r, h - 0.03, 0), (-r * 0.98, h - 0.05, 0.08), (0, h - 0.09, 0.155), (r * 0.98, h - 0.05, 0.08), (r, h - 0.03, 0)], 0.0035, 'black-metal', segs=6, smooth_path=6)]
    return at_place(p, at, turn)


def doormat(at, w=0.78, d=0.46):
    return at_place([slab((w, 0.016, d), (0, 0.008, 0), 'cord', radius=0.012, bevel=0.004), slab((w - 0.09, 0.004, d - 0.09), (0, 0.0165, 0), 'wicker', radius=0.006, bevel=0.001)], at)


def umbrella(foot, top):
    a, b = Vector(foot), Vector(top); q = lambda t: tuple(a.lerp(b, t))
    return [tube([q(0), q(0.07)], [0.003, 0.004], 'steel', segs=8), tube([q(0.07), q(0.12), q(0.6), q(0.8), q(0.82)], [0.009, 0.019, 0.034, 0.018, 0.012], 'linen-green', segs=14), tube([q(0.82), q(1), tuple(b + Vector((0.012, 0.035, 0.008))), tuple(b + Vector((0.045, 0.04, 0.02))), tuple(b + Vector((0.056, 0.005, 0.026)))], 0.0095, 'walnut', segs=10, smooth_path=5)]


def straw_hat():
    return [lathe([(0.0, 0.098), (0.05, 0.096), (0.075, 0.082), (0.084, 0.05), (0.09, 0.016), (0.13, 0.008), (0.172, 0.012), (0.173, 0.008), (0.13, 0.003), (0.086, 0.008), (0, 0.008)], (0, 0, 0), 'cord', segs=40, scale=(1, 1, 1.06)), lathe([(0.0915, 0.014), (0.0885, 0.036)], (0, 0, 0), 'linen-rust', segs=40, scale=(1, 1, 1.06))]


def led(w, at, along='x'):
    """A strip light in its slim channel, shining down."""
    s = lambda a, b: (a, b[0], b[1]) if along == 'x' else (b[1], b[0], a)
    x, y, z = at
    return [box(s(w, (0.009, 0.022)), (x, y, z), 'black-metal', bevel=0.001), box(s(w - 0.01, (0.003, 0.014)), (x, y - 0.0055, z), 'glow-strip', bevel=0)]


def hall():
    """By the front door, and the shelf that lights the sink corner. Layout coordinates."""
    f, wall = HOUSE['levels']['f1'], Z0
    # Coat rail over the shoe cabinet.
    p = [box((0.74, 0.085, 0.018), (-2.4, f + 1.68, wall + 0.0095), 'oak', bevel=0.004)]
    pegs = (-2.68, -2.49, -2.31, -2.12)
    for x in pegs: p.append(tube([(x, f + 1.675, wall + 0.015), (x, f + 1.69, wall + 0.075)], [0.008, 0.011], 'walnut', segs=12))
    hat = straw_hat()
    for o in hat: o.data.transform(Matrix.Translation(V(pegs[0] + 0.02, f + 1.655, wall + 0.022)) @ Matrix.Rotation(math.radians(83), 4, 'X'))
    p += hat
    bx = pegs[2]        # clear of the switches right of the rail
    p.append(cushion(0.32, 0.34, 0.07, (bx, f + 1.27, wall + 0.05), 'linen-sand', puff=1.6, slack=0.05, step=0.026, crown=0.3, seed=161))
    for dz in (0.03, 0.07): p.append(tube([(bx - 0.075, f + 1.42, wall + dz), (bx - 0.05, f + 1.58, wall + dz), (bx, f + 1.694, wall + 0.05 + (dz - 0.05) * 0.4), (bx + 0.05, f + 1.58, wall + dz), (bx + 0.075, f + 1.42, wall + dz)], 0.006, 'linen-rust', segs=8, smooth_path=5))
    p += doormat((-1.1, f, wall + 0.47)) + boots((-0.40, f, wall + 0.19), 176) + umbrella((-0.17, f + 0.004, wall + 0.15), (-0.13, f + 0.76, wall + 0.015))
    # Casing round the front door, indoors.
    y, w, h = f, 1.0, 2.15
    for e in (-1, 1): p.append(box((0.07, h + 0.065, 0.013), (-1.1 + e * (w / 2 + 0.03), y + (h + 0.065) / 2, wall + 0.006), 'oak', bevel=0.003, grain='y'))
    p.append(box((w - 0.01, 0.07, 0.013), (-1.1, y + h + 0.03, wall + 0.006), 'oak', bevel=0.003))
    # Shelf right of the sink window, at the height of the open shelves round the corner.
    y, x0, x1 = f + 1.55, 2.80, HX0 - 0.01
    p += [box((x1 - x0, 0.032, 0.2), ((x0 + x1) / 2, y, wall + 0.1), 'oak', bevel=0.004)] + [box((0.02, 0.09, 0.15), (x, y - 0.06, wall + 0.075), 'black-metal') for x in (x0 + 0.12, x1 - 0.12)]
    p += led(x1 - x0 - 0.34, ((x0 + x1) / 2, y - 0.021, wall + 0.14))
    top = y + 0.016
    p += [pot(0.07, 0.055, (2.96, top + i * 0.02, wall + 0.1), 'ceramic', foot=0.5) for i in range(3)]
    p += pot_plant((3.20, top, wall + 0.1), 0.05, 0.085, seed=71, n=20, reach=0.15)
    for i, (t, k, r) in enumerate(((0.03, 6, 92), (0.024, 2, 83), (0.028, 9, 97))): p += book((3.44, top + (0, 0.03, 0.054)[i], wall + 0.1), 0.17 - 0.008 * i, 0.22 - 0.012 * i, t, BOOK[k], rot=(0, r, 0))
    for i, (r, k) in enumerate(((0.045, 0.14), (0.04, 0.10))): p += [lathe([(0, 0), (r, 0), (r + 0.002, 0.004), (r + 0.002, k), (0, k)], (3.70 + i * 0.12, top, wall + 0.1), 'ceramic-dark' if i else 'ceramic', segs=28), lathe([(r, 0), (r + 0.001, 0.016), (0, 0.018)], (3.70 + i * 0.12, top + k, wall + 0.1), 'oak', segs=28)]
    return p


def upstairs_things():
    """Room -> parts, layout coordinates."""
    f = HOUSE['levels']['f2']
    # A picture ledge along the corridor's south wall.
    y, z = f + 1.22, 0.60
    ledge = [box((1.7, 0.02, 0.095), (2.95, y, z - 0.048), 'oak', bevel=0.003), box((1.7, 0.035, 0.012), (2.95, y + 0.012, z - 0.09), 'oak', bevel=0.003)]
    top = y + 0.01
    for x, w, h, bands, seed in ((2.36, 0.30, 0.38, WARM_BANDS, 21), (2.66, 0.23, 0.29, BLUE_HILLS, 22), (3.52, 0.34, 0.27, BLUE_HILLS, 24)): ledge += picture((x, top, z - 0.062), w, h, bands, lean=8, turn=0, seed=seed)
    ledge += vase_with_sprigs((2.96, top, z - 0.047), r=0.035, h=0.13, n=4, seed=44, height=0.24)
    for i, (k, r) in enumerate(((3, 90), (7, 90))): ledge += book((3.19, top + i * 0.022, z - 0.047), 0.08 - 0.006 * i, 0.15 - 0.012 * i, 0.022, BOOK[k], rot=(0, r, 0))
    study = []
    for i, (bw, bh, t, k, r) in enumerate(((0.21, 0.29, 0.032, 5, 84), (0.19, 0.27, 0.026, 11, 97), (0.17, 0.24, 0.03, 2, 88), (0.15, 0.22, 0.02, 8, 74))): study += book((X1 - 0.27, f + (0, 0.032, 0.058, 0.088)[i], 3.2), bw, bh, t, BOOK[k], rot=(0, r, 0))
    study += mug((X1 - 0.28, f + 0.108, 3.2), 'ceramic', turn=120)
    return {'landing': ledge, 'study': study, 'bed': slippers((-2.24, f + 0.02, -2.72), 84), 'bath': []}


WARM_BANDS = [(.70, .62, .50), (.60, .44, .31), (.44, .27, .17), (.27, .16, .11), (.14, .09, .07)]


def terrace_things():
    f = HOUSE['levels']['f3']
    return join('terrace-things', flat([watering_can((3.9, f, -0.62), 200), lantern((-0.52, f, 2.15), 0.36, 12), slippers((-1.42, f, 2.86), 172, 'linen-rust'), lantern((-2.62, f, -2.95), 0.28, 30)]))


def yard():
    """Porch, deck and jetty: one object for what just stands there, one each for the pots and the seat cushion."""
    deck, jetty = HOUSE['levels']['f1'], next(p for p in GROUNDS['platforms'] if p['id'] == 'jetty')['max'][1]
    p = [doormat((-1.1, deck, OZ0 - 0.42)), lantern((-0.36, deck, OZ0 - 0.24), 0.36, 8), boots((-1.86, deck, OZ0 - 0.24), 168), lantern((1.72, deck, 4.24), 0.40, -10), slippers((-1.62, deck, 4.34), 10, 'linen-green'),
         rope_coil((2.42, jetty, 21.3)), bucket((3.62, jetty, 21.9), 35), lantern((3.64, jetty, 22.45), 0.3, 20)]
    out = [join('yard', flat(p))]
    for k, seed in (('deck-pot-w', 91), ('deck-pot-e', 97)):
        i = ITEMS[k]; w, h, _ = i['size']
        out.append(join(k, pot_plant((0, 0, 0), w / 2 - 0.01, h, seed=seed, n=46, reach=0.62), i['base'], i['rotY']))
    x, z = GROUNDS['jettySeat']['pos']
    out.append(join('jetty-end', [cushion(0.5, 0.07, 0.5, (0, 0.034, 0), 'linen-rust', puff=1.8, slack=0.04, step=0.03, crown=0.35, seed=171)], (x, jetty, z), 0.05))
    return out
