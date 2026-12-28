"""Behind the gate, up to the temple's door: rough steps up the bank, flags through the bamboo, the tea house by its pond, the hot spring with the hut one changes in, and the long stairs. Light-map group `tea`.
Places come from layout/hill.json, as in src/layout/hill.ts; what grows, the water and the rocks round it are drawn by the page."""
from hillkit import *

r = random.Random(5)
SPRING, POND, TEA, HUT = HILL['spring'], HILL['pond'], HILL['tea'], HILL['hut']
main, to_tea, to_spring = (smooth_line(HILL[k], 24) for k in ('main', 'toTea', 'toSpring'))


def bank():
    """Broad rough steps, two stones each."""
    p, rise = [], 0.98
    for i in range(2, len(main) - 1):
        x, z, y = main[i]
        if y < rise + .165: continue
        if y > HILL['bank']: break
        d = Vector((main[i + 1][0] - x, 0, main[i + 1][1] - z)).normalized(); rise = y; s = Vector((-d.z, 0, d.x)); w = r.uniform(1.30, 1.62); c = Vector((x, 0, z)) + d * .20 + s * r.uniform(-.07, .07); a = r.uniform(.40, .58)
        for w_, off in ((w * a - .02, -w * (1 - a) / 2), (w * (1 - a) - .02, w * a / 2)): p.append(chunk((w_, .30, r.uniform(.49, .53)), (c.x + s.x * off, y - .13, c.z + s.z * off), s, r, 'old-stone'))
    return p


def paths():
    i0 = next(i for i, q_ in enumerate(main) if q_[2] > 6.1); p = flags([(a[0], a[1]) for a in main[i0::14]] + [(-6.0, -49.2)], 1.25, .46, 3)
    return p + flags([(a[0], a[1]) for a in to_tea[18:-6:12]], .85, .46, 5) + flags([(a[0], a[1]) for a in to_spring[14::12]], .85, .46, 7)


def stair():
    p = []; X = HILL['stair']['x']; half = HILL['stair']['half']
    for z0, z1, y0, y1 in HILL['flights']:
        n = round((y1 - y0) / HILL['stair']['rise']); L_ = (z0 - z1) / n; h = (y1 - y0) / n
        for i in range(n):
            x0 = -half
            for w in r.choice(((1.1, .9, 1.0), (.8, 1.3, .9), (1.25, 1.75), (1.6, 1.4))): p.append(box((w - .008, h + .10, L_ + .04), (X + x0 + w / 2, y0 + h * (i + 1) - (h + .10) / 2 + r.uniform(-.005, .005), z0 - L_ * (i + .5)), ST, bevel=.014, grain='x')); x0 += w
        for s in (-1, 1): p.append(beam((X + s * 1.72, y0, z0 + .20), (X + s * 1.72, y1, z1), .40, .42, ST, .05))
    for (_, za, _, y), (zb, *_) in zip(HILL['flights'], HILL['flights'][1:]):
        k = round((za - zb) / .8); d = (za - zb) / k
        for i in range(k):
            for j in range(4): p.append(box((.93, .2, d - .012), (X - 1.42 + .95 * j, y - .092 + r.uniform(-.004, .004), za - d * (i + .5)), ST, bevel=.012, grain='x'))
    return p


