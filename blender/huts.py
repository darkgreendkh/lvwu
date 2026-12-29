"""The two small houses of the hill: the tea house in the bamboo and the bath hut by the hot spring. Posts on field stones, walls of boards below and lime above, slatted windows, roofs of small grey tiles.
Each is made about its own middle (x to the right as one stands before it, y up from the ground, z toward its front) and set down by `hill.py`. Sizes come from layout/hill.json, and src/layout/hill.ts collides with the same."""
from hillkit import *

SPRING, TEA, HUT = HILL['spring'], HILL['tea'], HILL['hut']
C, PALE, DARK = 'cedar', 'cedar-pale', 'cedar-smoked'


# ---------------------------------------------------------------- walls and roofs

def lit(parts, x0, x1, y0, y1, z, face=1, clear=False):
    """Everything in an upright plane takes the light of one card before it (`face`: toward +z or -z). `clear`: light still passes, where there is an opening behind."""
    p = one_light(parts, (x0 if face > 0 else x1, y0, z), ((x1 - x0) * face, 0, 0), (0, y1 - y0, 0))
    if clear: p[-1].data.materials[0] = material('card-clear')
    return p


def boarding(x0, x1, y0, y1, z, face=1, mat=DARK, wide=.17, batten=True):
    """Upright boards with a strip over every joint, on the `face` side of the plane z."""
    n = max(1, round((x1 - x0) / wide)); w = (x1 - x0) / n; h = y1 - y0
    p = [box((w - .004, h, .016), (x0 + w * (i + .5), (y0 + y1) / 2, z + face * .008), mat, bevel=0, grain='y') for i in range(n)]
    if batten: p += [box((.026, h, .014), (x0 + w * i, (y0 + y1) / 2, z + face * .022), mat, bevel=0, grain='y') for i in range(n + 1)]
    return lit(p, x0, x1, y0, y1, z + face * .032, face)


def wall(x0, x1, y0, y1, hole=None, t=.07, mat='lime'):
    """Lime on both sides, with one opening (x0, x1, y0, y1) in it."""
    if not hole: return [box((x1 - x0, y1 - y0, t), ((x0 + x1) / 2, (y0 + y1) / 2, 0), mat, bevel=0)]
    # Its edges draw back behind the frame that lines the opening.
    a, b, c, d = hole[0] - .008, hole[1] + .008, hole[2] - .008, hole[3] + .008; return [box((q1 - q0, r1 - r0, t), ((q0 + q1) / 2, (r0 + r1) / 2, 0), mat, bevel=0) for q0, q1, r0, r1 in ((x0, a, y0, y1), (b, x1, y0, y1), (a, b, y0, c), (a, b, d, y1)) if q1 - q0 > .005 and r1 - r0 > .005]


def frame(x0, x1, y0, y1, deep=.12, wide=.045, mat=C, sill=.03):
    """Round an opening; the sill reaches out a little."""
    p = [box((wide, y1 - y0 + 2 * wide, deep), (x, (y0 + y1) / 2, 0), mat, bevel=.004, grain='y') for x in (x0 - wide / 2, x1 + wide / 2)]
    return p + [box((x1 - x0, wide, deep), ((x0 + x1) / 2, y1 + wide / 2, 0), mat, bevel=.004, grain='x'), box((x1 - x0 + 2 * wide + 2 * sill, wide, deep + 2 * sill), ((x0 + x1) / 2, y0 - wide / 2, 0), mat, bevel=.005, grain='x')]


def slats(x0, x1, y0, y1, z=.02, pitch=.062, mat=C):
    """Upright bars before a window, one rail across behind them."""
    n = round((x1 - x0) / pitch); p = [box((.024, y1 - y0, .030), (x0 + (x1 - x0) * i / n, (y0 + y1) / 2, z), mat, bevel=0, grain='y') for i in range(1, n)] + [box((x1 - x0, .026, .014), ((x0 + x1) / 2, (y0 + y1) / 2, z - .022), mat, bevel=0, grain='x')]
    return lit(p, x0, x1, y0, y1, z + .022, 1, clear=True)


