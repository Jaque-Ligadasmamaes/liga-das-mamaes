import * as THREE from 'three';
import { mulberry32 } from '../drag/textures';
import { softDotTexture } from './textures';

/**
 * Light effects for the street race, each one draw call:
 * - Glows: camera-facing soft dots (lamp halos, neon, signals, sparks, flames, tail lights);
 * - WetStreaks: each light's reflection on the wet road, a streak laid on the ground between the camera
 *   and the light, stretched towards the viewer as on real wet asphalt;
 * - SpeedLines: thin bright lines rushing past the camera at speed;
 * - Sparks: a little particle pool for barrier contact, drawn through a Glows pool.
 * They are additive and fade into the fog (to black, not to the fog colour).
 */

const GLOW_VERT = /* glsl */ `
attribute vec3 aCenter;
attribute vec4 aColorSize;   // rgb, size in metres
varying vec2 vUv;
varying vec3 vColor;
varying float vFogDepth;
void main() {
  vUv = uv;
  vColor = aColorSize.rgb;
  vec4 mvPosition = modelViewMatrix * vec4(aCenter, 1.0);
  mvPosition.xy += position.xy * aColorSize.a;
  gl_Position = projectionMatrix * mvPosition;
  vFogDepth = -mvPosition.z;
}`;

const ADDITIVE_FRAG = /* glsl */ `
uniform sampler2D map;
uniform float fogNear;
uniform float fogFar;
varying vec2 vUv;
varying vec3 vColor;
varying float vFogDepth;
void main() {
  float a = texture2D(map, vUv).a;
  if (a < 0.003) discard;
  float fade = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  gl_FragColor = vec4(vColor * a * fade, 1.0);
  #include <colorspace_fragment>
}`;

function fogUniforms(near: number, far: number): Record<string, THREE.IUniform> {
  return { fogNear: { value: near }, fogFar: { value: far } };
}

/** Instanced camera-facing glows. Static (set once) or rebuilt every frame with begin/add/end. */
export class Glows {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly center: Float32Array;
  private readonly cs: Float32Array;
  private n = 0;

