import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { motionFactor, type TierSettings } from '../core/quality';
import { disposeTree } from '../drag/scenery';
import { computeViewport } from '../garage/viewport';
import { MiniaturePass } from '../stunt/miniature';
import { EXPOSURE } from '../stunt/scene';
import { ballTexture, softShadowTexture } from '../stunt/textures';
import { buildStandIn, poseDriver, rigOf, type DriverRig } from './driver';
import { STREAKS, balloonsGeometry, jackBoxGeometry, jackPuppetGeometry, mouseGeometry, windStreaks } from './itemModels';
import { BALL, BALLOON, JACK, SPIN_S } from './items';
import { KART, ball, bubbleMaterial, buildKart, flameGeometry, neonPools, neonStrips, emblemGeometry, kartMaterials, M, rbox, wheelGeometry, type KartBody, type KartMaterials } from './kartModel';
import { RACERS, isToyId, kartLook, type RacerId } from './look';
import { FITS } from './skeleton';
import { TOY_HEAD, TOY_WHEEL, buildToy } from './toys';
import { DRAFT, VTOP, type Kart, type KartState } from './sim';
import { BOX_ROWS, bankAt, headingAt, offsetPoint, pointAt, roofed, surfaceY, trackId, wrapAngle } from './track';
import { PAPERS, ParticlePool, STAR, Sprites } from './particles';
import type { Place } from './place';
import { buildPlace } from './places';

export interface SceneOptions {
  reducedMotion?: boolean;
  /** Who sits in each kart, the player first (default: RACERS). */
  racers?: readonly RacerId[];
}
export type CameraShot = 'race' | 'grid' | 'close' | 'lineup' | 'finish' | 'back' | 'face';

const CAM_EASE = 5;
/** The fly-by before the lights: a glide along the whole grid from pole to the back, then the player's face. */
const INTRO = { sweep: 1.35, end: 2.05 } as const;
/** Drivers further than this from the camera are posed every third frame; than that, not at all. */
const POSE_NEAR = 26, POSE_FAR = 60;
/** How a racer's kart is built: a person's fit, or a toy's. */
const fitOf = (id: RacerId): { kartScale: number; wheel: { y: number; z: number } } => (isToyId(id) ? { kartScale: 1, wheel: TOY_WHEEL } : FITS[id]);
/** The line-up's places: the family in front, the toys behind them, between their shoulders. */
const lineupAt = (i: number): { s: number; lat: number } => (i < 4 ? { s: 40, lat: (i - 1.5) * 2.5 } : { s: 34.6, lat: (i - 5.5) * 2.5 + 1.25 });
/** Particles in the air at once, and the sprites drawn in a frame (the glows are rebuilt every frame). */
const POOL = { lite: 260, top: 420 } as const, SPRITES = { lite: 460, top: 720 } as const;
/** The gift boxes' wrapping, along a row: none of them orange or wood, so they stand out on the track. */
const BOX_COLORS = ['#ff2f7d', '#1f9dff', '#35d63a', '#a23bff'] as const;
const BOX_TINT = BOX_COLORS.map((c) => new THREE.Color(c).multiplyScalar(1.35));
const BOX_FAR = 125;
const BOX_GLOW = BOX_COLORS.map((c) => new THREE.Color(c));
/** A gift box's size over its model's, and how high it floats. */
const BOX = { size: 1.25, y: 1.6 } as const;

/** The rolled ball is drawn a little bigger than it is, to be seen coming. */
const BALL_SIZE = 1.4;

/** A repeatable scatter in 0..1. */
const scatter = (n: number): number => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };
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

interface KartView {
  root: THREE.Group;      // at the kart's position, turned to its heading
  body: THREE.Group;      // leans, pitches, slips and spins
  kart: KartBody;
  driver: THREE.Object3D;
  rig: DriverRig;
  gripL: THREE.Object3D;
  gripR: THREE.Object3D;
  spin: number;           // wheel roll angle
  roll: number;
  bubble: THREE.Mesh;
  /** The kart's size, its landing squash (offset, velocity: a spring) and the fall speed it had in the air. */
  size: number;
  squash: number;
  squashV: number;
  fall: number;
  lastSpinT: number;
  spinAngle: number;
  /** The driver's little motions: a springy bump (offset, velocity), the glance back, the flail. */
  bump: number;
  bumpV: number;
  wasAir: boolean;
  glance: number;
  flail: number;
  /** Reactions: a cheer, a startle and a wobble of the kart (s left), the arm waved, the head's turn to a kart alongside. */
  cheerT: number;
  startleT: number;
  cheer: number;
  wave: number;
  lookSide: number;
  lookT: number;
  lookCool: number;
  posed: boolean;
}

/** Spark colours of a drift: charging (white-blue), level 1 (gold), level 2 (pink). */
export const DRIFT_COLORS: ReadonlyArray<readonly [number, number, number]> = [[0.85, 0.95, 1.2], [1.6, 1.05, 0.2], [1.6, 0.35, 1.2]];

/**
 * The kart race scene: the playroom circuit, the eight karts with their drivers, the gift boxes, the
 * rolled balls and soap puddles, bubbles, drift sparks and boost flames, and a chase camera (with set
 * shots for the grid, a close-up, the line-up and the finish).
 */
