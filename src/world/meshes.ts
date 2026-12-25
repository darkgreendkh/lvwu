import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Handrail, PlacedItem, Solid } from '../layout/types';
import { material, type Tone } from './palette';

function boxGeometry(size: readonly number[], x: number, y: number, z: number, rotY = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
  if (rotY) g.rotateY(rotY);
  return g.translate(x, y, z);
}

/** Height of a stair rail above the step edges (HANDRAIL in blender/house.py). */
const HANDRAIL = 0.92;

/** One merged mesh per tone, so the whole shell costs a handful of draw calls. */
export function buildSolids(solids: Solid[], handrails: Handrail[] = []): THREE.Group {
  const byTone = new Map<Tone, THREE.BufferGeometry[]>();
  const put = (tone: Tone, g: THREE.BufferGeometry): void => { byTone.set(tone, [...(byTone.get(tone) ?? []), g]); };
  for (const s of solids) {
    if (s.kind === 'handrail') continue;
    put(s.kind as Tone, boxGeometry(s.size, s.center[0], s.center[1], s.center[2], s.rotY));
  }
  for (const r of handrails) for (let i = 1; i < r.points.length; i++) {
    const [[y0, z0], [y1, z1]] = [r.points[i - 1], r.points[i]];
    const g = new THREE.BoxGeometry(0.05, 0.05, Math.hypot(y1 - y0, z1 - z0)).rotateX(-Math.atan2(y1 - y0, z1 - z0));
    put('handrail', g.translate(r.x, (y0 + y1) / 2 + HANDRAIL, (z0 + z1) / 2));
    for (const [y, z] of [r.points[i - 1], r.points[i]]) put('handrail', boxGeometry([0.05, HANDRAIL, 0.05], r.x, y + HANDRAIL / 2, z));
  }
  const group = new THREE.Group();
  for (const [tone, list] of byTone) {
    const mesh = new THREE.Mesh(mergeGeometries(list), material(tone));
    const clear = tone === 'glass' || tone === 'rail' || tone === 'glasshouse-glass';
    mesh.name = `solids-${tone}`;
    mesh.castShadow = !clear;
    mesh.receiveShadow = !clear;
    group.add(mesh);
  }
  return group;
}

type Part = [tone: Tone, w: number, h: number, d: number, x: number, y: number, z: number];