def tea_house():
    """Open to the south and the west; a round window in its back wall looks into the bamboo."""
    (X, Z), Y, F0, (HW, HD) = TEA['at'], TEA['y'], TEA['floor'], TEA['half']; m = placed(X, Y, Z, TEA['turn']); p = []
    for x in (-HW, -HW / 3, HW / 3, HW):
        for z in (-HD, HD): p += [box((.13, 2.45, .13), (x, F0 + 1.2, z), W, bevel=.008, grain='y'), box((.24, .30, .24), (x, .10, z), 'old-stone', bevel=.03)]
    p += planks(-HW - .1, HW + .1, -HD, HD, F0, W, .16) + planks(-HW - .1, HW + .1, HD, HD + 1.15, F0 - .03, 'teak', .135) + [box((2 * HW + .2, .16, .05), (0, F0 - .13, HD + 1.10), W, bevel=0, grain='x'), box((.05, .16, 2 * HD + 1.1), (-HW - .06, F0 - .13, .55), W, bevel=0, grain='z')]
    for x in (-HW, 0, HW): p.append(box((.12, .5, .12), (x, .15, HD + 1.0), W, bevel=.006))
    for z in (-HD, HD): p.append(beam((-HW - .35, F0 + 2.42, z), (HW + .35, F0 + 2.42, z), .11, .17, W))
    for x in (-HW, HW): p.append(beam((x, F0 + 2.34, -HD - .2), (x, F0 + 2.34, HD + .2), .11, .15, W))
    p += set_down(round_wall(2 * HW - .13, 2.3, .55, 1.22, .78), placed(0, F0, -HD)) + [box((.07, 2.3, 2 * HD - .13), (HW, F0 + 1.15, 0), 'lime', bevel=0), box((2 * HW, .03, 2 * HD), (0, F0 + 2.52, 0), W, bevel=0, grain='x')]
    for i in range(3): x = -HW + (i + .5) * 2 * HW / 3; p += [tube([(x - .85, F0 + 2.12, HD + .02), (x + .85, F0 + 2.12, HD + .02)], .075, 'rattan', segs=10), box((1.70, .26, .010), (x, F0 + 2.24, HD + .02), 'rattan', bevel=0)]
    for i in range(2):
        for j in range(2): p += [box((1.72, .045, .92), (-.95 + 1.76 * i, F0 + .010, -.55 + .96 * j), 'linen-sand', bevel=0), *[box((1.72, .05, .035), (-.95 + 1.76 * i, F0 + .011, -.55 + .96 * j + s * .45), 'linen-green', bevel=0) for s in (-1, 1)]]
    p += [box((1.35, .05, .70), (-.05, F0 + .36, -.05), 'walnut', bevel=.012, grain='x')] + [box((.07, .32, .55), (-.05 + s * .52, F0 + .18, -.05), 'walnut', bevel=.008, grain='y') for s in (-1, 1)]
    for x, z in ((-.95, -.05), (.85, -.05), (-.05, .62)): p += soft_box(.52, .09, .52, (x, F0 + .085, z), 'linen-rust' if x > 0 else 'linen-green', r=.035, step=.07, seed=int(90 + 10 * x))
    # The hearth in its box; the kettle on it, the pot and the cups are apart (blender/hill.py `loose`).
    p += [box((.46, .03, .46), (1.55, F0 + .045, -.95), 'old-stone', bevel=.006)] + [box((.46, .20, .04), (1.55, F0 + .13, -.95 + s * .21), W, bevel=.008) for s in (-1, 1)] + [box((.04, .20, .38), (1.55 + s * .21, F0 + .13, -.95), W, bevel=0) for s in (-1, 1)] + [lathe([(0, .06), (.12, .07), (.15, .15), (.165, .20), (.15, .20), (.13, .12), (0, .10)], (1.55, F0 + .02, -.95), 'bronze', segs=20)]
    p += [box((.50, 1.25, .012), (-1.85, F0 + 1.35, -HD + .06), 'paper', bevel=0), tube([(-2.13, F0 + 1.99, -HD + .065), (-1.57, F0 + 1.99, -HD + .065)], .014, W, segs=6), tube([(-2.13, F0 + .72, -HD + .065), (-1.57, F0 + .72, -HD + .065)], .018, W, segs=6)] + words('静聽竹', .30, 'soot', placed(-1.85, F0 + 1.36, -HD + .072), down=True)
    p += [box((1.0, .34, .32), (-1.85, F0 + .19, -HD + .24), 'walnut', bevel=.008, grain='x'), lathe([(0, 0), (.05, 0), (.075, .08), (.055, .17), (.022, .22), (.028, .25), (.020, .25), (0, .20)], (-2.05, F0 + .36, -HD + .24), 'celadon', segs=20)]
    p += cased('tea', m, 0, F0 + 1.95, .1, 14) + cased('tea', m, -HW + .1, F0 + 1.95, HD + .55, 9, .9)
    p += [chunk((1.5, .44, .56), (-HW - .42, .02, -.1), (0, 0, 1), r, 'old-stone')]
    return set_down(p, m), set_down(roof(HW + 1.0, HD + 1.35, F0 + 2.28, 1.55, g=0, lift=.16, corner=1.6, small=.85, wall_in=1.3), m)