class Shed:
    """A roof with two sides over a rectangle 2A by 2B, its ridge along x over z = `mid`."""
    def __init__(s, A, B, eave, rise, small, mid=0.0): s.A, s.B, s.eave, s.rise, s.small, s.mid = A, B, eave, rise, small, mid
    def y(s, z): t = 1 - abs(z - s.mid) / s.B; return s.eave + s.rise * (.60 * t + .40 * t * t)
    def under(s, z): return s.y(z) - .085                                   # the boards
    def rafters(s, z): return s.y(z) - .13 - .05 * s.small                   # what a beam may carry

    def tiles(s, inside):
        """All that is roof; `inside`: how far in the boards and rafters are to be seen, metres from the eave."""
        A, B, k = s.A, s.B, s.small; p = roof(A, B, s.eave, s.rise, g=0, lift=.05, corner=1.0, small=k, wall_in=inside, course=.30, ridge=.40, curl=False, gables=False)
        n = max(2, round(2 * A / (.25 * k ** .5))); lift = lambda x: .05 * max(0.0, 1 - (A - abs(x)) / 1.0) ** 2.2
        for face in (1, -1):
            # A round end closes every row of tiles at the eave, a hanging lip every hollow between.
            ends = Bulk(); R = .050 * k ** .5
            for i in range(n + 1):
                x = -A + 2 * A * i / n; c = Vector((x, s.eave + lift(x) + .012, face * (B + .012))); ring = lambda r_, out: [c + Vector((face * r_ * math.cos(q * .6283), r_ * math.sin(q * .6283), face * out)) for q in range(10)]
                ends.grid([ring(R, -.05), ring(R, .008)], close=True); ends.grid([ring(R, .008), ring(R * .74, .008), ring(R * .70, .001), ring(R * .3, .004)], close=True); ends.fan(ring(R * .3, .004))
                if i < n: x_ = x + A / n; w = A / n - R * .7; lip = [Vector((x_ + face * a * w, s.eave + lift(x_) + e, face * (B + .008))) for a, e in ((-1, -.018), (-.5, -.052), (0, -.064), (.5, -.052), (1, -.018))]; top = [Vector((v.x, s.eave + lift(x_) + .012 - .03 * (1 - abs(a)), v.z)) for v, a in zip(lip, (-1, -.5, 0, .5, 1))]; ends.grid([lip, top])
            p += lit([ends.object('ends', 'tile-grey', smooth=False)], -A, A, s.eave - .09, s.eave + .12, face * (B + .035), face)
            q = np.linspace(-A, A, 9); p += [beam((a, s.eave + lift(a) - .098, face * (B - .013)), (b, s.eave + lift(b) - .098, face * (B - .013)), .035, .055, C) for a, b in zip(q, q[1:])]
        # Plain stones at the ends of the ridge, and a carved drop under the point of each gable.
        for e in (-1, 1):
            x = e * (A - .02); p += [box((.09, .34 * k, .30 * k), (x, s.eave + s.rise + .26 * k, 0), 'tile-grey', bevel=.02), lathe([(0, 0), (.085 * k, 0), (.085 * k, .02), (.05 * k, .03), (0, .03)], (x + e * .045, s.eave + s.rise + .29 * k, 0), 'tile-grey', segs=14, rot=(0, 0, -90 * e))]
            # The board along the slope is one piece, deeper toward its feet; a thinner one over it carries the tiles.
            zs = np.linspace(-B - .02, B + .02, 27); edge = lambda z: s.eave + s.rise * (lambda t: .60 * t + .40 * t * t)(max(-.02, 1 - abs(z) / B)) + .05 * min(1, max(0, 1 - (B - abs(z)) / (B * .75)))      # the corners rise a little
            for x0, x1, up, dn in ((A - .055, A - .018, -.050, lambda z: -.075 - (.21 + .05 * (abs(z) / B) ** 2) * k), (A - .050, A + .034, .015, lambda z: -.085)):
                b = Bulk(); rows = [[Vector((e * u, edge(z) + v, z)) for u, v in ((x0, up), (x1, up), (x1, dn(z)), (x0, dn(z)))] for z in zs]; b.grid(rows, close=True, flip=e > 0); b.fan(rows[0], e < 0); b.fan(rows[-1], e > 0); p.append(b.object('barge', C, smooth=False))
            half = [(0, .02), (.13, -.03), (.155, -.10), (.115, -.165), (.07, -.16), (.055, -.215), (0, -.27)]; ring = [(a * k, b * k) for a, b in half] + [(-a * k, b * k) for a, b in half[-2:0:-1]]; b = Bulk(); y0 = s.y(s.mid) - .12 - .10 * k; side = lambda o: [Vector((e * (A + o), y0 + v, u)) for u, v in ring]
            b.fan(side(.012), e < 0); b.fan(side(-.022), e > 0); b.grid([side(-.022), side(.012)], close=True, flip=e < 0); p += [b.object('drop', C, smooth=False), lathe([(0, 0), (.020 * k, 0), (.014 * k, .012), (0, .014)], (e * (A + .012), y0 - .09 * k, 0), 'bronze', segs=10, rot=(0, 0, -90 * e))]
        return set_down(p, placed(0, 0, s.mid))

    def gable(s, x, z0, z1, base, t=.07):
        """Closes the end at x, from the beam at `base` up to the roof: lime between a short post and two struts. Purlins run out over it to the edge."""
        e = 1 if x > 0 else -1; b = Bulk(); zs = np.unique(np.append(np.linspace(z0, z1, 13), s.mid)); face = lambda x_: [Vector((x_, base, z0)), Vector((x_, base, z1))] + [Vector((x_, s.under(z) + .012, z)) for z in zs[::-1]]
        b.fan(face(x + t / 2), True); b.fan(face(x - t / 2), False); p = [b.object('gable', 'lime', smooth=False)]; top = s.rafters(s.mid)
        p += [box((t + .04, top - base, .11), (x, (base + top) / 2, s.mid), C, bevel=.005, grain='y')]
        for z in (s.mid - s.B * .42, s.mid + s.B * .42):
            if not z0 + .1 < z < z1 - .1: continue
            y = s.rafters(z) - .05; p += [box((t + .03, y - base, .085), (x, (base + y) / 2, z), C, bevel=.004, grain='y'), beam((x - e * .2, y, z), (e * (s.A - .07), y, z), .10, .11, C)]
        return p + [beam((x - e * .2, top - .06, s.mid), (e * (s.A - .07), top - .06, s.mid), .11, .14, C)]


def footing(x, z, low, r, wide=.36):
    """A field stone under a post, its top at `low` + a hand."""
    return chunk((wide, .30, wide * .92), (x, low - .03, z), (math.cos(r.uniform(-.5, .5)), 0, math.sin(r.uniform(-.5, .5))), r, 'old-stone')


# ---------------------------------------------------------------- small things

