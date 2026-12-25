import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { JETTY, WATER_Y, groundHeight, shoreDistance } from '../layout/grounds';
import { expandHouse } from '../layout/house';
import type { PlacedItem, SeatPlace } from '../layout/types';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { SeatSpec } from '../player/Seat';
import { atRail, inBed, onChair, moved, onEdge, onGround, onLounger, onSide, onSofa, outOf, type Place } from '../player/Posture';
import { hitbox } from './hitbox';

type V3 = THREE.Vector3;
const V = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);

/** Whether one may rest there: on one's feet, and the cat is not within `near`. */
type Free = (at: V3, near: number) => boolean;

/** How one gets onto each thing there is to sit on. */
export function seatSpec(s: SeatPlace, f?: PlacedItem): SeatSpec {
  const h = f ? s.position[1] - f.base[1] : s.position[1] - s.stand[1]; const make = (place: (from: V3) => Place, pitch = 0): SeatSpec => ({ id: s.id, position: V(...s.position), yaw: s.yaw, standPosition: V(...s.stand), pitch, place, half: f && f.type !== 'chair' ? [f.size[0] / 2, f.size[2] / 2] : undefined });
  // The cushion at the end of the jetty: legs over the edge.
  if (!f) return make(() => ({ stand: V(0, -h, 0.10), rests: [moved(onEdge(JETTY.y - WATER_Y, h, 1), V(0, -h, -(JETTY.z1 - s.position[2])))] }));
  if (f.type === 'lounger') return make((from) => { const side = from.x > 0 ? 1 : -1; return { stand: V(side * (f.size[0] / 2 + 0.30), -h, -0.1), rests: [onSide(h, f.size[0] / 2 + 0.05, side, -0.1), onLounger()] }; }, 0.12);
  // Between chair and table there is no room to stand: one comes from the side.
  if (f.type === 'chair') return make((from) => ({ stand: V((from.x > 0 ? 1 : -1) * 0.37, -h, 0.02), rests: [onChair(h)] }));
  const deep = f.type === 'sofa' ? (f.size[2] > 0.9 ? 0.25 : 0.12) : 0; const front = V(0, -h, f.type === 'bench' ? -0.40 : -0.42 - deep); return make(() => ({ stand: front, rests: [f.type === 'bench' ? onChair(h) : onSofa(h, deep)] }));
}

/** The bed, to lie down on from either side. */
function bed(f: PlacedItem, sit: (s: SeatSpec) => void, free: Free): Interactable {
  const top = 0.555; const on = V(f.base[0], f.base[1] + top, f.base[2]); const spec = (side: number): SeatSpec => { const seat = { position: V(f.base[0], f.base[1] + top, f.base[2]), yaw: f.rotY }; return { id: 'bed', ...seat, pitch: 0.25, standPosition: outOf(seat, V(side * 1.24, -top, 0), V(0, 0, 0)), place: () => ({ stand: V(side * 1.2, -top, 0), rests: ((edge) => [edge, inBed(side * 0.40, edge)])(onSide(top, 0.9, side, 0)) }) }; };
  const object = hitbox([f.size[0], 0.62, f.size[2]], { x: f.base[0], y: f.base[1] + 0.31, z: f.base[2] }, f.rotY); let side = 1;
  return { object, hands: 0, prompt: () => (free(on, 1.1) ? '躺一会儿' : null), interact: () => sit(spec(side)), set from(p: V3) { side = -(p.x - f.base[0]) * Math.cos(f.rotY) > 0 ? -1 : 1; } } as Interactable & { from: V3 };
}

/** What a rail is out of reach behind, up to this far from it. */
const RAIL = 1.1; const REACH = 0.40;

/** Leaning on the rails of the terrace, wherever nothing stands in front of them. */
class Rail implements Interactable {
  readonly object: THREE.Object3D; readonly reach = 1.9; readonly hands = 0;
  constructor(private readonly box: { x0: number; x1: number; z0: number; z1: number; y: number }, private readonly feet: () => V3, private readonly eyes: () => THREE.Camera, private readonly physics: PhysicsWorld, private readonly sit: (s: SeatSpec) => void, private readonly free: Free) {
    const { x0, x1, z0, z1, y } = box; this.object = hitbox([x1 - x0 + 0.05, 0.22, z1 - z0 + 0.05], { x: (x0 + x1) / 2, y: y + RAIL - 0.06, z: (z0 + z1) / 2 });
  }
  /** Where one would stand, and which way one would look. */
  private spot(): SeatSpec | null {
    const { box, physics } = this; const p = this.feet(); if (Math.abs(p.y - box.y) > 0.3) return null; const wide = box.x1 - box.x0 > box.z1 - box.z0; const mid = wide ? (box.z0 + box.z1) / 2 : (box.x0 + box.x1) / 2; const away = wide ? p.z - mid : p.x - mid; const s = Math.sign(away) || 1;
    // Straight ahead of where one is, but not into a corner.
    const look = this.eyes().rotation.y; const ahead = Math.abs(away) - REACH; const dx = -Math.sin(look); const dz = -Math.cos(look); const toward = wide ? -s * dz : -s * dx; const slide = toward > 0.5 ? Math.min(0.6, Math.max(0, ahead) / toward) * (wide ? dx : dz) : 0;
    const along = THREE.MathUtils.clamp((wide ? p.x : p.z) + slide, (wide ? box.x0 : box.z0) + 0.42, (wide ? box.x1 : box.z1) - 0.42); const at = wide ? V(along, box.y, mid + s * REACH) : V(mid + s * REACH, box.y, along);
    if (at.distanceTo(p) > 1.5 || physics.castBall({ x: p.x, y: p.y + 0.35, z: p.z }, { x: at.x - p.x, y: 0, z: at.z - p.z }, 0.14, at.distanceTo(p)) < at.distanceTo(p) - 0.03) return null;
    const yaw = wide ? (s > 0 ? 0 : Math.PI) : s > 0 ? Math.PI / 2 : -Math.PI / 2; return { id: 'rail', position: at, yaw, standPosition: at.clone(), pitch: -0.08, place: () => ({ stand: V(0, 0, 0), rests: [atRail()] }) };
  }
  prompt(): string | null { return this.free(this.feet(), 0) && this.spot() ? '靠着栏杆' : null; }
  interact(): void { const s = this.spot(); if (s) this.sit(s); }
}

