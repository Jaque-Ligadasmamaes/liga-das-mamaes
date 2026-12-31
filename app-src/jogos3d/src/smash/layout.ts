// The destruction arena and its three targets, as plain numbers: where the lane, the ramp and the
// fences are, and the toy pieces of each round (kind, pose, colour). Seeded, so a layout is the same
// every time; no three.js and no physics here. Sizes in the toy room's units (1 unit is about 2 cm,
// the car about 4.4 long), y up, the car runs towards +z.

export type PieceKind = 'block' | 'pillar' | 'domino' | 'pin' | 'cup' | 'box' | 'ball';
export const PIECE_KINDS: readonly PieceKind[] = ['block', 'pillar', 'domino', 'pin', 'cup', 'box', 'ball'];

/** A kind's collider and feel. Boxes by half extents; cylinders, pins and cups by radius and half height. */
export interface KindSpec {
  shape: 'box' | 'cylinder' | 'ball' | 'pin' | 'cup';
  hx: number; hy: number; hz: number;   // half extents (radius in x and z for round shapes)
  density: number;
  friction: number;
  restitution: number;
  points: number;
  /** Distance from the start that counts as clearly moved. */
  moved: number;
}

export const BLOCK = 2.4;
export const KINDS: Record<PieceKind, KindSpec> = {
  block: { shape: 'box', hx: BLOCK / 2, hy: BLOCK / 2, hz: BLOCK / 2, density: 0.08, friction: 0.7, restitution: 0.05, points: 1, moved: 1.4 },
  pillar: { shape: 'cylinder', hx: 1.1, hy: 2.4, hz: 1.1, density: 0.08, friction: 0.7, restitution: 0.05, points: 2, moved: 1.6 },
  domino: { shape: 'box', hx: 0.75, hy: 1.5, hz: 0.24, density: 0.1, friction: 0.6, restitution: 0.02, points: 1, moved: 1.0 },
  pin: { shape: 'pin', hx: 0.62, hy: 1.7, hz: 0.62, density: 0.1, friction: 0.5, restitution: 0.2, points: 3, moved: 1.2 },
  cup: { shape: 'cup', hx: 0.8, hy: 0.95, hz: 0.8, density: 0.03, friction: 0.5, restitution: 0.15, points: 1, moved: 1.0 },
  box: { shape: 'box', hx: 2.4, hy: 2.4, hz: 2.4, density: 0.012, friction: 0.75, restitution: 0.08, points: 2, moved: 2.0 },
  ball: { shape: 'ball', hx: 2.6, hy: 2.6, hz: 2.6, density: 0.004, friction: 0.6, restitution: 0.6, points: 10, moved: 2.0 },
};

/** A toy piece at rest: position of its centre, yaw (radians about y), colour index into its kind's palette. */
export interface Piece { kind: PieceKind; x: number; y: number; z: number; yaw: number; tile: number }

export interface Layout {
  round: number;
  pieces: Piece[];
  /** The middle of the target (the assist steers there). */
  center: { x: number; z: number };
  /** The piece worth a bonus when knocked (the ball, the head pin, the crown). */
  top: number;
}

// ---- the arena ------------------------------------------------------------------------------------

/** Floor height where the pieces stand (the rug's pile). */
export const GROUND_Y = 0.08;
/** Gravity for the car and the pieces: a little lighter than a real toy's, so it all reads on screen. */
export const G = 30;
/** The run-up lane: three toy track lanes side by side, on the floor. */
export const LANE = { x: 20, half: 7, deckY: 0.6, z0: -150 } as const;
/** The launch ramp at the lane's end: a smooth curve up to its lip. */
export const RAMP = { z0: -66, lipZ: -50, angle: (24 * Math.PI) / 180 } as const;
/** Height of the ramp's lip over the lane: a parabola whose slope at the lip is the launch angle. */
export const LIP_RISE = ((RAMP.lipZ - RAMP.z0) * Math.tan(RAMP.angle)) / 2;
export const LIP_Y = LANE.deckY + LIP_RISE;
/** The fenced target zone after the ramp. */
export const ARENA = { x0: -16, x1: 56, z0: -47, z1: 38, fenceH: 2.6 } as const;
/** Where the car starts each round. */
export const START_Z = -146;