def scroll(text, x, y, z, w=.50, h=1.34):
    """A hanging scroll: silk round paper, a rod above and a heavier one below, a cord to its nail."""
    p = [box((w, h, .004), (x, y, z), 'linen-sand', bevel=0), box((w - .02, .10, .005), (x, y + h / 2 - .20, z + .0005), 'linen-indigo', bevel=0), box((w - .02, .10, .005), (x, y - h / 2 + .14, z + .0005), 'linen-indigo', bevel=0), box((w - .12, h - .52, .005), (x, y - .02, z + .001), 'paper', bevel=0)]
    p = lit(p, x - w / 2, x + w / 2, y - h / 2, y + h / 2, z + .012); p += [tube([(x - w / 2 - .02, y + h / 2, z + .006), (x + w / 2 + .02, y + h / 2, z + .006)], .010, 'walnut', segs=8), tube([(x - w / 2 - .035, y - h / 2, z + .010), (x + w / 2 + .035, y - h / 2, z + .010)], .017, 'walnut', segs=10)]
    p += [tube([(x + s * (w / 2 + .030), y - h / 2, z + .010), (x + s * (w / 2 + .055), y - h / 2, z + .010)], .022, 'ceramic', segs=10) for s in (-1, 1)] + [tube([(x - w * .3, y + h / 2 + .008, z + .006), (x, y + h / 2 + .09, z + .004), (x + w * .3, y + h / 2 + .008, z + .006)], .0022, 'cord', segs=4)]
    return p + words(text, .235, 'soot', placed(x, y - .02, z + .007), down=True)


def rolled_blind(x, y, z, w):
    """Reeds rolled up under a beam: a hand of them still hangs, two cords hold the roll."""
    p = [box((w, .026, .022), (x, y, z), C, bevel=0, grain='x')] + [box((w, .0085, .006), (x, y - .020 - .0125 * i, z), 'rattan', bevel=0) for i in range(8)]
    p = lit(p, x - w / 2, x + w / 2, y - .125, y + .02, z + .016); c = Vector((x, y - .165, z + .012)); b = Bulk(); n = 22; ring = lambda x_: [Vector((x_, c.y + (.054 + .005 * (i % 2)) * math.sin(6.28318 * i / n), c.z + (.054 + .005 * (i % 2)) * math.cos(6.28318 * i / n))) for i in range(n)]
    b.grid([ring(x - w / 2 + .01), ring(x), ring(x + w / 2 - .01)], close=True, flip=True); b.fan(ring(x - w / 2 + .01)); b.fan(ring(x + w / 2 - .01), True); p.append(b.object('roll', 'rattan', smooth=False))
    for s in (-1, 1): u = x + s * w * .34; p += [tube([(u, c.y + .061 * math.sin(a), c.z + .061 * math.cos(a)) for a in np.linspace(0, 6.6, 14)], .0045, 'linen-indigo', segs=5), tube([(u, y, z + .02), (u, c.y + .05, c.z + .05)], .0035, 'linen-indigo', segs=4), tube([(u, c.y - .06, c.z), (u, c.y - .15, c.z)], [.003, .010], 'linen-indigo', segs=6)]
    return p


def ladle(a, b):
    """A cup of bamboo on a long handle, from its cup at `a` to the end at `b`."""
    a, b = Vector(a), Vector(b); return [lathe([(0, 0), (.030, 0), (.032, .055), (.028, .055), (.026, .008), (0, .008)], a, 'bamboo-pole', segs=14), tube([a + Vector((0, .035, 0)), b], .006, 'bamboo-pole', segs=6)]


def bucket(x, y, z, r=.12, h=.17, handle=False):
    n = 14; b = Bulk(); wood = [lathe([(0, .02), (r * .92, .02), (r, h), (r + .013, h), (r * .92 + .010, 0), (0, 0)], (x, y, z), PALE, segs=n * 2)]; del b
    hoops = [lathe([(q, v), (q + .004, v), (q + .005, v + .012), (q + .001, v + .012)], (x, y, z), 'copper', segs=28) for q, v in ((r * .92 + .0105, h * .16), (r + .0085, h * .74))]
    if handle: wood += [box((.028, .10, .016), (x, y + h + .035, z + s * (r + .006)), PALE, bevel=.003, grain='y') for s in (-1, 1)] + [tube([(x, y + h + .065, z - r - .02), (x, y + h + .065, z + r + .02)], .011, PALE, segs=8)]
    return wood + hoops


def crate(x, y, z, w=.44, h=.15, d=.32):
    """A shallow basket, woven round and round."""
    p = [slab((w - .03, .012, d - .03), (x, y + .008, z), 'wicker', radius=.05, corner=4)]; rows = 9
    for j in range(rows + 1):
        k = .93 + .07 * j / rows; pts = []
        for i in range(26): a = 6.28318 * i / 24; c, s = math.cos(a), math.sin(a); wave = .0035 * (-1) ** (i + j) if j < rows else 0; pts.append((x + (math.copysign(abs(c) ** .45, c) * w / 2 + wave * c) * k, y + .012 + h * j / rows, z + (math.copysign(abs(s) ** .45, s) * d / 2 + wave * s) * k))
        p.append(tube(pts, .010 if j == rows else .0088, 'wicker', segs=4))
    return p


def rolled(x, y, z, long=.27, r=.046, mat='towel'):
    """A towel rolled up, its end showing the turns."""
    p = [tube([(x, y + r, z - long / 2), (x, y + r, z - long / 2 + .012), (x, y + r, z + long / 2 - .012), (x, y + r, z + long / 2)], [r * .86, r, r, r * .86], mat, segs=14)]
    return p + [tube([(x + (r * .78 - .0030 * i) * math.cos(i * .7), y + r + (r * .78 - .0030 * i) * math.sin(i * .7), z + long / 2 + .001) for i in range(11)], .0028, mat, segs=4, caps=False)]


