// One material for many finishes: the karts and the toy drivers carry their roughness, metalness, clear
// coat and fuzz per vertex, so a whole kart (paint, rubber, chrome) or a whole toy is a single draw call.
// A toy's few moving parts (head, arms, the steering wheel) are rigid: each vertex names its part and the
// part's matrix comes from a small uniform array, which is far cheaper than a skeleton.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface Finish { rough: number; metal?: number; coat?: number; fuzz?: number }
export const PAINT: Finish = { rough: 0.28, coat: 1 };
export const MATTE: Finish = { rough: 0.78 };
export const METAL: Finish = { rough: 0.22, metal: 1 };

export interface PartsUniform { value: THREE.Matrix4[] }

/** Collects coloured geometry with its finish (and moving part) and merges it into one. */
export class Surfaces {
  private readonly geos: THREE.BufferGeometry[] = [];
  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation | null, f: Finish, m?: THREE.Matrix4, part = 0): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    if (m) g.applyMatrix4(m);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const n = g.getAttribute('position').count;
    if (color !== null) {
      const c = new THREE.Color(color), col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    const s = new Float32Array(n * 4), p = new Float32Array(n).fill(part);
    for (let i = 0; i < n; i++) s.set([f.rough, f.metal ?? 0, f.coat ?? 0, f.fuzz ?? 0], i * 4);
    g.setAttribute('aSurf', new THREE.BufferAttribute(s, 4));
    g.setAttribute('aPart', new THREE.BufferAttribute(p, 1));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'aSurf', 'aPart'].includes(k)) g.deleteAttribute(k);
    this.geos.push(g);
    return this;
  }
  /** Everything as one geometry (the collector is empty afterwards). */
  merge(): THREE.BufferGeometry {
    const g = mergeGeometries(this.geos, false);
    for (const x of this.geos) x.dispose();
    this.geos.length = 0;
    return g;
  }
}

function moveParts(sh: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, parts: PartsUniform): void {
  sh.uniforms.uParts = parts;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>\nattribute float aPart;\nuniform mat4 uParts[${parts.value.length}];`)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mat3( uParts[ int( aPart + 0.5 ) ] ) * objectNormal;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = ( uParts[ int( aPart + 0.5 ) ] * vec4( transformed, 1.0 ) ).xyz;');
}

/** The material (clear coat on the top tier only); with `parts`, for a toy with moving parts. */
export function surfaceMaterial(top: boolean, parts?: PartsUniform): THREE.MeshStandardMaterial {
  const m = top
    ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.08 })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.name = parts ? 'toy-surface' : 'kart-surface';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSurf;\nvarying vec4 vSurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;');
    if (parts) moveParts(sh, parts);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vSurf;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vSurf.y;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= vSurf.z;\n#endif')
      // plush: the pile catches the light round the edges
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vSurf.w * pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 2.2 );\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => (parts ? `toy-surface-${parts.value.length}` : 'kart-surface');
  return m;
}

/** The shadow pass of a toy with moving parts. */
export function partsDepthMaterial(parts: PartsUniform): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (sh) => moveParts(sh, parts);
  m.customProgramCacheKey = () => `toy-depth-${parts.value.length}`;
  return m;
}
