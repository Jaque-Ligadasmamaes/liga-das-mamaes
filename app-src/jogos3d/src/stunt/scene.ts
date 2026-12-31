import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { motionFactor, type TierSettings } from '../core/quality';
import { SpeedBlurPass } from '../core/speedBlur';
import { disposeTree } from '../drag/scenery';
import { computeViewport } from '../garage/viewport';
import { Glows, Sparks } from '../street/effects';
import { MiniaturePass } from './miniature';
import { BED, BLOCK, ROOM, SUN_DIR, TABLE, blockMesh, buildRoom, duckMesh, starGeometry, type Room } from './scenery';
import { softShadowTexture } from './textures';
import { VMAX, type StuntState } from './sim';
import { BED_Y, stuntTrack, type Frame, type Track, type Vec3 } from './track';

export interface SceneOptions { reducedMotion?: boolean }
/** The room's own light, bounced (environment map made from the room). */
const ENV_INTENSITY = 0.95;

const BACKGROUND = '#efe4d2';
const FOG = { near: 260, far: 700 };
/** Exposure per tier. */
export const EXPOSURE = { top: 1.05, lite: 1.05 } as const;
/** The car's contact shadow: a tight dark footprint and a wide soft one, as a factor of the car's size. */
const CAR_SHADOW = { tight: { w: 1.2, l: 1.08, a: 0.9 }, wide: { w: 1.9, l: 1.45, a: 0.5 } } as const;
const CAM_EASE = 4.5;

const finite = (n: number, d = 0): number => (Number.isFinite(n) ? n : d);
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function maxAnisotropy(renderer: THREE.WebGLRenderer, cap: number): number {
  try {
    const max = renderer.capabilities?.getMaxAnisotropy?.();
    return typeof max === 'number' && max > 0 ? Math.min(max, cap) : 1;
  } catch {
    return 1;
  }
}

interface ObstacleView { mesh: THREE.Mesh; home: THREE.Matrix4; flyT: number; vel: THREE.Vector3; spin: THREE.Vector3 }

/**
 * The toy-track scene: the bedroom, the player's car glued to the track (or flying), spinning star
 * coins, obstacles that get knocked flying, nitro flames and a lively chase camera that pulls aside
 * for the loop, drops low on the jumps and looks down the big drop.
 */