export class KartScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.2, 1200);
  private readonly room: Place;
  private readonly mats: KartMaterials;
  private readonly views: KartView[] = [];
  private readonly wheels: THREE.InstancedMesh;
  private readonly blobs: THREE.InstancedMesh;
  private readonly neon: THREE.InstancedMesh;
  private readonly strips: THREE.InstancedMesh;
  private readonly mice: THREE.InstancedMesh;
  private readonly balloons: THREE.InstancedMesh;
  private readonly jackBoxes: THREE.InstancedMesh;
  private readonly jackPuppets: THREE.InstancedMesh;
  private readonly streaks: THREE.InstancedMesh;
  private balloonCount = 0;
  private frameNo = 0;
  private readonly flames: THREE.InstancedMesh;
  private flameCount = 0;
  private readonly boxes: THREE.InstancedMesh;
  private readonly boxTrim: THREE.InstancedMesh;
  private readonly boxPop: Float32Array;
  private readonly balls: THREE.InstancedMesh;
  private readonly puddles: THREE.InstancedMesh;
  private readonly fx: Sprites;
  private readonly sparks: ParticlePool;
  private readonly sun: THREE.DirectionalLight;
  private readonly motion: number;
  private readonly top: boolean;
  private readonly racers: readonly RacerId[];
  private composer: EffectComposer | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private env: THREE.WebGLRenderTarget | null = null;
  private gpuReady = false;
  private disposed = false;
  private size = { w: 1, h: 1, pixelRatio: 1 };
  private shot: CameraShot = 'race';
  /** The kart the set shots look at (0: the player). */
  private focus = 0;
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private camInit = false;
  private fovNow = 58;
  private kick = 0;
  private speed0 = 0;
  /** The boost's pull on the camera (0..1) and its lean into a bend (radians), both eased. */
  private push = 0;
  private camRoll = 0;
  private t = 0;
  private lineup = false;
  private lastTriangles = 0;
  private camYaw = 0;
  /** The fly-by before the lights: which part is on screen (-1: none yet; 0 the glide, 1 the player's face, 2 over). */
  private introSeg = -1;
  // scratch
  private readonly m = new THREE.Matrix4();
  private readonly m2 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v1 = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly sc = new THREE.Vector3();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly wantPos = new THREE.Vector3();
  private readonly wantLook = new THREE.Vector3();
  private readonly lastBoxes: number[] = BOX_ROWS.map(() => 0);

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly tier: TierSettings,
    makeRenderer?: (canvas: HTMLCanvasElement) => THREE.WebGLRenderer,
    opts: SceneOptions = {},
  ) {
    const top = tier.tier === 'top';
    this.top = top;
    this.racers = opts.racers ?? RACERS;
    this.motion = motionFactor(opts.reducedMotion ?? false);
    this.renderer = makeRenderer
      ? makeRenderer(canvas)
      : new THREE.WebGLRenderer({ canvas, antialias: top, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;   // the toys' orange and blue stay true
    this.renderer.toneMappingExposure = top ? EXPOSURE.top : EXPOSURE.lite;
    this.renderer.shadowMap.enabled = top && tier.shadowMapSize > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.room = buildPlace(trackId(), maxAnisotropy(this.renderer, top ? 8 : 4), top, this.motion);
    const look = this.room.look;
    this.scene.background = new THREE.Color(look.background);
    this.scene.fog = new THREE.Fog(look.fog.color ?? look.background, look.fog.near, look.fog.far);
    this.scene.add(this.room.group);

    this.scene.add(new THREE.HemisphereLight(look.hemi.sky, look.hemi.ground, top ? look.hemi.top : look.hemi.lite));
    this.sun = new THREE.DirectionalLight(look.sun.color, top ? look.sun.top : look.sun.lite);
    this.sun.target.position.set(look.sun.target.x, 0, look.sun.target.z);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.room.look.sun.dir, -220);
    this.scene.add(this.sun, this.sun.target);
    if (this.renderer.shadowMap.enabled) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(tier.shadowMapSize, tier.shadowMapSize);
      const c = this.sun.shadow.camera;
      c.left = -34; c.right = 34; c.top = 34; c.bottom = -34; c.near = 20; c.far = 420;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.05;
      this.sun.shadow.radius = 3;
      this.room.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || mesh.userData.unlit || ['windowView', 'boostPads', 'finishLine', 'contactShadows', 'sunPatch', 'trackPaint'].includes(mesh.name)) return;
        mesh.receiveShadow = !['walls', 'ceiling'].includes(mesh.name);
        mesh.castShadow = !mesh.userData.flat && !['floor', 'walls', 'rug', 'ceiling', 'kartDeck', 'bunting'].includes(mesh.name);
      });
      const lamp = new THREE.PointLight(look.lamp.color, look.lamp.power, look.lamp.reach, 1.6);
      lamp.position.copy(this.room.lampAt);
      lamp.name = 'warmLamp';
      this.scene.add(lamp);
    }

    // the karts and their drivers (the stand-ins first; a real model replaces one with setDriver)
    this.mats = kartMaterials(top);
    const bubbleGeo = new THREE.SphereGeometry(1.75, 28, 18);
    const bubbleMat = bubbleMaterial();
    this.racers.forEach((id, i) => {
      const fit = fitOf(id), toy = isToyId(id);
      const kart = buildKart(kartLook(id), this.mats, { wheel: fit.wheel, fine: top && !toy, bare: toy });
      const root = new THREE.Group();
      root.name = `kartRoot-${id}`;
      const body = new THREE.Group();
      body.scale.setScalar(fit.kartScale);
      body.add(kart.group);
      root.add(body);
      const steerMesh = kart.steering?.children[0] ?? kart.seat;
      const grip = (side: 1 | -1): THREE.Object3D => {
        const g = new THREE.Object3D();
        const a = 0.95;
        g.position.set(side * Math.sin(a) * KART.wheel.r, Math.cos(a) * KART.wheel.r, 0.02);
        steerMesh.add(g);
        return g;
      };
      const gripL = grip(1), gripR = grip(-1);
      const driver = toy ? buildToy(id, top) : buildStandIn(id, this.mats, top);
      kart.seat.add(driver);
      const rig = rigOf(driver);
      rig.gripL = gripL; rig.gripR = gripR;
      const bubble = new THREE.Mesh(bubbleGeo, bubbleMat);
      bubble.position.set(0, 1.05, -0.1);
      bubble.visible = false;
      bubble.name = 'bubble';
      body.add(bubble);
      this.scene.add(root);
      if (this.renderer.shadowMap.enabled) root.traverse((o) => { const mm = o as THREE.Mesh; if (mm.isMesh && mm !== bubble) mm.castShadow = true; });
      this.views.push({ root, body, kart, driver, rig, gripL, gripR, spin: i, roll: 0, bubble, size: fit.kartScale, squash: 0, squashV: 0, fall: 0, lastSpinT: 0, spinAngle: 0, bump: 0, bumpV: 0, wasAir: false, glance: 0, flail: 0, cheerT: 0, startleT: 0, cheer: 0, wave: 0, lookSide: 0, lookT: 0, lookCool: 3 + i, posed: false });
    });

    // all the wheels, one draw call; the rims take each racer's colour
    const N = this.racers.length;
    this.wheels = new THREE.InstancedMesh(wheelGeometry(), this.mats.wheel, 4 * N);
    this.wheels.name = 'kartWheels';
    this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wheels.frustumCulled = false;
    this.racers.forEach((id, i) => { for (let w = 0; w < 4; w++) this.wheels.setColorAt(i * 4 + w, new THREE.Color(kartLook(id).rim)); });
    this.wheels.castShadow = this.renderer.shadowMap.enabled;

    this.neon = neonPools(N, top);
    this.strips = neonStrips(N, top);
    this.racers.forEach((id, i) => { for (const im of [this.neon, this.strips]) im.setColorAt(i, new THREE.Color(kartLook(id).neon)); });

    // the exhaust flames of a boost: two a kart, one draw call for all, only the lit ones
    this.flames = new THREE.InstancedMesh(flameGeometry(), new THREE.MeshBasicMaterial({
      vertexColors: true, color: new THREE.Color().setScalar(top ? 1.1 : 0.8), toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }), 2 * N);
    this.flames.name = 'exhaustFlames';
    this.flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flames.frustumCulled = false;
    this.flames.count = 0;

    // the karts' soft contact shadows
    const blobMat = new THREE.MeshBasicMaterial({ color: '#000000', map: softShadowTexture(), transparent: true, opacity: 0.8, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 });
    this.blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blobMat, N);
    this.blobs.name = 'kartShadows';
    this.blobs.renderOrder = 3;            // over the neon's pool: the kart must sit on the road
    this.blobs.frustumCulled = false;

    // gift boxes: a coloured wrapped box (instance colour), and the gold ribbons, bow and star
    const n = BOX_ROWS.length;
    const boxGeo = rbox(1.5, 1.5, 1.5, 0.2);
    this.boxes = new THREE.InstancedMesh(boxGeo, new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: top ? 1 : 0, clearcoatRoughness: 0.1, emissive: '#ffffff', emissiveIntensity: 0.05 }), n);
    this.boxes.name = 'giftBoxes';
    for (let b = 0; b < n; b++) this.boxes.setColorAt(b, BOX_TINT[b % BOX_TINT.length]!);
    this.boxTrim = new THREE.InstancedMesh(giftTrimGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.4, emissive: '#ffb400', emissiveIntensity: 0.15 }), n);
    this.boxTrim.name = 'giftTrim';
    for (const im of [this.boxes, this.boxTrim]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; }
    this.boxPop = new Float32Array(n).fill(-1);

    // rolled balls and soap puddles
    this.balls = new THREE.InstancedMesh(ball(BALL.radius, 22, 16), new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.35 }), 8);
    this.balls.name = 'rolledBalls';
    this.puddles = new THREE.InstancedMesh(puddleGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.05, metalness: 0, emissive: '#58c4ff', emissiveIntensity: 0.4, transparent: true, opacity: 0.95, depthWrite: false }), 10);
    this.puddles.name = 'soapPuddles';
    // the wind-up mice, the balloons, the jack-in-the-boxes and their puppets, the wind of a slipstream
    const toyThing = (g: THREE.BufferGeometry, count: number, name: string): THREE.InstancedMesh => {
      const im = new THREE.InstancedMesh(g, this.mats.kart, count);
      im.name = name;
      im.castShadow = this.renderer.shadowMap.enabled;
      return im;
    };
    this.mice = toyThing(mouseGeometry(), 2, 'windUpMice');
    this.balloons = toyThing(balloonsGeometry(), N, 'balloons');
    this.jackBoxes = toyThing(jackBoxGeometry(), 8, 'jackBoxes');
    this.jackPuppets = toyThing(jackPuppetGeometry(), 8, 'jackPuppets');
    this.streaks = windStreaks(top);
    for (const im of [this.balls, this.puddles, this.mice, this.balloons, this.jackBoxes, this.jackPuppets]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; }

    this.fx = new Sprites(top ? SPRITES.top : SPRITES.lite, 'fxGlows');
    this.sparks = new ParticlePool(top ? POOL.top : POOL.lite);
    this.scene.add(...this.shared());

    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
  }

  /** The instanced things all the karts share. */
  private shared(): THREE.Object3D[] {
    return [this.wheels, this.blobs, this.neon, this.strips, this.flames, this.boxes, this.boxTrim, this.balls, this.puddles, this.mice, this.balloons,
      this.jackBoxes, this.jackPuppets, this.streaks, this.fx.mesh];
  }

  /** Puts a real driver model in kart i (in place of the stand-in). */
  setDriver(i: number, driver: THREE.Object3D): void {
    const v = this.views[i];
    if (!v || this.disposed) return;
    v.kart.seat.remove(v.driver);
    disposeTree(v.driver);
    v.driver = driver;
    v.kart.seat.add(driver);
    v.rig = rigOf(driver);
    v.rig.gripL = v.gripL;
    v.rig.gripR = v.gripR;
    v.posed = false;
    if (this.renderer.shadowMap.enabled) driver.traverse((o) => { const mm = o as THREE.Mesh; if (mm.isMesh) mm.castShadow = true; });
    this.env?.dispose();
    this.env = null;
    this.gpuReady = false;
  }

  /**
   * A small picture of a driver's head (one of the family, or a toy) from the front, on a clear background (a PNG data
   * URL), rendered once from the 3D model; null for a stand-in or where the renderer cannot read back.
   */
  headIcon(i: number, size = 128): string | null {
    const v = this.views[i];
    const head = v?.rig.figure?.bones.head, toy = v?.rig.toy;
    if (!v || !(head || toy) || this.disposed || typeof document === 'undefined') return null;
    const r = this.renderer as THREE.WebGLRenderer & { readRenderTargetPixels?: unknown };
    if (typeof r.readRenderTargetPixels !== 'function' || r.getContext().isContextLost()) return null;
    if (!this.gpuReady) this.prepareGpu();   // (the room's light first)
    const LAYER = 7;
    const cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
    cam.layers.set(LAYER);
    const target = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
    target.texture.colorSpace = THREE.SRGBColorSpace;
    const marked: THREE.Object3D[] = [];
    const mark = (o: THREE.Object3D): void => { o.layers.enable(LAYER); marked.push(o); };
    const bg = this.scene.background, fog = this.scene.fog;
    const clear = new THREE.Color(); r.getClearColor(clear);
    const alpha = r.getClearAlpha();
    const wasVisible = v.root.visible, turned = v.root.rotation.y;
    try {
      v.root.visible = true;   // (a rival stepped out of the chase camera's way is still drawn here)
      // sitting straight, looking ahead, whatever the race is doing to them (the next frame poses them again)
      v.body.quaternion.identity();
      v.body.position.set(0, 0, 0);
      v.body.scale.setScalar(v.size);
      v.root.rotation.y = headingAt(0);   // the face towards the sun, wherever on the track the model arrived
      v.root.updateMatrixWorld(true);
      poseDriver(v.rig, { steer: 0, look: 0, cheer: 0, t: 0 });
      v.posed = false;
      v.root.updateMatrixWorld(true);
      v.driver.traverse(mark);
      this.scene.traverse((o) => { if ((o as THREE.Light).isLight) mark(o); });
      // the face from the front, a little from the left and above, framed on the helmet
      const helmet = head?.getObjectByName('helmet') as THREE.Mesh | undefined;
      const c = new THREE.Vector3();
      let rad: number;
      if (helmet) {
        const box = new THREE.Box3().setFromObject(helmet);
        box.getCenter(c);
        rad = box.getSize(new THREE.Vector3()).length() * 0.5;
      } else if (toy) {
        c.copy(TOY_HEAD.at).applyMatrix4(v.kart.seat.matrixWorld);
        rad = TOY_HEAD.r * 1.12;
        c.y += rad * 0.16;
      } else if (!head) {
        return null;
      } else {
        // a bare head: a ball above the head joint (about a head's size at this figure's scale)
        head.updateWorldMatrix(true, false);
        const hs = new THREE.Vector3().setFromMatrixScale(head.matrixWorld).y;
        const up = new THREE.Vector3().setFromMatrixColumn(head.matrixWorld, 1).normalize();
        const kid = v.rig.figure!.id === 'raio' || v.rig.figure!.id === 'pipa';
        rad = (kid ? 0.2 : 0.17) * hs;
        c.setFromMatrixPosition(head.matrixWorld).addScaledVector(up, rad * 0.8);
      }
      c.y -= rad * 0.22;
      const fwd = new THREE.Vector3(0, 0, 1).transformDirection(v.root.matrixWorld);
      const left = new THREE.Vector3(1, 0, 0).transformDirection(v.root.matrixWorld);
      const dist = (rad * 0.92) / Math.tan((cam.fov * Math.PI) / 360);
      cam.position.copy(c).addScaledVector(fwd, dist).addScaledVector(left, dist * 0.22).add(new THREE.Vector3(0, dist * 0.1, 0));
      cam.lookAt(c);
      this.scene.background = null;
      this.scene.fog = null;
      r.setRenderTarget(target);
      r.setClearColor(0x000000, 0);
      r.clear();
      r.render(this.scene, cam);
      const px = new Uint8Array(size * size * 4);
      r.readRenderTargetPixels(target, 0, 0, size, size, px);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const g = canvas.getContext('2d');
      if (!g) return null;
      const img = g.createImageData(size, size);
      for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
      g.putImageData(img, 0, 0);
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    } finally {
      r.setRenderTarget(null);
      v.root.visible = wasVisible;
      v.root.rotation.y = turned;
      v.root.updateMatrixWorld(true);
      r.setClearColor(clear, alpha);
      this.scene.background = bg;
      this.scene.fog = fog;
      for (const o of marked) o.layers.disable(LAYER);
      target.dispose();
    }
  }

  /** The driver objects (tests, the shots). */
  driver(i: number): THREE.Object3D | null { return this.views[i]?.driver ?? null; }

  /** The camera: following the player, or one of the set shots. */
  setShot(shot: CameraShot, focus = 0): void {
    this.shot = shot;
    this.focus = focus >= 0 && focus < this.views.length ? focus : 0;
    this.camInit = false;
  }

  /** Parks the eight karts in two rows across the front straight, facing the camera (the line-up shot). */
  setLineup(on: boolean): void {
    this.lineup = on;
    this.camInit = false;
  }

  /** A new race: boxes back, effects cleared, the camera snaps. */
  reset(): void {
    if (this.disposed) return;
    this.boxPop.fill(-1);
    this.lastBoxes.fill(0);
    this.sparks.clear();
    this.camInit = false;
    this.kick = this.push = this.camRoll = 0;
    for (const v of this.views) { v.spinAngle = 0; v.lastSpinT = 0; v.bump = v.bumpV = v.glance = v.flail = v.squash = v.squashV = v.fall = 0; v.wasAir = false; v.cheerT = v.startleT = v.cheer = v.wave = v.lookSide = v.lookT = 0; v.lookCool = 4; }
    this.introSeg = -1;
  }

  /** A jolt of the camera, `power` 0..1. */
  shake(power: number): void {
    this.kick = Math.max(this.kick, clamp(finite(power), 0, 1));
  }

  /** A driver's reaction: arms up for a moment (a trick landed, the lead taken), or a fright and a wobble of the kart (a hit). */
  react(i: number, what: 'cheer' | 'startle'): void {
    const v = this.views[i];
    if (!v) return;
    if (what === 'cheer') v.cheerT = 1.1; else { v.startleT = 0.9; v.cheerT = 0; }
  }

  /** A burst of sparkles where something happened (a box taken, a bubble popped, a hit). */
  burst(x: number, y: number, z: number, count: number, r: number, g: number, b: number): void {
    const n = this.top ? count : Math.ceil(count * 0.7), hot = Math.max(1, r, g, b);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.t * 3, out = 3.5 + (i % 3) * 1.6;
      if (i % 3 === 0) this.sparks.emit(STAR, x, y, z, Math.cos(a) * out, 5.5, Math.sin(a) * out, r / hot, g / hot, b / hot, 1, 0.5, 0.7, 16, 1);
      else this.sparks.spark(x, y, z, Math.cos(a) * out * 1.3, 4 + (i % 3) * 2, Math.sin(a) * out * 1.3, r / hot, g / hot, b / hot, 0.24, 0.5);
    }
  }

  /** Confetti thrown up from both sides of a kart (the lead taken, the line crossed). */
  confetti(i: number, count: number): void {
    const v = this.views[i];
    if (!v || this.disposed) return;
    const n = Math.round(count * (this.top ? 1.5 : 1) * (this.motion > 0.5 ? 1 : 0.4)), p = v.root.position, h = v.root.rotation.y, fx = Math.sin(h), fz = Math.cos(h);
    for (let k = 0; k < n; k++) {
      const side = k % 2 ? 1 : -1, u = scatter(k + 0.3), w = scatter(k + 0.8), c = PAPERS[k % PAPERS.length]!, sp = this.speed0 * 0.92;
      this.sparks.paper(p.x + fz * side * (1.8 + 2.4 * w) + fx * (2 + u * 4), p.y + 0.4 + w * 1.5, p.z - fx * side * (1.8 + 2.4 * w) + fz * (2 + u * 4),
        fx * sp - fz * side * (1 + 4 * w), 8 + 8 * u, fz * sp + fx * side * (1 + 4 * w), c[0], c[1], c[2], 0.2 + 0.12 * w, 1.5 + u);
    }
  }

  /** A ring of dust where a kart comes down. */
  private landing(x: number, y: number, z: number, power: number): void {
    const n = Math.round((this.top ? 14 : 9) * clamp(0.4 + power, 0.5, 1.2));
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.sparks.puff(x + Math.cos(a) * 0.9, y + 0.15, z + Math.sin(a) * 0.9, Math.cos(a) * (4 + 3 * power), 0.8, Math.sin(a) * (4 + 3 * power), 1, 0.85, 0.6, 0.65); }
  }

  /** What the tyres throw up: thick in a drift, off the line and along a rail, a wisp now and then at speed. */
  private dust(i: number, k: Kart, v: KartView, heading: number): void {
    if (k.air || this.lineup || k.speed < 1.5) return;
    const p = v.root.position, dx = p.x - this.camera.position.x, dz = p.z - this.camera.position.z;
    if (i > 0 && dx * dx + dz * dz > 45 * 45) return;
    const thick = k.drifting || k.scraping || (k.speed < 9 && k.throttle > 0.5), every = thick ? 2 : 7;
    if ((this.frameNo + i) % every !== 0) return;
    const side = ((this.frameNo + i) / every) % 2 < 1 ? 1 : -1, j = Math.sin(this.t * 53 + i);
    this.v1.set(side * KART.rear.x, 0.14, KART.rear.z - 0.45).applyMatrix4(v.root.matrixWorld);
    this.sparks.puff(this.v1.x, this.v1.y, this.v1.z, -Math.sin(heading) * 1.5 + j, 1.1, -Math.cos(heading) * 1.5 - j, 1, thick ? 0.8 : 0.55, thick ? 0.65 : 0.45, thick ? 0.6 : 0.3);
  }

  update(st: KartState, dtRaw: number, cheer = 0): void {
    if (this.disposed) return;
    const dt = clamp(finite(dtRaw), 0, 0.1);
    this.t += dt;
    const t = this.t, me0 = st.karts[0]!;
    this.speed0 = finite(me0.speed);
    this.fx.begin();
    this.flameCount = 0;
    this.balloonCount = 0;
    this.frameNo++;
    // a rival right on top of the chase camera would fill the screen: it steps out of the picture
    // (judged from where the camera was last frame), wheels, shadow and sparks included
    const chase = !this.lineup && this.shot === 'race' && this.camInit && !(st.phase === 'countdown' && this.motion > 0.5);   // not in the fly-by
    for (let i = 0; i < this.views.length; i++) {
      const k = st.karts[i];
      const near = chase && i > 0 && k !== undefined && (k.x - this.camera.position.x) ** 2 + (k.z - this.camera.position.z) ** 2 < 4.4 * 4.4;
      this.views[i]!.root.visible = !near;
    }
    st.karts.forEach((k, i) => this.updateKart(i, k, st, dt, i === 0 ? cheer : k.finished ? 1 : 0));
    this.wheels.instanceMatrix.needsUpdate = true;
    this.blobs.instanceMatrix.needsUpdate = true;
    this.neon.instanceMatrix.needsUpdate = true;
    this.strips.instanceMatrix.needsUpdate = true;
    this.balloons.count = this.balloonCount;
    this.balloons.instanceMatrix.needsUpdate = true;
    this.flames.count = this.flameCount;
    this.flames.instanceMatrix.needsUpdate = true;
    this.updateBoxes(st, t, dt);
    this.updateItems(st);
    this.updateStreaks(st);
    this.room.update(dt, st.karts, this.sparks);
    // paper raining on the player's cheer
    if (cheer > 0 && me0.finished && this.frameNo % (this.motion > 0.5 ? 2 : 6) === 0) {
      const u = scatter(this.frameNo), w = scatter(this.frameNo + 0.5), a = u * Math.PI * 2, d = 1.8 + 6 * w, c = PAPERS[Math.floor(scatter(this.frameNo + 0.25) * PAPERS.length)]!;
      this.sparks.paper(me0.x + Math.cos(a) * d, me0.y + 6.5 + 2 * u, me0.z + Math.sin(a) * d, Math.cos(a * 3), -1, Math.sin(a * 3), c[0], c[1], c[2], 0.22, 2.4);
    }
    this.sparks.update(dt, this.fx);
    this.room.padMat.uniforms.uTime!.value = t;
    this.updateCamera(st, dt, t);
    this.fx.end();
    if (this.renderer.shadowMap.enabled) {
      const me = st.karts[0]!;
      this.sun.target.position.set(me.x, 0, me.z);
      this.sun.position.copy(this.sun.target.position).addScaledVector(this.room.look.sun.dir, -220);
      this.sun.target.updateMatrixWorld();
    }
  }

  private updateKart(i: number, k: Kart, st: KartState, dt: number, cheer: number): void {
    const v = this.views[i]!;
    let x = finite(k.x), y = finite(k.y), z = finite(k.z), heading = finite(k.heading);
    if (this.lineup) {
      const at = lineupAt(i), p = offsetPoint(at.s, at.lat);
      x = p.x; z = p.z; y = surfaceY(at.s, at.lat); heading = headingAt(at.s);
    }
    v.root.position.set(x, y, z);
    v.root.rotation.set(0, heading, 0);
    // the body: lean out of the bend, follow the deck's bank and slope, slip in a drift, spin when hit
    const lean = clamp(-k.yawRate * k.speed * 0.007, -0.17, 0.17) * this.motion;
    v.roll += (lean - v.roll) * clamp(dt * 8, 0, 1);
    const ahead = surfaceY(k.trackS + 1.2, k.lateral), behind = surfaceY(k.trackS - 1.2, k.lateral);
    let pitch = k.air ? clamp(-k.vy * 0.04, -0.35, 0.35) : -Math.atan2(ahead - behind, 2.4);
    if (this.lineup) pitch = 0;
    if (k.spinT > 0) v.spinAngle = (1 - k.spinT / SPIN_S) * Math.PI * 2;
    else v.spinAngle = 0;
    const bank = this.lineup ? 0 : bankAt(k.trackS);
    // a hit leaves the kart wobbling for a moment
    v.startleT = Math.max(0, v.startleT - dt);
    const wobble = Math.sin(this.t * 24) * 0.13 * clamp(v.startleT / 0.9, 0, 1) * this.motion;
    this.e.set(pitch, (this.lineup ? 0 : k.slip) + v.spinAngle, v.roll + bank + wobble, 'YXZ');
    v.body.quaternion.setFromEuler(this.e);
    v.body.position.set(0, 0, 0);
    if (k.trick > 0) {
      // the flourish: once round about the kart's middle, slow at both ends (with less motion asked for: a tilt)
      const u = k.trick * k.trick * (3 - 2 * k.trick);
      const a = this.motion > 0.5 ? u * Math.PI * 2 : Math.sin(k.trick * Math.PI) * 0.35;
      this.e.set(k.trickKind === 2 ? -a : 0, k.trickKind === 0 ? a : 0, k.trickKind === 1 ? a : 0, 'YXZ');
      this.q.setFromEuler(this.e);
      v.body.quaternion.multiply(this.q);
      const mid = 0.8 * v.size;
      v.body.position.set(0, mid, 0).sub(this.v1.set(0, mid, 0).applyQuaternion(v.body.quaternion));
    } else if (k.floatT > 0) {
      // swinging under its balloons
      this.e.set(Math.sin(this.t * 3.1 + i) * 0.07 * this.motion, 0, Math.sin(this.t * 2.3 + i) * 0.12 * this.motion, 'YXZ');
      v.body.quaternion.multiply(this.q.setFromEuler(this.e));
    }
    // squashed flat by a landing, stretched a little in the air, and springing back
    if (v.wasAir && !k.air) v.squashV += clamp(v.fall * 0.45, 0.6, 3.4);
    v.fall = k.air ? Math.max(0, -k.vy) : 0;
    v.squashV += (-v.squash * 320 - v.squashV * 15) * dt;
    v.squash = clamp(v.squash + v.squashV * dt, -0.12, 0.24);
    const sq = this.lineup ? 0 : v.squash * this.motion;
    v.body.scale.set(v.size * (1 + sq * 0.5), v.size * (1 - sq), v.size * (1 + sq * 0.4));
    v.root.updateMatrixWorld();

    // wheels: roll with the road, the front pair steers
    v.spin += (k.speed * dt) / KART.rear.r;
    const steerA = k.steer * 0.42;
    const base = v.body.matrixWorld;
    let w = 0;
    for (const [ax, az, r, wd, front] of [
      [KART.front.x, KART.front.z, KART.front.r, KART.front.w, true], [-KART.front.x, KART.front.z, KART.front.r, KART.front.w, true],
      [KART.rear.x, KART.rear.z, KART.rear.r, KART.rear.w, false], [-KART.rear.x, KART.rear.z, KART.rear.r, KART.rear.w, false],
    ] as const) {
      const spin = front ? v.spin * (KART.rear.r / KART.front.r) : v.spin;
      this.e.set(spin, front ? steerA : 0, 0, 'YXZ');
      this.q.setFromEuler(this.e);
      this.m.compose(this.v1.set(ax, r, az), this.q, this.sc.set(wd, r, r));
      this.m2.multiplyMatrices(base, this.m);
      if (!v.root.visible) this.m2.makeScale(0, 0, 0);
      this.wheels.setMatrixAt(i * 4 + w++, this.m2);
    }
    // steering wheel and the driver: leaning into the bend, jolted by bumps and landings, flailing when
    // spun, glancing back at a rival right behind (the player only)
    if (v.kart.steering) v.kart.steering.children[0]!.rotation.z = -k.steer * 1.5;
    const mo = this.motion;
    if (v.wasAir && !k.air && v.root.visible) this.landing(x, y, z, clamp(v.squashV / 3.4, 0, 1));
    if (v.wasAir && !k.air) v.bumpV -= clamp(Math.abs(k.vy) * 0.08, 0.15, 0.9);
    v.wasAir = k.air;
    const rumble = k.air ? 0 : Math.sin(this.t * 31 + i * 2) * Math.sin(this.t * 17 + i) * 0.012 * clamp(k.speed / VTOP, 0, 1);
    v.bumpV += (-v.bump * 260 - v.bumpV * 14) * dt;
    v.bump = clamp(v.bump + v.bumpV * dt, -0.25, 0.25);
    v.flail += ((k.spinT > 0 ? 1 : 0) - v.flail) * clamp(dt * 6, 0, 1);
    let rivalBehind = 0;
    if (i === 0 && st.phase === 'running') {
      const fx = Math.sin(heading), fz = Math.cos(heading);
      for (let j = 1; j < st.karts.length; j++) {
        const o = st.karts[j]!;
        const dx = o.x - x, dz = o.z - z, ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (ahead < -1.5 && ahead > -9 && side < 3.5) rivalBehind = 1;
      }
      // only on a straight-ish bit, and not for ever: a look over the shoulder now and then
      if (Math.abs(k.steer) > 0.35 || Math.sin(this.t * 0.9) < 0.2) rivalBehind = 0;
    }
    v.glance += (rivalBehind - v.glance) * clamp(dt * 4, 0, 1);
    this.lookAside(i, v, st, x, z, heading, dt);
    // the finish: the first three keep their arms up, the others wave (the player does a bit of both)
    v.cheerT = Math.max(0, v.cheerT - dt);
    const home = k.finished && cheer > 0;
    const waveNow = home && (i === 0 ? Math.sin(this.t * 1.7) < (k.place <= 3 ? -0.5 : 0) : k.place > 3);
    const ease = clamp(dt * 7, 0, 1);
    v.cheer += ((home ? (waveNow ? 0 : cheer) : v.cheerT > 0 ? 1 : 0) - v.cheer) * ease;
    v.wave += ((waveNow ? cheer : 0) - v.wave) * ease;
    if (v.root.visible && this.worthPosing(i, v, x, z)) {
      v.posed = true;
      poseDriver(v.rig, {
        steer: k.steer, look: clamp(k.steer * 0.5 + k.slip * 0.8 + v.lookSide * (0.5 + 0.5 * mo), -1.15, 1.15), cheer: v.cheer * (0.4 + 0.6 * mo), t: this.t + i,
        lean: this.lineup ? 0 : clamp(k.yawRate * k.speed / 23, -1, 1) * mo,
        bump: (v.bump + rumble) * mo, flail: Math.max(v.flail, 0.8 * clamp(v.startleT / 0.5, 0, 1)) * (mo > 0.5 ? 1 : 0.3), glance: v.glance * mo, wave: v.wave,
      });
    }
    // the bubble
    v.bubble.visible = k.shieldT > 0;
    if (v.bubble.visible) {
      const wob = 1 + Math.sin(this.t * 6 + i) * 0.03;
      v.bubble.scale.set(wob, 0.98 / wob, 1.22 * wob);
    }

    // contact shadow, smaller and fainter in the air
    const ground = surfaceY(k.trackS, k.lateral);
    const hgt = Math.max(0, y - ground);
    const sk = clamp(1 - hgt / 5, 0.4, 1);
    // both lie on the deck: its slope and its bank
    this.q.setFromEuler(this.e.set(this.lineup ? 0 : -Math.atan2(ahead - behind, 2.4), heading + (this.lineup ? 0 : k.slip), bank, 'YXZ'));
    this.m.compose(this.v1.set(x, (this.lineup ? y : ground) + 0.05, z), this.q, this.sc.set(KART.footprint.w * 1.95 * v.size * (2 - sk), 1, KART.footprint.l * 1.65 * v.size * (2 - sk)));
    if (!v.root.visible) this.m.makeScale(0, 0, 0);
    this.blobs.setMatrixAt(i, this.m);
    // the neon's pool: wider, and it shrinks as the kart leaves the ground
    const glow = v.size * sk * (1 + 0.05 * Math.sin(this.t * 7 + i));
    this.m.compose(this.v1, this.q, this.sc.set(3.7 * glow, 1, 4.8 * glow));
    if (!v.root.visible) this.m.makeScale(0, 0, 0);
    this.neon.setMatrixAt(i, this.m);
    this.strips.setMatrixAt(i, v.root.visible ? v.body.matrixWorld : this.m);
    if (!v.root.visible) return;

    // the balloons: they fill as they lift the kart, and shrink away at the end
    if (k.floatT > 0) {
      const fill = Math.min(1, (BALLOON.time - k.floatT) / 0.18, k.floatT / 0.12);
      this.m.makeScale(fill, fill, fill).setPosition(0, 1.1 * (1 - fill), -0.95 * (1 - fill));
      this.m2.multiplyMatrices(v.body.matrixWorld, this.m);
      this.balloons.setMatrixAt(this.balloonCount++, this.m2);
    }
    // a trick trails confetti
    if (k.trick > 0) {
      const c = PAPERS[this.frameNo % PAPERS.length]!, a = this.t * 17 + i;
      this.sparks.paper(x + Math.cos(a) * 0.9, y + 1 + Math.sin(a * 1.3) * 0.5, z + Math.sin(a) * 0.9, Math.cos(a) * 3, 3, Math.sin(a) * 3, c[0], c[1], c[2], 0.3, 0.9);
    }
    // revving on the grid: puffs from the exhausts
    if (k.revT > 0) {
      for (const side of [-1, 1]) {
        this.v1.set(side * KART.exhaust.x, KART.exhaust.y + 0.15, KART.exhaust.z).applyMatrix4(v.root.matrixWorld);
        if ((this.frameNo + side) % 3 === 0) this.sparks.puff(this.v1.x, this.v1.y, this.v1.z, -Math.sin(heading) * 3, 2.6, -Math.cos(heading) * 3, 1, 0.45, 0.5, 0.75);
      }
    }

    // effects: drift sparks from the rear wheels, boost flames, little stars round a spinning helmet
    if (k.drifting && !k.air) {
      const c = DRIFT_COLORS[k.driftLevel]!;
      const n = k.driftLevel === 0 ? 1 : 2;
      for (const side of [-1, 1]) {
        this.v1.set(side * KART.rear.x, 0.08, KART.rear.z - 0.2).applyMatrix4(v.root.matrixWorld);
        for (let s = 0; s < n; s++) {
          const jitter = Math.sin(this.t * 97 + s * 13 + side * 7);
          this.sparks.spark(this.v1.x, this.v1.y, this.v1.z, -Math.sin(heading) * 5 + jitter * 4, 3 + Math.abs(jitter) * 4.5, -Math.cos(heading) * 5 + jitter * 3,
            c[0], c[1], c[2], k.driftLevel === 2 ? 0.26 : 0.19, 0.32);
        }
        this.fx.add(this.v1.x, this.v1.y + 0.1, this.v1.z, c[0] * 0.7, c[1] * 0.7, c[2] * 0.7, 0.55 + k.driftLevel * 0.2 + 0.1 * Math.sin(this.t * 40), 0.5);
      }
    }
    this.dust(i, k, v, heading);
    if (k.boostT > 0 || (i === 0 && k.speed > VTOP + 2.5)) {
      const flick = 0.8 + 0.2 * Math.sin(this.t * 61 + i) * Math.sin(this.t * 23);
      const fx = -Math.sin(heading), fz = -Math.cos(heading);
      const E = KART.exhaust;
      // long flames while something pushes, short ones as the speed runs out
      const push = k.boostT > 0 ? 1 : 0.45;
      for (const side of [-1, 1]) {
        const len = (1.25 + 0.35 * Math.sin(this.t * 47 + side * 2 + i)) * push;
        this.q.setFromEuler(this.e.set(E.up * 0.55, 0, 0, 'YXZ'));
        this.m.compose(this.v1.set(side * E.x, E.y, E.z), this.q, this.sc.set(1.5 * flick, 1.5 * flick, len));
        this.m2.multiplyMatrices(v.body.matrixWorld, this.m);
        this.flames.setMatrixAt(this.flameCount++, this.m2);
        this.v1.set(side * E.x, E.y + 0.2, E.z - 0.5 * len).applyMatrix4(v.body.matrixWorld);
        const g = (this.top ? 0.55 : 0.42) * flick * push;
        this.fx.add(this.v1.x, this.v1.y, this.v1.z, 1.5 * g, 0.5 * g, 0.08 * g, 1.3 * push, 0.12);
        // the hot heart of it, at the pipe's mouth
        this.v2.set(side * E.x, E.y + 0.05, E.z - 0.16).applyMatrix4(v.body.matrixWorld);
        this.fx.add(this.v2.x, this.v2.y, this.v2.z, 0.9, 0.3, 0.03, 0.75 * push, 0.9);
        if (k.boostT > 0) {
          const j = Math.sin(this.t * 83 + i * 5 + side * 3);
          if ((this.frameNo + side) % 2 === 0) this.sparks.spark(this.v1.x, this.v1.y, this.v1.z, fx * 7 + j * 1.5, 1.5 + Math.abs(j) * 2, fz * 7 - j * 1.5, 1, 0.5, 0.06, 0.2, 0.32);
        }
      }
    }
    if (k.spinT > 0) {
      this.v1.set(0, 2.2, 0).applyMatrix4(v.root.matrixWorld);
      for (let s = 0; s < 3; s++) {
        const a = this.t * 8 + (s * Math.PI * 2) / 3;
        this.fx.put(STAR, this.v1.x + Math.cos(a) * 0.75, this.v1.y, this.v1.z + Math.sin(a) * 0.75, 1, 0.72, 0.05, 1, 0.62, a);
      }
    }
    void st;
  }

  /** The head turns to a kart coming alongside or gone past, for a moment, now and then. */
  private lookAside(i: number, v: KartView, st: KartState, x: number, z: number, heading: number, dt: number): void {
    v.lookT = Math.max(0, v.lookT - dt);
    v.lookCool = Math.max(0, v.lookCool - dt);
    let want = 0;
    if (st.phase !== 'countdown' && !this.lineup && (v.lookT > 0 || v.lookCool === 0)) {
      const fx = Math.sin(heading), fz = Math.cos(heading);
      let best = 25;
      for (let j = 0; j < st.karts.length; j++) {
        if (j === i) continue;
        const o = st.karts[j]!, dx = o.x - x, dz = o.z - z, d2 = dx * dx + dz * dz;
        if (d2 > best) continue;
        const ahead = dx * fx + dz * fz, left = dx * fz - dz * fx;
        if (Math.abs(ahead) > 3.4 || Math.abs(left) < 1) continue;
        best = d2;
        want = clamp(Math.atan2(left, ahead + 1.2), -1, 1);
      }
      if (want !== 0 && v.lookT === 0) { v.lookT = 0.9; v.lookCool = 3 + (i % 3); }
    }
    v.lookSide += (want - v.lookSide) * clamp(dt * 9, 0, 1);
  }

  /** Far drivers are too small to see moving: posed now and then, or not at all; those behind the camera neither. */
  private worthPosing(i: number, v: KartView, x: number, z: number): boolean {
    if (!v.posed || this.lineup || this.shot !== 'race' || i === 0) return true;
    const dx = x - this.camera.position.x, dz = z - this.camera.position.z, d2 = dx * dx + dz * dz;
    if (d2 < 36) return true;
    if (d2 > POSE_FAR * POSE_FAR) return false;
    const e = this.camera.matrixWorld.elements;
    if (dx * -e[8]! + dz * -e[10]! < 0) return false;
    return d2 < POSE_NEAR * POSE_NEAR || (this.frameNo + i) % 3 === 0;
  }

  /** The wind round the player's kart while it sits in another's slipstream. */
  private updateStreaks(st: KartState): void {
    const k = st.karts[0]!, v = this.views[0]!;
    const power = clamp((k.draftT - 0.15) / (DRAFT.timeLite - 0.15), 0, 1);
    let n = 0;
    if (power > 0 && !this.lineup && this.shot === 'race') {
      for (let i = 0; i < STREAKS; i++) {
        const u = (this.t * (2.2 + (i % 5) * 0.25) + i * 0.377) % 1;
        const a = i * 2.399, r = 1.35 + (i % 4) * 0.28;
        this.m.makeScale((0.05 + 0.06 * power) * Math.sin(u * Math.PI), (0.05 + 0.06 * power) * Math.sin(u * Math.PI), 1.2 + 1.8 * power)
          .setPosition(Math.cos(a) * r * 1.15, 0.95 + Math.sin(a) * r * 0.75, 5.5 - u * 9);
        if (0.95 + Math.sin(a) * r * 0.75 < 0.15) continue;
        this.m2.multiplyMatrices(v.root.matrixWorld, this.m);
        this.streaks.setMatrixAt(n++, this.m2);
      }
    }
    this.streaks.count = n;
    this.streaks.instanceMatrix.needsUpdate = true;
  }

  private updateBoxes(st: KartState, t: number, dt: number): void {
    let n = 0;
    const cam = this.camera.position;
    for (let b = 0; b < BOX_ROWS.length; b++) {
      const spot = BOX_ROWS[b]!;
      const p = offsetPoint(spot.s, spot.lateral);
      const y = surfaceY(spot.s, spot.lateral) + BOX.y + Math.sin(t * 2.4 + b) * 0.22;
      const away = st.boxes[b]! > 0;
      if (away && this.lastBoxes[b] === 0) {
        this.boxPop[b] = 0;
        this.burst(p.x, y, p.z, 10, 1.4, 1.2, 0.5);
      }
      this.lastBoxes[b] = st.boxes[b]!;
      let scale = 1;
      if (away) {
        if (this.boxPop[b]! >= 0) this.boxPop[b]! += dt;
        const k = this.boxPop[b]! / 0.25;
        scale = this.boxPop[b]! < 0 || k >= 1 ? 0 : 1 + k * 0.6;
        // growing back in its last half second
        if (st.boxes[b]! < 0.5) scale = Math.max(scale, 1 - st.boxes[b]! / 0.5);
      } else {
        this.boxPop[b] = -1;
      }
      // one the chase camera is about to go through would fill the picture: it shrinks out of the way
      if (this.shot === 'race') scale *= clamp((Math.hypot(p.x - this.camera.position.x, p.z - this.camera.position.z) - 3) / 2.6, 0, 1);
      this.e.set(0.35, t * 2.6 + b, 0.2, 'YXZ');
      this.q.setFromEuler(this.e);
      this.m.compose(this.v1.set(p.x, y, p.z), this.q, this.sc.setScalar(Math.max(1e-4, scale * BOX.size)));
      // only the ones near enough to matter are drawn
      if (scale <= 0 || (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 > BOX_FAR * BOX_FAR) continue;
      this.boxes.setMatrixAt(n, this.m);
      this.boxes.setColorAt(n, BOX_TINT[b % BOX_TINT.length]!);
      this.boxTrim.setMatrixAt(n++, this.m);
      if (!away) {
        // a halo of its colour, and little sparkles going round it
        const c = BOX_GLOW[b % BOX_GLOW.length]!, g = (this.top ? 0.22 : 0.4) * (0.85 + 0.15 * Math.sin(t * 5 + b));
        this.fx.add(p.x, y, p.z, c.r * g, c.g * g, c.b * g, 4.2);
        for (let s = 0; s < 2; s++) {
          const a = t * 3 + b + s * Math.PI;
          this.fx.add(p.x + Math.cos(a) * 1.35, y + Math.sin(a * 1.7) * 0.8, p.z + Math.sin(a) * 1.35, 1.5, 1.3, 0.7, 0.35);
        }
      }
    }
    this.boxes.count = this.boxTrim.count = n;
    this.boxes.instanceMatrix.needsUpdate = true;
    this.boxes.instanceColor!.needsUpdate = true;
    this.boxTrim.instanceMatrix.needsUpdate = true;
  }

  private updateItems(st: KartState): void {
    let n = 0;
    for (const b of st.balls) {
      if (!b.active) continue;
      this.e.set(b.spin, headingAt(b.s), 0, 'YXZ');
      this.q.setFromEuler(this.e);
      this.m.compose(this.v1.set(b.x, b.y + BALL.radius * (BALL_SIZE - 1), b.z), this.q, this.sc.setScalar(BALL_SIZE));
      this.fx.add(b.x, b.y + 0.3, b.z, 0.5, 0.42, 0.1, 3.4);
      this.balls.setMatrixAt(n++, this.m);
    }
    this.balls.count = n;
    this.balls.instanceMatrix.needsUpdate = true;
    n = 0;
    for (const p of st.puddles) {
      if (!p.active) continue;
      const grow = clamp(p.t / 0.3, 0.2, 1);
      // flat on the deck, its slope and bank included (level, half of it sank into the hairpin)
      this.q.setFromEuler(this.e.set(-Math.atan2(surfaceY(p.s + 1, p.lateral) - surfaceY(p.s - 1, p.lateral), 2), headingAt(p.s), bankAt(p.s), 'YXZ'));
      this.m.compose(this.v1.set(p.x, p.y + 0.05, p.z), this.q, this.sc.setScalar(grow * 1.2));
      this.puddles.setMatrixAt(n++, this.m);
    }
    this.puddles.count = n;
    this.puddles.instanceMatrix.needsUpdate = true;
    // the mice: scurrying, waddling from side to side
    n = 0;
    for (const o of st.mice) {
      if (!o.active) continue;
      this.q.setFromEuler(this.e.set(-Math.atan2(surfaceY(o.s + 1, o.lateral) - surfaceY(o.s - 1, o.lateral), 2) * o.dir, headingAt(o.s) + (o.dir < 0 ? Math.PI : 0) + Math.sin(this.t * 21) * 0.16, bankAt(o.s) * o.dir + Math.sin(this.t * 27) * 0.1, 'YXZ'));
      this.m.compose(this.v1.set(o.x, o.y + 0.04 + Math.abs(Math.sin(this.t * 27)) * 0.1, o.z), this.q, this.sc.setScalar(1.15));
      this.mice.setMatrixAt(n++, this.m);
      this.fx.add(o.x, o.y + 0.5, o.z, 0.35, 0.22, 0.6, 3);
      if (this.frameNo % 4 === 0) this.sparks.puff(o.x, o.y + 0.2, o.z, Math.sin(this.t * 50), 1, Math.cos(this.t * 43), 1, 0.35, 0.4, 0.6);
    }
    this.mice.count = n;
    this.mice.instanceMatrix.needsUpdate = true;
    // the jack-in-the-boxes: a nervous little shake while they wait; sprung, the puppet shoots up and sways
    n = 0;
    let pn = 0;
    for (const o of st.jacks) {
      if (!o.active) continue;
      const grow = clamp(o.t / 0.25, 0.2, 1) * (o.popT > 0 ? clamp((JACK.show - o.popT) / 0.2, 0, 1) : 1);
      const jig = o.popT > 0 ? 0 : Math.max(0, Math.sin(this.t * 2.6 + o.s)) * Math.sin(this.t * 34) * 0.06;
      this.q.setFromEuler(this.e.set(-Math.atan2(surfaceY(o.s + 1, o.lateral) - surfaceY(o.s - 1, o.lateral), 2), headingAt(o.s) + 0.5, bankAt(o.s) + jig, 'YXZ'));
      this.m.compose(this.v1.set(o.x, o.y + 0.03, o.z), this.q, this.sc.setScalar(Math.max(1e-3, grow)));
      this.jackBoxes.setMatrixAt(n++, this.m);
      if (o.popT <= 0) continue;
      const up = clamp(1 - Math.exp(-o.popT * 9) * Math.cos(o.popT * 24), 0.05, 1.5);
      this.e.set(Math.sin(o.popT * 15) * 0.22 * this.motion, 0, Math.cos(o.popT * 12) * 0.2 * this.motion, 'YXZ');
      this.m2.compose(this.v2.set(0, 0.5, 0), this.q.setFromEuler(this.e), this.sc.set(1.1, 1.1 * up, 1.1));
      this.jackPuppets.setMatrixAt(pn++, this.m2.premultiply(this.m));
    }
    this.jackBoxes.count = n;
    this.jackBoxes.instanceMatrix.needsUpdate = true;
    this.jackPuppets.count = pn;
    this.jackPuppets.instanceMatrix.needsUpdate = true;
  }

  private updateCamera(st: KartState, dt: number, t: number): void {
    const me = st.karts[0]!;
    const fk = st.karts[this.focus] ?? me;
    const fv = this.views[this.focus] ?? this.views[0]!;
    const h = this.lineup ? headingAt(40) : (this.shot === 'race' ? me.heading : fk.heading);
    const fx = Math.sin(h), fz = Math.cos(h);
    const lx = Math.cos(h), lz = -Math.sin(h);   // the kart's left
    let fov = 58, roll = 0;
    let shot: CameraShot = this.lineup ? 'lineup' : this.shot;
    // before the lights: a glide along the whole grid, the player's face, then the chase camera
    let intro = -1;
    if (shot === 'race' && st.phase === 'countdown' && this.motion > 0.5 && st.t > 0) {
      const seg = st.t < INTRO.sweep ? 0 : st.t < INTRO.end ? 1 : 2;
      if (seg !== this.introSeg) { this.introSeg = seg; this.camInit = false; }
      if (seg < 2) { intro = seg; shot = 'face'; }
    }
    if (intro === 0) {
      // from in front of pole back along the row's outside, looking into the drivers' faces
      const u = st.t / INTRO.sweep, w = u * (0.6 + 0.4 * u);
      const at = 4.5 - w * 19, c = offsetPoint(at, 4.3 - 1.2 * w), l = offsetPoint(at - 5.5, 0.2);
      this.wantPos.set(c.x, surfaceY(at, 4) + 2.1 + 0.5 * w, c.z);
      this.wantLook.set(l.x, surfaceY(at - 5.5, 0) + 1.15, l.z);
      fov = 52;
    } else if (shot === 'back' || shot === 'face') {
      // a kart straight from behind (what the chase camera sees) or its driver from the front
      if (intro === 1) {
        // the player: from the front, a little to the side, the camera drifting in
        const p = this.views[0]!.root.position, ih = me.heading;
        const ifx = Math.sin(ih), ifz = Math.cos(ih), ilx = Math.cos(ih), ilz = -Math.sin(ih);
        const s = fitOf(this.racers[0]!).kartScale;
        const u = (st.t - INTRO.sweep) / (INTRO.end - INTRO.sweep);
        const d = (3.7 - 0.5 * u) * s;
        this.wantPos.set(p.x + ifx * d + ilx * 1.1 * s, p.y + 1.55 * s, p.z + ifz * d + ilz * 1.1 * s);
        this.wantLook.set(p.x, p.y + 1.3 * s, p.z);
        fov = 40;
      } else {
        const p = fv.root.position;
        const d = shot === 'back' ? -5.4 : 4.2;
        this.wantPos.set(p.x + fx * d, p.y + (shot === 'back' ? 2.45 : 1.45), p.z + fz * d);
        this.wantLook.set(p.x + fx * (shot === 'back' ? 3.5 : 0), p.y + (shot === 'back' ? 0.95 : 1.15), p.z + fz * (shot === 'back' ? 3.5 : 0));
        fov = shot === 'back' ? 58 : 40;
      }
    } else if (shot === 'close') {
      // a low three-quarter view of the kart and driver, from the front left
      // (framed for the driver too: the grown-ups' karts are a size up, and the helmets sit high)
      const p = fv.root.position;
      const ks = fitOf(this.racers[this.focus] ?? 'raio').kartScale;
      this.wantPos.set(p.x + fx * 4.6 * ks + lx * 3.4 * ks, p.y + 1.9 * ks, p.z + fz * 4.6 * ks + lz * 3.4 * ks);
      this.wantLook.set(p.x + fx * 0.1, p.y + 1.4 * ks, p.z + fz * 0.1);
      fov = 40;
    } else if (shot === 'lineup') {
      const c = pointAt(40);
      const y = surfaceY(40, 0);
      this.wantPos.set(c.x + fx * 8.6 + lx * 0.6, y + 6.6, c.z + fz * 8.6 + lz * 0.6);
      this.wantLook.set(c.x - fx * 2, y + 0.4, c.z - fz * 2);
      fov = 52;
    } else if (shot === 'grid') {
      // high and in front of the grid, looking back at all eight
      const c = pointAt(-9);
      this.wantPos.set(c.x + fx * 14 + lx * 6, 8, c.z + fz * 14 + lz * 6);
      this.wantLook.set(c.x - fx * 2, 0.9, c.z - fz * 2);
      fov = 50;
    } else if (shot === 'finish' || (st.phase === 'finished' && shot === 'race')) {
      // swing round in front to see the driver cheer
      const p = fv.root.position;
      this.wantPos.set(p.x + fx * 6.5 + lx * 2.6, p.y + 2.4, p.z + fz * 6.5 + lz * 2.6);
      this.wantLook.set(p.x, p.y + 1.1, p.z);
      fov = 48;
    } else {
      // the chase camera: behind and above, looking a little ahead; lower and wider with speed and boost
      // it swings round on its own smoothed heading (half way to the road's, so a drift shows the kart
      // sideways) and sits right on that heading's line: no lag that lets a rival in between
      const sp = clamp(me.speed / VTOP, 0, 1.4);
      // a boost throws the kart forward, away from the camera, and opens the view
      this.push += ((me.boostT > 0 ? 1 : 0) - this.push) * (1 - Math.exp(-dt * (me.boostT > 0 ? 7 : 2.6)));
      const back = 5.6 - sp * 0.6 + this.push * 0.95 * this.motion, up = 2.85 - sp * 0.25;   // high enough to see the road over the helmet
      const p = this.views[0]!.root.position;
      const aim = me.heading + 0.5 * wrapAngle(headingAt(me.trackS) - me.heading);
      if (!this.camInit) this.camYaw = aim;
      this.camYaw += wrapAngle(aim - this.camYaw) * (1 - Math.exp(-dt * 5));
      const cx = Math.sin(this.camYaw), cz = Math.cos(this.camYaw);
      // (over the bridge the deck behind the kart is the high part: the camera keeps clear of it too)
      const under = surfaceY(me.trackS - back, me.lateral) + 2.1;
      this.wantPos.set(p.x - cx * back, Math.max(p.y + up, surfaceY(me.trackS, me.lateral) + up, under), p.z - cz * back);
      this.wantLook.set(p.x + cx * 3.5, p.y + 1.1, p.z + cz * 3.5);
      fov = 58 + (sp * 6 + this.push * 8) * this.motion;
      roll = clamp(me.yawRate * me.speed * 0.0016, -0.04, 0.04) * this.motion;
      // never through the roof of a tunnel: stay low there
      if (roofed(me.trackS)) this.wantPos.y = Math.min(this.wantPos.y, 6);
    }
    if (!this.camInit) {
      this.camPos.copy(this.wantPos);
      this.camLook.copy(this.wantLook);
      this.fovNow = fov;
      this.camInit = true;
    } else {
      const k = intro >= 0 ? 1 - Math.exp(-dt * (intro === 0 ? 30 : 10)) : 1 - Math.exp(-dt * (shot === 'race' ? CAM_EASE : 2.5));
      if (shot === 'race' && st.phase !== 'finished') {
        // the chase camera's ground position is exact (its heading is what eases); only the height eases
        this.camPos.set(this.wantPos.x, this.camPos.y + (this.wantPos.y - this.camPos.y) * (1 - Math.exp(-dt * 8)), this.wantPos.z);
        this.camLook.lerp(this.wantLook, 1 - Math.exp(-dt * 12));
      } else {
        this.camPos.lerp(this.wantPos, k);
        this.camLook.lerp(this.wantLook, Math.min(1, k * 1.6));
      }
      this.fovNow += (fov - this.fovNow) * k;
    }
    this.kick = Math.max(0, this.kick - dt * 3);
    const shake = this.kick * 0.25 * this.motion;
    this.camera.position.set(this.camPos.x + shake * Math.sin(t * 41.3), this.camPos.y + shake * Math.sin(t * 53.9 + 0.7), this.camPos.z + shake * Math.sin(t * 37.7 + 2));
    this.camera.lookAt(this.camLook);
    this.camRoll += (roll - this.camRoll) * (1 - Math.exp(-dt * 4));
    this.camera.rotateZ(this.camRoll);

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
    return [...this.shared(), ...this.views.map((v) => v.root)];
  }

  /** Draw calls of the room alone (karts, boxes, items and effects hidden), from the current camera. */
  environmentDrawCalls(): number {
    return this.countCalls(true);
  }

  /** Draw calls of the whole frame, karts included. */
  frameDrawCalls(): number {
    return this.countCalls(false);
  }

  /** Triangles of the last counted frame. */
  frameTriangles(): number {
    this.countCalls(false);
    return this.lastTriangles;
  }

  private countCalls(envOnly: boolean): number {
    if (this.disposed) return 0;
    const hidden = envOnly ? this.dynamicObjects() : [];
    const was = hidden.map((o) => o.visible);
    hidden.forEach((o) => { o.visible = false; });
    const auto = this.renderer.info.autoReset;
    const shadows = this.renderer.shadowMap.autoUpdate;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    const calls = this.renderer.info.render.calls;
    this.lastTriangles = this.renderer.info.render.triangles;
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

  /** Where the camera is (tests). */
  cameraState(): { x: number; y: number; z: number; fov: number } {
    return { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z, fov: this.camera.fov };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    disposeTree(this.scene);
    this.room.dispose();
    this.scene.clear();
    this.scene.environment = null;
    this.composer?.dispose();
    this.composer = null;
    this.env?.dispose();
    this.env = null;
    this.pmrem?.dispose();
    this.pmrem = null;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** Geometries and textures on the GPU. */
  memory(): { geometries: number; textures: number } { return { ...this.renderer.info.memory }; }

  /** Bloom and the miniature look (top tier), and a one-off environment map of the room for the gloss. */
  private prepareGpu(): void {
    this.gpuReady = true;
    if (this.tier.bloom && !this.composer) {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.5, 2.2));
      this.composer.addPass(new MiniaturePass());
      this.composer.addPass(new OutputPass());
      this.composer.setPixelRatio(this.size.pixelRatio);
      this.composer.setSize(this.size.w, this.size.h);
    }
    if (this.env) return;
    const env = this.room.look.env;
    const hidden = this.dynamicObjects();
    const was = hidden.map((o) => o.visible);
    try {
      hidden.forEach((o) => { o.visible = false; });
      this.pmrem ??= new THREE.PMREMGenerator(this.renderer);
      this.env = this.pmrem.fromScene(this.scene, 0.02, 0.3, 1000, { position: new THREE.Vector3(env.x, env.y, env.z) });
      this.scene.environment = this.env.texture;
      this.scene.environmentIntensity = env.intensity;
    } catch {
      this.scene.environment = null;
    } finally {
      hidden.forEach((o, i) => { o.visible = was[i]!; });
    }
  }

  private readonly onContextLost = (e: Event): void => { e.preventDefault(); };

  private readonly onContextRestored = (): void => {
    this.pmrem?.dispose();
    this.pmrem = null;
    this.env = null;
    this.scene.environment = null;
    this.gpuReady = false;
  };
}