def basin():
    """Water runs from a bamboo spout into a bowl of stone."""
    x, z = 4.1, -33.35; y = ground(x, z)
    return [lathe([(0, 0), (.30, 0), (.36, .10), (.37, .34), (.33, .36), (.28, .34), (.24, .22), (0, .20)], (x, y - .05, z), 'old-stone', segs=20), tube([(x - .75, y + .72, z + .1), (x - .02, y + .60, z)], .030, 'bamboo-pole', segs=8), tube([(x - .62, y - .1, z + .08), (x - .62, y + .86, z + .08)], .034, 'bamboo-pole', segs=8)]


def spring():
    x0, z0 = SPRING['at'][0] + 5.35, SPRING['at'][1] + .5; Y = SPRING['y']; p = []
    p += one_light([box((.155, .05, 2.1), (x0 - .95 + i * .162, Y + .33, z0), 'teak', bevel=0, grain='z') for i in range(9)], (x0 - 1.03, Y + .36, z0 + 1.05), (1.46, 0, 0), (0, 0, -2.1))
    for z in (z0 - .8, z0 + .8): p.append(box((1.4, .12, .10), (x0 - .3, Y + .25, z), W, bevel=0, grain='x'))
    p += [box((.09, .5, .09), (x0 + a, Y + .06, z0 + b), W, bevel=0) for a in (-.95, .32) for b in (-.95, .95)]
    for i in range(2): p.append(chunk((1.0, .16, .42), (SPRING['at'][0] + 3.95 - .32 * i, Y + .10 - .20 * i, z0 - .1), (0, 0, 1), r, 'old-stone'))
    f = Y + .355; bucket = [lathe([(0, .02), (.11, .02), (.12, .17), (.132, .17), (.122, 0), (0, 0)], (x0 - .55, f, z0 - .72), 'teak', segs=20)] + [lathe([(a, y), (a + .004, y), (a + .005, y + .013), (a + .001, y + .013)], (x0 - .55, f, z0 - .72), 'copper', segs=20) for a, y in ((.1265, .045), (.1295, .125))]
    return p + bucket + [box((.40, .055, .26), (x0 + .05, f + .03, z0 - .70), 'towel', bevel=.022, seg=2), box((.38, .055, .25), (x0 + .05, f + .085, z0 - .70), 'towel', bevel=.022, seg=2), box((.30, .02, .20), (x0 - .55, f + .01, z0 + .72), 'walnut', bevel=0), lathe([(0, 0), (.028, 0), (.034, .06), (.018, .10), (.018, .12), (0, .12)], (x0 - .60, f + .02, z0 + .72), 'celadon', segs=14), lathe([(0, 0), (.016, 0), (.024, .03), (.021, .03), (0, .008)], (x0 - .49, f + .02, z0 + .74), 'celadon', segs=12)]