def hanging(x, z, top, wide, drop, mat, seed, y_axis=None, wave=.012, rows=9, cols=12, thick=.004):
    """Cloth from a rod, falling in shallow folds that open downward: its middle surface is also given back, to lay letters on."""
    f = lambda u, d: wave * min(1, d / (drop * .6)) * (math.sin(u * 19 + seed) + .5 * math.sin(u * 31 + seed * 2.1 + d * 3)) + .010 * math.sin(seed * 3 + d * 5) * d / drop
    mid = [[Vector((x + (u - .5) * wide * (1 - .02 * i / rows), top - drop * i / rows, z + f(x + (u - .5) * wide, drop * i / rows))) for u in np.linspace(0, 1, cols + 1)] for i in range(rows + 1)]
    return two_skins(mid, [drop * i / rows for i in range(rows + 1)], wide, mat, thick, hems=True), f


def robe(m, seed=2):
    """A bath robe on a rod, arms spread along it; hangs in the plane z = 0 of `m`, its rod at y = 0."""
    body, _ = hanging(0, .012, -.01, .52, 1.02, 'linen-indigo', seed, wave=.013); p = [*body, tube([(-.52, 0, 0), (.52, 0, 0)], .012, 'bamboo-pole', segs=8)]
    for s in (-1, 1): p += hanging(s * .365, .010, -.008, .23, .38, 'linen-indigo', seed + s, wave=.008, rows=5, cols=6)[0]
    p += [box((.045, .62, .007), (s * .055, -.30, .034 + s * .002), 'linen-white', rot=(0, 0, -s * 8), bevel=0) for s in (-1, 1)] + [box((.50, .055, .010), (0, -.52, .036), 'linen-rust', bevel=0)]
    return set_down(p, m)


# ---------------------------------------------------------------- the tea house

