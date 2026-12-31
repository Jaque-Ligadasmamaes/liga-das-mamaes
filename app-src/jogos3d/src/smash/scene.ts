import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { motionFactor, type TierSettings } from '../core/quality';
import { SpeedBlurPass } from '../core/speedBlur';
import { disposeTree } from '../drag/scenery';
import { computeViewport } from '../garage/viewport';
import { Glows } from '../street/effects';
import { MiniaturePass } from '../stunt/miniature';
import { ROOM, SUN_DIR } from '../stunt/scenery';
import { EXPOSURE } from '../stunt/scene';
import { softShadowTexture } from '../stunt/textures';
import { Confetti, Dust, StarPops } from './effects';
import { GROUND_Y, LANE, RAMP, deckY, type Layout } from './layout';
import { PieceViews } from './pieces';
import { buildArena, type Arena } from './scenery';
import { SLOW_REAL_S, V_NITRO, type SmashEvent, type SmashState } from './sim';

export interface SceneOptions { reducedMotion?: boolean }

const ENV_INTENSITY = 0.95;
const BACKGROUND = '#efe4d2';
const FOG = { near: 260, far: 700 };
const CAR_SHADOW = { tight: { w: 1.2, l: 1.08, a: 0.9 }, wide: { w: 1.9, l: 1.45, a: 0.5 } } as const;
const CAM_EASE = 4.5;
/** The side shot of the hit lasts the slow motion and a little more. */
const CUT_S = SLOW_REAL_S + 0.25;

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

/** Physics poses for the scene: the world's arrays (null before the physics has loaded). */
export interface PoseSource { poses: Float32Array; awake: Uint8Array }

/**
 * The destruction scene: the playroom and its arena (the toy track's bedroom family: same floor, rug,
 * walls, window light, tone mapping and contact shadows), the player's realistic car, the toy pieces
 * from the physics, dust, confetti and popping stars, and a camera that chases, cuts to the side in
 * slow motion at the hit, and pulls back over the aftermath.
 */
