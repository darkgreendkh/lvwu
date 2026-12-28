import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { InteractionSystem } from '../src/interact/InteractionSystem';
import { jettySeat } from '../src/layout/grounds';
import { expandHouse } from '../src/layout/house';
import { PhysicsWorld, initPhysics } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { WEATHER } from '../src/weather/state';
import { World } from '../src/world/World';

async function setup() {
  await initPhysics();
  const physics = new PhysicsWorld();
  const player: { c: PlayerController | null } = { c: null };
  const camera = new THREE.PerspectiveCamera(65, 1.6, 0.05, 100);
  const world = new World(physics, { sit: (s) => player.c!.sit(s), isSitting: () => player.c!.sitting, feet: () => player.c!.position, eyes: () => camera });
  player.c = new PlayerController(camera);
  player.c.attach(physics, { position: new THREE.Vector3(0, 0.3, 6), yaw: 0 });
  world.scene.updateMatrixWorld(true);
  let prompt: string | null = null;
  const interaction = new InteractionSystem({ setPrompt: (t) => { prompt = t; } });
  const still = { forward: 0, right: 0, run: false };
  const tick = (forward = 0): void => player.c!.update(1 / 60, { ...still, forward }, { dx: 0, dy: 0 }, true);
  /** Stands at `feet` looking at `at`, optionally pressing E; returns the prompt. */
  const aim = (feet: THREE.Vector3, at: THREE.Vector3, press = false): string | null => {
    player.c!.teleport(feet, 0);
    const d = at.clone().sub(camera.position);
    player.c!.setAngles(Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)));
    interaction.update(camera, physics, world.interactables, press, true);
    return prompt;
  };
  return { world, player: player.c, aim, tick };
}

describe('things to use', () => {
  it('lights the hearth and puts it out from the rug, and warms the room bit by bit', async () => {
    const w = await setup();
    w.world.interactables.push(w.world.fire);
    w.world.scene.add(w.world.fire.object);
    w.world.scene.updateMatrixWorld(true);
    const rug = new THREE.Vector3(-3.9, 0.3, 0.3); const box = new THREE.Vector3(-5.2, 0.85, 0.3);
    expect(w.aim(rug, box, true)).toBe('点燃壁炉');
    expect(w.world.fire.burning).toBe(true);
    w.world.fire.update(0.5);
    const early = WEATHER.fire.value;
    // Says once when it has caught, so the floor's reflection can be renewed.
    const caught = Array.from({ length: 80 }, () => w.world.fire.update(0.05)).filter(Boolean);
    expect(caught.length).toBe(1);
    expect(WEATHER.fire.value).toBeGreaterThan(early * 3);
    expect(w.aim(rug, box, true)).toBe('熄灭壁炉');
    for (let i = 0; i < 40; i++) w.world.fire.update(0.05);
    expect(WEATHER.fire.value).toBe(0);
    expect(w.world.fire.flames.visible).toBe(false);
  });

  it('offers every seat from its own stand-up spot, seats the player and lets them up again', async () => {
    const w = await setup();
    const missing: string[] = [];
    for (const s of [...expandHouse().seats, jettySeat()]) {
      const stand = new THREE.Vector3(...s.stand);
      if (w.aim(stand, new THREE.Vector3(...s.position), true) !== '坐一会儿') { missing.push(s.id); continue; }
      expect(w.player.currentSeatId).toBe(s.id);
      for (let i = 0; i < 300 && !w.player.settled; i++) w.tick();
      expect(w.player.settled, s.id).toBe(true);
      w.tick(1); expect(w.player.sitting, s.id).toBe(false);
      for (let i = 0; i < 150 && !w.player.afoot; i++) w.tick(1);
      expect(w.player.position.distanceTo(stand), s.id).toBeLessThan(0.3);
    }
    expect(missing).toEqual([]);
  });

  it('switches every lamp and works every door from both sides', async () => {
    const w = await setup();
    const spots: Record<string, [number, number, number]> = {
      'floor-lamp': [-4.6, 0.3, -2.5], 'dining-pendant': [1.5, 0.3, 1.7], 'bed-lamp': [-1.7, 3.3, -2.6], 'desk-lamp': [3.9, 3.3, 2.4],
    };
    for (const f of expandHouse().furniture.filter((q) => q.lamp)) {
      const at = new THREE.Vector3(f.base[0], f.base[1] + f.size[1] * 0.75, f.base[2]);
      expect(w.aim(new THREE.Vector3(...spots[f.id]), at), f.id).toBe(`打开${f.lamp}`);
    }
    for (const d of w.world.doors) {
      const [x, y, z] = d.spec.center;
      const [ux, uz] = d.spec.along;
      for (const s of [-1, 1]) {
        const feet = new THREE.Vector3(x + uz * s * 0.5, y, z + ux * s * 0.5);
        // Folded back, a leaf of the double door stands square to the wall.
        // The gate's leaves stand half across the way.
        const at = d.id === 'gate' ? d.object.children[0].children[0].getWorldPosition(new THREE.Vector3()) : d.isOpen && d.spec.type === 'double' ? new THREE.Vector3(x + d.spec.swing[0] * 0.5, y + 1, z + d.spec.width / 2) : d.isOpen
          ? new THREE.Vector3(x + ux * d.spec.width * 0.46, y + 1, z + uz * d.spec.width * 0.46 - 0.07) // the inner track
          : new THREE.Vector3(x, y + 1, z);
        expect(w.aim(feet, at), `${d.spec.id} ${s}`).toBe(`${d.isOpen ? '关上' : '打开'}${d.spec.name}`);
      }
    }
  });

  it('does not reach through walls', async () => {
    const w = await setup();
    // The bedroom door is 1.3 m away from this corner of the study, behind the wall.
    expect(w.aim(new THREE.Vector3(0.1, 3.3, 1.3), new THREE.Vector3(-0.24, 4.4, 0.06))).toBeNull();
    // The same door from the corridor, with nothing in between.
    expect(w.aim(new THREE.Vector3(0.9, 3.3, 0.06), new THREE.Vector3(-0.24, 4.4, 0.06))).toBe('打开卧室门');
  });
});

describe('looked at from behind the walker', () => {
  it('things are reached by the walker, however far the eye is', () => {
    const thing = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshStandardMaterial()); thing.updateMatrixWorld(true); let used = 0;
    let prompt: string | null = null; const sees = new InteractionSystem({ setPrompt: (t) => { prompt = t; } }); const items = [{ object: thing, prompt: () => 'x', interact: () => { used++; } }]; const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 0, 4.2);
    sees.update(camera, null, items, true, true); expect(prompt).toBeNull();
    sees.update(camera, null, items, true, true, new THREE.Vector3(0.4, 0, 1.9)); expect(prompt).toBe('x'); expect(used).toBe(1); expect(sees.spot.z).toBeCloseTo(0.2);
    sees.update(camera, null, items, true, true, new THREE.Vector3(0.4, 0, 3.2)); expect(prompt).toBeNull(); expect(used).toBe(1);
  });
});
