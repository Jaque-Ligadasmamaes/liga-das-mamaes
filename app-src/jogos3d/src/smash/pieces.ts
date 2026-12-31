import * as THREE from 'three';
import { BLOCK_COLORS, ballTexture, cardboardMaps, softShadowTexture, woodMaps } from '../stunt/textures';
import { blockInstances, plasticMaterial, rbox, withMaps } from '../stunt/scenery';
import { GROUND_Y, KINDS, PIECE_KINDS, type Layout, type PieceKind } from './layout';

/**
 * The toy pieces on screen: one InstancedMesh per kind (painted wooden blocks from the toy track's
 * atlas, painted pillars and dominoes, glossy bowling pins and party cups, cardboard boxes, a vinyl
 * beach ball), plus one instanced mesh of soft contact shadows under them all. The physics poses
 * are copied in every frame for the pieces that moved, with no allocation.
 */

export const DOMINO_COLORS = ['#e8473c', '#2f7fe0', '#f6b72f', '#3cb465', '#9a5bd6', '#f2802f'] as const;
export const CUP_COLORS = ['#e8473c', '#2f7fe0', '#ffcf1f', '#3cb465', '#ec5d9b'] as const;

/** A bowling pin about 3.4 tall, centred, white with two red neck stripes (vertex colours). */
function pinGeometry(): THREE.BufferGeometry {
  const H = KINDS.pin.hy, R = KINDS.pin.hx;
  // profile from the bottom up: (radius, height from -H)
  const prof: Array<[number, number]> = [
    [0, 0], [R * 0.62, 0], [R * 0.82, 0.25], [R * 0.98, 0.75], [R, 1.1], [R * 0.92, 1.55], [R * 0.66, 2.05], [R * 0.44, 2.35],
    [R * 0.4, 2.55], [R * 0.5, 2.82], [R * 0.56, 3.05], [R * 0.46, 3.3], [R * 0.22, 3.42], [0, 3.44],
  ];
  const pts = prof.map(([r, h]) => new THREE.Vector2(r, h - H - 0.02));
  const g = new THREE.LatheGeometry(pts, 20).toNonIndexed();
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const white = new THREE.Color('#f7f5f0'), red = new THREE.Color('#d8282e');
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) + H;
    const c = (h > 2.12 && h < 2.24) || (h > 2.34 && h < 2.46) ? red : white;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A party cup standing upside down: open rim at the bottom, its base on top, a rolled lip. */
function cupGeometry(): THREE.BufferGeometry {
  const H = KINDS.cup.hy, R = KINDS.cup.hx;
  // outside from the base's middle down to the rim, round the rolled lip, and back up the inside
  const outer: Array<[number, number]> = [[0, H], [R * 0.7, H], [R * 0.74, H - 0.06], [R * 0.97, -H + 0.12], [R, -H + 0.04], [R * 0.95, -H], [R * 0.9, -H + 0.08], [R * 0.68, H - 0.12], [0, H - 0.12]];
  const g = new THREE.LatheGeometry(outer.map(([r, y]) => new THREE.Vector2(r, y)), 22);
  g.computeVertexNormals();
  return g;
}

interface KindView { mesh: THREE.InstancedMesh; capacity: number; dirty: boolean }

