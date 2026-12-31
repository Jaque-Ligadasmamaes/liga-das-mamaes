// The new items' toys on the track, each one merged geometry with its finish per vertex (surface.ts), drawn
// instanced: the wind-up mouse, the bunch of balloons, the jack-in-the-box (its box, and the puppet on a
// spring that jumps out of it), and the wind streaks of a slipstream. 1 unit is about 2 cm; +z is ahead.
import * as THREE from 'three';
import { M, ball, cyl, emblemGeometry, rbox } from './kartModel';
import { PAINT, Surfaces, type Finish } from './surface';

const FUR: Finish = { rough: 0.9, fuzz: 0.5 };
const GLOSS: Finish = { rough: 0.08, coat: 1 };
const BRASS: Finish = { rough: 0.25, metal: 0.7 };
const RUBBER: Finish = { rough: 0.18, coat: 1, fuzz: 0.25 };

function egg(s: Surfaces, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string, f: Finish, seg = 14, rot: readonly [number, number, number] = [0, 0, 0]): void {
  s.add(ball(1, seg, Math.max(6, Math.round(seg * 0.65))), color, f, M(x, y, z, rot[1], rx, ry, rz, rot[0], rot[2]));
}
function wire(s: Surfaces, pts: ReadonlyArray<readonly [number, number, number]>, r: number, color: string, f: Finish, seg = 12, round = 6): void {
  s.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, round, false), color, f);
}

/** The wind-up mouse, on the ground at the origin, running towards +z. */
export function mouseGeometry(): THREE.BufferGeometry {
  const s = new Surfaces();
  const fur = '#9d8be0', pale = '#e6ddff', pink = '#ff8fb4';
  egg(s, 0, 0.5, -0.1, 0.5, 0.44, 0.66, fur, FUR, 20);
  egg(s, 0, 0.36, -0.02, 0.42, 0.3, 0.6, pale, FUR, 16);
  egg(s, 0, 0.5, 0.5, 0.34, 0.32, 0.4, fur, FUR, 18);
  egg(s, 0, 0.44, 0.86, 0.08, 0.07, 0.07, '#ff5f92', GLOSS, 10);
  for (const k of [-1, 1]) {
    egg(s, k * 0.33, 0.9, 0.3, 0.27, 0.27, 0.07, fur, FUR, 16, [-0.2, k * 0.35, 0]);
    egg(s, k * 0.335, 0.9, 0.355, 0.18, 0.18, 0.04, pink, FUR, 12, [-0.2, k * 0.35, 0]);
    egg(s, k * 0.16, 0.6, 0.77, 0.07, 0.09, 0.05, '#17120f', GLOSS, 10, [0, k * 0.4, 0]);
    egg(s, k * 0.14, 0.64, 0.815, 0.025, 0.028, 0.015, '#ffffff', GLOSS, 6);
    for (const y of [-0.05, 0.05]) wire(s, [[k * 0.12, 0.42, 0.8], [k * 0.3, 0.42 + y, 0.82], [k * 0.46, 0.43 + y * 2.2, 0.76]], 0.012, '#fff6ff', PAINT, 4, 4);
    // little wheels: it is a toy, not a mouse
    for (const z of [-0.42, 0.36]) s.add(cyl(0.17, 0.17, 0.12, 14), '#2a2438', { rough: 0.6 }, M(k * 0.42, 0.17, z, 0, 1, 1, 1, 0, Math.PI / 2)).add(cyl(0.08, 0.08, 0.14, 10), '#ffd21f', PAINT, M(k * 0.42, 0.17, z, 0, 1, 1, 1, 0, Math.PI / 2));
  }
  wire(s, [[0, 0.42, -0.7], [0.1, 0.4, -0.95], [-0.08, 0.55, -1.2], [0.06, 0.8, -1.35]], 0.045, pink, FUR, 14);
  s.add(cyl(0.04, 0.04, 0.3, 8), '#ffd36a', BRASS, M(0, 1.02, -0.22));
  for (const k of [-1, 1]) s.add(new THREE.TorusGeometry(0.12, 0.045, 7, 16), '#ffd36a', BRASS, M(k * 0.14, 1.2, -0.22));
  return s.merge();
}

/** Five balloons on strings, tied behind the driver's seat (kart coordinates). */
export function balloonsGeometry(): THREE.BufferGeometry {
  const s = new Surfaces();
  const tie = [0, 1.1, -0.95] as const;
  for (const [x, y, z, c, tilt] of [
    [0, 3.5, -0.8, '#ff3f5f', 0], [-0.72, 3.05, -0.55, '#ffd21f', 0.3], [0.72, 3.1, -0.6, '#2f9bff', -0.3], [-0.36, 2.95, -1.3, '#3fd36a', 0.2], [0.4, 2.9, -1.35, '#ff8ad0', -0.2],
  ] as const) {
    egg(s, x, y, z, 0.43, 0.52, 0.43, c, RUBBER, 18, [0, 0, tilt]);
    s.add(new THREE.ConeGeometry(0.07, 0.1, 8), c, RUBBER, M(x + Math.sin(tilt) * 0.54, y - Math.cos(tilt) * 0.54, z, 0, 1, 1, 1, 0, tilt));
    // the shine, lying on the skin towards whoever is behind
    egg(s, x - 0.135, y + 0.245, z - 0.352, 0.065, 0.105, 0.028, '#ffffff', GLOSS, 14, [0.52, 0.36, 0.25]);
    wire(s, [[x + Math.sin(tilt) * 0.56, y - 0.56, z], [(x + tie[0]) / 2, (y - 0.5 + tie[1]) / 2, (z + tie[2]) / 2 - 0.08], tie], 0.014, '#ffffff', PAINT, 6, 4);
  }
  return s.merge();
}