export class SmashScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1400);
  private readonly arena: Arena;
  readonly pieces: PieceViews;
  private readonly dust: Dust;
  private readonly confetti: Confetti;
  private readonly stars: StarPops;
  private readonly fx: Glows;
  private readonly blob: THREE.Mesh;
  private readonly blobTight: THREE.Mesh;
  private readonly sun: THREE.DirectionalLight;
  private readonly motion: number;
  private carSize = { w: 1.9, l: 4.4 };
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
  private layout: Layout;
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private camInit = false;
  private wasCut = false;
  private lastRound = -1;
  private fovNow = 60;
  private kick = 0;
  private knocks = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v1 = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly v3 = new THREE.Vector3();
  private readonly sc = new THREE.Vector3();
  private readonly eul = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly wantPos = new THREE.Vector3();
  private readonly wantLook = new THREE.Vector3();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly tier: TierSettings,
    private readonly layouts: Layout[],
    makeRenderer?: (canvas: HTMLCanvasElement) => THREE.WebGLRenderer,
    opts: SceneOptions = {},
  ) {
    const top = tier.tier === 'top';
    this.motion = motionFactor(opts.reducedMotion ?? false);
    this.layout = layouts[0]!;
    this.renderer = makeRenderer
      ? makeRenderer(canvas)
      : new THREE.WebGLRenderer({ canvas, antialias: top, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // the toy track's look: neutral tone mapping keeps the toys' orange and blue true
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = top ? EXPOSURE.top : EXPOSURE.lite;
    this.renderer.shadowMap.enabled = top && tier.shadowMapSize > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.background = new THREE.Color(BACKGROUND);
    this.scene.fog = new THREE.Fog(BACKGROUND, FOG.near, FOG.far);
    this.arena = buildArena(maxAnisotropy(this.renderer, top ? 8 : 4), top);
    this.scene.add(this.arena.group);

    this.scene.add(new THREE.HemisphereLight('#d9e6f5', '#b48a62', top ? 0.5 : 0.6));
    this.sun = new THREE.DirectionalLight('#ffe6c8', top ? 3.2 : 3.0);
    this.sun.target.position.set(LANE.x, 0, -20);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, -220);
    this.scene.add(this.sun, this.sun.target);
    if (this.renderer.shadowMap.enabled) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(tier.shadowMapSize, tier.shadowMapSize);
      const c = this.sun.shadow.camera;
      c.left = -46; c.right = 46; c.top = 46; c.bottom = -46; c.near = 20; c.far = 420;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.06;
      this.sun.shadow.radius = 3;
      this.arena.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || ['windowView', 'contactShadows', 'sunPatch'].includes(mesh.name)) return;
        mesh.receiveShadow = !['walls', 'ceiling'].includes(mesh.name);
        mesh.castShadow = !['floor', 'walls', 'rug', 'ceiling'].includes(mesh.name);
      });
      const lamp = new THREE.PointLight('#ffd59a', 300, 70, 1.6);
      lamp.position.copy(this.arena.lampAt);
      lamp.name = 'warmLamp';
      this.scene.add(lamp);
    }

    this.pieces = new PieceViews(layouts, top);
    for (const m of this.pieces.meshes()) {
      if (m === this.pieces.shadows) continue;
      m.castShadow = this.renderer.shadowMap.enabled;
      m.receiveShadow = this.renderer.shadowMap.enabled;
    }
    this.pieces.setLayout(this.layout);
    // on the top tier the real shadow map draws the pieces' shadows; the soft blobs stay for contact
    (this.pieces.shadows.material as THREE.MeshBasicMaterial).opacity = top ? 0.32 : 0.5;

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

    this.dust = new Dust(top ? 96 : 48);
    this.confetti = new Confetti(top ? 220 : 120);
    this.stars = new StarPops(top ? 24 : 14);
    this.fx = new Glows(40, 'fxGlows', FOG, true);
    this.scene.add(this.pieces.group, this.blob, this.blobTight, this.dust.mesh, this.confetti.mesh, this.stars.mesh, this.fx.mesh);

    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
  }

  setCar(car: THREE.Object3D): void {
    if (this.disposed) return;
    this.releaseCar();
    this.car = car;
    this.carHome = { position: car.position.clone(), quaternion: car.quaternion.clone() };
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

  /** The car's box for the physics (half extents), from the model's size. */
  carBox(): { hx: number; hy: number; hz: number } {
    return { hx: this.carSize.w / 2, hy: 0.7, hz: this.carSize.l / 2 };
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

  /** A new round's target (or a new run): pieces at their start, effects cleared, the camera snaps. */
  setRound(layout: Layout, poses?: Float32Array): void {
    if (this.disposed) return;
    this.layout = layout;
    this.pieces.setLayout(layout, poses);
    this.dust.clear();
    this.confetti.clear();
    this.stars.clear();
    this.camInit = false;
    this.wasCut = false;
    this.kick = 0;
    this.knocks = 0;
    this.lastRound = layout.round;
  }

  shake(power: number): void {
    this.kick = Math.max(this.kick, clamp(finite(power), 0, 1));
  }

  /** Effects for what the sim reported this frame. */
  react(e: SmashEvent, st: SmashState): void {
    if (this.disposed) return;
    const top = this.tier.tier === 'top';
    switch (e.type) {
      case 'impact':
        this.dust.emit(top ? 18 : 12, e.x, e.y + 1, e.z + 1.5, 0.6 + e.power * 0.6);
        this.confetti.emit(top ? 90 : 50, e.x, e.y + 2, e.z + 2, 0, 1, e.power);
        this.stars.emit(e.x, e.y + 2, e.z + 1, 1.6);
        this.shake(0.9);
        break;
      case 'knock': {
        this.knocks++;
        if (e.y < 4 || this.knocks % 3 === 0) this.dust.emit(1, e.x, e.y, e.z, 0.3);
        if (e.top) { this.stars.emit(e.x, e.y + 1, e.z, 2.2); this.confetti.emit(top ? 40 : 24, e.x, e.y + 1, e.z, 0, 0, 0.6); }
        else if (this.knocks % 7 === 0) this.stars.emit(e.x, e.y, e.z, 0.9);
        break;
      }
      case 'land': this.dust.emit(top ? 10 : 6, st.pos.x, GROUND_Y, st.pos.z, e.power); this.shake(0.35 + 0.5 * e.power); break;
      case 'wall': this.shake(0.3); break;
      case 'roundEnd':
        if (e.cleared) this.confetti.emit(top ? 120 : 70, this.layout.center.x, 10, this.layout.center.z, 0, 0, 1);
        break;
      default: break;
    }
  }

  /**
   * Draws the state: the car, the pieces from `poses` (only the ones that moved), effects and the
   * camera. `dtRaw` is real time; effects run in game time (slowed in slow motion).
   */
  update(st: SmashState, src: PoseSource | null, dtRaw: number): void {
    if (this.disposed) return;
    const dt = clamp(finite(dtRaw), 0, 0.1);
    const gdt = dt * clamp(finite(st.timeScale, 1), 0, 1);
    const t = finite(st.t);
    if (st.round !== this.lastRound) this.setRound(this.layoutFor(st), src?.poses);
    if (src) this.pieces.sync(src.poses, src.awake);
    this.fx.begin();

    // the car: heading and pitch from the sim (its model faces +z, x to its left)
    const cp = Math.cos(st.pitch);
    const fwd = this.v2.set(Math.sin(st.yaw) * cp, Math.sin(st.pitch), Math.cos(st.yaw) * cp);
    if (this.car) {
      this.q.setFromEuler(this.eul.set(-st.pitch, st.yaw, 0, 'YXZ'));
      this.car.quaternion.copy(this.q);
      this.car.position.set(finite(st.pos.x), finite(st.pos.y), finite(st.pos.z));
    }
    this.v1.set(st.pos.x, st.pos.y, st.pos.z);

    // its contact shadow: on the deck, or on the floor below a jump
    const onDeck = st.pos.z <= RAMP.lipZ && Math.abs(st.pos.x - LANE.x) < LANE.half;
    const floorY = onDeck ? deckY(st.pos.z) : GROUND_Y;
    const height = Math.max(0, st.pos.y - floorY);
    const shK = clamp(1 - height / 14, 0.25, 1);
    const slope = onDeck && st.phase === 'runup' ? st.pitch : 0;
    this.q.setFromEuler(this.eul.set(-slope, st.yaw, 0, 'YXZ'));
    this.m.compose(this.v3.set(st.pos.x, floorY + 0.05, st.pos.z), this.q, this.sc.set(1, 1, 1));
    const spread = 2 - shK, cs = this.carSize;
    this.blob.matrix.copy(this.m).scale(this.sc.set(cs.w * CAR_SHADOW.wide.w * spread, 1, cs.l * CAR_SHADOW.wide.l * spread));
    this.blobTight.matrix.copy(this.m).scale(this.sc.set(cs.w * CAR_SHADOW.tight.w * spread, 1, cs.l * CAR_SHADOW.tight.l * spread));
    (this.blob.material as THREE.MeshBasicMaterial).opacity = shK * CAR_SHADOW.wide.a;
    (this.blobTight.material as THREE.MeshBasicMaterial).opacity = shK * shK * CAR_SHADOW.tight.a;

    // nitro flames out of the back
    if (st.nitroOn && st.phase !== 'flight') {
      const flick = 0.75 + 0.25 * Math.sin(t * 61) * Math.sin(t * 23);
      const back = cs.l / 2 + 0.1;
      const bx = st.pos.x - fwd.x * back, by = st.pos.y + 0.45 - fwd.y * back, bz = st.pos.z - fwd.z * back;
      for (const k of [0, 0.6, 1.3]) {
        const g = 1 - k / 1.6;
        this.fx.add(bx - fwd.x * k, by - fwd.y * k, bz - fwd.z * k, (0.6 + 1.4 * g) * flick, (0.9 * g + 0.3) * flick, (2.2 * g * g) * flick, (0.5 + k * 0.7) * flick);
      }
    }

    this.updateCamera(st, dt, t);
    this.dust.update(gdt);
    this.confetti.update(gdt);
    this.stars.update(gdt, this.camera.quaternion);
    this.fx.end();
    if (this.renderer.shadowMap.enabled) {
      // the sun's shadow box follows the action
      const focusZ = st.phase === 'runup' || st.phase === 'intro' ? st.pos.z + 18 : st.pos.z;
      this.sun.target.position.set(st.pos.x, 0, focusZ);
      this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, -220);
      this.sun.target.updateMatrixWorld();
    }
    const speedK = st.phase === 'runup' ? clamp(st.v / V_NITRO, 0, 1) : 0;
    this.speedBlur?.set(speedK * 0.45, st.nitroOn && st.phase === 'runup', this.motion);
  }

  private layoutFor(st: SmashState): Layout {
    return this.layouts[st.round] ?? this.layout;
  }

  private updateCamera(st: SmashState, dt: number, t: number): void {
    const p = this.v1.set(st.pos.x, st.pos.y, st.pos.z);
    const hx = Math.sin(st.yaw), hz = Math.cos(st.yaw);
    const c = this.layout.center;
    const k = clamp(st.v / V_NITRO, 0, 1);
    let fov = 60, ease = CAM_EASE, snap = false;
    const cut = st.impactT >= 0 && st.impactT < CUT_S;
    if (cut) {
      // the hit, from the side, in slow motion: a hard cut
      const a = st.impactAt;
      // from the front right, clear of the target: the car flying in and the pieces bursting out
      this.wantPos.set(a.x + 27, a.y + 6, a.z - 9);
      this.wantLook.set(a.x - 1, Math.max(2.5, a.y + 1), a.z + 5);
      fov = 52;
      if (!this.wasCut) snap = true;
    } else if (st.phase === 'intro') {
      // behind and above the car: the lane, the ramp and the target waiting at the end
      this.wantPos.set(p.x + 3.5, p.y + 8.5, p.z - 15);
      this.wantLook.set(LANE.x, 2.5, RAMP.lipZ + 6);
      fov = 54;
    } else if (st.phase === 'runup') {
      const back = 9 + k * 1.5;
      this.wantPos.set(p.x - hx * back, p.y + 3.6, p.z - hz * back);
      this.wantLook.set(p.x + hx * 14, p.y + 1.6, p.z + hz * 14);
      fov = 58 + 10 * k * this.motion;
      ease = 5;
    } else if (st.phase === 'flight') {
      const vl = Math.hypot(st.vel.x, st.vel.z) || 1, fx = st.vel.x / vl, fz = st.vel.z / vl;
      this.wantPos.set(p.x - fx * 9, p.y + 5, p.z - fz * 9);
      this.wantLook.set(p.x * 0.55 + c.x * 0.45, p.y * 0.5 + 3, p.z * 0.55 + c.z * 0.45);
      fov = 62;
      ease = 4;
    } else if (st.phase === 'mop') {
      // high behind: over the scattered pieces, never down among them
      this.wantPos.set(p.x - hx * 13, 13, p.z - hz * 13);
      this.wantLook.set(p.x + hx * 6, 0.5, p.z + hz * 6);
      fov = 60;
      ease = 3;
    } else {
      // the aftermath: high and wide over the target zone, turning slowly
      const ang = 0.55 + (st.phase === 'finished' ? t * 0.05 : 0);
      this.wantPos.set(c.x + Math.sin(ang) * 30, 18, c.z - Math.cos(ang) * 30);
      this.wantLook.set(c.x, 1.5, c.z + 3);
      fov = 56;
      ease = 1.6;
    }
    if (st.nitroOn && st.phase === 'runup') fov += 5 * this.motion;
    this.wasCut = cut;
    this.kick = Math.max(0, this.kick - dt * 2.2);

    // inside the room, above the floor and the fence tops
    const w = this.wantPos;
    w.x = clamp(w.x, ROOM.x0 + 3, ROOM.x1 - 3);
    w.z = clamp(w.z, ROOM.z0 + 3, ROOM.z1 - 3);
    w.y = clamp(w.y, 2.2, ROOM.h - 5);

    if (!this.camInit || snap) {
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
    const shake = (this.kick * 0.45 + (st.nitroOn && st.phase === 'runup' ? 0.05 : 0)) * this.motion;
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
  }

  render(): void {
    if (this.disposed) return;
    if (this.renderer.getContext().isContextLost()) return;
    if (!this.gpuReady) this.prepareGpu();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private dynamicObjects(): THREE.Object3D[] {
    return [this.pieces.group, this.blob, this.blobTight, this.dust.mesh, this.confetti.mesh, this.stars.mesh, this.fx.mesh, ...(this.car ? [this.car] : [])];
  }

  /** Draw calls of the room alone (car, pieces and effects hidden), from the current camera. */
  environmentDrawCalls(): number {
    if (this.disposed) return 0;
    const hidden = this.dynamicObjects();
    const was = hidden.map(o => o.visible);
    hidden.forEach((o) => { o.visible = false; });
    const auto = this.renderer.info.autoReset;
    const shadows = this.renderer.shadowMap.autoUpdate;
    this.renderer.shadowMap.autoUpdate = false;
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

  /** Draw calls of the whole last frame (tests and the report). */
  frameDrawCalls(): number {
    if (this.disposed) return 0;
    const auto = this.renderer.info.autoReset;
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    const calls = this.renderer.info.render.calls;
    this.renderer.info.autoReset = auto;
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

  cameraState(): { position: { x: number; y: number; z: number }; fov: number } {
    return { position: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z }, fov: this.camera.fov };
  }

  /** Live particles (tests). */
  effectCounts(): { dust: number; stars: number } {
    return { dust: this.dust.alive, stars: this.stars.alive };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseCar();
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    disposeTree(this.scene);
    ((this.fx.mesh.material as THREE.ShaderMaterial).uniforms.map?.value as THREE.Texture | undefined)?.dispose?.();
    ((this.dust.mesh.material as THREE.ShaderMaterial).uniforms.map?.value as THREE.Texture | undefined)?.dispose?.();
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

  private prepareGpu(): void {
    this.gpuReady = true;
    if (this.tier.bloom && !this.composer) {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.5, 2.2));
      this.composer.addPass(new MiniaturePass());
      this.speedBlur = new SpeedBlurPass();
      this.composer.addPass(this.speedBlur);
      this.composer.addPass(new OutputPass());
      this.composer.setPixelRatio(this.size.pixelRatio);
      this.composer.setSize(this.size.w, this.size.h);
    }
    if (this.env) return;
    const hidden = this.dynamicObjects();
    const was = hidden.map(o => o.visible);
    try {
      hidden.forEach((o) => { o.visible = false; });
      this.pmrem ??= new THREE.PMREMGenerator(this.renderer);
      this.env = this.pmrem.fromScene(this.scene, 0.02, 0.3, 1000, { position: new THREE.Vector3(LANE.x, 8, -40) });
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
