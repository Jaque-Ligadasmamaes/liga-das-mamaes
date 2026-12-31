// The destruction mode's rigid-body world, on Rapier (WASM, loaded on demand: this module is only
// reached through a dynamic import, so the garage never downloads it). It holds one round's toy
// pieces, the floor, the fences and the walls, and the car as a kinematic box that the sim moves.
// Fixed time steps and a fixed build order keep a scripted run the same every time.
import RAPIER from '@dimforge/rapier3d-compat';
import { ARENA, GROUND_Y, G, KINDS, type Layout } from './layout';
import type { PhysicsWorld } from './sim';

type Rapier = typeof RAPIER;
let loading: Promise<Rapier> | null = null;

/** The physics library, initialised once per page. */
export function loadPhysics(): Promise<Rapier> {
  loading ??= RAPIER.init().then(() => RAPIER);
  return loading;
}

/** The room's walls (pieces never leave it). */
const ROOM = { x0: -100, x1: 128, z0: -178, z1: 48, h: 140 };

export interface WorldOptions {
  /** Start every piece asleep (default true): a target never shivers before it is hit. */
  asleep?: boolean;
  /** Half extents of the car's box. */
  car?: { hx: number; hy: number; hz: number };
  /** Solver iterations (default 4). */
  iterations?: number;
}

export class SmashWorld implements PhysicsWorld {
  readonly count: number;
  /** Per piece: x, y, z, qx, qy, qz, qw (kept up to date for the awake ones only). */
  readonly poses: Float32Array;
  /** Per piece: 1 while the body is awake (moving or about to). */
  readonly awake: Uint8Array;
  private readonly world: RAPIER.World;
  private readonly bodies: RAPIER.RigidBody[] = [];
  private readonly masses: Float32Array;
  private readonly car: RAPIER.RigidBody;
  private readonly carCollider: RAPIER.Collider;
  private readonly nextPos = { x: 0, y: 0, z: 0 };
  private readonly nextRot = { x: 0, y: 0, z: 0, w: 1 };
  private touch = 0;
  private freed = false;

  constructor(R: Rapier, layout: Layout, opts: WorldOptions = {}) {
    const asleep = opts.asleep ?? true;
    this.world = new R.World({ x: 0, y: -G, z: 0 });
    this.world.numSolverIterations = opts.iterations ?? 4;
    const w = this.world;
    // floor, fences round the arena, the room's walls
    const fixed = (hx: number, hy: number, hz: number, x: number, y: number, z: number, friction = 0.8): void => {
      w.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(friction).setRestitution(0.1));
    };
    fixed(260, 1, 260, 14, GROUND_Y - 1, -60, 0.9);
    const { x0, x1, z0, z1, fenceH } = ARENA;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    fixed((x1 - x0) / 2 + 1, fenceH / 2, 0.5, mx, GROUND_Y + fenceH / 2, z0 - 0.5);
    fixed((x1 - x0) / 2 + 1, fenceH / 2, 0.5, mx, GROUND_Y + fenceH / 2, z1 + 0.5);
    fixed(0.5, fenceH / 2, (z1 - z0) / 2 + 1, x0 - 0.5, GROUND_Y + fenceH / 2, mz);
    fixed(0.5, fenceH / 2, (z1 - z0) / 2 + 1, x1 + 0.5, GROUND_Y + fenceH / 2, mz);
    const rx = (ROOM.x0 + ROOM.x1) / 2, rz = (ROOM.z0 + ROOM.z1) / 2;
    fixed((ROOM.x1 - ROOM.x0) / 2, ROOM.h / 2, 2, rx, ROOM.h / 2, ROOM.z0 - 2);
    fixed((ROOM.x1 - ROOM.x0) / 2, ROOM.h / 2, 2, rx, ROOM.h / 2, ROOM.z1 + 2);
    fixed(2, ROOM.h / 2, (ROOM.z1 - ROOM.z0) / 2, ROOM.x0 - 2, ROOM.h / 2, rz);
    fixed(2, ROOM.h / 2, (ROOM.z1 - ROOM.z0) / 2, ROOM.x1 + 2, ROOM.h / 2, rz);

