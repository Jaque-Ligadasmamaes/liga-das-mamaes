import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK_M } from './sim';
import {
  FACADE_TILE_H, FACADE_TILE_W, asphaltMaps, bladeSignTexture, checkerTexture, concreteTexture, facadeTexture,
  glintTexture, mulberry32, palmTexture, pavingTexture, radialTexture, roadSignTexture, shopfrontTexture, skyTexture,
  startLineTexture, treeTexture,
} from './textures';

/**
 * The night street around the drag strip, built from simple geometry, instancing and the procedural
 * textures in ./textures. Every builder returns a group whose meshes own their geometry, materials and
 * textures, so disposing the tree frees all of it.
 */

export const LANE_X = 1.9;          // player on the right (+x), rival on the left (-x)
export const ROAD_W = 12;
export const ROAD_BEHIND = 50;      // metres of road behind the start line
export const ROAD_LEN = TRACK_M + 250;
export const ROAD_END_Z = ROAD_BEHIND - ROAD_LEN; // far end of the strip (negative z)
const ROAD_MID_Z = (ROAD_BEHIND + ROAD_END_Z) / 2;
const ROAD_TILE_M = 24;             // length of road covered by one asphalt tile
const KERB_W = 0.25;
const KERB_H = 0.16;
const WALK_W = 3.75;                // pavement from the kerb to the building line
const WALK_OUT = ROAD_W / 2 + KERB_W + WALK_W; // 10 m from the middle
const RAIL_X = ROAD_W / 2 + KERB_W + 0.35;
export const LAMP_GAP = 30;
export const LAMP_X = 5.0;          // lamp heads hang over the outer edge of each lane
export const LAMP_Y = 6.9;
export const LAMP_HEAD_LEN = 0.5;
const POLE_X = ROAD_W / 2 + 1.1;
export const BRIDGE_Z = [-135, -285];
const BRIDGE_DEPTH = 11;
const BRIDGE_UNDER = 7.1;
const BRIDGE_SPAN = 100;
const GANTRY_H = 7;

/** Lays a plane on the ground (facing up). */
export function flat(geo: THREE.PlaneGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

export function glow(color: string, boost: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(boost) });
}

/** Rewrites a box's UVs in metres / tile, so a repeating texture keeps its scale on every face. */
export function metreUvs(geo: THREE.BufferGeometry, tile: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const [u, v] = nx > 0.5 ? [pos.getZ(i), pos.getY(i)] : ny > 0.5 ? [pos.getX(i), pos.getZ(i)] : [pos.getX(i), pos.getY(i)];
    uv.setXY(i, u / tile, v / tile);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Lets each instance pick its own part of the material's map: uv * aUv.xy + aUv.zw. Used for the
 * facade tile (scaled to each building), the shopfront rows and the sign columns.
 */
export function instanceUv(mesh: THREE.InstancedMesh, values: number[]): void {
  mesh.geometry.setAttribute('aUv', new THREE.InstancedBufferAttribute(new Float32Array(values), 4));
  const mat = mesh.material as THREE.Material;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n\tvMapUv = vMapUv * aUv.xy + aUv.zw;\n#endif');
  };
  mat.customProgramCacheKey = () => 'drag-instance-uv';
}

export function instanced(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[]): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((m, i) => im.setMatrixAt(i, m));
  im.name = name;
  im.frustumCulled = false; // instances span the whole strip
  return im;
}

export const at = (x: number, y: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);
const nearBridge = (z: number, gap: number): boolean => BRIDGE_Z.some((b) => Math.abs(z - b) < gap);

// ---- road, kerbs, pavements, railings ------------------------------------------------------------