/** The jack-in-the-box: a painted wooden cube with a star on each side, a gold frame and a crank (its foot at y 0). */
export function jackBoxGeometry(): THREE.BufferGeometry {
  const s = new Surfaces();
  const W = 1.3;
  s.add(rbox(W, W * 0.92, W, 0.09), '#e5337e', PAINT, M(0, W * 0.46, 0));
  for (const y of [0.07, W * 0.92 - 0.05]) s.add(rbox(W + 0.09, 0.15, W + 0.09, 0.05), '#ffcf3f', PAINT, M(0, y, 0));
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    s.add(cyl(0.4, 0.4, 0.03, 22), k % 2 ? '#25b7c9' : '#7a4fe0', PAINT, M(Math.sin(a) * W / 2, W * 0.46, Math.cos(a) * W / 2, a, 1, 1, 1, Math.PI / 2));
    s.add(emblemGeometry('star', 0.5, 0.16, false), '#ffe9a8', PAINT, M(Math.sin(a) * (W / 2 + 0.02), W * 0.46, Math.cos(a) * (W / 2 + 0.02), a));
  }
  wire(s, [[W / 2, 0.62, 0.36], [W / 2 + 0.2, 0.62, 0.36], [W / 2 + 0.22, 0.62, 0.4], [W / 2 + 0.22, 0.95, 0.4]], 0.035, '#dfe5ea', BRASS, 10);
  egg(s, W / 2 + 0.3, 0.97, 0.4, 0.1, 0.1, 0.1, '#ff8a2a', PAINT, 10);
  return s.merge();
}

/** What jumps out: a laughing puppet on a coil spring, from y 0 (inside the box) to about 2.6. */
export function jackPuppetGeometry(): THREE.BufferGeometry {
  const s = new Surfaces();
  const coil: Array<[number, number, number]> = [];
  for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2 * 5; coil.push([Math.cos(a) * 0.26, 0.1 + (i / 40) * 1.25, Math.sin(a) * 0.26]); }
  wire(s, coil, 0.05, '#dfe5ea', BRASS, 80, 5);
  // a ruff, a round face, a two-horned hat with bells
  for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; egg(s, Math.cos(a) * 0.3, 1.42, Math.sin(a) * 0.3, 0.15, 0.08, 0.15, k % 2 ? '#ffffff' : '#25b7c9', FUR, 10); }
  egg(s, 0, 1.86, 0, 0.44, 0.42, 0.42, '#ffd9b0', { rough: 0.5, coat: 0.4 }, 20);
  for (const f of [-1, 1]) {
    // (the face is on both sides: it laughs at the kart it caught and at the ones behind)
    for (const k of [-1, 1]) {
      egg(s, k * 0.16, 1.93, f * 0.385, 0.055, 0.08, 0.03, '#17120f', GLOSS, 10);
      egg(s, k * 0.27, 1.77, f * 0.32, 0.075, 0.05, 0.03, '#ff8f8f', FUR, 8);
    }
    egg(s, 0, 1.84, f * 0.43, 0.08, 0.08, 0.08, '#ff3f4f', GLOSS, 12);
    egg(s, 0, 1.68, f * 0.37, 0.13, 0.07, 0.04, '#7a1a2a', GLOSS, 12);
  }
  for (const [k, c] of [[-1, '#e5337e'], [1, '#7a4fe0']] as const) {
    egg(s, k * 0.2, 2.16, 0, 0.29, 0.22, 0.36, c, FUR, 14, [0, 0, k * -0.25]);
    wire(s, [[k * 0.25, 2.2, 0], [k * 0.45, 2.42, 0], [k * 0.68, 2.36, 0], [k * 0.78, 2.12, 0]], 0.12, c, FUR, 10, 8);
    egg(s, k * 0.8, 2.02, 0, 0.12, 0.12, 0.12, '#ffcf3f', BRASS, 10);
  }
  return s.merge();
}

export const STREAKS = 26;
/** The slipstream's streaks of wind: thin bright lines along the road, one draw. */
export function windStreaks(top: boolean): THREE.InstancedMesh {
  const g = new THREE.CylinderGeometry(0.5, 0.05, 1, 5, 1, true).rotateX(Math.PI / 2);
  const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color('#e9fbff').multiplyScalar(top ? 1.3 : 1), transparent: true, opacity: 0.62, depthWrite: false, toneMapped: false }), STREAKS);
  m.name = 'windStreaks';
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  m.count = 0;
  return m;
}