/** The deck height of the lane and the ramp at `z` (the lane is flat, the ramp a parabola). */
export function deckY(z: number): number {
  if (z <= RAMP.z0) return LANE.deckY;
  const u = Math.min(z, RAMP.lipZ) - RAMP.z0;
  return LANE.deckY + (u * u * Math.tan(RAMP.angle)) / (2 * (RAMP.lipZ - RAMP.z0));
}
/** The deck's slope (rise per unit along z) at `z`. */
export function deckSlope(z: number): number {
  if (z <= RAMP.z0 || z > RAMP.lipZ) return 0;
  return ((z - RAMP.z0) * Math.tan(RAMP.angle)) / (RAMP.lipZ - RAMP.z0);
}

// ---- seeded helpers ---------------------------------------------------------------------------------

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Palette sizes: blocks use the 8 painted faces of the block atlas; the rest have their own colours. */
export const PALETTE = { block: 8, pillar: 8, domino: 6, pin: 1, cup: 5, box: 1, ball: 1 } as const;

const GAP = 0.02; // between neighbours, so nothing starts overlapping

// ---- round 1: a pyramid wall of wooden blocks, a red pillar as its crown --------------------------

function pyramid(tier: 'lite' | 'top', r: () => number): Layout {
  const base = tier === 'top' ? 15 : 13, layers = tier === 'top' ? 9 : 7, depth = 2;
  const cx = LANE.x, front = -30;
  const pieces: Piece[] = [];
  const step = BLOCK + GAP;
  for (let k = 0; k < layers; k++) {
    const n = base - k;
    for (let i = 0; i < n; i++) {
      for (let d = 0; d < depth; d++) {
        pieces.push({
          kind: 'block', x: cx + (i - (n - 1) / 2) * step, y: GROUND_Y + BLOCK / 2 + k * (BLOCK + 0.005), z: front + BLOCK / 2 + d * step,
          yaw: 0, tile: Math.floor(r() * 8),
        });
      }
    }
  }
  // the crown: a pillar standing on the top row, in the middle
  const topY = GROUND_Y + layers * (BLOCK + 0.005);
  pieces.push({ kind: 'pillar', x: cx, y: topY + KINDS.pillar.hy + 0.005, z: front + BLOCK / 2 + step / 2, yaw: 0, tile: 0 });
  return { round: 0, pieces, center: { x: cx, z: front + step }, top: pieces.length - 1 };
}

// ---- round 2: rows of dominoes waving towards ten bowling pins -----------------------------------------

function dominoes(tier: 'lite' | 'top', r: () => number): Layout {
  // rows close enough that the car can never slip between two: whatever it touches starts a chain
  const rows = tier === 'top' ? 9 : 7, perRow = tier === 'top' ? 19 : 17;
  const cx = LANE.x, z0 = -30, spacing = 1.75, gapX = 2.65;
  const phase = r() * Math.PI * 2, amp = 1.3, wave = 24;
  const pieces: Piece[] = [];
  for (let row = 0; row < rows; row++) {
    const x0 = cx + (row - (rows - 1) / 2) * gapX;
    const tile = row % PALETTE.domino;
    for (let i = 0; i < perRow; i++) {
      const z = z0 + i * spacing;
      // the same gentle wave on every row: they curve together and never cross
      const a = ((z - z0) / wave) * Math.PI * 2 + phase;
      const x = x0 + Math.sin(a) * amp;
      const dxdz = (Math.cos(a) * amp * Math.PI * 2) / wave;
      pieces.push({ kind: 'domino', x, y: GROUND_Y + KINDS.domino.hy, z, yaw: Math.atan2(dxdz, 1), tile });
    }
  }
  // ten pins in a triangle past the dominoes, the head pin first (towards the car)
  const pz = z0 + perRow * spacing + 4.5, ps = 2.7;
  let head = -1;
  for (let rowI = 0; rowI < 4; rowI++) {
    for (let j = 0; j <= rowI; j++) {
      if (rowI === 0) head = pieces.length;
      pieces.push({ kind: 'pin', x: cx + (j - rowI / 2) * ps, y: GROUND_Y + KINDS.pin.hy, z: pz + rowI * ps * 0.87, yaw: 0, tile: 0 });
    }
  }
  return { round: 1, pieces, center: { x: cx, z: z0 + 12 }, top: head };
}

// ---- round 3: a castle of cardboard boxes and blocks, a beach ball on top, towers of cups ---------------