export function buildRoad(wet: boolean, anisotropy: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'roadGroup';

  const ground = flat(new THREE.PlaneGeometry(400, ROAD_LEN + 200), new THREE.MeshBasicMaterial({ color: '#07080d' }), 0, -0.02, ROAD_MID_Z);
  ground.name = 'ground';
  // The ground and the road are drawn first and write no depth: nothing visible lies beneath them, and
  // the decals laid on them (lines, lamp pools, reflections, shadows) can then never lose a depth fight
  // with the road, even with the 16-bit depth buffer some phones and software GL give a canvas.
  ground.renderOrder = -1.5;
  (ground.material as THREE.Material).depthWrite = false;
  g.add(ground);

  const maps = asphaltMaps({ widthM: ROAD_W, tileM: ROAD_TILE_M, lanes: [-LANE_X, LANE_X], detail: wet });
  for (const tex of [maps.map, maps.roughnessMap, maps.normalMap]) {
    if (!tex) continue;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, ROAD_LEN / ROAD_TILE_M);
    tex.anisotropy = anisotropy;
  }
  const road = flat(
    new THREE.PlaneGeometry(ROAD_W, ROAD_LEN),
    new THREE.MeshStandardMaterial(wet
      ? { // damp after rain: puddles and polished tyre tracks mirror the lamps
        map: maps.map, roughnessMap: maps.roughnessMap ?? null, normalMap: maps.normalMap ?? null,
        normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.5, metalness: 0.15, envMapIntensity: 1.25,
      }
      : { map: maps.map, roughness: 0.9, metalness: 0 }),
    0, 0, ROAD_MID_Z,
  );
  road.name = 'road';
  road.renderOrder = -1;
  (road.material as THREE.Material).depthWrite = false;
  g.add(road);

  const kerbTex = concreteTexture(0.42, 5);
  kerbTex.anisotropy = anisotropy;
  const kerbs = instanced(
    'kerbs',
    metreUvs(new THREE.BoxGeometry(KERB_W, KERB_H, ROAD_LEN), 1.2),
    new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.85 }),
    [-1, 1].map((s) => at(s * (ROAD_W / 2 + KERB_W / 2), KERB_H / 2, ROAD_MID_Z)),
  );
  g.add(kerbs);

  const paving = pavingTexture();
  paving.repeat.set(WALK_W / 2.5, ROAD_LEN / 2.5);
  paving.anisotropy = anisotropy;
  const walks = instanced(
    'pavements',
    new THREE.PlaneGeometry(WALK_W, ROAD_LEN).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: paving, roughness: 0.8 }),
    [-1, 1].map((s) => at(s * (ROAD_W / 2 + KERB_W + WALK_W / 2), KERB_H - 0.005, ROAD_MID_Z)),
  );
  g.add(walks);

  // railings along the kerb: posts every 2.5 m and two rails
  const steel = new THREE.MeshStandardMaterial({ color: '#7d828c', roughness: 0.38, metalness: 0.75 });
  const posts: THREE.Matrix4[] = [];
  for (let z = ROAD_BEHIND; z > ROAD_END_Z; z -= 2.5) for (const s of [-1, 1]) posts.push(at(s * RAIL_X, KERB_H + 0.5, z));
  g.add(instanced('railPosts', new THREE.CylinderGeometry(0.03, 0.03, 1, 6), steel, posts));
  const railGeo = mergeGeometries([
    new THREE.BoxGeometry(0.06, 0.06, ROAD_LEN).translate(0, 1.0, 0),
    new THREE.BoxGeometry(0.035, 0.035, ROAD_LEN).translate(0, 0.55, 0),
  ]);
  g.add(instanced('rails', railGeo, steel, [-1, 1].map((s) => at(s * RAIL_X, KERB_H, ROAD_MID_Z))));

  const start = flat(new THREE.PlaneGeometry(ROAD_W - 1.1, 0.45), new THREE.MeshBasicMaterial({ map: startLineTexture(), color: '#c8c6bc' }), 0, 0.012, -2.6);
  start.name = 'startLine';
  g.add(start);

  const finish = flat(
    new THREE.PlaneGeometry(ROAD_W - 1.1, 3),
    new THREE.MeshBasicMaterial({ map: checkerTexture(16, 4), color: '#bdbdbd' }), 0, 0.012, -TRACK_M - 1.5,
  );
  finish.name = 'finishLine';
  g.add(finish);
  return g;
}

// ---- finish gantry -------------------------------------------------------------------------------

