import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { GROUNDS, JETTY, groundHeight, groundSolids, shoreDistance, shorePoint } from '../layout/grounds';
import { POND, SPRING, FENCES, HILL, TRAILS, hillRamps, hillSolids } from '../layout/hill';
import { furnitureSolids, rotate } from '../layout/house';
import { treeSpots } from '../layout/trees';
import { solidRocks } from '../layout/undergrowth';
import type { House, Ramp, Solid } from '../layout/types';

/** The physics ground covers this square, centred on the playable circle. */
const GROUND_SIZE = 100;
const GROUND_SAMPLES = 201;
/** Invisible walls: how far past the waterline, and how high. */
const SHORE_GUARD = 0.35;
const GUARD_HEIGHT = 3;
/** Furniture lower than this could be jumped onto. */
const LOW = 1;
/** Of the furniture that is flat enough to stand on, the part that is not, in its own axes [x0, z0, x1, z1]: the pillows, the folded blankets, the raised backs. */
const TAKEN: Record<string, readonly [number, number, number, number]> = {
  bed: [-0.9, 0.3, 0.9, 1.075], 'bed-bench': [-0.7, -0.2, -0.12, 0.2], 'lounger-w': [-0.35, 0.18, 0.35, 0.975], 'lounger-e': [-0.35, 0.18, 0.35, 0.975],
};

function addSolid(physics: PhysicsWorld, s: Solid): void {
  if (!s.collide) return;
  physics.addBox(
    { x: s.center[0], y: s.center[1], z: s.center[2] },
    { x: s.size[0] / 2, y: s.size[1] / 2, z: s.size[2] / 2 }, s.rotY, 0,
    // A piece of furniture is one box around legs, arms and air, and so is a stair rail: it stops the player, not the crosshair.
    { guard: s.kind === 'furniture' || s.kind === 'handrail' });
  // For the same reason nobody jumps onto it: they would stand on air. A bed, a bench and a lounger do hold them.
  if (s.kind === 'furniture' && s.size[1] < LOW) {
    const [w, h, d] = s.size; const [x0, z0, x1, z1] = TAKEN[s.id] ?? [-w / 2, -d / 2, w / 2, d / 2]; const [dx, dz] = rotate((x0 + x1) / 2, (z0 + z1) / 2, s.rotY);
    physics.addBox({ x: s.center[0] + dx, y: s.center[1] + LOW / 2, z: s.center[2] + dz }, { x: (x1 - x0) / 2, y: (h + LOW) / 2, z: (z1 - z0) / 2 }, s.rotY, 0, { guard: true });
  }
}

function addRamp(physics: PhysicsWorld, r: Ramp): void {
  const dz = r.zHigh - r.zLow;
  const dy = r.yHigh - r.yLow;
  const length = Math.hypot(dz, dy);
  const half = 0.05;
  // Rotating +Z about X by `tilt` gives (0, -sin, cos): aim it along the slope.
  const tilt = Math.atan2(-dy, dz);
  const n = { y: Math.abs(dz) / length, z: (-dy * Math.sign(dz)) / length };
  physics.addBox(
    { x: (r.x[0] + r.x[1]) / 2, y: (r.yLow + r.yHigh) / 2 - n.y * half, z: (r.zLow + r.zHigh) / 2 - n.z * half },
    { x: (r.x[1] - r.x[0]) / 2, y: half, z: length / 2 }, 0, tilt);
}

/** Keeps the player out of the water, with a gap for the jetty, and on the jetty once there. */
function addShoreGuards(physics: PhysicsWorld): void {
  const steps = 150;
  const wall = (x0: number, z0: number, x1: number, z1: number, y: number): void => {
    const length = Math.hypot(x1 - x0, z1 - z0);
    physics.addBox({ x: (x0 + x1) / 2, y: y + GUARD_HEIGHT / 2, z: (z0 + z1) / 2 },
      { x: length / 2 + 0.03, y: GUARD_HEIGHT / 2, z: 0.05 }, Math.atan2(-(z1 - z0), x1 - x0), 0, { guard: true });
  };
  const y = GROUNDS.lake.waterY - 0.5;
  for (let i = 0; i < steps; i++) {
    const a = shorePoint(i / steps, -SHORE_GUARD);
    const b = shorePoint((i + 1) / steps, -SHORE_GUARD);
    const north = a[1] < JETTY.z1;
    const x0 = Math.min(a[0], b[0]);
    const x1 = Math.max(a[0], b[0]);
    if (north && x1 > JETTY.x0 && x0 < JETTY.x1) {
      // Clip the stretch the jetty crosses.
      const z = (x: number): number => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
      if (x0 < JETTY.x0) wall(x0, z(x0), JETTY.x0, z(JETTY.x0), y);
      if (x1 > JETTY.x1) wall(JETTY.x1, z(JETTY.x1), x1, z(x1), y);
    } else wall(a[0], a[1], b[0], b[1], y);
  }
  let shoreZ = JETTY.z0;
  while (shoreDistance((JETTY.x0 + JETTY.x1) / 2, shoreZ) > 0.6) shoreZ += 0.1;
  wall(JETTY.x0, shoreZ, JETTY.x0, JETTY.z1, JETTY.y);
  wall(JETTY.x1, shoreZ, JETTY.x1, JETTY.z1, JETTY.y);
  wall(JETTY.x0, JETTY.z1, JETTY.x1, JETTY.z1, JETTY.y);
}

