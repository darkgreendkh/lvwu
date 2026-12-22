import * as THREE from 'three';

const blank = new THREE.DataTexture(new Float32Array([-100]), 1, 1, THREE.RedFormat, THREE.FloatType);
blank.needsUpdate = true;

/** Weather as every shader sees it. World sets the values; materials only ever hold these same objects. */
export const WEATHER = {
  wet: { value: 0 },
  /** Settled snow, 0 or 1. */
  snow: { value: 0 },
  /** Falling rain, 0..1: rings on water and puddles. */
  rain: { value: 0 },
  /** Seconds, shared with wind and water. */
  clock: { value: 0 },
  /** Height of the lowest open surface over the house square (see shelter.ts). */
  shelterMap: { value: blank },
  patches: { value: null as THREE.Texture | null },
  /** Light of the hearth right now, flicker included. */
  fire: { value: 0 },
  /** Daylight on the outside doors next to a sunny summer day. */
  doors: { value: 1 },
  /** Light coming from the sky's rim: what rain and mist look like. */
  haze: { value: new THREE.Color() },
  /** 1 by day; at night next to nothing: what is left of light that shaders make up without measuring it. */
  day: { value: 1 },
  /** How fast it swallows things, per metre; 0 on clear days. */
  mist: { value: 0 },
};