/** Placeholder shapes, item-local: front = -Z, y from the floor. */
function parts(type: string, [w, h, d]: readonly number[]): Part[] {
  const legs = (tone: Tone, t: number, top: number): Part[] =>
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => [tone, t, top, t, sx * (w / 2 - t), top / 2, sz * (d / 2 - t)]);
  switch (type) {
    case 'rug': return [['rug', w, h, d, 0, h / 2, 0]];
    case 'sofa':
    case 'armchair': {
      const arm = 0.14;
      return [['soft', w, 0.3, d, 0, 0.21, 0], ['soft', w - arm * 2, 0.14, d - 0.2, 0, 0.42, -0.1], ['soft', w, h - 0.1, 0.2, 0, 0.1 + (h - 0.1) / 2, d / 2 - 0.1],
        ['soft', arm, 0.5, d, -w / 2 + arm / 2, 0.35, 0], ['soft', arm, 0.5, d, w / 2 - arm / 2, 0.35, 0]];
    }
    case 'chair': return [...legs('dark', 0.04, 0.44), ['furniture', w, 0.04, d, 0, 0.45, 0], ['furniture', w, h - 0.55, 0.04, 0, 0.55 + (h - 0.55) / 2, d / 2 - 0.02]];
    case 'stool': return [...legs('dark', 0.035, h - 0.04), ['furniture', w, 0.04, d, 0, h - 0.02, 0]];
    case 'table': return [...legs('dark', 0.05, h - 0.04), ['furniture', w, 0.04, d, 0, h - 0.02, 0]];
    case 'bench': return [...legs('dark', 0.04, h - 0.08), ['soft', w, 0.08, d, 0, h - 0.04, 0]];
    case 'shelf': {
      const n = Math.max(2, Math.round(h / 0.36));
      const out: Part[] = [['furniture', w, h, 0.02, 0, h / 2, d / 2 - 0.01]];
      for (let i = 0; i <= n; i++) out.push(['furniture', w, 0.03, d, 0, 0.015 + (i * (h - 0.03)) / n, 0]);
      const cols = Math.max(1, Math.round(w / 0.85));
      for (let i = 0; i <= cols; i++) out.push(['furniture', 0.03, h, d, -w / 2 + 0.015 + (i * (w - 0.03)) / cols, h / 2, 0]);
      for (let i = 0; i < n; i++) for (let c = 0; c < cols; c++) {
        const cell = (w - 0.03) / cols;
        const fill = cell * (0.45 + 0.4 * Math.abs(Math.sin(i * 7.1 + c * 3.7)));
        out.push([(i + c) % 2 ? 'dark' : 'soft', fill, ((h / n) * 0.68), d * 0.6, -w / 2 + 0.03 + cell * c + fill / 2, 0.03 + (i * (h - 0.03)) / n + (h / n) * 0.34, 0.03]);
      }
      return out;
    }
    case 'counter': return [['furniture', w - 0.02, h - 0.04, d - 0.04, 0, (h - 0.04) / 2, 0.01], ['stone', w, 0.04, d, 0, h - 0.02, 0]];
    case 'vanity': return [['furniture', w, h - 0.3, d, 0, 0.3 + (h - 0.3) / 2, 0], ['ceramic', 0.45, 0.1, 0.36, 0, h + 0.05, 0], ['glass', w * 0.8, 0.9, 0.02, 0, 1.55, d / 2 - 0.01]];
    case 'bed': return [['furniture', w, 0.3, d, 0, 0.15, 0], ['ceramic', w - 0.06, h - 0.3, d - 0.1, 0, 0.3 + (h - 0.3) / 2, 0], ['furniture', w + 0.1, 1.0, 0.06, 0, 0.5, d / 2],
      ['soft', 0.65, 0.14, 0.4, -0.42, h + 0.07, d / 2 - 0.32], ['soft', 0.65, 0.14, 0.4, 0.42, h + 0.07, d / 2 - 0.32], ['soft', w + 0.04, 0.08, d * 0.6, 0, h, -d * 0.18]];
    case 'tub': return [['ceramic', w, 0.1, d, 0, 0.05, 0], ['ceramic', w, h, 0.08, 0, h / 2, d / 2 - 0.04], ['ceramic', w, h, 0.08, 0, h / 2, -d / 2 + 0.04], ['ceramic', 0.08, h, d, -w / 2 + 0.04, h / 2, 0], ['ceramic', 0.08, h, d, w / 2 - 0.04, h / 2, 0]];
    case 'shower': return [['ceramic', w, 0.06, d, 0, 0.03, 0], ['glass', w, h, 0.02, 0, h / 2, -d / 2 + 0.01], ['glass', 0.02, h, d, w / 2 - 0.01, h / 2, 0], ['frame', 0.03, 0.03, 0.4, 0, 1.95, d / 2 - 0.2]];
    case 'toilet': return [['ceramic', w, 0.42, d * 0.68, 0, 0.21, -d * 0.16], ['ceramic', w, h, d * 0.3, 0, h / 2, d * 0.35]];
    case 'lounger': return [...legs('dark', 0.05, 0.26), ['furniture', w, 0.06, d, 0, 0.29, 0], ['soft', w - 0.06, 0.08, d - 0.05, 0, 0.36, 0]];
    case 'planter': return [['dark', w, h - 0.05, d, 0, (h - 0.05) / 2, 0], ['plant', w - 0.06, 0.32, d - 0.06, 0, h + 0.1, 0]];
    case 'awning': {
      const out: Part[] = legs('dark', 0.07, h - 0.1);
      for (const s of [-1, 1]) out.push(['dark', 0.07, 0.1, d, s * (w / 2 - 0.07), h - 0.1, 0], ['dark', w, 0.1, 0.07, 0, h - 0.1, s * (d / 2 - 0.07)]);
      return out;
    }
    case 'pergola': {
      const out: Part[] = legs('dark', 0.1, h);
      for (const s of [-1, 1]) out.push(['dark', w + 0.3, 0.14, 0.08, 0, h - 0.07, s * (d / 2 - 0.1)]);
      for (let i = 0; i < 9; i++) out.push(['dark', 0.05, 0.1, d + 0.3, -w / 2 + (i * w) / 8, h + 0.05, 0]);
      return out;
    }
    case 'floorlamp': return [['frame', 0.26, 0.03, 0.26, 0, 0.015, 0], ['frame', 0.03, h - 0.3, 0.03, 0, (h - 0.3) / 2, 0]];
    case 'tablelamp': return [['dark', 0.1, h - 0.18, 0.1, 0, (h - 0.18) / 2, 0]];
    case 'pendant': return [['frame', 0.012, 0.72, 0.012, 0, h + 0.36, 0]];
    default: return [['furniture', w, h, d, 0, h / 2, 0]];
  }
}

