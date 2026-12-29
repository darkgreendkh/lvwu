"""Makes .glb files smaller without a visible change: normals and colours in 8 bits a channel, light texture coordinates in 16, bones in 8 (KHR_mesh_quantization); places to 1/16384 m, picture coordinates to 1/4096: what lies below is noise that does not pack.
usage: python scripts/slim_glb.py <file.glb>..."""
import json, struct, sys
import numpy as np

SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


STEPS = {'TEXCOORD_0': 4096, 'POSITION': 16384}


def rounded(raw, name): return (np.round(np.frombuffer(raw, np.float32).astype(np.float64) * STEPS[name]) / STEPS[name]).astype(np.float32).tobytes()


def slim(file):
    data = open(file, 'rb').read()
    n = struct.unpack('<I', data[12:16])[0]
    doc, body = json.loads(data[20:20 + n]), data[28 + n:]
    if 'KHR_mesh_quantization' in doc.get('extensionsUsed', []): return len(data), len(data)      # done before
    kind = {}
    for m in doc.get('meshes', []):
        for p in m['primitives']:
            for name, i in p['attributes'].items(): kind[i] = name
    out, views = bytearray(), []
    for i, a in enumerate(doc['accessors']):
        v = doc['bufferViews'][a['bufferView']]
        size = SIZE[a['componentType']] * WIDE[a['type']]
        if v.get('byteStride', size) != size: raise SystemExit(f'{file}: interleaved data is not handled')
        at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        raw = body[at:at + a['count'] * size]; stride = None
        if a['componentType'] == 5126 and kind.get(i) == 'NORMAL':
            q = np.frombuffer(raw, np.float32).reshape(-1, 3)
            q = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
            four = np.zeros((len(q), 4), np.int8); four[:, :3] = np.round(q * 127)
            raw, stride = four.tobytes(), 4
            a.update(componentType=5120, normalized=True)
        elif a['componentType'] == 5126 and kind.get(i) == 'TEXCOORD_1':
            q = np.frombuffer(raw, np.float32)
            # Outside 0..1 it would not fit; the light's layout never is.
            if q.min() >= 0 and q.max() <= 1:
                raw, stride = np.round(q * 65535).astype(np.uint16).tobytes(), 4
                a.update(componentType=5123, normalized=True)
        elif a['componentType'] == 5123 and a.get('normalized') and a['type'] == 'VEC4' and kind.get(i) == 'COLOR_0':
            raw, stride = np.round(np.frombuffer(raw, np.uint16) / 257).astype(np.uint8).tobytes(), 4
            a.update(componentType=5121)
        elif a['componentType'] == 5126 and kind.get(i) in STEPS:
            raw = rounded(raw, kind[i])
            if 'min' in a: q = np.frombuffer(raw, np.float32).reshape(-1, WIDE[a['type']]); a.update(min=q.min(0).tolist(), max=q.max(0).tolist())
        elif kind.get(i) in ('_JOINTS', '_WEIGHTS'):
            # What the cat's skin hangs on: numbers of bones, and shares in 255ths.
            q = np.frombuffer(raw, np.float32); shares = kind[i] == '_WEIGHTS'
            raw, stride = np.round(q * (255 if shares else 1)).astype(np.uint8).tobytes(), 4
            a.update(componentType=5121, normalized=shares); a.pop('min', None); a.pop('max', None)
        if a['componentType'] in (5120, 5121, 5123) and a.get('normalized') and stride:
            a.pop('min', None); a.pop('max', None)
        while len(out) % 4: out.append(0)
        view = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(raw)}
        if stride: view['byteStride'] = stride
        if 'target' in v: view['target'] = v['target']
        a['bufferView'] = len(views); a.pop('byteOffset', None); views.append(view); out += raw
    if doc.get('images'): raise SystemExit(f'{file}: pictures inside are not handled')
    doc['bufferViews'] = views
    while len(out) % 4: out.append(0)
    doc['buffers'] = [{'byteLength': len(out)}]
    for key in ('extensionsUsed', 'extensionsRequired'):
        if 'KHR_mesh_quantization' not in doc.setdefault(key, []): doc[key].append('KHR_mesh_quantization')
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(file, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(out)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(out), b'BIN\0') + out)
    return len(data), 28 + len(text) + len(out)


if __name__ == '__main__':
    for f in sys.argv[1:]: print(f, *(round(b / 1e6, 1) for b in slim(f)))