export function buildGantry(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'gantry';
  g.position.z = -TRACK_M;
  const steel = new THREE.MeshStandardMaterial({ color: '#3a3f4a', roughness: 0.5, metalness: 0.6 });
  const postX = ROAD_W / 2 + 0.9;
  const postGeo = new THREE.BoxGeometry(0.45, GANTRY_H, 0.45);
  const stripGeo = new THREE.BoxGeometry(0.1, GANTRY_H - 0.8, 0.1);
  [['#19e6ff', -1], ['#ff2bd6', 1]].forEach(([color, side]) => {
    const post = new THREE.Mesh(postGeo, steel);
    post.position.set((side as number) * postX, GANTRY_H / 2, 0);
    const strip = new THREE.Mesh(stripGeo, glow(color as string, 2.4)); // neon tube on the face the racers see
    strip.position.set((side as number) * postX, GANTRY_H / 2, 0.28);
    g.add(post, strip);
  });
  // a lattice beam: top and bottom chords with diagonals between them
  const parts: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(postX * 2 + 0.5, 0.18, 0.5).translate(0, GANTRY_H + 0.9, 0),
    new THREE.BoxGeometry(postX * 2 + 0.5, 0.18, 0.5).translate(0, GANTRY_H, 0),
  ];
  for (let x = -postX; x < postX - 0.1; x += 1.1) {
    parts.push(new THREE.BoxGeometry(0.08, 1.25, 0.08).rotateZ(x % 2.2 < 1.1 ? 0.7 : -0.7).translate(x + 0.55, GANTRY_H + 0.45, 0));
  }
  const beam = new THREE.Mesh(mergeGeometries(parts), steel);
  beam.name = 'gantryBeam';
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(postX * 2 - 0.6, 1.4),
    new THREE.MeshBasicMaterial({ map: checkerTexture(24, 3), color: new THREE.Color('#ffffff').multiplyScalar(1.05) }),
  );
  banner.name = 'finishBanner';
  banner.position.set(0, GANTRY_H - 0.75, 0.3); // faces +Z, towards the cars
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(postX * 2 - 0.8, 0.12, 0.25), glow('#fff3d6', 2.6));
  lightBar.position.set(0, GANTRY_H - 1.6, 0.2);
  g.add(beam, banner, lightBar);
  return g;
}

// ---- street lamps -----------------------------------------------------------------------------------

export interface Lamps { group: THREE.Group; heads: THREE.InstancedMesh; headPos: THREE.Vector3[]; headColor: THREE.Color }

/**
 * Lamps on both pavements: a tapered pole, an arm with its housing, a glowing head that streaks with
 * speed, a soft halo, a warm pool on the road and a wet reflection streak. The sodium lamps under the
 * overpasses share the pools.
 */