  constructor(readonly capacity: number, name: string, fog: { near: number; far: number }, dynamic = false) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    this.center = new Float32Array(capacity * 3);
    this.cs = new Float32Array(capacity * 4);
    const c = new THREE.InstancedBufferAttribute(this.center, 3);
    const s = new THREE.InstancedBufferAttribute(this.cs, 4);
    if (dynamic) { c.setUsage(THREE.DynamicDrawUsage); s.setUsage(THREE.DynamicDrawUsage); }
    this.geo.setAttribute('aCenter', c);
    this.geo.setAttribute('aColorSize', s);
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: softDotTexture() }, ...fogUniforms(fog.near, fog.far) },
      vertexShader: GLOW_VERT,
      fragmentShader: ADDITIVE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  get count(): number { return this.n; }

  begin(): void { this.n = 0; }

  /** Adds a glow; colour components may go above 1 for a hotter core. Ignored when full. */
  add(x: number, y: number, z: number, r: number, g: number, b: number, size: number): number {
    if (this.n >= this.capacity) return -1;
    const i = this.n++;
    this.center[i * 3] = x; this.center[i * 3 + 1] = y; this.center[i * 3 + 2] = z;
    this.cs[i * 4] = r; this.cs[i * 4 + 1] = g; this.cs[i * 4 + 2] = b; this.cs[i * 4 + 3] = size;
    return i;
  }

  addColor(x: number, y: number, z: number, color: THREE.Color, boost: number, size: number): number {
    return this.add(x, y, z, color.r * boost, color.g * boost, color.b * boost, size);
  }

  /** Changes the colour of glow i (e.g. the start lights). */
  setColor(i: number, r: number, g: number, b: number): void {
    if (i < 0 || i >= this.n) return;
    this.cs[i * 4] = r; this.cs[i * 4 + 1] = g; this.cs[i * 4 + 2] = b;
    (this.geo.getAttribute('aColorSize') as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  end(): void {
    this.geo.instanceCount = this.n;
    (this.geo.getAttribute('aCenter') as THREE.InstancedBufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('aColorSize') as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  /** Where glow i is (tests). */
  position(i: number): THREE.Vector3 {
    return new THREE.Vector3(this.center[i * 3], this.center[i * 3 + 1], this.center[i * 3 + 2]);
  }
}

// ---- reflections on the wet road -------------------------------------------------------------------

const STREAK_VERT = /* glsl */ `
attribute vec4 aLight;   // x, height, z, width
attribute vec3 aColor;
varying vec2 vUv;
varying vec3 vColor;
varying float vFogDepth;
void main() {
  vUv = uv;
  vec2 cam = cameraPosition.xz;
  vec2 d = vec2(aLight.x, aLight.z) - cam;
  float dist = max(length(d), 0.001);
  vec2 dir = d / dist;
  // only lights in front of the camera are reflected (the camera looks down its -z)
  vec2 fwd = normalize(-vec2(viewMatrix[0][2], viewMatrix[2][2]) + vec2(1e-5));
  float ahead = smoothstep(0.25, 0.6, dot(dir, fwd));
  float hc = max(cameraPosition.y, 0.3);
  // the mirror image of a light at height H, seen from height hc, lies this far along the way to it
  float r = dist * hc / (hc + aLight.y);
  float len = clamp(dist * 0.2 + aLight.y * 0.9, 3.0, 26.0);
  // the streak runs from a little before the mirror point (never nearer than 4 m) to past it
  float near = max(r - 0.3 * len, 4.0);
  float far = max(r + 0.7 * len, near + 1.0);
  float along = mix(near, far, position.y + 0.5);
  vec2 side = vec2(-dir.y, dir.x);
  vec2 p = cam + dir * along + side * (position.x * aLight.w * (0.6 + along / 60.0));
  vec4 mvPosition = viewMatrix * vec4(p.x, 0.035, p.y, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vFogDepth = -mvPosition.z;
  vColor = aColor * ahead * smoothstep(6.0, 14.0, dist);
}`;

const STREAK_FRAG = /* glsl */ `
uniform float fogNear;
uniform float fogFar;
varying vec2 vUv;
varying vec3 vColor;
varying float vFogDepth;
void main() {
  float x = vUv.x * 2.0 - 1.0;
  float across = exp(-x * x * 5.0);
  float along = sin(vUv.y * 3.14159);
  along *= along;
  float ripple = 0.65 + 0.35 * sin(vUv.y * 47.0 + vUv.x * 9.0);
  float fade = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  gl_FragColor = vec4(vColor * across * along * ripple * fade, 1.0);
  #include <colorspace_fragment>
}`;

/** The reflections of a fixed set of lights on the wet road: one draw call, no work per frame. */
export class WetStreaks {
  readonly mesh: THREE.Mesh;
  private readonly light: number[] = [];
  private readonly color: number[] = [];

  constructor(name: string, fog: { near: number; far: number }) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    const mat = new THREE.ShaderMaterial({
      uniforms: fogUniforms(fog.near, fog.far),
      vertexShader: STREAK_VERT,
      fragmentShader: STREAK_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;   // on the road, under the cars
  }

  add(x: number, height: number, z: number, width: number, color: THREE.Color, boost: number): void {
    this.light.push(x, height, z, width);
    this.color.push(color.r * boost, color.g * boost, color.b * boost);
  }

  get count(): number { return this.light.length / 4; }

  /** Uploads what was added; call once. */
  finish(): void {
    const geo = this.mesh.geometry as THREE.InstancedBufferGeometry;
    geo.setAttribute('aLight', new THREE.InstancedBufferAttribute(new Float32Array(this.light), 4));
    geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(this.color), 3));
    geo.instanceCount = this.count;
  }
}

// ---- speed lines -------------------------------------------------------------------------------------

const LINE_VERT = /* glsl */ `
attribute vec3 aA;
attribute vec4 aB;     // end point, brightness
uniform float width;
varying float vAlpha;
varying float vU;
void main() {
  vec4 a = projectionMatrix * viewMatrix * vec4(aA, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(aB.xyz, 1.0);
  vec4 p = position.y < 0.0 ? a : b;
  vec2 sa = a.xy / max(a.w, 0.01), sb = b.xy / max(b.w, 0.01);
  vec2 dir = normalize(sb - sa + vec2(1e-5, 0.0));
  vec2 n = vec2(-dir.y, dir.x);
  p.xy += n * position.x * width * p.w;
  gl_Position = p;
  vAlpha = aB.w * (position.y < 0.0 ? 0.0 : 1.0);
  vU = position.x * 2.0;
}`;

const LINE_FRAG = /* glsl */ `
uniform vec3 color;
uniform float opacity;
varying float vAlpha;
varying float vU;
void main() {
  float a = vAlpha * opacity * (1.0 - vU * vU);
  gl_FragColor = vec4(color * a, 1.0);
  #include <colorspace_fragment>
}`;

/**
 * Lines that streak past the camera at speed: kept in a box round the car, each one moves backwards
 * relative to the car and wraps round to the front when it falls behind. No allocation per frame.
 */
export class SpeedLines {
  readonly mesh: THREE.Mesh;
  private readonly a: Float32Array;
  private readonly b: Float32Array;
  private readonly off: Float32Array;    // per line: lateral, height, along, length
  private readonly rnd = mulberry32(5150);
  private readonly mat: THREE.ShaderMaterial;

  constructor(readonly capacity: number) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    this.a = new Float32Array(capacity * 3);
    this.b = new Float32Array(capacity * 4);
    this.off = new Float32Array(capacity * 4);
    for (let i = 0; i < capacity; i++) this.respawn(i, true);
    geo.setAttribute('aA', new THREE.InstancedBufferAttribute(this.a, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aB', new THREE.InstancedBufferAttribute(this.b, 4).setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = capacity;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { width: { value: 0.0025 }, color: { value: new THREE.Color('#cfe6ff') }, opacity: { value: 0 } },
      vertexShader: LINE_VERT,
      fragmentShader: LINE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = 'speedLines';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
  }

  private respawn(i: number, anywhere: boolean): void {
    const r = this.rnd;
    const side = r() < 0.5 ? -1 : 1;
    this.off[i * 4] = side * (2.5 + r() * 9);                  // lateral
    this.off[i * 4 + 1] = 0.2 + r() * 5;                       // height
    this.off[i * 4 + 2] = anywhere ? -10 + r() * 70 : 50 + r() * 20; // along, ahead of the car
    this.off[i * 4 + 3] = 2 + r() * 6;                         // length
  }

  /**
   * `amount` 0..1 (speed and nitro), the car at (x, z) going along (fx, fz), `dist` metres it moved.
   * The lines live in the car's frame and are written out in world space.
   */
  update(amount: number, x: number, z: number, fx: number, fz: number, dist: number): void {
    const k = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0;
    this.mesh.visible = k > 0.02;
    this.mat.uniforms.opacity!.value = k;
    if (!this.mesh.visible) return;
    const lx = fz, lz = -fx;
    const move = Math.max(0, Number.isFinite(dist) ? dist : 0) * 1.6;  // the lines rush past faster than the road
    for (let i = 0; i < this.capacity; i++) {
      let along = this.off[i * 4 + 2]! - move;
      if (along < -12) { this.respawn(i, false); along = this.off[i * 4 + 2]!; }
      this.off[i * 4 + 2] = along;
      const lat = this.off[i * 4]!, y = this.off[i * 4 + 1]!, len = this.off[i * 4 + 3]! * (0.5 + k);
      const px = x + fx * along + lx * lat, pz = z + fz * along + lz * lat;
      this.a[i * 3] = px; this.a[i * 3 + 1] = y; this.a[i * 3 + 2] = pz;
      this.b[i * 4] = px + fx * len; this.b[i * 4 + 1] = y; this.b[i * 4 + 2] = pz + fz * len;
      this.b[i * 4 + 3] = 0.35 + 0.65 * ((i * 7919) % 13) / 13;
    }
    const geo = this.mesh.geometry;
    (geo.getAttribute('aA') as THREE.InstancedBufferAttribute).needsUpdate = true;
    (geo.getAttribute('aB') as THREE.InstancedBufferAttribute).needsUpdate = true;
  }
}

// ---- sparks ------------------------------------------------------------------------------------------

const SPARK_LIFE = 0.45;

/** Sparks thrown off a barrier: a pool of particles written into a Glows pool each frame. */
export class Sparks {
  private readonly p: Float32Array;   // x, y, z, vx, vy, vz, age
  private next = 0;
  private readonly rnd = mulberry32(77);

  constructor(readonly capacity: number) {
    this.p = new Float32Array(capacity * 7);
    for (let i = 0; i < capacity; i++) this.p[i * 7 + 6] = SPARK_LIFE;
  }

  get alive(): number {
    let n = 0;
    for (let i = 0; i < this.capacity; i++) if (this.p[i * 7 + 6]! < SPARK_LIFE) n++;
    return n;
  }

  /** Throws `count` sparks from (x, y, z), going roughly along (vx, vz). */
  emit(count: number, x: number, y: number, z: number, vx: number, vz: number): void {
    const r = this.rnd;
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.capacity;
      const o = i * 7;
      this.p[o] = x; this.p[o + 1] = y; this.p[o + 2] = z;
      this.p[o + 3] = vx * (0.5 + r() * 0.4) + (r() - 0.5) * 6;
      this.p[o + 4] = 1.5 + r() * 3.5;
      this.p[o + 5] = vz * (0.5 + r() * 0.4) + (r() - 0.5) * 6;
      this.p[o + 6] = r() * 0.1;
    }
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) this.p[i * 7 + 6] = SPARK_LIFE;
  }

  /** Moves the sparks and draws the live ones into `out`. */
  update(dt: number, out: Glows): void {
    const h = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    for (let i = 0; i < this.capacity; i++) {
      const o = i * 7;
      if (this.p[o + 6]! >= SPARK_LIFE) continue;
      this.p[o + 6]! += h;
      this.p[o + 4]! -= 14 * h;
      this.p[o]! += this.p[o + 3]! * h;
      this.p[o + 1] = Math.max(0.03, this.p[o + 1]! + this.p[o + 4]! * h);
      this.p[o + 2]! += this.p[o + 5]! * h;
      const k = 1 - this.p[o + 6]! / SPARK_LIFE;
      out.add(this.p[o]!, this.p[o + 1]!, this.p[o + 2]!, 3 * k, 1.9 * k, 0.6 * k, 0.12 + 0.2 * k);
    }
  }
}
