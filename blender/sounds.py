"""Everything heard that was not recorded: the radio's pieces, the kettle, the cat, the ducks, the oars, a page turning, the ropes of the swing. All reckoned here from scratch.
blender -b -P blender/sounds.py [-- name ...]   -> public/audio/made/<name>.mp3   (Blender only because it brings numpy and an encoder)"""
import sys, os, math
import numpy as np
import aud

RATE = 44100
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'audio', 'made')
rng = np.random.default_rng(11)


def low(x, hz, poles=1):
    """One-pole low-pass, by way of the spectrum so that it is quick."""
    f = np.fft.rfftfreq(len(x), 1 / RATE); return np.fft.irfft(np.fft.rfft(x) / (1 + (f / hz) ** 2) ** (poles / 2), len(x))


def band(x, a, b, soft=0.35):
    f = np.maximum(np.fft.rfftfreq(len(x), 1 / RATE), 1e-3)
    return np.fft.irfft(np.fft.rfft(x) * np.exp(-np.maximum(0, np.log(a / f)) ** 2 / soft ** 2) * np.exp(-np.maximum(0, np.log(f / b)) ** 2 / soft ** 2), len(x))


def hz(note):
    """'G3', 'F#4', 'Bb2' -> cycles per second."""
    n = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}[note[0]] + note.count('#') - note[1:].count('b')
    return 440 * 2 ** ((n + 12 * (int(note[-1]) + 1) - 69) / 12)


