import { describe, expect, it } from 'vitest';
import materials from '../layout/materials.json';
import { familyOf, tint } from '../src/render/surfaces';
import { wetShade } from '../src/weather/wet';
import * as THREE from 'three';

const of = (name: string) => (materials as Record<string, { tex?: string; color?: number[]; rough?: number; sealed?: number }>)[name];

describe('colours of the green house', () => {
  it('stains the boards and leaves the deck its old wood', () => {
    expect(of('deck-skirt')).toMatchObject({ tex: 'cladding', color: [1.35, 1.28, 1.2] });
    expect(of('cladding')).toMatchObject({ tex: 'cladding', color: [0.4455, 0.8448, 0.696] });
    expect(of('frame')).toMatchObject({ tex: 'oak', color: [0.62, 0.42, 0.27], rough: 0.9 });
    expect(of('celadon')).toMatchObject({ tex: 'zellige', color: [0.6, 0.8, 0.68] });
    // The kitchen's tiles and what is of black metal stay as they were.
    expect(of('zellige').color).toBeUndefined(); expect(of('black-metal').color).toEqual([0.03, 0.03, 0.03]);
  });

  it('lets soaked paint stay green, not black', () => {
    expect(wetShade(1, 0)).toBeCloseTo(0.42);
    expect(wetShade(1, of('cladding').sealed!)).toBeGreaterThan(0.7);
    expect(wetShade(0, 0)).toBe(1);
  });

  it('writes how well paint keeps water out into every corner', () => {
    const g = new THREE.BoxGeometry(); tint(g, 'cladding'); const gloss = g.getAttribute('gloss');
    expect(gloss.getZ(0)).toBeCloseTo(0.6, 2);
    const bare = new THREE.BoxGeometry(); tint(bare, 'deck-skirt'); expect(bare.getAttribute('gloss').getZ(0)).toBe(0);
    expect(familyOf('cladding')).toBe(familyOf('deck-skirt')); expect(familyOf('frame')).toBe(familyOf('oak'));
  });
});