/** The bed and the rails: things to rest on that are no seats. */
export function resting(physics: PhysicsWorld, feet: () => V3, eyes: () => THREE.Camera, sit: (s: SeatSpec) => void, free: Free): Interactable[] {
  const house = expandHouse(); const lies = bed(house.furniture.find((f) => f.id === 'bed')!, sit, free) as Interactable & { from: V3 }; const { interact } = lies; lies.interact = () => { lies.from = feet(); interact(); };
  return [lies, ...house.solids.filter((s) => s.kind === 'rail' && s.id !== 'rail-stairwell').map((s) => new Rail({ x0: s.center[0] - s.size[0] / 2, x1: s.center[0] + s.size[0] / 2, z0: s.center[2] - s.size[2] / 2, z1: s.center[2] + s.size[2] / 2, y: s.center[1] - s.size[1] / 2 }, feet, eyes, physics, sit, free))];
}

/** Sitting down on the ground where one stands, looking `yaw`: with the legs over an edge where there is one ahead. Null where there is no room. */
export function groundSeat(physics: PhysicsWorld, p: V3, yaw: number): SeatSpec | null {
  if (shoreDistance(p.x, p.z) < 0.25 && p.y < 0 && !(p.x > JETTY.x0 && p.x < JETTY.x1 && p.z > JETTY.z0)) return null; const dir = (a: number): V3 => V(-Math.sin(a), 0, -Math.cos(a));
  const level = (x: number, z: number): number => { const y = physics.castRay({ x, y: p.y + 0.6, z }, { x: 0, y: -1, z: 0 }, 30, { throughGuards: true }); return y === null ? groundHeight(x, z) : p.y + 0.6 - y; };
  const clear = (at: V3, d: V3, far: number): boolean => physics.castBall({ x: at.x, y: at.y + 0.36, z: at.z }, d, 0.2, far) >= far - 0.02;
  // The nearest edge within a step, square to it.
  let edge: { yaw: number; far: number } | null = null;
  for (const a of [0, 0.35, -0.35, 0.7, -0.7]) { const d = dir(yaw + a); for (let r = 0.1; r < 0.9; r += 0.05) { if (level(p.x + d.x * r, p.z + d.z * r) < p.y - 0.24) { if (!edge || r < edge.far - 0.02) edge = { yaw: yaw + a, far: r }; break; } } }
  if (edge) {
    // Edges of decks and jetty run along the axes.
    const square = Math.round(edge.yaw / (Math.PI / 2)) * (Math.PI / 2); const d = dir(square); let far = 0; while (far < 1.1 && level(p.x + d.x * far, p.z + d.z * far) >= p.y - 0.24) far += 0.01;
    if (far < 1.05 && Math.abs(edge.yaw - square) < 0.8) { const at = V(p.x + d.x * far, p.y, p.z + d.z * far); const below = level(at.x + d.x * 0.35, at.z + d.z * 0.35); const deep = p.y - Math.max(below, shoreDistance(at.x + d.x * 0.35, at.z + d.z * 0.35) < 0 ? WATER_Y : -99); const lake = shoreDistance(at.x + d.x * 0.35, at.z + d.z * 0.35) < 0 && below < WATER_Y; const back = at.clone().addScaledVector(d, -0.36); const right = Math.abs(level(back.x - d.z * 0.62, back.z + d.x * 0.62) - p.y) < 0.05 ? 1 : -1; if (clear(p, V(back.x - p.x, 0, back.z - p.z), Math.max(0.01, Math.hypot(back.x - p.x, back.z - p.z)))) return { id: 'edge', position: at, yaw: square, standPosition: back, pitch: -0.1, place: () => ({ stand: V(0, 0, 0.36), rests: [onEdge(deep, 0, lake ? right : undefined)] }) }; }
  }
  // Behind one there has to be room to sit, else one takes it ahead.
  const d = dir(yaw); const flat = (r: number): boolean => Math.abs(level(p.x + d.x * r, p.z + d.z * r) - p.y) < 0.16; const at = p.clone();
  if (!(clear(p, d.clone().negate(), 0.55) && flat(-0.45))) { if (!(clear(p, d, 0.45) && flat(0.4))) return null; at.addScaledVector(d, 0.42); }
  return { id: 'ground', position: at, yaw, standPosition: at.clone(), pitch: -0.05, place: () => ({ stand: V(0, 0, 0), rests: [onGround()] }) };
}