export function buildLamps(bloom: boolean): Lamps {
  const glare = bloom ? 0.7 : 1.6; // without bloom the halos and pools carry all of the glow themselves
  const group = new THREE.Group();
  group.name = 'lamps';
  const zs: number[] = [];
  for (let z = LAMP_GAP; z > ROAD_END_Z + 20; z -= LAMP_GAP) if (!nearBridge(z, 9)) zs.push(z);

  const poleMats: THREE.Matrix4[] = [];
  const armMats: THREE.Matrix4[] = [];
  const haloMats: THREE.Matrix4[] = [];
  const poolMats: THREE.Matrix4[] = [];
  const poolColors: THREE.Color[] = [];
  const glintMats: THREE.Matrix4[] = [];
  const headPos: THREE.Vector3[] = [];
  const turn = new THREE.Matrix4().makeRotationY(Math.PI); // the arm points at the road from either side
  const warm = new THREE.Color('#ffc890');
  for (const z of zs) {
    for (const side of [-1, 1]) {
      poleMats.push(at(side * POLE_X, LAMP_Y / 2, z));
      armMats.push(at(side * POLE_X, 0, z).multiply(side < 0 ? turn : new THREE.Matrix4()));
      const head = new THREE.Vector3(side * LAMP_X, LAMP_Y - 0.12, z);
      headPos.push(head);
      haloMats.push(at(head.x, head.y - 0.2, head.z));
      poolMats.push(at(side * (LAMP_X - 0.6), 0.02, z));
      poolColors.push(warm);
      glintMats.push(at(side * (LAMP_X - 0.4), 0.025, z + 4));
    }
  }
  for (const bz of BRIDGE_Z) { // sodium lamps under each overpass, one over each lane
    for (const side of [-1, 1]) {
      poolMats.push(new THREE.Matrix4().compose(new THREE.Vector3(side * LAMP_X * 0.55, 0.02, bz), new THREE.Quaternion(), new THREE.Vector3(0.8, 1, 0.8)));
      poolColors.push(new THREE.Color('#ff9a3c'));
    }
  }

  const steel = new THREE.MeshStandardMaterial({ color: '#2c3038', roughness: 0.55, metalness: 0.6 });
  group.add(instanced('lampPoles', new THREE.CylinderGeometry(0.07, 0.12, LAMP_Y, 8), steel, poleMats));
  const armLen = POLE_X - LAMP_X + 0.4;
  const arm = mergeGeometries([
    new THREE.BoxGeometry(armLen, 0.1, 0.12).translate(-armLen / 2 + 0.05, LAMP_Y + 0.05, 0),
    new THREE.BoxGeometry(0.06, 0.7, 0.06).rotateZ(0.9).translate(-0.3, LAMP_Y - 0.25, 0), // brace
    new THREE.BoxGeometry(1.25, 0.2, 0.55).translate(-(POLE_X - LAMP_X), LAMP_Y + 0.06, 0), // housing
  ]);
  group.add(instanced('lampArms', arm, steel, armMats));

  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(1.05, 0.06, LAMP_HEAD_LEN), glow('#ffe2b8', bloom ? 1.6 : 2.4), headPos.length);
  heads.name = 'lampHeads';
  heads.frustumCulled = false;
  heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  headPos.forEach((p, i) => heads.setMatrixAt(i, at(p.x, p.y, p.z)));
  group.add(heads);

  const additive = (map: THREE.Texture, boost: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({
    map, color: new THREE.Color('#ffffff').multiplyScalar(boost), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  // the camera always looks down -Z, so planes facing +Z work as billboards
  group.add(instanced('lampHalos', new THREE.PlaneGeometry(7, 7), additive(radialTexture([
    [0, 'rgba(255,236,200,1)'], [0.08, 'rgba(255,214,160,0.75)'], [0.25, 'rgba(255,185,125,0.3)'],
    [0.55, 'rgba(255,160,100,0.08)'], [1, 'rgba(255,150,90,0)'],
  ]), 1.1 * glare), haloMats));
  const pools = instanced('lampPools', new THREE.PlaneGeometry(10, 15).rotateX(-Math.PI / 2), additive(radialTexture([
    [0, 'rgba(255,205,150,0.7)'], [0.35, 'rgba(255,190,130,0.32)'], [0.7, 'rgba(255,180,120,0.08)'], [1, 'rgba(255,180,120,0)'],
  ]), 1.3 * glare), poolMats);
  poolColors.forEach((c, i) => pools.setColorAt(i, c));
  group.add(pools);
  group.add(instanced('lampGlints', new THREE.PlaneGeometry(1.1, 14).rotateX(-Math.PI / 2), additive(glintTexture(), bloom ? 0.75 : 0.95), glintMats));
  return { group, heads, headPos, headColor: (heads.material as THREE.MeshBasicMaterial).color.clone() };
}

// ---- overpasses ---------------------------------------------------------------------------------

export function buildBridges(anisotropy: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'bridges';
  const tex = concreteTexture(0.36, 17);
  tex.anisotropy = anisotropy;
  const concrete = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });

  const deck = mergeGeometries([
    metreUvs(new THREE.BoxGeometry(BRIDGE_SPAN, 1.5, BRIDGE_DEPTH), 4).translate(0, BRIDGE_UNDER + 0.75, 0),
    // parapets along both edges, a little proud of the deck face
    metreUvs(new THREE.BoxGeometry(BRIDGE_SPAN, 1.0, 0.3), 4).translate(0, BRIDGE_UNDER + 2.0, BRIDGE_DEPTH / 2 - 0.15),
    metreUvs(new THREE.BoxGeometry(BRIDGE_SPAN, 1.0, 0.3), 4).translate(0, BRIDGE_UNDER + 2.0, -BRIDGE_DEPTH / 2 + 0.15),
    // a darker drip lip under the front edge
    metreUvs(new THREE.BoxGeometry(BRIDGE_SPAN, 0.25, 0.4), 4).translate(0, BRIDGE_UNDER - 0.05, BRIDGE_DEPTH / 2 - 0.2),
  ]);
  g.add(instanced('bridgeDecks', deck, concrete, BRIDGE_Z.map((z) => at(0, 0, z))));

  const pier = mergeGeometries([
    metreUvs(new THREE.BoxGeometry(1.0, BRIDGE_UNDER, 1.6), 4).translate(0, BRIDGE_UNDER / 2, 0),
    metreUvs(new THREE.BoxGeometry(1.6, 0.5, 2.6), 4).translate(0, BRIDGE_UNDER - 0.25, 0), // cap
  ]);
  const pierMats: THREE.Matrix4[] = [];
  for (const z of BRIDGE_Z) for (const x of [-8.4, 8.4, -24, 24, -40, 40]) pierMats.push(at(x, 0, z));
  g.add(instanced('bridgePiers', pier, concrete, pierMats));

  // under-deck sodium fittings
  g.add(instanced('bridgeLamps', new THREE.BoxGeometry(0.8, 0.1, 0.3), glow('#ffb060', 3), BRIDGE_Z.flatMap((z) =>
    [-1, 1].map((s) => at(s * LAMP_X * 0.55, BRIDGE_UNDER - 0.06, z)))));

  // one direction sign on each deck, over the right lane (made-up places)
  const names: Array<[string, string]> = [['CENTRO', 'PRAIA'], ['PORTO', 'AEROPORTO']];
  BRIDGE_Z.forEach((z, i) => {
    const [a, b] = names[i % names.length]!;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.6), new THREE.MeshBasicMaterial({ map: roadSignTexture(a, b), color: '#9a9a9a' }));
    sign.name = 'roadSign';
    sign.position.set(3.2, BRIDGE_UNDER + 0.85, z + BRIDGE_DEPTH / 2 + 0.06);
    g.add(sign);
  });
  return g;
}