export class StuntScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1400);
  readonly track: Track;
  private readonly room: Room;
  private readonly coins: THREE.InstancedMesh;
  private readonly coinPop: Float32Array;
  private readonly obstacles: ObstacleView[] = [];
  private readonly blob: THREE.Mesh;
  private readonly blobTight: THREE.Mesh;
  private carSize = { w: 1.9, l: 4.4 };
  private readonly fx: Glows;
  private readonly sparks: Sparks;
  private readonly sun: THREE.DirectionalLight;
  private readonly motion: number;
  private car: THREE.Object3D | null = null;
  private carHome: { position: THREE.Vector3; quaternion: THREE.Quaternion } | null = null;
  private shadowed: THREE.Mesh[] = [];
  private composer: EffectComposer | null = null;
  private speedBlur: SpeedBlurPass | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private env: THREE.WebGLRenderTarget | null = null;
  private gpuReady = false;
  private disposed = false;
  private size = { w: 1, h: 1, pixelRatio: 1 };
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private camInit = false;
  private fovNow = 60;
  private kick = 0;
  private blurK = 1;
  private finishAt: THREE.Vector3 | null = null;
  private lastCoins: boolean[] = [];
  private lastKnocked: boolean[] = [];
  // scratch
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v1 = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly v3 = new THREE.Vector3();
  private readonly sc = new THREE.Vector3();
  private readonly fr: Frame = { pos: { x: 0, y: 0, z: 0 }, fwd: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 }, right: { x: -1, y: 0, z: 0 } };
  private readonly wantPos = new THREE.Vector3();
  private readonly wantLook = new THREE.Vector3();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly tier: TierSettings,
    makeRenderer?: (canvas: HTMLCanvasElement) => THREE.WebGLRenderer,
    opts: SceneOptions = {},
  ) {
    const top = tier.tier === 'top';
    this.motion = motionFactor(opts.reducedMotion ?? false);
    this.track = stuntTrack();
    this.renderer = makeRenderer
      ? makeRenderer(canvas)
      : new THREE.WebGLRenderer({ canvas, antialias: top, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Khronos neutral: keeps the toy colours (the family's orange and blue) true where AgX turned the
    // orange to brick, and still rolls the highlights off softly, so the car's paint keeps its detail
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = top ? EXPOSURE.top : EXPOSURE.lite;
    this.renderer.shadowMap.enabled = top && tier.shadowMapSize > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.background = new THREE.Color(BACKGROUND);
    this.scene.fog = new THREE.Fog(BACKGROUND, FOG.near, FOG.far);
    this.room = buildRoom(this.track, maxAnisotropy(this.renderer, top ? 8 : 4), top);
    this.scene.add(this.room.group);

    // late-afternoon sun, low through the window on the back wall; the sky and the room's bounce as fill
    // (most of the soft light comes from the environment map of the room, made once on the GPU)
    this.scene.add(new THREE.HemisphereLight('#d9e6f5', '#b48a62', top ? 0.5 : 0.6));
    this.sun = new THREE.DirectionalLight('#ffe6c8', top ? 3.2 : 3.0);
    this.sun.target.position.set(0, 0, -40);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, -220);
    this.scene.add(this.sun, this.sun.target);
    if (this.renderer.shadowMap.enabled) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(tier.shadowMapSize, tier.shadowMapSize);
      const c = this.sun.shadow.camera;
      c.left = -40; c.right = 40; c.top = 40; c.bottom = -40; c.near = 20; c.far = 420;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.06;
      this.sun.shadow.radius = 3;
      this.room.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || ['windowView', 'boosters', 'finishLine', 'contactShadows', 'sunPatch'].includes(mesh.name)) return;
        // the walls take no shadow: the box that follows the car would make the furniture's shadows pop on them
        mesh.receiveShadow = !['walls', 'ceiling'].includes(mesh.name);
        mesh.castShadow = !['floor', 'walls', 'rug', 'ceiling'].includes(mesh.name);
      });
    }
    if (top) {
      const lamp = new THREE.PointLight('#ffd59a', 400, 60, 1.6);
      lamp.position.copy(this.room.lampBulb);
      lamp.name = 'deskLamp';
      this.scene.add(lamp);
    }

    // coins: gold stars
    const n = this.track.coins.length;
    this.coins = new THREE.InstancedMesh(starGeometry(), new THREE.MeshStandardMaterial({
      color: '#ffcc33', emissive: '#ffa800', emissiveIntensity: 0.4, metalness: 0.6, roughness: 0.22,
    }), n);
    this.coins.name = 'coins';
    this.coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.coins.frustumCulled = false;
    this.coinPop = new Float32Array(n).fill(-1);

    // obstacles: blocks and rubber ducks lying on the deck
    this.track.obstacles.forEach((o, i) => {
      const mesh = o.kind === 'duck' ? duckMesh(top) : blockMesh(i * 3 + 1);
      const f = this.track.frame(o.s);
      const lift = o.kind === 'duck' ? 0 : BLOCK / 2;
      // x to the left (right-handed, like the car): a basis with x to the right would mirror the mesh inside out
      const home = new THREE.Matrix4().makeBasis(this.v1.set(-f.right.x, -f.right.y, -f.right.z), this.v2.set(f.up.x, f.up.y, f.up.z), this.v3.set(f.fwd.x, f.fwd.y, f.fwd.z));
      if (o.kind === 'duck') home.multiply(new THREE.Matrix4().makeRotationY(Math.PI * 0.75)); // looking at the car, a little aside
      else home.multiply(new THREE.Matrix4().makeRotationY(0.5));
      home.setPosition(f.pos.x + f.up.x * lift, f.pos.y + f.up.y * lift, f.pos.z + f.up.z * lift);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(home);
      mesh.castShadow = this.renderer.shadowMap.enabled;
      this.obstacles.push({ mesh, home, flyT: -1, vel: new THREE.Vector3(), spin: new THREE.Vector3() });
      this.scene.add(mesh);
    });

    // the car's contact shadow: a tight dark footprint under the body and a wide soft one round it
    const shadowMap = softShadowTexture();
    const blobMat = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: '#000000', map: shadowMap, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blobMat());
    this.blob.name = 'carShadow';
    this.blob.matrixAutoUpdate = false;
    this.blob.renderOrder = 1;
    this.blobTight = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blobMat());
    this.blobTight.name = 'carShadowTight';
    this.blobTight.matrixAutoUpdate = false;
    this.blobTight.renderOrder = 2;
    this.fx = new Glows(top ? 220 : 120, 'fxGlows', FOG, true);
    this.sparks = new Sparks(top ? 90 : 50);
    this.scene.add(this.coins, this.blob, this.blobTight, this.fx.mesh);

    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
  }

  /** Puts the player's car in the scene (put back as it came by releaseCar). */
  setCar(car: THREE.Object3D): void {
    if (this.disposed) return;
    this.releaseCar();
    this.car = car;
    this.carHome = { position: car.position.clone(), quaternion: car.quaternion.clone() };
    // the footprint, measured with the car at rest at the origin
    car.position.set(0, 0, 0);
    car.quaternion.identity();
    car.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(car);
    if (!bb.isEmpty()) this.carSize = { w: clamp(bb.max.x - bb.min.x, 0.5, 6), l: clamp(bb.max.z - bb.min.z, 1, 12) };
    car.position.copy(this.carHome.position);
    car.quaternion.copy(this.carHome.quaternion);
    this.scene.add(car);
    if (this.renderer.shadowMap.enabled) {
      car.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.castShadow) { m.castShadow = true; this.shadowed.push(m); } });
    }
    this.env?.dispose();
    this.env = null;
    this.scene.environment = null;
    this.gpuReady = false;
  }

  releaseCar(): void {
    if (!this.car) return;
    this.scene.remove(this.car);
    if (this.carHome) { this.car.position.copy(this.carHome.position); this.car.quaternion.copy(this.carHome.quaternion); }
    for (const m of this.shadowed) m.castShadow = false;
    this.shadowed = [];
    this.car.visible = true;
    this.car = null;
    this.carHome = null;
  }

  /** A new run: obstacles back on the track, coins back, the camera snaps. */
  reset(): void {
    if (this.disposed) return;
    for (const o of this.obstacles) { o.flyT = -1; o.mesh.matrix.copy(o.home); o.mesh.visible = true; }
    this.coinPop.fill(-1);
    this.lastCoins = [];
    this.lastKnocked = [];
    this.sparks.clear();
    this.camInit = false;
    this.finishAt = null;
    this.kick = 0;
  }

  /** A jolt of the camera (landing, bump), `power` 0..1. */
  shake(power: number): void {
    this.kick = Math.max(this.kick, clamp(finite(power), 0, 1));
  }

  update(st: StuntState, dtRaw: number): void {
    if (this.disposed) return;
    const dt = clamp(finite(dtRaw), 0, 0.1);
    const t = finite(st.t);
    const tr = this.track;
    this.fx.begin();

    // the car: its axes from the sim (x is the car's left)
    const up = this.v1.set(st.up.x, st.up.y, st.up.z);
    const fwd = this.v2.set(st.fwd.x, st.fwd.y, st.fwd.z);
    const left = this.v3.crossVectors(up, fwd).normalize();
    if (this.car) {
      this.m.makeBasis(left, up, fwd);
      this.car.quaternion.setFromRotationMatrix(this.m);
      this.car.position.set(finite(st.pos.x), finite(st.pos.y), finite(st.pos.z));
    }

    // its shadow: on the deck under it, or on the floor under a jump
    const under = tr.frame(st.s, this.fr);
    let shY = under.pos.y, shUp = under.up;
    const height = st.mode === 'track' || st.mode === 'sliding' ? st.hop : Math.max(0, st.pos.y - under.pos.y);
    if ((st.mode === 'air' || st.mode === 'tumble') && tr.kindAt(st.s) === 'gap') { shY = 0.08; shUp = { x: 0, y: 1, z: 0 }; }
    const shK = clamp(1 - height / 14, 0.25, 1);
    this.m.makeBasis(this.v1.set(-under.right.x, -under.right.y, -under.right.z), this.sc.set(shUp.x, shUp.y, shUp.z), this.v2.set(under.fwd.x, under.fwd.y, under.fwd.z));
    const sx = st.mode === 'air' || st.mode === 'tumble' ? st.pos.x : under.pos.x, sz = st.mode === 'air' || st.mode === 'tumble' ? st.pos.z : under.pos.z;
    this.m.setPosition(sx + shUp.x * 0.04, shY + shUp.y * 0.04, sz + shUp.z * 0.04);
    const spread = 2 - shK, cs = this.carSize;
    this.blob.matrix.copy(this.m).scale(this.sc.set(cs.w * CAR_SHADOW.wide.w * spread, 1, cs.l * CAR_SHADOW.wide.l * spread));
    this.blobTight.matrix.copy(this.m).scale(this.sc.set(cs.w * CAR_SHADOW.tight.w * spread, 1, cs.l * CAR_SHADOW.tight.l * spread));
    (this.blob.material as THREE.MeshBasicMaterial).opacity = shK * CAR_SHADOW.wide.a;
    (this.blobTight.material as THREE.MeshBasicMaterial).opacity = shK * shK * CAR_SHADOW.tight.a;

    // nitro flames out of the back
    if (st.nitroOn && st.mode === 'track') {
      const flick = 0.75 + 0.25 * Math.sin(t * 61) * Math.sin(t * 23);
      const bx = st.pos.x - st.fwd.x * 2.3 + st.up.x * 0.45, by = st.pos.y - st.fwd.y * 2.3 + st.up.y * 0.45, bz = st.pos.z - st.fwd.z * 2.3 + st.up.z * 0.45;
      for (const k of [0, 0.6, 1.3]) {
        const g = 1 - k / 1.6;
        this.fx.add(bx - st.fwd.x * k, by - st.fwd.y * k, bz - st.fwd.z * k, (0.6 + 1.4 * g) * flick, (0.9 * g + 0.3) * flick, (2.2 * g * g) * flick, (0.5 + k * 0.7) * flick);
      }
    }

    this.updateCoins(st, t, dt);
    this.updateObstacles(st, dt);
    this.sparks.update(dt, this.fx);

    // boosters glow; brighter right after one is hit
    const pulse = 0.85 + 0.15 * Math.sin(t * 9) + clamp(1 - st.boostT * 2, 0, 1) * 0.6;
    this.room.boosterMat.color.setScalar(pulse);

    this.updateCamera(st, dt, t);
    this.fx.end();
    // the sun's shadow box follows the car
    if (this.renderer.shadowMap.enabled) {
      this.sun.target.position.set(st.pos.x, st.pos.y, st.pos.z);
      this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, -220);
      this.sun.target.updateMatrixWorld();
    }
    this.speedBlur?.set(clamp(st.v / VMAX, 0, 1) * 0.5 * this.blurK, st.nitroOn && this.blurK > 0, this.motion);
  }

  private updateCoins(st: StuntState, t: number, dt: number): void {
    const coins = this.track.coins;
    for (let i = 0; i < coins.length; i++) {
      const taken = !!st.coins[i];
      if (taken && !this.lastCoins[i]) {
        this.coinPop[i] = 0;
        const p = coins[i]!.pos;
        this.sparks.emit(8, p.x, p.y, p.z, st.fwd.x * 6, st.fwd.z * 6);
      }
      this.lastCoins[i] = taken;
      const c = coins[i]!;
      let scale = 1, rise = 0;
      if (taken) {
        if (this.coinPop[i]! < 0) this.coinPop[i] = 1; // taken before the scene saw it (fast-forward): gone
        this.coinPop[i]! += dt;
        const k = this.coinPop[i]! / 0.35;
        scale = k >= 1 ? 0 : 1 + k * 0.8;
        rise = k * 2.5;
      }
      this.q.setFromAxisAngle(this.sc.set(0, 1, 0), t * 2.6 + i * 0.7);
      this.m.compose(this.v1.set(c.pos.x, c.pos.y + Math.sin(t * 3 + i) * 0.15 + rise, c.pos.z), this.q, this.sc.set(scale, scale, scale));
      this.coins.setMatrixAt(i, this.m);
    }
    this.coins.instanceMatrix.needsUpdate = true;
  }

  private updateObstacles(st: StuntState, dt: number): void {
    this.track.obstacles.forEach((_, i) => {
      const o = this.obstacles[i]!;
      const knocked = !!st.knocked[i];
      if (knocked && !this.lastKnocked[i]) {
        // off it goes, tumbling to the side
        o.flyT = 0;
        const side = i % 2 === 0 ? 1 : -1;
        const f = this.track.frame(this.track.obstacles[i]!.s, this.fr);
        o.vel.set(f.fwd.x * 10 + f.right.x * side * 9, 11, f.fwd.z * 10 + f.right.z * side * 9);
        o.spin.set(7 * side, 3, 5);
        this.kick = Math.max(this.kick, 0.5);
        this.sparks.emit(10, f.pos.x, f.pos.y + 1, f.pos.z, f.fwd.x * 4, f.fwd.z * 4);
      }
      this.lastKnocked[i] = knocked;
      if (!knocked || o.flyT < 0) return;
      if (dt === 0 && o.flyT === 0) o.flyT = 1.6; // a still picture after a fast-forward: already gone
      o.flyT += dt;
      if (o.flyT > 1.6) { o.mesh.visible = false; return; }
      const k = o.flyT;
      this.v1.setFromMatrixPosition(o.home).addScaledVector(o.vel, k);
      this.v1.y = Math.max(BLOCK / 2, this.v1.y - 0.5 * 22 * k * k);
      this.q.setFromEuler(new THREE.Euler(o.spin.x * k, o.spin.y * k, o.spin.z * k));
      this.m.extractRotation(o.home);
      this.m.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(this.q));
      this.m.setPosition(this.v1);
      o.mesh.matrix.copy(this.m);
    });
  }

  private updateCamera(st: StuntState, dt: number, t: number): void {
    const tr = this.track;
    const s = st.s;
    const p = this.v1.set(st.pos.x, st.pos.y, st.pos.z);
    // the direction of travel seen from above (the loop keeps the entry's heading)
    const f0 = tr.frame(s > tr.loop.s0 && s < tr.loop.s1 ? tr.loop.s0 : s, this.fr);
    let fx = st.mode === 'air' ? st.vel.x : f0.fwd.x, fz = st.mode === 'air' ? st.vel.z : f0.fwd.z;
    const fl = Math.hypot(fx, fz) || 1;
    fx /= fl; fz /= fl;
    const rx = -fz, rz = fx; // to the right of travel, seen from above (x right when heading +z is -x)
    const k = clamp(Math.abs(st.v) / VMAX, 0, 1);
    const kind = tr.kindAt(s);
    const inLoopZone = s > tr.loop.s0 - 10 && s < tr.loop.s1 + 6 && (st.mode === 'track' || st.mode === 'sliding');
    const jump = tr.jumps.find(j => s > j.lipS - 24 && s < j.landS + 10);
    let fov = 60, ease = CAM_EASE, blur = 1;

    if (st.phase === 'finished') {
      // the camera stops and rises a little; the car rolls away under the arch
      if (!this.finishAt) this.finishAt = this.camPos.clone().add(new THREE.Vector3(0, 2.5, 0));
      this.wantPos.copy(this.finishAt);
      this.wantLook.set(p.x, p.y + 1.0, p.z);
      fov = 54;
      ease = 1.8;
      blur = 0;
    } else if (inLoopZone) {
      // pulled out to the side so the whole loop is in the picture
      const c = tr.loopCenter, ax = tr.loopAxis;
      const out = -1; // the room's open side
      this.wantPos.set(c.x + ax.x * out * 23 - fx * 5, c.y + 0.5, c.z + ax.z * out * 23 - fz * 5);
      this.wantLook.set(c.x * 0.6 + p.x * 0.4, c.y * 0.6 + (p.y + 1) * 0.4, c.z * 0.6 + p.z * 0.4);
      fov = 64;
      ease = 2.6;
      blur = 0;
    } else if (s > tr.jumps[0]!.lipS - 30 && s < tr.jumps[0]!.landS + 8 && st.phase === 'running') {
      const jump = tr.jumps[0]!;
      // the first jump from the side, like a TV shot: the car crosses the picture over the heap
      const a = tr.frame(jump.lipS, this.fr);
      const ax = a.pos.x, ay = a.pos.y, az = a.pos.z;
      const b = tr.frame(jump.landS, this.fr);
      const mx = (ax + b.pos.x) / 2, mz = (az + b.pos.z) / 2;
      this.wantPos.set(mx + rx * 27 - fx * 10, ay + 12, mz + rz * 27 - fz * 10);
      this.wantLook.set(p.x * 0.65 + mx * 0.35, (p.y + 1) * 0.65 + ay * 0.35, p.z * 0.65 + mz * 0.35);
      fov = 58;
      ease = 4;
      blur = 0;
    } else if (jump || st.mode === 'air' || st.mode === 'tumble') {
      // the hoop jump: from behind and to the right of the hoop, the car flies through it towards the window
      const j = jump ?? tr.jumps[1]!;
      const lip = tr.frame(j.lipS, this.fr);
      const h = j.hoop ?? lip.pos;
      const lx = lip.fwd.x, lz = lip.fwd.z, ll = Math.hypot(lx, lz) || 1;
      const bx = lx / ll, bz = lz / ll, sx = -bz, sz = bx;
      this.wantPos.set(h.x - bx * 13 + sx * 21, h.y + 6, h.z - bz * 13 + sz * 21);
      this.wantLook.set(p.x * 0.55 + h.x * 0.45, (p.y + 0.8) * 0.55 + h.y * 0.45, p.z * 0.55 + h.z * 0.45);
      fov = 60;
      ease = 3.2;
      blur = 0;
    } else if (kind === 'drop' || (kind === 'start' && st.phase === 'running' && s > 12)) {
      // high behind, looking down the drop
      this.wantPos.set(p.x - fx * 7, p.y + 7.5, p.z - fz * 7);
      this.wantLook.set(p.x + st.fwd.x * 12, p.y + st.fwd.y * 12, p.z + st.fwd.z * 12);
      fov = 64;
    } else if (st.phase === 'countdown') {
      // on the bed before the start: behind and above, through the start gate to the drop and the room
      this.wantPos.set(p.x - fx * 15 + rx * 3, p.y + 7.5, p.z - fz * 15 + rz * 3);
      this.wantLook.set(p.x + fx * 16, p.y - 2.5, p.z + fz * 16);
      fov = 56;
    } else {
      const tunnel = kind === 'tunnel';
      const back = tunnel ? 7 : 8.5 + k * 1.5;
      const hgt = tunnel ? 2.8 : 3.3;
      const bank = kind === 'bank' ? 1 : 0;
      // round the bank: from the outside of the bend, so the table and its leg are in the picture
      this.wantPos.set(p.x - fx * back + rx * bank * 4, p.y + hgt + bank * 3.5, p.z - fz * back + rz * bank * 4);
      this.wantLook.set(p.x + fx * 6 - rx * bank * 3, p.y + 1.1, p.z + fz * 6 - rz * bank * 3);
      fov = 60 + 10 * k * this.motion;
    }
    if (st.nitroOn) fov += 6 * this.motion;
    this.blurK = blur;
    this.kick = Math.max(0, this.kick - dt * 2.2);

    // keep the camera inside the room and out of the furniture
    const w = this.wantPos;
    w.x = clamp(w.x, ROOM.x0 + 3, ROOM.x1 - 3);
    w.z = clamp(w.z, ROOM.z0 + 3, ROOM.z1 - 3);
    w.y = clamp(w.y, 1.4, ROOM.h - 5);
    if (w.x > BED.x0 - 2 && w.x < BED.x1 + 2 && w.z > BED.z0 - 4 && w.z < BED.z1 + 3) w.y = Math.max(w.y, BED_Y + 2.2);
    const bankSec = tr.sections.find(x => x.kind === 'bank')!;
    const tc = tr.frame((bankSec.s0 + bankSec.s1) / 2, this.fr);
    void tc;

    if (!this.camInit || dt === 0 && !this.camInit) {
      this.camPos.copy(this.wantPos);
      this.camLook.copy(this.wantLook);
      this.fovNow = fov;
      this.camInit = true;
    } else if (dt > 0) {
      const e = 1 - Math.exp(-ease * dt);
      this.camPos.lerp(this.wantPos, e);
      this.camLook.lerp(this.wantLook, 1 - Math.exp(-ease * 1.6 * dt));
      this.fovNow += (fov - this.fovNow) * (1 - Math.exp(-3 * dt));
    }
    const shake = (this.kick * 0.35 + (st.nitroOn ? 0.04 : 0) + Math.max(0, k - 0.75) * 0.08) * this.motion;
    this.camera.position.set(
      this.camPos.x + shake * Math.sin(t * 41.3) * Math.sin(t * 7.1 + 1),
      this.camPos.y + shake * Math.sin(t * 53.9 + 0.7),
      this.camPos.z + shake * Math.sin(t * 37.7 + 2),
    );
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.camLook);
    if (Math.abs(this.camera.fov - this.fovNow) > 0.01) {
      this.camera.fov = this.fovNow;
      this.camera.updateProjectionMatrix();
    }
    void TABLE;
  }

  render(): void {
    if (this.disposed) return;
    if (this.renderer.getContext().isContextLost()) return;
    if (!this.gpuReady) this.prepareGpu();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Draw calls of the room alone (car, coins, effects and obstacles hidden), from the current camera. */
  environmentDrawCalls(): number {
    if (this.disposed) return 0;
    const hidden: THREE.Object3D[] = [this.coins, this.blob, this.blobTight, this.fx.mesh, ...this.obstacles.map(o => o.mesh), ...(this.car ? [this.car] : [])];
    const was = hidden.map(o => o.visible);
    hidden.forEach((o) => { o.visible = false; });
    const auto = this.renderer.info.autoReset;
    const shadows = this.renderer.shadowMap.autoUpdate;
    this.renderer.shadowMap.autoUpdate = false; // count the picture, not the shadow pass
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    const calls = this.renderer.info.render.calls;
    this.renderer.info.autoReset = auto;
    this.renderer.shadowMap.autoUpdate = shadows;
    hidden.forEach((o, i) => { o.visible = was[i]!; });
    this.render();
    return calls;
  }

  resize(w: number, h: number): void {
    if (this.disposed) return;
    const v = computeViewport(w, h, window.devicePixelRatio || 1, this.tier.pixelRatioCap);
    this.size = { w: v.width, h: v.height, pixelRatio: v.pixelRatio };
    this.renderer.setPixelRatio(v.pixelRatio);
    this.renderer.setSize(v.width, v.height, false);
    this.composer?.setPixelRatio(v.pixelRatio);
    this.composer?.setSize(v.width, v.height);
    this.camera.aspect = v.aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Where the camera is and looks (tests). */
  cameraState(): { position: Vec3; fov: number } {
    return { position: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z }, fov: this.camera.fov };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseCar();
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    disposeTree(this.scene);
    ((this.fx.mesh.material as THREE.ShaderMaterial).uniforms.map?.value as THREE.Texture | undefined)?.dispose?.();
    this.scene.clear();
    this.scene.environment = null;
    this.speedBlur?.dispose();
    this.speedBlur = null;
    this.composer?.dispose();
    this.composer = null;
    this.env?.dispose();
    this.env = null;
    this.pmrem?.dispose();
    this.pmrem = null;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** Bloom chain (top tier) and a one-off environment map of the room for the car's paint. */
  private prepareGpu(): void {
    this.gpuReady = true;
    if (this.tier.bloom && !this.composer) {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.5, 2.2));
      this.composer.addPass(new MiniaturePass());
      this.speedBlur = new SpeedBlurPass();
      this.composer.addPass(this.speedBlur);
      this.composer.addPass(new OutputPass());
      this.composer.setPixelRatio(this.size.pixelRatio);
      this.composer.setSize(this.size.w, this.size.h);
    }
    if (this.env) return;
    const hidden: THREE.Object3D[] = [this.coins, this.blob, this.blobTight, this.fx.mesh, ...this.obstacles.map(o => o.mesh), ...(this.car ? [this.car] : [])];
    const was = hidden.map(o => o.visible);
    try {
      hidden.forEach((o) => { o.visible = false; });
      this.pmrem ??= new THREE.PMREMGenerator(this.renderer);
      // the room seen from the middle of the track, a toy's height off the floor: the paint and the
      // glossy plastic reflect the floor, the window and the walls
      this.env = this.pmrem.fromScene(this.scene, 0.02, 0.3, 1000, { position: new THREE.Vector3(20, 8, -40) });
      this.scene.environment = this.env.texture;
      this.scene.environmentIntensity = ENV_INTENSITY;
    } catch {
      this.scene.environment = null;
    } finally {
      hidden.forEach((o, i) => { o.visible = was[i]!; });
    }
  }

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private readonly onContextRestored = (): void => {
    this.pmrem?.dispose();
    this.pmrem = null;
    this.env = null;
    this.scene.environment = null;
    this.gpuReady = false;
  };
}