def tea_house():
    """Open to the south and the west. Within: a floor of rush mats, an alcove with a scroll, a round window on the bamboo, shelves for the tea things, the hearth and a low table."""
    r = random.Random(15); (X, Z), Y, F, (HW, HD) = TEA['at'], TEA['y'], TEA['floor'], TEA['half']; m = placed(X, Y, Z, TEA['turn']); p = []; T = F + 2.42; bays = (-HW, -HW / 3, HW / 3, HW)
    top = Shed(HW + .95, HD + 1.35, F + 2.30, 1.62, .85); low = lambda x, z: (lambda w: ground(w.x, w.z) - Y)(m @ Vector((x, 0, z)))
    # Posts on stones, sills between them, beams with their ends let out, one tie across at every post.
    for x in bays:
        for z in (-HD, HD): p += [box((.125, T - .10, .125), (x, .10 + (T - .10) / 2, z), C, bevel=.010, grain='y'), footing(x, z, low(x, z), r)]
        p.append(beam((x, T, -HD - .28), (x, T, HD + .28), .115, .165, C, .05))
    for z in (-HD, HD): p += [beam((-HW - .30, T - .012, z), (HW + .30, T - .012, z), .12, .18, C, .05), beam((-HW, F - .12, z), (HW, F - .12, z), .10, .15, C), box((2 * HW + .12, top.under(HD) - T - .07, .05), (0, (T + .07 + top.under(HD)) / 2, z), 'lime', bevel=0)]
    for x in (-HW, HW): p += [beam((x, F - .12, -HD), (x, F - .12, HD), .10, .15, C)] + top.gable(x, -HD, HD, T + .06)
    # Floor: a margin of boards, and mats laid like bricks.
    p += planks(-HW - .06, HW + .03, -HD - .03, HD + .07, F, C, .15); mats = []
    for j in range(4):
        x = -2.7; z = -1.13 + .9 * j
        for w in ((1.8, 1.8, 1.8) if j % 2 == 0 else (.9, 1.8, 1.8, .9)): mats += [box((w - .006, .03, .894), (x + w / 2, F + .007, z), 'tatami', bevel=0, grain='x')] + [box((w - .006, .004, .030), (x + w / 2, F + .0215, z + s * .432), 'linen-indigo', bevel=0) for s in (-1, 1)]; x += w
    p += one_light(mats, (-2.7, F + .030, 2.02), (5.4, 0, 0), (0, 0, -3.6))
    # The veranda: narrow boards, an edge, posts down to the bank.
    v0, v1 = HD + .07, HD + 1.15; p += planks(-HW - .1, HW + .1, v0, v1, F - .03, 'teak', .118) + [box((2 * HW + .24, .13, .045), (0, F - .095, v1 + .010), C, bevel=.004, grain='x')] + [box((.045, .13, 1.12), (s * (HW + .115), F - .095, (v0 + v1) / 2), C, bevel=0, grain='z') for s in (-1, 1)]
    for x in (-HW, -HW / 2, 0, HW / 2, HW): g = low(x, HD + .98); p += [box((.10, F - .10 - g, .10), (x, (F - .10 + g) / 2 + .02, HD + .98), C, bevel=.006, grain='y'), footing(x, HD + .98, g, r, .30), beam((x, F - .10, HD), (x, F - .10, HD + 1.1), .07, .09, C)]
    p.append(chunk((1.5, .44, .56), (-HW - .42, .02, -.1), (0, 0, 1), r, 'old-stone'))
    # The back wall with its moon window, moulded within and without; boards against the splashing rain outside.
    R0 = .73; back = round_wall(2 * HW - .12, T - F - .08, 0, 1.24, R0, n=56) + [tube([((R0 + .055) * math.cos(a), 1.24 + (R0 + .055) * math.sin(a), s * .040) for a in np.linspace(0, 6.28318 * 57 / 56, 58)], .013, C, segs=6, caps=False) for s in (-1, 1)]
    p += set_down(back, placed(0, F, -HD)); rail = lambda y, h, t: [box((2 * HW / 3 - .125, h, t), (HW * 2 / 3 * i, y, -HD + s * (.035 + t / 2)), C, bevel=.003, grain='x') for i in (-1, 0, 1) for s in (-1, 1)]
    p += rail(F + 2.075, .060, .022) + rail(F + .035, .07, .018)[1::2]
    for i in (-1, 0, 1): x = HW * 2 / 3 * i; p += boarding(x - HW / 3 + .065, x + HW / 3 - .065, F - .05, F + .42, -HD - .037, -1) + [box((2 * HW / 3 - .125, .035, .045), (x, F + .435, -HD - .055), C, bevel=.004, grain='x')]
    # The east wall: two paper windows, one pushed a little aside, bars outside.
    e = []; q = HD - .0625; hole = (-.92, .92, F + .74, F + 1.70); e += wall(-q, q, F, T - .08, hole) + frame(*hole) + slats(hole[0], hole[1], hole[2], hole[3], .035) + boarding(-q, q, F - .05, F + .42, .037) + [box((2 * q, .035, .045), (0, F + .435, .055), C, bevel=.004, grain='x')] + [box((2 * q, h, .02), (0, y, -.046), C, bevel=.003, grain='x') for y, h in ((F + 2.075, .06), (F + .035, .07))]
    p += set_down(e, placed(HW, 0, 0, math.pi / 2)); inn = placed(HW - .03, 0, 0, -math.pi / 2)
    for x, z in ((-.90, .045), (-.36, .015)): p += set_down(lattice(.92, .95, x, F + .745, z, solid=.02, cell=.155, P=PALE), inn)
    # A short wall shields the alcove from the west.
    p += set_down(wall(-HD + .0625, -1.50, F, T - .08), placed(-HW, 0, 0, -math.pi / 2)) + [box((.09, T - F - .08, .09), (-HW, F + (T - F - .08) / 2, -1.47), C, bevel=.006, grain='y')] + set_down(boarding(-HD + .065, -1.52, F - .05, F + .42, .037), placed(-HW, 0, 0, -math.pi / 2))
    # Ceiling: broad pale boards, thin battens over the joints.
    n = 13; w = 2 * HW / n; roofed = [box((w - .003, .014, 2 * HD), (-HW + w * (i + .5), T + .088, 0), PALE, bevel=0, grain='z') for i in range(n)] + [box((2 * HW, .024, .026), (0, T + .070, -HD + .35 * i), C, bevel=0, grain='x') for i in range(1, 12)]
    p += one_light(roofed, (-HW, T + .05, -HD), (2 * HW, 0, 0), (0, 0, 2 * HD))
    for i in (-1, 0, 1): p += rolled_blind(HW * 2 / 3 * i, F + 2.30, HD + .075, 2 * HW / 3 - .20)
    p += plaque('竹里館', .92, .26, F + 2.265, -HD + .075, 7)
    # The alcove: a raised board with a lacquered edge, a peeled trunk for a post, a small wall hanging over it.
    xa, wa, za = -HW * 2 / 3, 2 * HW / 3 - .125, -HD + .56; p += [box((wa, .10, za + HD - .08), (xa, F + .068, (za - HD) / 2 + .0), 'walnut', bevel=0, grain='x'), box((wa, .125, .045), (xa, F + .0625, za), 'ceramic-dark', bevel=.006, grain='x'), box((wa, T - F - 2.09, .05), (xa, (T + F + 1.99) / 2, za), 'lime', bevel=0), box((wa, .05, .07), (xa, F + 1.985, za), C, bevel=.004, grain='x')]
    knots = [Vector((-HW / 3 + .008 * math.sin(3 * t), F + (T - F - .08) * t, za + .006 * math.cos(4 * t))) for t in np.linspace(0, 1, 12)]; p.append(tube(knots, [.062 - .010 * t + .003 * math.sin(17 * t) for t in np.linspace(0, 1, 12)], PALE, segs=12))
    p += scroll('靜聽竹', xa - .10, F + 1.22, -HD + .045)
    vase = (xa + .52, F + .118, -HD + .30); p += [lathe([(0, 0), (.040, 0), (.066, .05), (.070, .10), (.042, .17), (.022, .21), (.026, .235), (.021, .235), (.016, .20), (0, .19)], vase, 'celadon', segs=22)]
    for i in range(3): p += sprig((vase[0], vase[1] + .2, vase[2]), .34 + .07 * i, 50 + i, leaves=6, size=.038, lean=.30)
    p += [lathe([(0, .012), (.028, .010), (.042, .032), (.040, .052), (.034, .052), (.034, .034), (0, .028)], (xa - .62, F + .118, -HD + .30), 'bronze', segs=18)]
    # Shelves for the tea things: two that do not meet, a low chest beneath.
    xs, zs = HW * 2 / 3, -HD + .035; chest = [box((1.56, .37, .30), (xs, F + .225, zs + .16), C, bevel=.004, grain='x'), box((1.62, .03, .345), (xs, F + .425, zs + .1725), 'walnut', bevel=.005, grain='x')]
    for i in range(3): u = xs + .515 * (i - 1); chest += [box((.49, .30, .012), (u, F + .225, zs + .316), PALE, bevel=.003, grain='x'), lathe([(0, 0), (.017, 0), (.017, .004), (0, .002)], (u + .17, F + .235, zs + .322), 'black-metal', segs=12, rot=(90, 0, 0))]
    for x0, x1, y in ((xs - .80, xs + .10, 1.00), (xs - .10, xs + .80, 1.24)): chest += [box((x1 - x0, .026, .25), ((x0 + x1) / 2, F + y, zs + .125), 'walnut', bevel=.004, grain='x')] + [box((.022, .05, .20), (x, F + y - .035, zs + .10), C, bevel=0) for x in (x0 + .08, x1 - .08)]
    chest += [box((.024, .215, .16), (xs - .02, F + 1.12, zs + .11), C, bevel=.004, grain='y')]; p += chest
    bowl = lambda x, y, z, k, mat: lathe([(0, .004), (.026 * k, 0), (.030 * k, .010), (.058 * k, .040 * k), (.062 * k, .066 * k), (.057 * k, .066 * k), (.050 * k, .038 * k), (0, .016)], (x, y, z), mat, segs=22); caddy = lambda x, y, z, mat, h=.085, q=.036: [lathe([(0, 0), (q, 0), (q * 1.05, h * .5), (q, h * .72), (q * 1.04, h * .74), (q * .9, h), (0, h * 1.03)], (x, y, z), mat, segs=20)]
    p += [bowl(xs - .62, F + 1.013, zs + .12, 1, 'clay'), bowl(xs - .44, F + 1.013, zs + .13, .95, 'celadon'), bowl(xs - .25, F + 1.013, zs + .12, 1, 'ceramic-dark'), *caddy(xs + .20, F + 1.253, zs + .12, 'altar-cloth'), *caddy(xs + .33, F + 1.253, zs + .13, 'ceramic-dark', .07, .040), *caddy(xs + .62, F + 1.253, zs + .12, 'clay', .15, .058), lathe([(0, 0), (.075, 0), (.105, .06), (.10, .13), (.05, .17), (.05, .19), (.06, .20), (0, .20)], (xs + .55, F + .44, zs + .17), 'terracotta', segs=24)]
    p += [box((.23, .035, .17), (xs - .50, F + .458, zs + .16), 'paper', bevel=.002), box((.22, .030, .16), (xs - .49, F + .491, zs + .165), 'linen-indigo', bevel=.002, rot=(0, 7, 0))] + rolled(xs - .05, F + .44, zs + .17, .22, .028, 'linen-white')
    # The hearth on its board; kettle, pot and cup are apart (`loose` in blender/hill.py) and stand where src/world/HillLife.ts says.
    hx, hz = 1.55, -.95; h = F + .022; p += [slab((.50, .022, .50), (hx, h + .011, hz), 'ceramic-dark', radius=.02, corner=3), lathe([(0, .05), (.06, .05), (.12, .055), (.165, .095), (.176, .140), (.166, .182), (.150, .192), (.150, .204), (.138, .204), (.136, .160), (0, .160)], (hx, h, hz), 'bronze', segs=32), lathe([(.137, .160), (.09, .168), (0, .172)], (hx, h, hz), 'kerb', segs=20)]
    p += [tube([(hx + k * math.cos(a), h + y, hz + k * math.sin(a)) for k, y in ((.13, .022), (.145, .055), (.13, .09))], [.016, .020, .028], 'bronze', segs=8) for a in (.5, 2.594, 4.689)] + [tube([(hx + k * math.cos(a), h + y, hz + k * math.sin(a)) for k, y in ((.10, .160), (.098, .208), (.060, .211))], .006, 'black-metal', segs=6) for a in (0, 2.094, 4.189)] + [tube([(hx + .05 * math.cos(a), h + .176, hz + .05 * math.sin(a)), (hx - .03 * math.cos(a + .8), h + .188, hz - .03 * math.sin(a + .8))], .015, 'soot', segs=7) for a in (0, 1.6, 3.1, 4.6)]
    p += [lathe([(0, 0), (.062, 0), (.092, .05), (.094, .11), (.074, .155), (.070, .155), (.070, .148), (0, .148)], (2.06, h, -1.02), 'celadon', segs=24), lathe([(0, .150), (.078, .150), (.076, .156), (0, .160)], (2.06, h, -1.02), 'ceramic-dark', segs=24), lathe([(0, .16), (.010, .162), (.012, .176), (0, .180)], (2.06, h, -1.02), 'ceramic-dark', segs=10)] + ladle((2.02, h + .162, -1.00), (2.32, h + .190, -.78))
    # The table, open-legged, and three cushions.
    tx, tz = -.05, -.05; p += [slab((1.35, .036, .70), (tx, F + .367, tz), 'walnut', radius=.035, bevel=.005, corner=4), box((1.10, .045, .022), (tx, F + .327, tz - .26), 'walnut', bevel=.003, grain='x'), box((1.10, .045, .022), (tx, F + .327, tz + .26), 'walnut', bevel=.003, grain='x')]
    for s in (-1, 1): u = tx + s * .55; p += [box((.045, .29, .045), (u, F + .195, tz + t * .255), 'walnut', bevel=.006, grain='y', taper=.82) for t in (-1, 1)] + [box((.05, .032, .62), (u, F + .038, tz), 'walnut', bevel=.006, grain='z'), box((.030, .035, .47), (u, F + .20, tz), 'walnut', bevel=.004, grain='z')]
    p += [slab((.30, .010, .20), (tx - .44, F + .391, tz - .06), 'ceramic-dark', radius=.03, corner=4), *caddy(tx - .52, F + .396, tz - .08, 'altar-cloth', .065, .030), lathe([(0, .004), (.030, 0), (.052, .012), (.055, .018), (.048, .016), (0, .009)], (tx - .38, F + .396, tz - .04), 'ceramic', segs=20)] + [lathe([(0, 0), (.011, .002), (.013, .010), (.007, .017), (0, .018)], (tx - .38 + a, F + .404, tz - .04 + b), 'wax' if a > 0 else 'altar-gold', segs=10) for a, b in ((.014, .012), (-.016, .006), (.002, -.018))]
    for x, z, s in ((-.95, -.05, 4), (.85, -.05, 9), (-.05, .62, 14)): p += soft_box(.56, .085, .56, (x, F + .066, z), 'linen-indigo' if s != 9 else 'linen-rust', r=.036, step=.085, seed=s)
    p += cased('tea', m, 0, F + 1.98, .1, 14) + [box((.10, .02, .10), (0, F + 2.485, .1), C, bevel=.004)] + cased('tea', m, -HW + .1, F + 1.95, HD + .55, 9, .9)
    # A bell for the wind at the corner of the eave.
    bx, bz = HW + .55, HD + 1.05; by = top.rafters(bz); p += [tube([(bx, by, bz), (bx, by - .13, bz)], .002, 'black-metal', segs=4), lathe([(0, .0), (.012, -.004), (.030, -.030), (.034, -.075), (.040, -.090), (.034, -.088), (.028, -.040), (0, -.012)], (bx, by - .12, bz), 'bronze', segs=16), tube([(bx, by - .14, bz), (bx, by - .27, bz)], .0015, 'black-metal', segs=4), box((.035, .085, .002), (bx, by - .31, bz), 'paper', bevel=0)]
    return set_down(p, m), set_down(top.tiles(9), m)