// ---- city blocks --------------------------------------------------------------------------------

export function buildCity(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'city';
  const rnd = mulberry32(4021);
  const q = new THREE.Quaternion();
  const boxes: Array<{ p: THREE.Vector3; s: THREE.Vector3; tint: THREE.Color }> = [];
  const shops: Array<{ m: THREE.Matrix4; row: number }> = [];
  const signs: Array<{ m: THREE.Matrix4; col: number }> = [];

  for (const side of [-1, 1]) {
    // front row along the pavement, with side streets where the overpasses come in
    for (let z = ROAD_BEHIND + 20; z > ROAD_END_Z - 30;) {
      const w = 10 + rnd() * 16;      // along the street
      const zc = z - w / 2;
      if (BRIDGE_Z.some((b) => Math.abs(zc - b) < w / 2 + 9)) { z -= 4; continue; }
      const h = 10 + rnd() * 30;
      const d = 12 + rnd() * 8;
      const setback = rnd() < 0.3 ? 1 + rnd() * 3 : rnd() * 0.6;
      const front = WALK_OUT + 0.3 + setback;
      const tint = new THREE.Color().setHSL(0.05 + rnd() * 0.6, 0.12, 0.55 + rnd() * 0.35);
      boxes.push({ p: new THREE.Vector3(side * (front + d / 2), h / 2, zc), s: new THREE.Vector3(d, h, w), tint });
      if (w > 9 && rnd() < 0.6) { // lit shopfront at street level, facing the road
        const sw = Math.min(w - 2, 11);
        shops.push({
          m: new THREE.Matrix4().compose(
            new THREE.Vector3(side * (front - 0.04), 1.55, zc),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -side * Math.PI / 2),
            new THREE.Vector3(sw, 2.9, 1),
          ),
          row: Math.floor(rnd() * 4),
        });
      }
      if (rnd() < 0.45 && h > 14) { // a neon blade sign sticking out over the pavement
        signs.push({ m: at(side * (front - 0.8), 5.2 + rnd() * 3, zc + (rnd() - 0.5) * (w - 3)), col: Math.floor(rnd() * 4) });
      }
      z -= w + 0.4 + rnd() * 3;
    }
    // towers behind, for the skyline
    for (let z = ROAD_BEHIND; z > ROAD_END_Z - 80;) {
      const w = 18 + rnd() * 20;
      const h = 40 + rnd() * 60;
      const tint = new THREE.Color().setHSL(0.6 + rnd() * 0.1, 0.15, 0.45 + rnd() * 0.3);
      boxes.push({ p: new THREE.Vector3(side * (46 + rnd() * 24), h / 2, z - w / 2), s: new THREE.Vector3(18 + rnd() * 10, h, w), tint });
      z -= w + 6 + rnd() * 20;
    }
  }

  const buildings = instanced(
    'buildings',
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ map: facadeTexture() }),
    boxes.map((b) => new THREE.Matrix4().compose(b.p, q, b.s)),
  );
  boxes.forEach((b, i) => buildings.setColorAt(i, b.tint));
  // facade tile scaled to each building in metres; a random whole-bay, whole-floor offset for variety
  instanceUv(buildings, boxes.flatMap((b) => [
    b.s.z / FACADE_TILE_W, b.s.y / FACADE_TILE_H, Math.floor(rnd() * 16) / 16, Math.floor(rnd() * 16) / 16,
  ]));
  group.add(buildings);

  if (shops.length > 0) {
    const shopMesh = instanced(
      'shopfronts', new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: shopfrontTexture(), color: new THREE.Color('#ffffff').multiplyScalar(1.1) }),
      shops.map((s) => s.m),
    );
    instanceUv(shopMesh, shops.flatMap((s) => [1, 0.25, 0, (3 - s.row) * 0.25]));
    group.add(shopMesh);
  }
  if (signs.length > 0) {
    const signMesh = instanced(
      'neonSigns', new THREE.PlaneGeometry(1.3, 4.6),
      new THREE.MeshBasicMaterial({ map: bladeSignTexture(), color: new THREE.Color('#ffffff').multiplyScalar(1.4), side: THREE.DoubleSide }),
      signs.map((s) => s.m),
    );
    instanceUv(signMesh, signs.flatMap((s) => [0.25, 1, s.col * 0.25, 0]));
    group.add(signMesh);
  }
  return group;
}