/** The hill has a ground of its own, as fine as the lake's, on the same lattice where the two overlap. */
const HILL_CENTRE = HILL.field.z0 + GROUND_SIZE / 2;
/** Nobody goes farther than this into the woods up there. */
function addHill(physics: PhysicsWorld): void {
  const heights = new Float32Array(GROUND_SAMPLES * GROUND_SAMPLES); const at = (i: number): number => -GROUND_SIZE / 2 + (i * GROUND_SIZE) / (GROUND_SAMPLES - 1);
  for (let i = 0; i < GROUND_SAMPLES; i++) for (let j = 0; j < GROUND_SAMPLES; j++) {
    const x = at(i); const z = HILL_CENTRE + at(j); const bank = TRAILS.main.at(x, z);
    // Up the bank one walks on the middle of its broad steps, not on the slope beneath them.
    heights[i * GROUND_SAMPLES + j] = groundHeight(x, z) + (bank.d < 0.9 && bank.y > 1.4 && bank.y < HILL.bank ? 0.07 : 0);
  }
  physics.addHeightfield(heights, GROUND_SAMPLES, GROUND_SIZE, 0, HILL_CENTRE);
  for (const s of hillSolids()) addSolid(physics, s);
  for (const r of hillRamps()) addRamp(physics, r);
  for (const line of FENCES) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]; const [bx, bz] = line[i]; const long = Math.hypot(bx - ax, bz - az); const y = [groundHeight(ax, az), groundHeight(bx, bz), groundHeight((ax + bx) / 2, (az + bz) / 2)]; const low = Math.min(...y) - 2; const high = Math.max(...y) + 5;
    physics.addBox({ x: (ax + bx) / 2, y: (low + high) / 2, z: (az + bz) / 2 }, { x: long / 2 + 0.1, y: (high - low) / 2, z: 0.1 }, Math.atan2(-(bz - az), bx - ax), 0, { guard: true });
  }
  // Nobody wades into the pond or the spring; one gets into the hot water from its platform (hillSeats).
  for (const { at: [cx, cz], r: [rx, rz], y } of [POND, SPRING]) for (let i = 0; i < 20; i++) {
    const w = y < 7 ? 0.8 : 0.97; const p = (k: number): [number, number] => [cx + rx * w * Math.cos(k / 20 * Math.PI * 2), cz + rz * w * Math.sin(k / 20 * Math.PI * 2)]; const [ax, az] = p(i); const [bx, bz] = p(i + 1);
    physics.addBox({ x: (ax + bx) / 2, y: y + 0.7, z: (az + bz) / 2 }, { x: Math.hypot(bx - ax, bz - az) / 2 + 0.03, y: 1.6, z: 0.06 }, Math.atan2(-(bz - az), bx - ax), 0, { guard: true });
  }
  // Nobody climbs over the temple's walls, nor over its rail.
  for (const s of hillSolids()) if (/^(yard|rail|temple-gate-wall)/.test(s.id)) physics.addBox({ x: s.center[0], y: s.center[1] + 3, z: s.center[2] }, { x: s.size[0] / 2, y: 4, z: 0.12 + (s.size[2] > 1 ? s.size[2] / 2 : 0) }, s.rotY, 0, { guard: true });
}

export function buildColliders(physics: PhysicsWorld, house: House): void {
  const [cx, cz] = GROUNDS.play.center;
  const heights = new Float32Array(GROUND_SAMPLES * GROUND_SAMPLES);
  const at = (i: number): number => -GROUND_SIZE / 2 + (i * GROUND_SIZE) / (GROUND_SAMPLES - 1);
  for (let i = 0; i < GROUND_SAMPLES; i++) {
    for (let j = 0; j < GROUND_SAMPLES; j++) heights[i * GROUND_SAMPLES + j] = groundHeight(cx + at(i), cz + at(j));
  }
  physics.addHeightfield(heights, GROUND_SAMPLES, GROUND_SIZE, cx, cz);
  for (const s of [...house.solids, ...house.furniture.flatMap(furnitureSolids), ...groundSolids()]) addSolid(physics, s);
  for (const r of house.ramps) addRamp(physics, r);
  addShoreGuards(physics);
  for (const t of treeSpots()) {
    if (Math.hypot(t.x - cx, t.z - cz) > GROUNDS.play.radius + 1 && !(t.z < -14 && t.z > -100 && t.x > -40 && t.x < 22)) continue;
    physics.addCylinder({ x: t.x, y: groundHeight(t.x, t.z) + 1.5, z: t.z }, t.height * 0.025, 2);
  }
  for (const r of solidRocks()) physics.addCylinder({ x: r.x, y: r.y + r.r * 0.3, z: r.z }, r.r, r.r);
  // Open to the north, between the ends of the hill's fences.
  physics.addBoundaryWall(GROUNDS.play.radius, 20, 64, { guard: true, open: (x, z) => z < -11 && x > FENCES[0][0][0] && x < FENCES[1][0][0] }, cx, cz);
  addHill(physics);
}