def hut():
    (X, Z), (a, b) = HUT['at'], HUT['half']; m = placed(X, SPRING['y'] + .16, Z, HUT['turn']); p = []
    p += [box((2 * a + .3, .5, 2 * b + 1.2), (0, .02, .45), 'old-stone', bevel=.02), box((1.6, .30, .55), (0, .02, b + 1.15), 'old-stone', bevel=.02)] + planks(-a, a, -b, b + .95, .36, 'teak', .15)
    for x in (-a, a): p += [box((.12, 2.3, .12), (x, .3 + 1.15, z), W, bevel=.006, grain='y') for z in (-b, b, b + .85)] + [box((.06, 2.1, 2 * b), (x, .36 + 1.05, 0), W, bevel=0, grain='y')]
    p += [box((2 * a, 2.1, .06), (0, .36 + 1.05, -b), W, bevel=0, grain='y')] + [box((.98, 2.1, .06), (s * (a - .49), .36 + 1.05, b), W, bevel=0, grain='y') for s in (-1, 1)] + [box((2 * a, .04, 2 * b), (0, 2.50, 0), W, bevel=0, grain='x')]
    p += [box((.49, .72, .012), (-.51 + .51 * i, .36 + 1.78, b + .02), 'linen-green', bevel=0) for i in range(3)] + [beam((-a - .2, 2.62, z), (a + .2, 2.62, z), .10, .14, W) for z in (-b, b + .85)]
    p += cased('tea', m, a - .1, 2.12, b + 1.0, 11, .9) + cased('tea', m, 0, 2.15, -.1, 9, .8) + [box((1.0, .05, .36), (-1.05, .78, b + .42), 'teak', bevel=.006, grain='x'), box((.06, .42, .3), (-1.45, .56, b + .42), 'teak', bevel=0), box((.06, .42, .3), (-.65, .56, b + .42), 'teak', bevel=0)]
    # Within: a shelf with towels, and hooks.
    p += [box((2 * a - .2, .04, .34), (0, 1.12, -b + .22), 'teak', bevel=0, grain='x')] + [box((.36, .07, .24), (x, 1.175 + .072 * k, -b + .22), 'towel', bevel=.02) for x in (-1.0, -.4, .7) for k in range(2)] + [tube([(x, 1.75, -b + .03), (x, 1.75, -b + .11), (x, 1.79, -b + .12)], .009, 'bronze', segs=6) for x in (-1.1, -.55, 0, .55, 1.1)]
    return set_down(p, m), set_down(roof(a + .65, b + 1.25, 2.38, 1.15, g=0, lift=.10, corner=1.2, small=.8, wall_in=1.1), m)


def loose():
    """What moves when one makes tea: kettle, pot and cups, each about its own foot; public/assets/house/tea-things.glb."""
    kettle = join('hill-kettle', [lathe([(0, 0), (.085, .01), (.125, .07), (.12, .13), (.07, .17), (.05, .175), (.05, .185), (0, .20)], (0, 0, 0), 'black-metal', segs=28), lathe([(0, 0), (.010, .004), (.012, .014), (0, .020)], (0, .198, 0), 'bronze', segs=12), tube([(.105, .09, 0), (.155, .12, 0), (.175, .165, 0)], [.018, .013, .010], 'black-metal', segs=10), tube([(-.10, .14, 0), (-.11, .29, 0), (0, .34, 0), (.11, .29, 0), (.10, .14, 0)], .006, 'black-metal', segs=8, smooth_path=4)])
    pot_ = join('hill-pot', [lathe([(0, 0), (.045, 0), (.072, .03), (.075, .055), (.05, .085), (.028, .092), (0, .10)], (0, 0, 0), 'clay', segs=28), tube([(.07, .045, 0), (.11, .06, 0), (.135, .092, 0)], [.011, .008, .006], 'clay', segs=8), tube([(-.07, .075, 0), (-.115, .07, 0), (-.115, .035, 0), (-.07, .022, 0)], .006, 'clay', segs=8, smooth_path=3), lathe([(0, 0), (.012, .004), (.010, .014), (0, .016)], (0, .10, 0), 'clay', segs=12)])
    cup = join('hill-cup', [lathe([(0, .004), (.018, 0), (.030, .02), (.034, .04), (.031, .04), (.027, .02), (0, .012)], (0, 0, 0), 'celadon', segs=22)]); return [kettle, pot_, cup]


def build():
    house, tiles = tea_house(); shed, tiles_ = hut()
    stones = []
    for q_ in LAYOUT['hillLanterns']: stones += stone_lantern('tea', q_['x'], q_['z'], q_['s'], watts=8 if q_['s'] < .7 else 14)
    return [join('hill-ways', bank() + paths()), join('hill-stair', stair()), join('hill-tea', house + basin()), join('hill-tea-roof', tiles), join('hill-spring', spring() + shed), join('hill-hut-roof', tiles_), join('hill-lanterns', stones)]