/** Each item is its own object owning its materials (interaction highlights them). */
export function buildItem(f: PlacedItem): THREE.Group {
  const group = new THREE.Group();
  group.name = f.id;
  const byTone = new Map<Tone, THREE.BufferGeometry[]>();
  for (const [tone, w, h, d, x, y, z] of parts(f.type, f.size)) byTone.set(tone, [...(byTone.get(tone) ?? []), boxGeometry([w, h, d], x, y, z)]);
  for (const [tone, list] of byTone) {
    const mesh = new THREE.Mesh(mergeGeometries(list), material(tone));
    mesh.castShadow = tone !== 'glass' && f.type !== 'rug';
    mesh.receiveShadow = tone !== 'glass';
    group.add(mesh);
  }
  if (f.type === 'lounger') {
    const back = new THREE.Mesh(new THREE.BoxGeometry(f.size[0] - 0.04, 0.08, 0.8), material('soft'));
    back.geometry.translate(0, 0, -0.4);
    back.rotation.x = Math.PI - 0.75;
    back.position.set(0, 0.36, 0.3);
    back.castShadow = true;
    group.add(back);
  }
  group.position.set(...f.base);
  group.rotation.y = f.rotY;
  return group;
}

export function buildDoorLeaf(width: number, height: number, glazed: boolean): THREE.Object3D {
  const group = new THREE.Group();
  const add = (tone: Tone, list: THREE.BufferGeometry[]): void => {
    const mesh = new THREE.Mesh(mergeGeometries(list), material(tone));
    mesh.castShadow = tone !== 'glass';
    group.add(mesh);
  };
  if (glazed) {
    const f = 0.06;
    add('frame', [boxGeometry([width, f, 0.05], 0, f / 2, 0), boxGeometry([width, f, 0.05], 0, height - f / 2, 0),
      boxGeometry([f, height, 0.05], -width / 2 + f / 2, height / 2, 0), boxGeometry([f, height, 0.05], width / 2 - f / 2, height / 2, 0)]);
    add('glass', [boxGeometry([width - f, height - f, 0.02], 0, height / 2, 0)]);
  } else {
    add('door', [boxGeometry([width, height, 0.045], 0, height / 2, 0)]);
    add('frame', [boxGeometry([0.13, 0.02, 0.14], width / 2 - 0.1, 1.0, 0), boxGeometry([0.13, 0.02, 0.14], -width / 2 + 0.1, 1.0, 0)]);
  }
  return group;
}

