import type * as THREE from 'three';
import type { ParticlePool } from './particles';

/** The light and air of a place. */
export interface Look {
  background: string;
  fog: { near: number; far: number; color?: string };
  hemi: { sky: string; ground: string; lite: number; top: number };
  /** `dir`: the way its light travels. */
  sun: { color: string; lite: number; top: number; dir: THREE.Vector3; target: { x: number; z: number } };
  /** Where the reflections are taken from, and how strong they are. */
  env: { x: number; y: number; z: number; intensity: number };
  /** The warm lamp of the top tier. */
  lamp: { color: string; power: number; reach: number };
}

/** A kart's place on the floor and its height. */
export interface Runner { x: number; y: number; z: number; speed: number }

/** What a circuit looks like: everything but the karts, built for the circuit in use and disposed with the scene. */
export interface Place {
  group: THREE.Group;
  /** The boost pads' material (the scene runs its `uTime`). */
  padMat: THREE.ShaderMaterial;
  look: Look;
  /** Where a warm lamp sits on the top tier. */
  lampAt: THREE.Vector3;
  /** Moves what moves (for show only: the race never touches it). */
  update(dt: number, karts: readonly Runner[], sparks: ParticlePool): void;
  /** Frees what disposing the group's tree does not. */
  dispose(): void;
}