    this.count = layout.pieces.length;
    this.poses = new Float32Array(this.count * 7);
    this.awake = new Uint8Array(this.count);
    this.masses = new Float32Array(this.count);
    layout.pieces.forEach((p, i) => {
      const k = KINDS[p.kind];
      const half = p.yaw / 2;
      const desc = R.RigidBodyDesc.dynamic()
        .setTranslation(p.x, p.y, p.z)
        .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) })
        .setLinearDamping(0.05)
        .setAngularDamping(0.25)
        .setSleeping(asleep);
      const body = w.createRigidBody(desc);
      body.userData = i;
      const shaped = (c: RAPIER.ColliderDesc): RAPIER.ColliderDesc => c.setDensity(k.density).setFriction(k.friction).setRestitution(k.restitution);
      switch (k.shape) {
        case 'box': w.createCollider(shaped(R.ColliderDesc.cuboid(k.hx, k.hy, k.hz)), body); break;
        case 'cylinder': w.createCollider(shaped(R.ColliderDesc.cylinder(k.hy, k.hx)), body); break;
        case 'cup': w.createCollider(shaped(R.ColliderDesc.cylinder(k.hy, k.hx)), body); break;
        case 'ball': w.createCollider(shaped(R.ColliderDesc.ball(k.hx)), body); break;
        case 'pin':
          // a slim neck and a round belly low down: it stands, and topples at a nudge
          w.createCollider(shaped(R.ColliderDesc.cylinder(k.hy, k.hx * 0.62)), body);
          w.createCollider(shaped(R.ColliderDesc.ball(k.hx)).setTranslation(0, -k.hy * 0.42, 0), body);
          break;
      }
      this.bodies.push(body);
      this.masses[i] = body.mass();
      const o = i * 7;
      this.poses[o] = p.x; this.poses[o + 1] = p.y; this.poses[o + 2] = p.z;
      this.poses[o + 3] = 0; this.poses[o + 4] = Math.sin(half); this.poses[o + 5] = 0; this.poses[o + 6] = Math.cos(half);
      this.awake[i] = asleep ? 0 : 1;
    });

    const c = opts.car ?? { hx: 0.95, hy: 0.7, hz: 2.2 };
    this.car = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
    this.car.userData = -1;
    this.carCollider = w.createCollider(R.ColliderDesc.roundCuboid(c.hx - 0.2, c.hy - 0.2, c.hz - 0.2, 0.2).setFriction(0.4).setRestitution(0.2), this.car);
    if (asleep) {
      // the first step finds every resting contact and wakes the pieces: take it, then put them to sleep
      w.timestep = 1 / 120;
      w.step();
      for (const b of this.bodies) b.sleep();
    }
  }

  /** Where the car's box goes at the next step: its centre and its rotation. */
  setCar(x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number): void {
    if (this.freed) return;
    const p = this.nextPos, q = this.nextRot;
    p.x = x; p.y = y; p.z = z;
    q.x = qx; q.y = qy; q.z = qz; q.w = qw;
    this.car.setNextKinematicTranslation(p);
    this.car.setNextKinematicRotation(q);
  }

  /** Puts the car's box there at once (a new round: no sweep through the pieces). */
  placeCar(x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number): void {
    if (this.freed) return;
    const p = this.nextPos, q = this.nextRot;
    p.x = x; p.y = y; p.z = z;
    q.x = qx; q.y = qy; q.z = qz; q.w = qw;
    this.car.setTranslation(p, true);
    this.car.setRotation(q, true);
  }

  step(h: number): void {
    if (this.freed) return;
    this.world.timestep = h;
    this.world.step();
    this.awake.fill(0);
    const poses = this.poses, awake = this.awake;
    this.world.forEachActiveRigidBody((b) => {
      const i = b.userData as number;
      if (i < 0) return;
      const t = b.translation(), r = b.rotation();
      const o = i * 7;
      poses[o] = t.x; poses[o + 1] = t.y; poses[o + 2] = t.z;
      poses[o + 3] = r.x; poses[o + 4] = r.y; poses[o + 5] = r.z; poses[o + 6] = r.w;
      awake[i] = 1;
    });
    // how much the car is pushing: the mass of the pieces in contact with it
    let touch = 0;
    this.world.contactPairsWith(this.carCollider, (other) => {
      const b = other.parent();
      const i = b ? (b.userData as number) : -1;
      if (i >= 0) touch += this.masses[i]!;
    });
    this.touch = touch;
  }

  /**
   * The hit's cartoon kick: every piece within `radius` of the impact is thrown away from it and
   * forward (dx, dz), harder the closer it is, so even a slow hit brings a stack down.
   */
  blast(x: number, y: number, z: number, radius: number, speed: number, dx: number, dz: number): void {
    if (this.freed) return;
    const P = this.poses, imp = this.nextPos, tq = this.nextRot;
    for (let i = 0; i < this.count; i++) {
      const o = i * 7;
      const ox = P[o]! - x, oy = P[o + 1]! - y, oz = P[o + 2]! - z;
      const d = Math.hypot(ox, oy * 0.45, oz);
      if (d > radius) continue;
      const k = 1 - d / radius, m = this.masses[i]!;
      const len = Math.hypot(ox, oz) || 1;
      const ex = (ox / len) * 0.7 + dx, ez = (oz / len) * 0.7 + dz;
      const el = Math.hypot(ex, ez) || 1;
      const s = m * speed * k;
      imp.x = (ex / el) * s; imp.y = s * (0.35 + 0.25 * k); imp.z = (ez / el) * s;
      const b = this.bodies[i]!;
      b.applyImpulse(imp, true);
      // a little tumble, different for each piece (deterministic)
      tq.x = Math.sin(i * 12.9898) * s * 0.4; tq.y = Math.sin(i * 78.233) * s * 0.2; tq.z = Math.sin(i * 37.719) * s * 0.4;
      b.applyTorqueImpulse(tq, true);
    }
  }

  /** Mass of the pieces touching the car after the last step. */
  carTouch(): number { return this.touch; }

  /** Pieces still moving (awake). */
  awakeCount(): number {
    let n = 0;
    for (let i = 0; i < this.count; i++) n += this.awake[i]!;
    return n;
  }

  /** The fastest piece's speed (awake ones only). */
  maxSpeed(): number {
    let m = 0;
    for (let i = 0; i < this.count; i++) {
      if (!this.awake[i]) continue;
      const v = this.bodies[i]!.linvel();
      m = Math.max(m, Math.hypot(v.x, v.y, v.z));
    }
    return m;
  }

  /** Wakes every piece (tests: the layout must stand on its own). */
  wakeAll(): void {
    for (const b of this.bodies) b.wakeUp();
  }

  dispose(): void {
    if (this.freed) return;
    this.freed = true;
    this.world.free();
  }
}

/** The factory the sim builds each round's world with. */
export function worldFactory(R: Rapier, opts: WorldOptions = {}): (layout: Layout, car?: WorldOptions['car']) => SmashWorld {
  return (layout, car) => new SmashWorld(R, layout, { ...opts, car: car ?? opts.car });
}
