// An open-face racing helmet for a family character: a round shell over the top, the back and the ears,
// cut high at the front so the whole face (and the fringe) shows, a short peak, a stripe over the top,
// a soft dark rim and the person's emblem on both sides and on the back (what the chase camera sees).
// Sized to the head it sits on: the shell is fitted round the head's own vertices (hair included), so
// hair stays inside it. One merged mesh, vertex-coloured, on the kart's glossy paint material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Figure } from './figure';
import { emblemGeometry, kartMaterials, type KartMaterials } from './kartModel';
import type { Look } from './look';

export interface HeadBox {
  /** The shell's centre and radii, in the head's rest frame (armature axes, metres, from the head joint). */
  centre: THREE.Vector3;
  half: THREE.Vector3;
}

/** The shell's cut line: polar angle from the top at azimuth phi (0 the front, pi the back). */
export function cutAt(phi: number, front: number, back: number): number {
  const k = (1 - Math.cos(phi)) / 2;
  return front + (back - front) * Math.pow(k, 0.8);
}

/**
 * Fits the shell round the head: from the vertices bound mostly to the head bone (hair included), an
 * ellipsoid centred about mid-skull, grown until every point it is meant to cover (all but the face below
 * the front cut, and long hair below the back cut) is inside it.
 */
export function headBox(f: Figure, front: number, back: number): HeadBox | null {
  const head = f.bones.head;
  if (!head) return null;
  const m = f.mesh, g = m.geometry, pos = g.getAttribute('position'), sk = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
  const idx = m.skeleton.bones.indexOf(head);
  const joint = f.restAP.get(head)!;
  const v = new THREE.Vector3();
  const pts: THREE.Vector3[] = [];
  let top = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    let w = 0;
    for (let j = 0; j < 4; j++) if (sk.getComponent(i, j) === idx) w += sw.getComponent(i, j);
    if (w < 0.5) continue;
    v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).sub(joint);
    if (v.y < 0) continue;
    pts.push(v.clone());
    if (v.y > top) top = v.y;
  }
  if (pts.length < 20) return null;
  // the cranium's width and depth from the upper half
  const box = new THREE.Box3();
  for (const p of pts) if (p.y >= top * 0.5) box.expandByPoint(p);
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  centre.y = top * 0.5;
  const half = new THREE.Vector3(size.x / 2, top - centre.y, size.z / 2);
  // grow it until everything it covers is inside
  let grow = 1;
  for (const p of pts) {
    const x = (p.x - centre.x) / half.x, y = (p.y - centre.y) / half.y, z = (p.z - centre.z) / half.z;
    const r = Math.hypot(x, y, z);
    if (r < 1e-6) continue;
    const th = Math.acos(Math.max(-1, Math.min(1, y / r)));
    const phi = Math.atan2(x, z);
    if (th > cutAt(phi, front, back) + 0.04) continue;
    grow = Math.max(grow, r);
  }
  half.multiplyScalar(grow);
  return { centre, half };
}

/** Writes a vertex into flat arrays. */
function push(arr: number[], x: number, y: number, z: number): void { arr.push(x, y, z); }

/**
 * The shell: the upper part of an ellipsoid (radii r) cut along a line that is high at the front (polar
 * angle `front` from the top) and low at the back (`back`), with an inner skin `thick` inside and a rim.
 * Coloured: `body`, a centre stripe `stripe` of half width `stripeW`, the rim `rim`.
 */