# --- instruments: note, seconds held, loudness 0..1 -> samples
def string(note, held, loud):
    """A plucked nylon string: a burst of noise going round and round, losing its high notes on the way."""
    f = hz(note); long = int(RATE * min(held + 1.2, 5.0)); period = RATE / f; n = int(period - 0.5); frac = period - 0.5 - n
    burst = rng.uniform(-1, 1, n); burst = low(np.tile(burst, 3), 900 + 2600 * loud, 2)[n:2 * n]
    # Plucked a sixth of the way along: that overtone is missing.
    burst = burst - np.roll(burst, n // 6); burst /= np.abs(burst).max() + 1e-9
    rounds = long // n + 2; out = np.empty((rounds, n)); out[0] = burst; last = burst; bright = 0.5 - 0.09 * loud
    lose = 0.5 ** (n / RATE / (0.55 + 170 / f * 0.9))
    for k in range(1, rounds):
        prev = np.concatenate([[last[-1] if k == 1 else out[k - 2][-1]], last[:-1]])
        mix = last * (1 - bright) + prev * bright
        last = lose * mix; out[k] = last
    y = out.ravel()[:long]
    # Whole samples only: stretched to the true pitch.
    y = np.interp(np.arange(long) * (n + bright) / period, np.arange(long), y, right=0)
    body = band(y, 90, 250) * 0.9 + band(y, 380, 520) * 0.25
    stop = np.clip((long / RATE - np.arange(long) / RATE) / 0.5, 0, 1) * np.where(np.arange(long) / RATE > held, np.exp(-(np.arange(long) / RATE - held) * 5), 1)
    return (y + body) * stop * loud * np.minimum(1, np.arange(long) / 60) * 0.5


def piano(note, held, loud):
    """A felted upright: few overtones, slightly stretched, each dying at its own pace, and the soft thud of the hammer."""
    f = hz(note); long = int(RATE * min(held + 1.5, 7)); t = np.arange(long) / RATE; y = np.zeros(long); stiff = 0.0004 * (f / 260) ** 1.2
    for k in range(1, 11):
        fk = f * k * math.sqrt(1 + stiff * k * k)
        if fk > 9000: break
        amp = math.exp(-0.55 * (k - 1) * (1.25 - 0.55 * loud)) / k ** 0.35 * (0.25 + abs(math.sin(math.pi * k * 0.13)))
        slow = 0.28 + 0.0009 * fk
        for cents, share in ((-0.6, 0.5), (0.7, 0.5)): y += share * amp * np.sin(2 * np.pi * fk * 2 ** (cents / 1200) * t + rng.uniform(0, 6)) * (0.75 * np.exp(-t * slow * 3.2) + 0.25 * np.exp(-t * slow * 0.8))
    thud = band(rng.normal(size=long), 70, 260) * np.exp(-t * 45) * 1.2
    gone = np.where(t > held, np.exp(-(t - held) * 6), 1)
    return (y * np.minimum(1, t / 0.006) + thud * 0.5) * gone * loud * 0.3


def score(seconds): return np.zeros(int(RATE * (seconds + 4)))


def put(mix, at, y, gain=1.0):
    i = max(0, int(at * RATE)); n = min(len(y), len(mix) - i)
    if n > 0: mix[i:i + n] += y[:n] * gain


def room(mix, seconds=1.4, wet=0.16):
    """A little air round the notes."""
    n = int(RATE * seconds); tail = low(rng.normal(size=n), 2600) * np.exp(-np.arange(n) / RATE * 6.9 / seconds); tail /= math.sqrt((tail ** 2).sum())
    size = 1 << int(math.ceil(math.log2(len(mix) + n))); return mix + wet * np.fft.irfft(np.fft.rfft(mix, size) * np.fft.rfft(tail, size), size)[:len(mix)]


def play(mix, tune, beat, instrument, loud, start=0.0, late=0.012, legato=1.0):
    """'G4:1 A4:.5 -:1 ...' in beats. A hand is never quite even."""
    at = start
    for word in tune.split():
        what, length = word.split(':'); length = float(length)
        if what != '-':
            swell = 0.9 + 0.12 * math.sin(at * 0.7) + rng.uniform(-0.07, 0.07)
            for i, note in enumerate(what.split('+')): put(mix, at + rng.normal(0, late) + i * 0.018, instrument(note, length * beat * legato, loud * swell))
        at += length * beat
    return at


def pattern(mix, chords, beat, instrument, loud, order, step=0.5, start=0.0, ring=2.2):
    """Broken chords: `chords` as [(notes low to high, beats)]."""
    at = start
    for notes, beats in chords:
        for k in range(int(beats / step)):
            i = order[k % len(order)]
            if i is None: continue
            accent = 1.18 if k == 0 else 0.92 if k % 2 else 1.0
            put(mix, at + k * step * beat + rng.normal(0, 0.008), instrument(notes[min(i, len(notes) - 1)], min(ring, (beats - k * step) * beat + 0.3), loud * accent * rng.uniform(0.9, 1.08)))
        at += beats * beat
    return at


def lakeside():
    """Guitar alone, in G: unhurried, walking pace."""
    beat = 60 / 74; mix = score(100)
    c = {'G': ['G2', 'D3', 'G3', 'B3', 'D4'], 'Em': ['E2', 'B2', 'G3', 'B3', 'D4'], 'C': ['C3', 'G3', 'C4', 'D4', 'E4'], 'D': ['D3', 'A3', 'D4', 'F#4', 'A4'], 'Am': ['A2', 'E3', 'G3', 'C4', 'E4'], 'Bm': ['B2', 'F#3', 'B3', 'D4', 'F#4'], 'Cm': ['C3', 'G3', 'C4', 'D#4', 'G4']}
    order = [0, 2, 3, 1, 4, 2, 3, 2]
    a = ['G', 'Em', 'C', 'D', 'G', 'Bm', 'C', 'D']; b = ['Em', 'C', 'G', 'D', 'Am', 'Em', 'C', 'D']; end = ['C', 'Cm', 'G', 'G']
    at = pattern(mix, [(c['G'], 4)], beat, string, 0.42, order)
    first = at; at = pattern(mix, [(c[x], 4) for x in a + a + b + a[:6]], beat, string, 0.38, order, start=at)
    tune_a = 'B4:1.5 D5:.5 B4:1 A4:1 G4:3 -:1 E4:1 G4:1 A4:1 B4:1 A4:3 -:1 '
    tune_a2 = 'B4:1.5 D5:.5 E5:1 D5:1 D5:2 B4:1 A4:1 G4:1.5 A4:.5 B4:1 G4:1 A4:3 -:1 '
    tune_b = 'G4:1 B4:1 E5:2 D5:1.5 C5:.5 B4:1 G4:1 B4:3 A4:1 A4:3 -:1 C5:1 B4:1 A4:2 G4:1.5 A4:.5 B4:2 E4:1 G4:1 A4:1 B4:1 A4:4 '
    tune_end = 'B4:1.5 D5:.5 B4:1 A4:1 G4:3 -:1 E4:1 G4:1 A4:1 B4:1 A4:3 -:1 B4:1.5 A4:.5 G4:1 D4:1 E4:2 F#4:2 '
    play(mix, tune_a + tune_a2 + tune_a + tune_a2 + tune_b + tune_end, beat, string, 0.72, start=first, legato=1.3)
    at = pattern(mix, [(c[x], 4) for x in end[:2]], beat, string, 0.34, order, start=at); play(mix, 'G4:2 E4:1 D4:1 D#4:2 D4:2 ', beat, string, 0.6, start=at - 8 * beat, legato=1.4)
    for i, n in enumerate(c['G'] + ['G4']): put(mix, at + i * 0.07, string(n, 4.5, 0.5))
    return room(mix[:int((at + 6) * RATE)], 1.3, 0.14)


def after_rain():
    """Piano in D, three beats to the bar, with much space."""
    beat = 60 / 66; mix = score(110)
    bars = [('D2', 'A3+C#4+F#4'), ('G2', 'B3+D4+F#4'), ('D2', 'A3+C#4+F#4'), ('G2', 'B3+D4+F#4'), ('B2', 'A3+D4+F#4'), ('F#2', 'A3+C#4+E4'), ('G2', 'B3+D4+A4'), ('A2', 'G3+C#4+E4')]
    second = [('E2', 'G3+B3+D4'), ('A2', 'G3+C#4+E4'), ('F#2', 'A3+C#4+E4'), ('B2', 'A3+D4+F#4'), ('G2', 'B3+D4+F#4'), ('E2', 'G3+B3+D4'), ('A2', 'G3+B3+D4'), ('A2', 'G3+C#4+E4')]
    whole = bars[:4] + bars + second + bars; at = 0
    for bass, chord in whole + [('D2', 'A3+C#4+F#4')] * 2:
        put(mix, at * beat, piano(bass, 3 * beat, 0.5))
        for i, n in enumerate(chord.split('+')): put(mix, (at + 1) * beat + i * 0.02 + rng.normal(0, 0.01), piano(n, 2 * beat, 0.3)); put(mix, (at + 2) * beat + i * 0.015, piano(n, beat, 0.2))
        at += 3
    tune = 'F#5:2 E5:1 D5:3 A4:2 B4:1 A4:3 D5:2 F#5:1 E5:2 C#5:1 B4:1.5 C#5:.5 D5:1 E5:3 '
    middle = 'G5:2 F#5:1 E5:3 A5:2 G5:1 F#5:3 B4:1 D5:1 F#5:1 E5:2 D5:1 D5:1.5 C#5:.5 B4:1 C#5:3 '
    last = 'F#5:2 E5:1 D5:3 A4:2 B4:1 A4:3 B4:1 D5:1 F#5:1 E5:2 A4:1 B4:1.5 A4:.5 D5:1 C#5:3 D5:6 '
    play(mix, tune + middle + last, beat, piano, 0.62, start=12 * beat, late=0.018, legato=1.25)
    return room(mix[:int((at * beat + 3) * RATE)], 2.0, 0.22)


def by_the_fire():
    """Guitar and piano, in C, late in the evening."""
    beat = 60 / 62; mix = score(110)
    c = {'C': ['C3', 'G3', 'C4', 'E4', 'G4'], 'Em': ['E2', 'B2', 'G3', 'B3', 'E4'], 'F': ['F2', 'C3', 'A3', 'C4', 'E4'], 'G': ['G2', 'D3', 'G3', 'B3', 'F4'], 'Am': ['A2', 'E3', 'A3', 'C4', 'G4'], 'Dm': ['D3', 'A3', 'C4', 'F4', 'A4'], 'Fm': ['F2', 'C3', 'G#3', 'C4', 'F4']}
    order = [0, 1, 2, 3, 4, 3, 2, 3]
    a = ['C', 'Em', 'F', 'G', 'Am', 'Em', 'F', 'G']; b = ['F', 'G', 'Em', 'Am', 'Dm', 'G', 'C', 'C']
    at = pattern(mix, [(c['C'], 4)], beat, string, 0.4, order); first = at
    at = pattern(mix, [(c[x], 4) for x in a + b + a[:6]], beat, string, 0.42, order, start=at)
    tune = 'E5:2 G5:1 E5:1 D5:1.5 C5:.5 B4:2 C5:1 D5:1 E5:1 C5:1 D5:4 C5:2 E5:1 A5:1 G5:2 E5:2 F5:1.5 E5:.5 D5:1 C5:1 D5:4 '
    turn = 'A5:2 G5:1 F5:1 G5:1.5 F5:.5 D5:2 E5:2 D5:1 B4:1 C5:4 F5:1.5 E5:.5 D5:1 C5:1 D5:1 E5:1 B4:2 C5:4 -:4 '
    last = 'E5:2 G5:1 E5:1 D5:1.5 C5:.5 B4:2 C5:1 D5:1 E5:1 C5:1 D5:4 C5:2 E5:1 G5:1 E5:4 '
    play(mix, tune + turn + last, beat, piano, 0.5, start=first, late=0.02, legato=1.2)
    at = pattern(mix, [(c['F'], 4), (c['Fm'], 4)], beat, string, 0.36, order, start=at); play(mix, 'A4:2 C5:2 G#4:2 C5:2 ', beat, piano, 0.42, start=at - 8 * beat)
    for i, n in enumerate(['C3', 'G3', 'C4', 'E4', 'C5']): put(mix, at + i * 0.08, string(n, 4.5, 0.45))
    put(mix, at + 0.5, piano('E5', 4, 0.35))
    return room(mix[:int((at + 6) * RATE)], 1.6, 0.18)


# --- things about the place
def kettle():
    """Water coming to the boil: hiss of small bubbles, then rolling. Loops."""
    n = RATE * 6; hiss = band(rng.normal(size=n), 1400, 5200) * 0.35; roll = np.zeros(n)
    for _ in range(420):
        i = rng.integers(0, n); m = int(RATE * rng.uniform(0.012, 0.045)); t = np.arange(m) / RATE; f = rng.uniform(190, 720)
        roll[np.arange(i, i + m) % n] += np.sin(2 * np.pi * f * (1 + 5 * t) * t) * np.exp(-t * 90) * rng.uniform(0.2, 1)
    wobble = 1 + 0.25 * low(rng.normal(size=n), 3) / 0.01 * 0.01
    return (hiss * wobble + roll * 0.5)


def whistle():
    """The kettle's spout, soft and a little unsure. Loops."""
    n = RATE * 4; t = np.arange(n) / RATE; f = 1860 + 14 * np.sin(2 * np.pi * 5.25 * t) + 9 * np.sin(2 * np.pi * 0.5 * t); ph = 2 * np.pi * np.cumsum(f) / RATE
    ph *= round(ph[-1] / (2 * np.pi)) * 2 * np.pi / ph[-1]
    return np.sin(ph) + 0.22 * np.sin(2 * ph + 1) + 0.05 * np.sin(3 * ph) + band(rng.normal(size=n), 1500, 2600) * 0.35


def pour():
    n = int(RATE * 3.2); t = np.arange(n) / RATE; y = np.zeros(n)
    for _ in range(700):
        s = rng.uniform(0.1, 2.9); m = int(RATE * rng.uniform(0.008, 0.03)); i = int(s * RATE)
        if i + m > n: continue
        u = np.arange(m) / RATE; y[i:i + m] += np.sin(2 * np.pi * (520 + 330 * s + rng.uniform(-160, 260)) * (1 + 4 * u) * u) * np.exp(-u * 150) * rng.uniform(0.2, 1)
    return (y + band(rng.normal(size=n), 900, 4200) * 0.25) * np.clip(t / 0.15, 0, 1) * np.clip((3.0 - t) / 0.35, 0, 1)


def purr():
    """In and out, a flutter of some 25 beats a second. Loops."""
    n = int(RATE * 5.2); t = np.arange(n) / RATE; y = np.zeros(n)
    for start, long, rate, gain, dull in ((0.0, 2.3, 26, 0.8, 420), (2.5, 2.6, 23, 1.0, 300)):
        s = start
        while s < start + long:
            k = (s - start) / long; m = int(RATE * 0.06); u = np.arange(m) / RATE; i = int(s * RATE)
            beat = band(rng.normal(size=m), 45, dull, 0.6) * np.exp(-u * 75) * np.minimum(1, u / 0.003) * gain * math.sin(math.pi * min(1, max(0, k))) ** 0.5 * rng.uniform(0.8, 1.15)
            y[np.arange(i, i + m) % n] += beat; s += 1 / rate * rng.uniform(0.95, 1.05)
    return y


def meow():
    n = int(RATE * 0.62); t = np.arange(n) / RATE; k = t / t[-1]
    f = 520 + 230 * np.sin(np.pi * np.minimum(1, k * 1.25)) - 90 * k; ph = 2 * np.pi * np.cumsum(f) / RATE; y = np.zeros(n)
    mouth = 900 + 1100 * np.sin(np.pi * k) ** 1.5       # the vowel opens and shuts again
    for h in range(1, 12): y += np.sin(h * ph) / h ** 0.6 * (np.exp(-((h * f - mouth) / 420) ** 2) + 0.35 * np.exp(-((h * f - 2.2 * mouth) / 700) ** 2) + 0.12 / h)
    return (y + 0.04 * band(rng.normal(size=n), 1500, 5000)) * np.sin(np.pi * k) ** 0.6 * np.clip((1 - k) / 0.25, 0, 1)


def quack(seed):
    q = np.random.default_rng(seed); parts = []
    for j in range(q.integers(1, 4)):
        long = q.uniform(0.13, 0.2); n = int(RATE * long); t = np.arange(n) / RATE; k = t / long; f = (235 + q.uniform(-20, 25)) * (1.14 - 0.3 * k); ph = np.cumsum(f) / RATE; pulse = np.maximum(0, np.sin(2 * np.pi * ph)) ** 6
        y = sum(band(pulse, a, b, 0.2) * g for a, b, g in ((900, 1250, 1.0), (1900, 2500, 0.7), (380, 560, 0.4)))
        parts += [y * np.sin(np.pi * np.minimum(1, k * 1.6 + 0.08)) ** 0.5 * (1 - k) ** 0.4 * (0.85 ** j) + 0.0, np.zeros(int(RATE * q.uniform(0.07, 0.14)))]
    return np.concatenate(parts)


def stroke(seed):
    """An oar: the blade goes in, draws, and drips when it comes out."""
    q = np.random.default_rng(seed); n = int(RATE * 1.7); t = np.arange(n) / RATE; r = q.normal(size=n)
    y = band(r, 260, 1500) * np.exp(-((t - 0.12) / 0.07) ** 2) * 1.0 + band(np.roll(r, 991), 160, 620) * np.exp(-((t - 0.5) / 0.26) ** 2) * 0.55 + band(np.roll(r, 77), 500, 2600) * np.exp(-((t - 0.9) / 0.07) ** 2) * 0.35
    for _ in range(46):
        s = 0.15 + abs(q.normal(0, 0.45)); i = int(s * RATE); m = int(RATE * q.uniform(0.01, 0.05))
        if i + m < n: u = np.arange(m) / RATE; y[i:i + m] += np.sin(2 * np.pi * q.uniform(420, 1500) * (1 + 6 * u) * u) * np.exp(-u * 80) * q.uniform(0.02, 0.16)
    knock = np.exp(-t * 60) * np.sin(2 * np.pi * 170 * t) * 0.35 + np.exp(-t * 90) * np.sin(2 * np.pi * 410 * t) * 0.18
    return (y + knock) * np.clip((1.7 - t) / 0.3, 0, 1)


def page(seed):
    q = np.random.default_rng(seed); n = int(RATE * 0.75); t = np.arange(n) / RATE; r = q.normal(size=n)
    sweep = sum(band(r, a, a * 2.1) * np.exp(-((t - c) / w) ** 2) * g for a, c, w, g in ((900, 0.18, 0.10, 0.5), (1900, 0.30, 0.09, 0.7), (3200, 0.38, 0.07, 0.5), (700, 0.52, 0.035, 0.9)))
    crackle = np.zeros(n)
    for _ in range(60):
        i = int(abs(q.normal(0.3, 0.12)) * RATE); crackle[min(n - 1, i)] += q.uniform(-1, 1)
    return sweep + band(crackle, 1500, 7000) * 2.2


def knob():
    n = int(RATE * 0.16); t = np.arange(n) / RATE; r = rng.normal(size=n)
    return band(r, 900, 3500) * (np.exp(-t * 160) + 0.7 * np.exp(-((t - 0.055) / 0.006) ** 2)) + np.sin(2 * np.pi * 240 * t) * np.exp(-t * 70) * 0.5


def shutter():
    n = int(RATE * 0.3); t = np.arange(n) / RATE; r = rng.normal(size=n)
    return band(r, 1200, 6000) * (np.exp(-t * 170) + 0.8 * np.exp(-np.maximum(0, t - 0.09) * 130) * (t > 0.09)) + np.sin(2 * np.pi * 180 * t) * np.exp(-t * 55) * 0.3



def fridge(opens):
    """The seal lets go with a soft kiss and the bottles in the door touch; shut, it lands on its magnet and they chatter longer."""
    q = np.random.default_rng(21 if opens else 34); n = int(RATE * (0.7 if opens else 0.85)); t = np.arange(n) / RATE; r = q.normal(size=n); hit = 0.05
    since = np.maximum(0, t - hit); after = t > hit
    if opens: y = band(r, 180, 900) * np.exp(-((t - hit) / 0.018) ** 2) * 1.0 + band(np.roll(r, 501), 500, 2400) * np.exp(-((t - 0.12) / 0.05) ** 2) * 0.16 + np.sin(2 * np.pi * 105 * since) * np.exp(-since * 38) * after * 0.35
    else: y = np.sin(2 * np.pi * (72 + 40 * np.exp(-since * 40)) * since) * np.exp(-since * 22) * after * 1.0 + band(r, 120, 700) * np.exp(-since * 48) * after * 0.9
    for k in range(5 if opens else 9):
        s = hit + 0.02 + abs(q.normal(0, 0.10 if opens else 0.13)); f = q.uniform(2100, 4300); u = np.maximum(0, t - s)
        y += sum(np.sin(2 * np.pi * f * m * u) * g for m, g in ((1, 1), (2.32, 0.45), (3.9, 0.2))) * np.exp(-u * q.uniform(35, 70)) * (t > s) * q.uniform(0.02, 0.07) * (0.7 if opens else 1)
    return y * np.clip((t[-1] - t) / 0.1, 0, 1)


def hum():
    """Its compressor, heard while a door stands open. Loops."""
    n = RATE * 4; t = np.arange(n) / RATE
    return sum(np.sin(2 * np.pi * f * t + p) * g for f, p, g in ((50, 0, 0.6), (100, 1, 1.0), (150, 2, 0.35), (200, 0.4, 0.4), (300, 1.7, 0.16), (100.25, 0, 0.3))) + band(rng.normal(size=n), 160, 900) * 0.25


def creak(seed, long, slow, quick):
    """A rope that takes a weight, tied round a beam: its strands catch and slip, quickest in mid-swing, and the wood answers."""
    r = np.random.default_rng(seed); n = int(RATE * (long + 0.25)); x = np.zeros(n); t = 0.02
    while t < long:
        k = t / long; t += r.uniform(0.72, 1.35) / (slow + (quick - slow) * math.sin(math.pi * k) ** 1.5); i = int(t * RATE)
        if t < long and i < n - 40: x[i:i + 24] += r.uniform(0.35, 1) * math.sin(math.pi * min(1, t / long)) ** 0.8 * np.hanning(24) * r.choice((-1, 1), p=(0.2, 0.8))
    # What rings: the beam and the rope, each note dying away by itself.
    u = np.arange(int(RATE * 0.12)) / RATE; out = np.zeros(n)
    for f, q, g in ((310, 9, 0.9), (560, 14, 1.0), (930, 18, 0.55), (1520, 20, 0.28), (2350, 16, 0.12)):
        f *= r.uniform(0.96, 1.04); y = np.convolve(x, np.sin(2 * np.pi * f * u) * np.exp(-np.pi * f / q * u))[:n]; out += g * y / np.abs(y).max()
    air = band(r.normal(size=n), 900, 5000) * np.convolve(np.abs(x), np.hanning(900), 'same'); out += 0.1 * air / np.abs(air).max()
    return out * np.minimum(1, np.arange(n) / 400) * np.minimum(1, (n - np.arange(n)) / 4000)


def bell():
    """A temple bell of bronze struck with a log: a dull knock, a deep note that beats slowly, higher ones that die sooner."""
    n = RATE * 14; t = np.arange(n) / RATE; out = np.zeros(n); f0 = 131.0
    for k, g, die in ((0.5, 0.55, 9.0), (1.0, 1.0, 6.5), (1.19, 0.42, 4.2), (1.56, 0.30, 3.0), (2.0, 0.42, 3.2), (2.66, 0.20, 1.7), (3.01, 0.16, 1.3), (4.1, 0.10, 0.8), (5.3, 0.06, 0.5)):
        # Never quite round, a bell sounds two notes close together for each: that is the slow beating.
        for d, w in ((0.0, 0.6), (0.42 + 0.12 * k, 0.4)): out += g * w * np.sin(2 * np.pi * (f0 * k + d) * t + k) * np.exp(-t / die)
    knock = band(rng.normal(size=n), 90, 700) * np.exp(-t / 0.045)
    return (out * (1 - np.exp(-t / 0.006)) + 0.9 * knock / np.abs(knock).max()) * np.minimum(1, (n - np.arange(n)) / (RATE * 3))


def sweep(seed):
    """One stroke of a bamboo broom over stone: many thin twigs, louder in the middle."""
    r = np.random.default_rng(seed); n = int(RATE * 0.75); t = np.arange(n) / n; y = band(r.normal(size=n), 1500, 7000)
    grit = np.convolve((r.random(n) < 0.004) * r.uniform(0.3, 1, n), np.hanning(60), 'same')
    return y * (0.35 + grit) * np.sin(np.pi * t ** 0.8) ** 1.6


MADE = {'bell': (bell, 96), 'sweep-1': (lambda: sweep(4), 80), 'sweep-2': (lambda: sweep(9), 80), 'rope-1': (lambda: creak(3, 0.55, 34, 74), 80), 'rope-2': (lambda: creak(8, 0.72, 28, 60), 80), 'fridge-open': (lambda: fridge(True), 80), 'fridge-close': (lambda: fridge(False), 80), 'fridge-hum': (hum, 64), 'radio-lakeside': (lakeside, 96), 'radio-after-rain': (after_rain, 96), 'radio-by-the-fire': (by_the_fire, 96), 'kettle': (kettle, 80), 'whistle': (whistle, 64), 'pour': (pour, 80), 'purr': (purr, 64), 'meow': (meow, 64),
        'quack-1': (lambda: quack(1), 64), 'quack-2': (lambda: quack(5), 64), 'quack-3': (lambda: quack(8), 64), 'oar-1': (lambda: stroke(1), 80), 'oar-2': (lambda: stroke(2), 80), 'oar-3': (lambda: stroke(3), 80), 'page-1': (lambda: page(1), 80), 'page-2': (lambda: page(2), 80), 'knob': (knob, 64), 'shutter': (shutter, 64)}
os.makedirs(OUT, exist_ok=True)
wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(MADE)
for name in wanted:
    make, kbit = MADE[name]; y = make().astype(np.float64); y -= y.mean(); y *= 0.85 / np.abs(y).max()
    file = os.path.join(OUT, f'{name}.mp3')
    aud.Sound.buffer(y.astype(np.float32).reshape(-1, 1), RATE).write(file, RATE, 1, aud.FORMAT_S16, aud.CONTAINER_MP3, aud.CODEC_MP3, kbit * 1000)
    print(name, round(len(y) / RATE, 1), 's', os.path.getsize(file) // 1024, 'KB', 'rms', round(float(np.sqrt((y ** 2).mean())), 3), flush=True)