function makeKind(kind: PieceKind, capacity: number, top: boolean): THREE.InstancedMesh {
  const k = KINDS[kind];
  let mesh: THREE.InstancedMesh;
  const n = Math.max(1, capacity);
  switch (kind) {
    case 'block': {
      mesh = blockInstances(Array.from({ length: n }, () => new THREE.Matrix4()), new Array<number>(n).fill(0));
      break;
    }
    case 'pillar': {
      const g = new THREE.CylinderGeometry(k.hx, k.hx, k.hy * 2, 24, 1);
      mesh = new THREE.InstancedMesh(g, withMaps(new THREE.MeshStandardMaterial({ roughness: 0.55 }), woodMaps(), 0.5), n);
      break;
    }
    case 'domino': {
      const g = rbox(k.hx * 2, k.hy * 2, k.hz * 2, 0.1);
      mesh = new THREE.InstancedMesh(g, withMaps(new THREE.MeshStandardMaterial({ roughness: 0.5 }), woodMaps(), 0.35), n);
      break;
    }
    case 'pin': mesh = new THREE.InstancedMesh(pinGeometry(), plasticMaterial(top, { vertexColors: true, roughness: 0.22 }), n); break;
    case 'cup': {
      const m = plasticMaterial(top, { roughness: 0.28 });
      m.side = THREE.DoubleSide;
      mesh = new THREE.InstancedMesh(cupGeometry(), m, n);
      break;
    }
    case 'box': {
      const g = rbox(k.hx * 2, k.hy * 2, k.hz * 2, 0.12);
      mesh = new THREE.InstancedMesh(g, withMaps(new THREE.MeshStandardMaterial({ roughness: 0.9 }), cardboardMaps(), 0.6), n);
      break;
    }
    default: {
      const g = new THREE.SphereGeometry(k.hx, top ? 40 : 28, top ? 24 : 16);
      mesh = new THREE.InstancedMesh(g, plasticMaterial(top, { map: ballTexture(), roughness: 0.38 }), n);
    }
  }
  mesh.name = `pieces-${kind}`;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

export class PieceViews {
  readonly group = new THREE.Group();
  readonly shadows: THREE.InstancedMesh;
  private readonly kinds = new Map<PieceKind, KindView>();
  private slots = new Int32Array(0);
  private kindOf: Array<KindView | undefined> = [];
  private sizes = new Float32Array(0);
  private count = 0;
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3(1, 1, 1);
  private readonly c = new THREE.Color();

  /** `layouts`: every round's layout, to size each kind's mesh once. */
  constructor(layouts: Layout[], top: boolean) {
    this.group.name = 'pieces';
    const cap = new Map<PieceKind, number>();
    let maxN = 0;
    for (const l of layouts) {
      const per = new Map<PieceKind, number>();
      for (const p of l.pieces) per.set(p.kind, (per.get(p.kind) ?? 0) + 1);
      for (const [k, n] of per) cap.set(k, Math.max(cap.get(k) ?? 0, n));
      maxN = Math.max(maxN, l.pieces.length);
    }
    for (const kind of PIECE_KINDS) {
      const n = cap.get(kind) ?? 0;
      if (n === 0) continue;
      const mesh = makeKind(kind, n, top);
      this.kinds.set(kind, { mesh, capacity: n, dirty: true });
      this.group.add(mesh);
    }
    // soft contact shadows on the floor, one per piece: they shrink and fade as a piece lifts off
    const shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', map: softShadowTexture(), transparent: true, depthWrite: false, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMat, Math.max(1, maxN));
    this.shadows.name = 'pieceShadows';
    this.shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    this.shadows.count = 0;
    this.group.add(this.shadows);
    this.slots = new Int32Array(maxN);
    this.sizes = new Float32Array(maxN);
  }

  /** A new round: hand out instance slots, colours and atlas tiles; everything at its start pose. */
  setLayout(l: Layout, poses?: Float32Array): void {
    for (const v of this.kinds.values()) { v.mesh.count = 0; v.dirty = true; }
    this.kindOf = [];
    this.count = l.pieces.length;
    l.pieces.forEach((p, i) => {
      const v = this.kinds.get(p.kind)!;
      const slot = v.mesh.count++;
      this.slots[i] = slot;
      this.kindOf[i] = v;
      const k = KINDS[p.kind];
      this.sizes[i] = Math.max(k.hx, k.hz) * 2;
      if (p.kind === 'block') {
        const tile = v.mesh.geometry.getAttribute('tile') as THREE.InstancedBufferAttribute;
        tile.setX(slot, p.tile % 8);
        tile.needsUpdate = true;
      } else if (p.kind === 'pillar' || p.kind === 'domino' || p.kind === 'cup') {
        const pal = p.kind === 'cup' ? CUP_COLORS : p.kind === 'domino' ? DOMINO_COLORS : BLOCK_COLORS;
        v.mesh.setColorAt(slot, this.c.set(pal[p.tile % pal.length]!));
        if (v.mesh.instanceColor) v.mesh.instanceColor.needsUpdate = true;
      }
    });
    this.shadows.count = this.count;
    if (poses) this.sync(poses, null);
    else {
      const tmp = new Float32Array(this.count * 7);
      l.pieces.forEach((p, i) => { tmp[i * 7] = p.x; tmp[i * 7 + 1] = p.y; tmp[i * 7 + 2] = p.z; tmp[i * 7 + 4] = Math.sin(p.yaw / 2); tmp[i * 7 + 6] = Math.cos(p.yaw / 2); });
      this.sync(tmp, null);
    }
  }

  /** Copies the poses in: only the pieces flagged in `moved` (all of them when it is null). */
  sync(poses: Float32Array, moved: Uint8Array | null): void {
    const m = this.m, p = this.p, q = this.q, s = this.s;
    let shadowsDirty = false;
    for (let i = 0; i < this.count; i++) {
      if (moved && !moved[i]) continue;
      const v = this.kindOf[i]!;
      const o = i * 7;
      p.set(poses[o]!, poses[o + 1]!, poses[o + 2]!);
      q.set(poses[o + 3]!, poses[o + 4]!, poses[o + 5]!, poses[o + 6]!);
      s.set(1, 1, 1);
      m.compose(p, q, s);
      v.mesh.setMatrixAt(this.slots[i]!, m);
      v.dirty = true;
      // its shadow: the piece's footprint, smaller and fainter (by size) as it rises
      const lift = Math.max(0, p.y - GROUND_Y - this.sizes[i]! * 0.5);
      const k = Math.max(0, 1 - lift / 10);
      const size = this.sizes[i]! * (1.45 + lift * 0.05) * k;
      q.set(0, 0, 0, 1);
      p.y = GROUND_Y + 0.03;
      s.set(size, 1, size);
      m.compose(p, q, s);
      this.shadows.setMatrixAt(i, m);
      shadowsDirty = true;
    }
    for (const v of this.kinds.values()) if (v.dirty) { v.mesh.instanceMatrix.needsUpdate = true; v.dirty = false; }
    if (shadowsDirty) this.shadows.instanceMatrix.needsUpdate = true;
  }

  /** Instanced draws (one per kind present plus the shadows), for the budget check. */
  meshes(): THREE.InstancedMesh[] {
    return [...[...this.kinds.values()].map(v => v.mesh), this.shadows];
  }
}
