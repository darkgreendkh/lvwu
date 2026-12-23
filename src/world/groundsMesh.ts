import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROUNDS, SHORELINE, WATER_Y, groundHeight, houseDistance, pathMask, shoreDistance, shorePoint, smoothstep } from '../layout/grounds';
import type { TreeSpot } from '../layout/trees';

const [PX, PZ] = GROUNDS.play.center;
const GRASS = new THREE.Color(0xb4c49b);
const WOODS = new THREE.Color(0x96a982);
const GRAVEL = new THREE.Color(0xd2cabb);
const SAND = new THREE.Color(0xc9bea4);

function colorAt(x: number, z: number, out: THREE.Color): THREE.Color {
  const d = shoreDistance(x, z);
  out.copy(GRASS).lerp(WOODS, smoothstep(8, 24, d) * smoothstep(3, 14, houseDistance(x, z)));
  out.lerp(SAND, 1 - smoothstep(0, 1.6, d));
  return out.lerp(GRAVEL, pathMask(x, z));
}

function paint(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    p.setY(i, groundHeight(x, z) + p.getY(i));
    colorAt(x, z, c).toArray(colors, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export function buildGround(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const near = new THREE.Mesh(paint(new THREE.PlaneGeometry(100, 100, 250, 250).rotateX(-Math.PI / 2).translate(PX, 0, PZ)), mat);
  // Rings from just inside the near square out to the hills, dropped a little where they overlap it.
  const rings: THREE.BufferGeometry = new THREE.RingGeometry(47, 300, 160, 70).rotateX(-Math.PI / 2).translate(PX, 0, PZ);
  const p = rings.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (Math.max(Math.abs(p.getX(i) - PX), Math.abs(p.getZ(i) - PZ)) < 49.5) p.setY(i, -0.6);
  const far = new THREE.Mesh(paint(rings), mat);
  near.receiveShadow = true;
  group.add(near, far);
  return group;
}

export function buildLake(): THREE.Mesh {
  // Drawn a little past the shoreline: the ground hides the rest.
  const edge = SHORELINE.map((_, i) => new THREE.Vector2(...shorePoint(i / SHORELINE.length, 0.4)));
  const g = new THREE.ShapeGeometry(new THREE.Shape(edge.map((p) => new THREE.Vector2(p.x, -p.y)))).rotateX(-Math.PI / 2).translate(0, WATER_Y, 0);
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x86abb5, roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.86 }));
  mesh.receiveShadow = true;
  return mesh;
}

export function buildTrees(spots: TreeSpot[]): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.CylinderGeometry(0.018, 0.028, 0.5, 6).translate(0, 0.25, 0);
  const crowns = {
    conifer: mergeGeometries([[0.2, 0.5, 0.42], [0.155, 0.42, 0.62], [0.1, 0.32, 0.84]].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 9).translate(0, y, 0))),
    broad: mergeGeometries([[0.24, 0, 0.62, 0], [0.18, 0.15, 0.52, 0.06], [0.17, -0.12, 0.55, -0.1], [0.16, 0.03, 0.82, 0.04]].map(([r, x, y, z]) => new THREE.IcosahedronGeometry(r, 1).translate(x, y, z))),
  };
  const place = (geometry: THREE.BufferGeometry, color: number, list: TreeSpot[], tint: boolean): void => {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 1 }), list.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    list.forEach((t, i) => {
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t.x * 13.7);
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, groundHeight(t.x, t.z) - 0.1, t.z), q, new THREE.Vector3(1, 1, 1).multiplyScalar(t.height)));
      if (tint) mesh.setColorAt(i, c.setScalar(0.88 + 0.12 * Math.sin(t.x * 5 + t.z * 3)));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  place(trunk, 0x9a8a76, spots, false);
  place(crowns.conifer, 0x7f9a7b, spots.filter((t) => t.conifer), true);
  place(crowns.broad, 0x9db585, spots.filter((t) => !t.conifer), true);
  return group;
}

/** Two pale ridges behind the hills. */
export function buildMountains(): THREE.Group {
  const group = new THREE.Group();
  for (const [radius, base, amp, color, seed] of [[420, 78, 26, 0x9db3b4, 1], [620, 150, 48, 0xb3c4cd, 5]]) {
    const n = 220;
    const pos: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const h = base + amp * (0.5 * Math.sin(3 * a + seed) + 0.3 * Math.sin(8 * a + seed * 2) + 0.16 * Math.sin(19 * a + seed) + 0.09 * Math.sin(43 * a));
      pos.push(Math.cos(a) * radius, -10, Math.sin(a) * radius, Math.cos(a) * radius, h, Math.sin(a) * radius);
      if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false }));
    mesh.position.set(PX, 0, PZ);
    group.add(mesh);
  }
  return group;
}
