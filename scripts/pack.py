"""Packs models (.glb -> .glbz) and skies (.hdr -> .hdrz) for the way to the browser, without losing a bit: neighbours are written as differences, bytes of a kind side by side, then deflated.
Files of plain numbers (.bin -> .binz) go the same way. src/render/unpack.ts takes them apart again. A packed model takes the plain one's place; a sky build/sky/<name>.hdr goes to public/assets/sky/<name>.hdrz.
usage: python scripts/pack.py <file.glb|file.hdr>...   |   python scripts/pack.py --open <file.hdrz> <file.hdr>
       python scripts/pack.py --round <file.glbz>...: takes the noise out of the picture coordinates of models packed before slim_glb.py did so"""
import json, os, struct, sys, zlib
import numpy as np

SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def _planes(a, width):
    return np.frombuffer(np.ascontiguousarray(a).tobytes(), np.uint8).reshape(-1, width).T.tobytes()


def _columns(raw, stride, width):
    """Every column (`width` bytes of each `stride`) as steps from row to row, small ones near zero."""
    signed = {1: np.int8, 2: np.int16, 4: np.int32}[width]; plain = {1: np.uint8, 2: np.uint16, 4: np.uint32}[width]
    m = np.frombuffer(raw, plain).reshape(-1, stride // width); d = np.diff(m, axis=0, prepend=np.zeros((1, m.shape[1]), plain)).astype(signed)
    return _planes((((d << 1) ^ (d >> (8 * width - 1))).astype(plain)).T, width)


def pack_model(file):
    data = open(file, 'rb').read(); n = struct.unpack('<I', data[12:16])[0]; doc, body = json.loads(data[20:20 + n]), data[28 + n:]; how, out = [], []
    kind = {a['bufferView']: a for a in doc['accessors']}
    for i, v in enumerate(doc['bufferViews']):
        a = kind[i]; width = SIZE[a['componentType']]; stride = v.get('byteStride', width * WIDE[a['type']]); raw = body[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
        # Numbers with a point are steadier in halves: their upper ones hardly change.
        width = 2 if a['componentType'] == 5126 else width
        if len(raw) % stride: raise SystemExit(f'{file}: a view that does not come out even')
        how.append([width, stride]); out.append(_columns(raw, stride, width))
    text = json.dumps({'doc': doc, 'how': how}, separators=(',', ':')).encode()
    packed = zlib.compress(struct.pack('<4sI', b'LVM1', len(text)) + text + b''.join(out), 9)
    with open(file + 'z', 'wb') as f: f.write(packed)
    os.remove(file)
    return len(data), len(packed)


def pack_fields(file, how):
    """`how`: [bytes, stride, width] for each stretch of the file, from its start; whatever is left at the end goes as it is."""
    raw = open(file, 'rb').read(); left = len(raw) - sum(n for n, _, _ in how); how = [[int(n), s, w] for n, s, w in how if n] + ([[left, 1, 1]] if left else []); at, out = 0, []
    for n, stride, width in how: out.append(_columns(raw[at:at + n], stride, width)); at += n
    text = json.dumps(how, separators=(',', ':')).encode(); packed = zlib.compress(struct.pack('<4sI', b'LVF1', len(text)) + text + b''.join(out), 9)
    with open(file + 'z', 'wb') as f: f.write(packed)
    if open_fields(file + 'z') != raw: raise SystemExit(f'{file}: does not open as it was closed')
    os.remove(file)
    return len(raw), len(packed)


def open_fields(file):
    raw = zlib.decompress(open(file, 'rb').read()); n = struct.unpack('<I', raw[4:8])[0]; at, out = 8 + n, []
    for size, stride, width in json.loads(raw[8:8 + n]): out.append(_from_columns(raw[at:at + size], stride, width)); at += size
    return b''.join(out)


def _from_columns(b, stride, width):
    """What `_columns` was given."""
    plain = {1: np.uint8, 2: np.uint16, 4: np.uint32}[width]; z = np.frombuffer(b, np.uint8).reshape(width, -1).T.copy().view(plain).reshape(stride // width, -1)
    return np.ascontiguousarray(np.cumsum((z >> 1) ^ (0 - (z & 1)).astype(plain), axis=1, dtype=plain).T).tobytes()


def round_model(file):
    from slim_glb import rounded
    old = open(file, 'rb').read(); raw = zlib.decompress(old); n = struct.unpack('<I', raw[4:8])[0]; head = json.loads(raw[8:8 + n]); doc = head['doc']; at = 8 + n; out = [raw[:at]]
    flat = {doc['accessors'][p['attributes']['TEXCOORD_0']]['bufferView'] for m in doc['meshes'] for p in m['primitives'] if 'TEXCOORD_0' in p['attributes'] and doc['accessors'][p['attributes']['TEXCOORD_0']]['componentType'] == 5126}
    for i, (v, (width, stride)) in enumerate(zip(doc['bufferViews'], head['how'])):
        b = raw[at:at + v['byteLength']]; at += v['byteLength']
        if i in flat:
            plain = _from_columns(b, stride, width)
            if _columns(plain, stride, width) != b: raise SystemExit(f'{file}: does not open as it was closed')
            b = _columns(rounded(plain, 'TEXCOORD_0'), stride, width)
        out.append(b)
    packed = zlib.compress(b''.join(out), 9)
    with open(file, 'wb') as f: f.write(packed)
    return len(old), len(packed)


def read_hdr(file):
    """A Radiance picture as height x width x RGBE."""
    b = open(file, 'rb').read(); i = b.index(b'\n\n') + 2; k = b.index(b'\n', i); s = b[i:k].split(); h, w = int(s[1]), int(s[3]); d = np.frombuffer(b, np.uint8, offset=k + 1); out = np.zeros((h, w, 4), np.uint8); o = 0
    for y in range(h):
        if d[o] != 2 or d[o + 1] != 2: raise SystemExit(f'{file}: not run-length coded')
        o += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(d[o])
                if n > 128: out[y, x:x + n - 128, c] = d[o + 1]; o += 2; x += n - 128
                else: out[y, x:x + n, c] = d[o + 1:o + 1 + n]; o += 1 + n; x += n
    return out


def write_hdr(file, a):
    """Plain runs of 128: longer, but quick, and every reader knows them."""
    h, w = a.shape[:2]; rows = []
    for y in range(h):
        rows.append(bytes((2, 2, w >> 8, w & 255)))
        for c in range(4):
            line = a[y, :, c].tobytes(); rows += [bytes((len(line[x:x + 128]),)) + line[x:x + 128] for x in range(0, w, 128)]
    os.makedirs(os.path.dirname(os.path.abspath(file)), exist_ok=True)
    with open(file, 'wb') as f: f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n' + f'-Y {h} +X {w}\n'.encode() + b''.join(rows))


def sky_file(file): return os.path.join(os.path.dirname(os.path.abspath(__file__)), '../public/assets/sky', os.path.basename(file) + 'z')


def pack_sky(file, to=None):
    a = read_hdr(file); f = a.astype(np.int16); zero = np.zeros_like(f)
    up, left, corner = zero.copy(), zero.copy(), zero.copy(); up[1:] = f[:-1]; left[:, 1:] = f[:, :-1]; corner[1:, 1:] = f[:-1, :-1]
    # Paeth's guess, as in PNG; red and blue then as steps from green.
    p = left + up - corner; da, db, dc = abs(p - left), abs(p - up), abs(p - corner)
    d = ((f - np.where((da <= db) & (da <= dc), left, np.where(db <= dc, up, corner))) & 255).astype(np.uint8); d[..., 0] -= d[..., 1]; d[..., 2] -= d[..., 1]
    packed = zlib.compress(struct.pack('<4sII', b'LVS1', a.shape[1], a.shape[0]) + d.transpose(2, 0, 1).tobytes(), 9)
    with open(to or sky_file(file), 'wb') as f: f.write(packed)
    return os.path.getsize(file), len(packed)


def open_sky(file):
    """The pixels of a packed sky again."""
    raw = zlib.decompress(open(file, 'rb').read()); _, w, h = struct.unpack('<4sII', raw[:12]); d = np.frombuffer(raw, np.uint8, offset=12).reshape(4, h, w).transpose(1, 2, 0).copy()
    d[..., 0] += d[..., 1]; d[..., 2] += d[..., 1]
    # Every pixel needs the ones to its left, above and in between: all of them lie on earlier slanting rows, so a whole such row goes at once.
    out = np.zeros((h + 1, w + 1, 4), np.int16)
    for s in range(w + h - 1):
        y = np.arange(max(0, s - w + 1), min(h, s + 1)); x = s - y
        left, up, corner = out[y + 1, x], out[y, x + 1], out[y, x]; p = left + up - corner; da, db, dc = abs(p - left), abs(p - up), abs(p - corner)
        out[y + 1, x + 1] = (d[y, x] + np.where((da <= db) & (da <= dc), left, np.where(db <= dc, up, corner))) & 255
    return out[1:, 1:].astype(np.uint8)


if __name__ == '__main__':
    if sys.argv[1] == '--open': write_hdr(sys.argv[3], open_sky(sys.argv[2])); sys.exit()
    for f in sys.argv[2 if sys.argv[1] == '--round' else 1:]: print(f, *(round(b / 1e6, 2) for b in (round_model if sys.argv[1] == '--round' else pack_model if f.endswith('.glb') else pack_sky)(f)), flush=True)