/** The gift box's ribbons, bow and the star on each side face (gold), unit-box sized. */
export function giftTrimGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4, color: string): void => {
    const gg = g.index ? g.toNonIndexed() : g;
    gg.applyMatrix4(m);
    const c = new THREE.Color(color);
    const n = gg.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'color'].includes(k)) gg.deleteAttribute(k);
    parts.push(gg);
  };
  const gold = '#ffd23a';
  add(new THREE.BoxGeometry(0.32, 1.56, 1.56), M(0, 0, 0), gold);
  add(new THREE.BoxGeometry(1.56, 1.56, 0.32), M(0, 0, 0), gold);
  for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.28, 0.09, 8, 16), M(s * 0.25, 0.92, 0, 0, 1, 1, 0.6, 0, s * 0.5), gold);
  add(new THREE.SphereGeometry(0.14, 10, 8), M(0, 0.86, 0), gold);
  for (const [ry, ox, oz] of [[0, 0, 0.8], [Math.PI, 0, -0.8], [Math.PI / 2, 0.8, 0], [-Math.PI / 2, -0.8, 0]] as const) {
    add(emblemGeometry('star', 0.62, 0.16), M(ox * 1.0, 0, oz * 1.0, ry), '#ffffff');
  }
  const g = mergeGeometriesSafe(parts);
  return g;
}