// ---- trees and palms --------------------------------------------------------------------------------

/** Two crossed upright quads standing on y = 0. */
function crossedQuads(w: number, h: number): THREE.BufferGeometry {
  return mergeGeometries([
    new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0),
    new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0).rotateY(Math.PI / 2),
  ]);
}

export function buildTrees(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'trees';
  const rnd = mulberry32(555);
  const palms: THREE.Matrix4[] = [];
  const trees: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const side of [-1, 1]) {
    for (let z = ROAD_BEHIND - 5 + side * 6; z > ROAD_END_Z + 10; z -= 14 + rnd() * 12) {
      const lampDist = Math.abs(((z % LAMP_GAP) + LAMP_GAP) % LAMP_GAP);
      if (nearBridge(z, 10) || lampDist < 4 || lampDist > LAMP_GAP - 4) continue;
      const palm = rnd() < 0.55;
      const s = palm ? 0.85 + rnd() * 0.35 : 0.8 + rnd() * 0.4;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(side * (WALK_OUT - 1.1), KERB_H, z),
        new THREE.Quaternion().setFromAxisAngle(up, Math.PI / 4 + (rnd() - 0.5) * 0.6),
        new THREE.Vector3(s, s, s),
      );
      (palm ? palms : trees).push(m);
    }
  }
  const leafy = (map: THREE.Texture): THREE.MeshLambertMaterial =>
    new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
  group.add(instanced('palms', crossedQuads(5, 10), leafy(palmTexture()), palms));
  group.add(instanced('streetTrees', crossedQuads(5, 6), leafy(treeTexture()), trees));
  return group;
}

// ---- sky ---------------------------------------------------------------------------------------

export function buildSky(haze: string): THREE.Group {
  const g = new THREE.Group();
  g.name = 'sky';
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(600, 32, 16),
    new THREE.MeshBasicMaterial({ map: skyTexture(haze), side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  dome.name = 'skyDome';
  dome.renderOrder = -2;
  dome.frustumCulled = false;
  g.add(dome);
  return g;
}

/** Frees every geometry, material and texture under root. */
export function disposeTree(root: THREE.Object3D): void {
  const slots = ['map', 'roughnessMap', 'normalMap', 'alphaMap', 'emissiveMap', 'metalnessMap'] as const;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mats: THREE.Material[] = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      const rec = mat as unknown as Record<string, THREE.Texture | null | undefined>;
      for (const k of slots) rec[k]?.dispose?.();
      mat.dispose();
    }
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}