function castle(tier: 'lite' | 'top', r: () => number): Layout {
  const top = tier === 'top';
  const cx = LANE.x, cz = -18;
  const pieces: Piece[] = [];
  const B2 = KINDS.box.hy * 2 + GAP;
  const add = (kind: PieceKind, x: number, y: number, z: number, tile = 0): void => {
    pieces.push({ kind, x, y, z, yaw: 0, tile });
  };
  // the keep: 2 x 2 boxes, 2 x 2 again, one on top, and the ball on that
  for (let k = 0; k < 2; k++) for (const sx of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) add('box', cx + sx * B2, GROUND_Y + KINDS.box.hy + k * B2, cz + sz * B2);
  const crownY = GROUND_Y + KINDS.box.hy + 2 * B2;
  add('box', cx, crownY, cz);
  // corner towers: pillar, block, pillar, block (and one more pillar on top)
  const T = 7.4;
  const tiers: PieceKind[] = top ? ['pillar', 'block', 'pillar', 'block', 'pillar'] : ['pillar', 'block', 'pillar', 'block'];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    let y = GROUND_Y;
    tiers.forEach((kind, i) => {
      const hh = KINDS[kind].hy;
      add(kind, cx + sx * T, y + hh, cz + sz * T, (Math.floor(r() * 8) + i) % 8);
      y += hh * 2 + 0.005;
    });
  }
  // walls of blocks between the towers, on all four sides
  const wallRows = 3, n = 5;
  for (let side = 0; side < 4; side++) {
    for (let k = 0; k < wallRows; k++) for (let i = 0; i < n; i++) {
      const along = (i - (n - 1) / 2) * (BLOCK + GAP);
      const y = GROUND_Y + BLOCK / 2 + k * (BLOCK + 0.005);
      const [x, z] = side === 0 ? [cx + along, cz - T] : side === 1 ? [cx + along, cz + T] : side === 2 ? [cx - T, cz + along] : [cx + T, cz + along];
      add('block', x, y, z, Math.floor(r() * 8));
    }
  }
  // stacks of cardboard boxes either side of the keep
  const stacks = top ? [[-17, -2], [17, -2], [-17, 9], [17, 9]] : [[-17, 3], [17, 3]];
  for (const [dx, dz] of stacks) for (let k = 0; k < 3; k++) add('box', cx + dx!, GROUND_Y + KINDS.box.hy + k * B2, cz + dz!);
  // cup pyramids (4, 3, 2, 1), upside down, facing the car
  const cupSpots = top
    ? [[-11, -16], [11, -16], [-25, -8], [25, -8], [-11, 14], [11, 14]]
    : [[-12, -15], [12, -15], [0, 13]];
  const C = KINDS.cup, cs = C.hx * 2 + 0.12;
  cupSpots.forEach(([dx, dz], p) => {
    const tile = (p + Math.floor(r() * PALETTE.cup)) % PALETTE.cup;
    for (let k = 0; k < 4; k++) for (let i = 0; i < 4 - k; i++) {
      add('cup', cx + dx! + (i - (3 - k) / 2) * cs, GROUND_Y + C.hy + k * (C.hy * 2 + 0.005), cz + dz!, tile);
    }
  });
  // the beach ball on the very top
  add('ball', cx, crownY + KINDS.box.hy + KINDS.ball.hy + 0.01, cz);
  return { round: 2, pieces, center: { x: cx, z: cz }, top: pieces.length - 1 };
}

export const ROUNDS = 3;

/** The target of round `round` (0, 1, 2) for a tier, seeded. */
export function buildLayout(round: number, tier: 'lite' | 'top', seed = 1): Layout {
  const r = rng((seed * 7919 + round * 104729 + 17) >>> 0);
  if (round === 0) return pyramid(tier, r);
  if (round === 1) return dominoes(tier, r);
  return castle(tier, r);
}

/** Total points on offer in a layout (before bonuses). */
export function layoutPoints(l: Layout): number {
  let p = 0;
  for (const piece of l.pieces) p += KINDS[piece.kind].points;
  return p;
}

/**
 * Whether a piece has been knocked: tipped more than about 40 degrees, or moved clearly from where it
 * stood (dropped from a stack, pushed along). The ball counts only by moving.
 * `q` is the piece's rotation now (x, y, z, w).
 */
export const TIP_COS = Math.cos((40 * Math.PI) / 180);
export function isKnocked(p: Piece, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number): boolean {
  const k = KINDS[p.kind];
  const d = Math.hypot(x - p.x, y - p.y, z - p.z);
  if (d > k.moved) return true;
  if (p.kind === 'ball') return false;
  // the piece's own up axis, rotated: its y component
  const upY = 1 - 2 * (qx * qx + qz * qz);
  return upY < TIP_COS;
}