function mergeGeometriesSafe(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // all parts share position/normal/color, non-indexed
  let n = 0;
  for (const p of parts) n += p.getAttribute('position').count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    if (!p.getAttribute('normal')) p.computeVertexNormals();
    pos.set(p.getAttribute('position').array as Float32Array, o * 3);
    nor.set(p.getAttribute('normal').array as Float32Array, o * 3);
    col.set(p.getAttribute('color').array as Float32Array, o * 3);
    o += p.getAttribute('position').count;
    p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** A soap puddle: a flat pale blob with a few little bubbles on it (vertex colours). */
export function puddleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4, color: string): void => {
    const gg = g.index ? g.toNonIndexed() : g;
    gg.applyMatrix4(m);
    const c = new THREE.Color(color);
    const n = gg.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'color'].includes(k)) gg.deleteAttribute(k);
    parts.push(gg);
  };
  // a wobbly disc
  const shape = new THREE.Shape();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2, r = 1.6 + 0.25 * Math.sin(a * 3) + 0.15 * Math.sin(a * 5 + 1);
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  add(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), M(0, 0.02, 0), '#bfe9ff');
  add(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), M(0, 0.03, 0, 0.4, 0.6, 1, 0.6), '#eaf8ff');
  for (const [x, z, r] of [[0.5, 0.3, 0.32], [-0.6, 0.2, 0.24], [0.1, -0.7, 0.28], [-0.2, 0.8, 0.18], [0.9, -0.4, 0.2], [-0.9, -0.5, 0.15]] as const) {
    add(new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(x, 0.02, z), '#ffffff');
  }
  return mergeGeometriesSafe(parts);
}