export function shellGeometry(r: THREE.Vector3, front: number, back: number, thick: number, colors: { body: THREE.Color; stripe: THREE.Color; rim: THREE.Color }, stripeW: number, seg = 56, rings = 18): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const idx: number[] = [];
  const grid = (scale: number, flip: boolean): number => {
    const start = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const phi = (i / seg) * Math.PI * 2;
      const tmax = cutAt(phi, front, back);
      for (let j = 0; j <= rings; j++) {
        const th = (j / rings) * tmax;
        const sx = Math.sin(th) * Math.sin(phi), sy = Math.cos(th), sz = Math.sin(th) * Math.cos(phi);
        push(pos, sx * r.x * scale, sy * r.y * scale, sz * r.z * scale);
        const n = new THREE.Vector3(sx / r.x, sy / r.y, sz / r.z).normalize();
        if (flip) n.negate();
        push(nor, n.x, n.y, n.z);
        const c = flip ? colors.rim : colors.body;
        push(col, c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < seg; i++) for (let j = 0; j < rings; j++) {
      const a = start + i * (rings + 1) + j, b = a + rings + 1;
      if (flip) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    return start;
  };
  const outer = grid(1, false);
  const inner = grid(1 - thick, true);
  // the rim: a band from the outer edge to the inner edge, rolled a little outwards
  const start = pos.length / 3;
  for (let i = 0; i <= seg; i++) {
    const phi = (i / seg) * Math.PI * 2;
    const th = cutAt(phi, front, back);
    for (const [k, out] of [[1, 1.02], [1 - thick, 1 - thick]] as const) {
      const sx = Math.sin(th) * Math.sin(phi), sy = Math.cos(th), sz = Math.sin(th) * Math.cos(phi);
      push(pos, sx * r.x * out, sy * r.y * k - (k === 1 ? 0.004 : 0), sz * r.z * out);
      const n = new THREE.Vector3(sx, -0.6, sz).normalize();
      push(nor, n.x, n.y, n.z);
      push(col, colors.rim.r, colors.rim.g, colors.rim.b);
    }
  }
  for (let i = 0; i < seg; i++) {
    const a = start + i * 2, b = a + 2;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  void outer; void inner;
  // the stripe: a band laid over the top, front edge to back edge, a hair above the shell
  if (stripeW > 0) {
    const st = pos.length / 3, n = 48;
    for (let i = 0; i <= n; i++) {
      // along the meridian x=0: from the front cut over the top to the back cut
      const a = -cutAt(Math.PI, front, back) + (i / n) * (cutAt(0, front, back) + cutAt(Math.PI, front, back));
      for (const side of [-1, 1]) {
        const u = (side * stripeW) / r.x;
        const sy = Math.cos(a) * Math.sqrt(Math.max(0, 1 - u * u)), sz = Math.sin(a) * Math.sqrt(Math.max(0, 1 - u * u));
        const nn = new THREE.Vector3(u / r.x, sy / r.y, sz / r.z).normalize();
        push(pos, u * r.x + nn.x * 0.003, sy * r.y + nn.y * 0.003, sz * r.z + nn.z * 0.003);
        push(nor, nn.x, nn.y, nn.z);
        push(col, colors.stripe.r, colors.stripe.g, colors.stripe.b);
      }
    }
    for (let i = 0; i < n; i++) {
      const a = st + i * 2, b = a + 2;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  return g;
}

function painted(g: THREE.BufferGeometry, color: string | THREE.Color, m: THREE.Matrix4): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  out.applyMatrix4(m);
  const c = new THREE.Color(color);
  const n = out.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  out.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (!out.getAttribute('uv')) out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  for (const k of Object.keys(out.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) out.deleteAttribute(k);
  return out;
}

/** The point and the outward normal of an ellipsoid (radii r) at polar angle th from the top, azimuth phi from the front. */
function onShell(r: THREE.Vector3, th: number, phi: number, lift: number): { p: THREE.Vector3; n: THREE.Vector3 } {
  const sx = Math.sin(th) * Math.sin(phi), sy = Math.cos(th), sz = Math.sin(th) * Math.cos(phi);
  const n = new THREE.Vector3(sx / r.x, sy / r.y, sz / r.z).normalize();
  const p = new THREE.Vector3(sx * r.x, sy * r.y, sz * r.z).addScaledVector(n, lift);
  return { p, n };
}

/** A badge facing along n at p (emblems are built facing +z). */
function badge(look: Look, size: number, p: THREE.Vector3, n: THREE.Vector3, up = new THREE.Vector3(0, 1, 0)): THREE.BufferGeometry {
  const z = n.clone().normalize();
  const x = up.clone().cross(z).normalize();
  const y = z.clone().cross(x);
  const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(p);
  return painted(emblemGeometry(look.emblem, size, 0.12), look.emblemColor, m);
}

export interface HelmetOptions {
  /** Where the front edge sits (polar angle from the top, radians): higher numbers come lower on the brow. */
  front?: number;
  back?: number;
  /** The shell a little bigger than the head (1 = touching the hair). */
  room?: number;
  peak?: boolean;
}

/**
 * The helmet for a figure, ready to be added to its head bone (null without a head). Built in the head's
 * rest frame and turned into the bone's own frame.
 */
export function buildHelmet(f: Figure, look: Look, top: boolean, mats?: KartMaterials, opts: HelmetOptions = {}): THREE.Object3D | null {
  if (f.fit.helmet.kind === 'none') return null;
  const front = opts.front ?? 0.36 * Math.PI, back = opts.back ?? 0.66 * Math.PI;
  const hb = headBox(f, front, back);
  const head = f.bones.head;
  if (!hb || !head) return null;
  const room = opts.room ?? 1.06;
  const r = new THREE.Vector3(hb.half.x * room, hb.half.y * room, hb.half.z * room);
  const colors = { body: new THREE.Color(look.helmet), stripe: new THREE.Color(look.stripe), rim: new THREE.Color('#202228') };
  const parts: THREE.BufferGeometry[] = [];
  parts.push(shellGeometry(r, front, back, 0.08, colors, r.x * 0.16, top ? 56 : 36, top ? 18 : 11).toNonIndexed());
  // emblems: both sides and the back
  const lift = r.x * 0.01;
  for (const side of [-1, 1]) {
    const s = onShell(r, 0.42 * Math.PI, side * Math.PI / 2, lift);
    parts.push(badge(look, r.y * 0.42, s.p, s.n));
  }
  const b = onShell(r, 0.36 * Math.PI, Math.PI, lift);
  parts.push(badge(look, r.y * 0.46, b.p, b.n));
  // a short rounded peak over the brow
  if (opts.peak ?? false) {
    const e = onShell(r, front, 0, 0);
    const peak = new THREE.CylinderGeometry(r.x * 0.78, r.x * 0.78, r.y * 0.05, 28, 1, false, -Math.PI * 0.32, Math.PI * 0.64);
    parts.push(painted(peak, look.stripe, new THREE.Matrix4().compose(
      new THREE.Vector3(0, e.p.y - r.y * 0.01, e.p.z - r.x * 0.58),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0, 0)), new THREE.Vector3(1, 1, 1))));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  if (!merged) return null;
  const mat = (mats ?? kartMaterials(top)).paint;
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = 'helmet';
  mesh.position.copy(hb.centre);
  // the head's rest frame (armature axes) inside the bone's own frame
  const holder = new THREE.Group();
  holder.name = 'helmetHolder';
  holder.quaternion.copy(f.restAQ.get(head)!).invert();
  holder.add(mesh);
  return holder;
}