# ---------------------------------------------------------------- the hut by the spring

def hut():
    """Where one undresses: dark boards, lime above, barred windows, the roof seen from within; a cloth in the door, a bench under the eave."""
    r = random.Random(27); (X, Z), (a, b) = HUT['at'], HUT['half']; m = placed(X, SPRING['y'] + .16, Z, HUT['turn']); p = []; F = .36; T = F + 2.06; v = b + .85; d = .77
    top = Shed(a + .62, 2.38, 2.50, 1.32, .75, .32)
    # A ring of dressed stones, one broad step.
    for x0, z0, x1, z1 in ((-a - .06, b + .93, a + .06, b + .93), (a + .06, b + .85, a + .06, -b - .04), (a + .06, -b - .06, -a - .06, -b - .06), (-a - .06, -b - .04, -a - .06, b + .85)):
        long = math.hypot(x1 - x0, z1 - z0); n = round(long / .52); u = Vector((x1 - x0, 0, z1 - z0)) / long; at = 0.0; ws = [r.uniform(.8, 1.2) for _ in range(n)]; k = long / sum(ws)
        for w in ws: c = Vector((x0, .02, z0)) + u * (at + w * k / 2); p.append(chunk((w * k + .01, .48, .27), c, u, r, 'old-stone')); at += w * k
    p.append(chunk((1.55, .34, .56), (0, .0, b + 1.17), (1, 0, 0), r, 'old-stone'))
    p += planks(-a, a, -b, b, F, PALE, .15) + planks(-a - .02, a + .02, b, b + .95, F, 'teak', .118) + [box((2 * a + .08, .085, .04), (0, F - .055, b + .965), C, bevel=.004, grain='x')]
    # Posts and beams.
    for x in (-a, a):
        p += [box((.12, top.rafters(z) - F - .10, .12), (x, F + (top.rafters(z) - F - .10) / 2, z), C, bevel=.008, grain='y') for z in (-b, b, v)] + [beam((x, T, -b - .16), (x, T, v + .20), .105, .14, C, .05)]
        for s in (-1, 1):
            if x + s * .4 < a + .3 and x + s * .4 > -a - .3: p.append(beam((x, T + .02 - .30, v), (x + s * .30, T + .03, v), .06, .075, C))
    for z, y in ((-b, top.rafters(-b)), (b, top.rafters(b)), (v, top.rafters(v))): p.append(beam((-a - .30, y - .065, z), (a + .30, y - .065, z), .11, .13, C, .05))
    p += [beam((-a, T, b), (a, T, b), .10, .14, C), beam((0, T, -b), (0, T, b), .11, .15, C, .05), box((.11, top.rafters(top.mid) - T - .12, .11), (0, (T + top.rafters(top.mid)) / 2 - .06, top.mid), C, bevel=.005, grain='y'), beam((-a, top.rafters(top.mid) - .06, top.mid), (a, top.rafters(top.mid) - .06, top.mid), .11, .14, C)]
    for x in (-a, a): p += top.gable(x, -b, b, T + .06)
    # Walls: from without boards to the waist, lime above; within the same in pale wood.
    waist = F + .96; w0, w1 = F + 1.12, F + 1.70
    def side(x0, x1, hole=None, up=T - .07):
        q = wall(x0, x1, F - .02, up, hole) + boarding(x0, x1, F - .10, waist, .036) + boarding(x0, x1, F, waist, -.036, -1, PALE, .19) + [box((x1 - x0, .045, .05), ((x0 + x1) / 2, waist + .02, s * .058), C, bevel=.005, grain='x') for s in (-1, 1)]
        return q + (frame(*hole, deep=.13) + slats(*hole, .025) if hole else [])
    e = b - .06; p += set_down(side(-e, e, (-.86, .36, w0, w1)), placed(a, 0, 0, math.pi / 2)) + set_down(side(-e, e, (.04, .92, w0, w1)), placed(-a, 0, 0, -math.pi / 2)) + set_down(side(-a + .06, a - .06, up=top.under(-b) - .01), placed(0, 0, -b, math.pi))
    for s in (-1, 1): x = s * (a + d) / 2; h = (a - d) / 2 - .055; p += set_down(side(-h, h, (-h + .10, h - .10, w0, w1)), placed(x, 0, b)) + [box((.10, T - F, .11), (s * d, (T + F) / 2, b), C, bevel=.007, grain='y')]
    p += set_down(wall(-a + .06, a - .06, T + .06, top.under(b) - .01), placed(0, 0, b)) + [box((2 * d - .1, .03, .13), (0, F + .008, b), C, bevel=.004, grain='x')]
    # The cloth in the door: three widths on a pole, the word for hot water across them.
    ny = T - .11; p += [tube([(-d - .06, ny, b + .085), (d + .06, ny, b + .085)], .015, 'bamboo-pole', segs=9)] + [box((.03, .05, .05), (s * d, ny, b + .07), C, bevel=0) for s in (-1, 1)]
    for i in (-1, 0, 1):
        cloth, fold = hanging(i * .492, b + .085, ny - .012, .482, .46, 'linen-indigo', 3 + i * 2, wave=.010); p += cloth + [tube([(i * .492 + k * .20, ny - .016, b + .085), (i * .492 + k * .20, ny + .017, b + .085)], .017, 'linen-indigo', segs=8) for k in (-1, 0, 1)]
        if i == 0:
            word = words('湯', .33, 'linen-white', placed(0, ny - .25, b + .085)); p += word
            for o in word[:1]:
                for q in o.data.vertices: q.co.y -= .0065 + fold(q.co.x, ny - .012 - q.co.z)
    # Under the eave: a slatted bench, buckets, sandals on the step, the name of the spring, a lantern.
    bx, bz = -1.12, b + .30; p += one_light([box((1.02, .024, .078), (bx, F + .43, bz - .13 + .087 * i), 'teak', bevel=0, grain='x') for i in range(4)], (bx - .51, F + .446, bz + .17), (1.02, 0, 0), (0, 0, -.34)) + [box((.05, .055, .32), (bx + s * .42, F + .39, bz), C, bevel=.004, grain='z') for s in (-1, 1)] + [box((.05, .37, .05), (bx + s * .42, F + .185, bz + t * .12), C, bevel=.005, grain='y') for s in (-1, 1) for t in (-1, 1)] + [box((.80, .035, .028), (bx, F + .14, bz), C, bevel=0, grain='x')]
    p += rolled(bx - .34, F + .443, bz, .26) + rolled(bx - .24, F + .443, bz, .26) + bucket(1.28, F, b + .26) + bucket(1.28, F + .150, b + .26) + bucket(1.52, F, b + .34, .135, .20, True) + ladle((1.28, F + .33, b + .26), (1.05, F + .40, b + .40))
    for x, k in ((.36, 4), (.48, -3)): y = .172; p += [slab((.095, .022, .245), (x, y + .012, b + 1.15), 'walnut' if k > 0 else 'walnut', radius=.045, corner=5, rot=k)] + [tube([(x + s * .034, y + .022, b + 1.17), (x + s * .018, y + .050, b + 1.11), (x, y + .026, b + 1.07)], .0055, 'linen-rust', segs=6) for s in (-1, 1)]
    p += [box((.17, .62, .024), (a, F + 1.33, v + .075), PALE, bevel=.006, grain='y')] + words('洗塵', .19, 'soot', placed(a, F + 1.33, v + .089), down=True) + cased('tea', m, a - .42, T - .30, v + .13, 11, .9)
    # Within: baskets on two shelves, a bench, a robe on its rod, mats of slats, a lantern over it all.
    for y in (F + .40, F + .90): p.append(box((2 * a - .20, .030, .38), (0, y, -b + .23), PALE, bevel=.004, grain='x'))
    p += [box((.032, .90, .36), (x, F + .45, -b + .23), PALE, bevel=.003, grain='y') for x in (-a + .11, -.56, .56, a - .11)]
    for i, (x, y) in enumerate(((-1.10, .915), (0, .915), (1.10, .915), (-1.10, .415), (.0, .415))):
        p += crate(x, F + y, -b + .23)
        if i in (0, 3): p += rolled(x - .10, F + y + .018, -b + .23) + rolled(x, F + y + .018, -b + .23) + rolled(x + .10, F + y + .018, -b + .23)
        if i in (1, 4): p += [box((.30, .045, .22), (x, F + y + .045, -b + .23), 'linen-indigo', bevel=.016, seg=2), box((.28, .04, .21), (x + .01, F + y + .087, -b + .23), 'towel', bevel=.016, seg=2)]
    p += [box((.34, .06, .25), (1.02, F + .447 + .062 * k, -b + .23), 'towel', bevel=.020, seg=2) for k in range(3)] + bucket(1.38, F + .415, -b + .23, .10, .14)
    p += one_light([box((.075, .024, 1.30), (a - .16 - .087 * i, F + .42, .30), PALE, bevel=0, grain='z') for i in range(4)], (a - .47, F + .436, .95), (.36, 0, 0), (0, 0, -1.30)) + [box((.34, .05, .05), (a - .29, F + .385, z), C, bevel=.003, grain='x') for z in (-.22, .82)] + [box((.05, .37, .05), (a - .29 + s * .13, F + .185, z), C, bevel=.004, grain='y') for s in (-1, 1) for z in (-.22, .82)]
    p += robe(placed(-a + .10, F + 1.80, -.46, math.pi / 2)) + [tube([(-a + .03, F + 1.80, -.46 + s * .47), (-a + .11, F + 1.80, -.46 + s * .47)], .008, 'black-metal', segs=6) for s in (-1, 1)]
    p += one_light([box((.070, .020, .92), (-.52 + .0945 * i, F + .030, .42), 'teak', bevel=0, grain='z') for i in range(12)], (-.56, F + .044, .88), (1.12, 0, 0), (0, 0, -.92)) + [box((1.10, .02, .05), (0, F + .010, z), C, bevel=0, grain='x') for z in (.10, .74)]
    p += cased('tea', m, 0, T - .34, -.15, 11, .8)
    return set_down(p, m), set_down(top.tiles(9), m)
