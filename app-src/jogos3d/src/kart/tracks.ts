// The four kart circuits as data (track.ts turns them into the road): control points in the order driven,
// wide places and shortcuts, ramps and bridges, banked bends, boost pads and gift boxes. Pure.
import type { BoxSpot, Pad, Section, TrackPoint } from './track';

export type KartTrackId = 'room' | 'garden' | 'beach' | 'night';
export const TRACK_IDS: readonly KartTrackId[] = ['room', 'garden', 'beach', 'night'];
export const isKartTrackId = (v: unknown): v is KartTrackId => typeof v === 'string' && (TRACK_IDS as readonly string[]).includes(v);

/** A wide stretch of road with an island in it. `sec` is the island's extent (`len` long), the road widens over `fade` before and after. */
export interface Wide {
  sec: Section; len: number; fade: number;
  /** How far the deck reaches left and right of the centre line at its widest. */
  left: number; right: number;
  /** The island: where its middle is across the road, and half its width. */
  mid: number; island: number;
  /** A shortcut: which side its lane is on (0: two equal ways round). */
  cut: 0 | 1 | -1;
}
/** Something the deck climbs over: a smooth hump, a ramp with a lip, a bridge with a level top (up and down over `fade`). `lane`: only on the shortcut, or only off it. */
export interface Rise { sec: Section; height: number; kind: 'hump' | 'ramp' | 'bridge'; fade?: number; lane?: 'cut' | 'main' }
/** A banked bend: the most it leans (radians), and which way (1: the left edge is the high one). */
export interface Bank { sec: Section; max: number; lean: number }

/** What a circuit's layout is worked out with: its own centre line. */
export interface Lay {
  /** Where a point on the floor is along the road (`hint`: near which s, where the road passes twice). */
  sOf(p: TrackPoint, hint?: number): number;
  between(a: TrackPoint, b: TrackPoint): Section;
  around(c: number, half: number): Section;
  wrapS(s: number): number;
  curvatureAt(s: number): number;
  length: number;
}
export interface Layout {
  wides: Wide[]; rises: Rise[]; banks: Bank[];
  /** Low things over the road. */
  roofs: Section[];
  pads: Pad[]; boxes: BoxSpot[];
  /** How far (metres) the pack is held back for a player on lite, and on top: 0 on the playroom circuit the racing was tuned on. */
  ease: { lite: number; top: number };
  /** Named stretches, for the scenery and the tests. */
  places: Record<string, Section>;
}
export interface TrackDef {
  control: ReadonlyArray<readonly [number, number]>;
  /** Where the start/finish line is: on a straight, with room behind for the grid. */
  start: TrackPoint;
  lay(t: Lay): Layout;
}

const pad = (t: Lay, s: number, lateral = 0): Pad => ({ s: t.wrapS(s), lateral, half: 1.7, length: 6 });
const ROW = [-3.6, -1.2, 1.2, 3.6];
/** The second, shorter row stands between the first one's gaps, this far behind it: eight karts, enough boxes for the last ones too. */
const ROW2 = [-2.4, 0, 2.4];
const ROW2_M = 6;
const boxRow = (t: Lay, s: number, lats: readonly number[] = ROW): BoxSpot[] => lats.map((lateral) => ({ s: t.wrapS(s), lateral }));
/** Both rows. */
const boxRows = (t: Lay, s: number): BoxSpot[] => [...boxRow(t, s), ...boxRow(t, s + ROW2_M, ROW2)];
const bend = (t: Lay, sec: Section, max: number): Bank => ({ sec, max, lean: -Math.sign(t.curvatureAt((sec.from + sec.to) / 2)) });

// ---- the playroom -----------------------------------------------------------------------------------
// The lap, in order: the start arch and a long straight under the table; a sweep onto the east side,
// where the road splits round a giant ball; a banked hairpin round the toy box; a short climb and the
// hump bridge made of books (karts get a little air); down to the back wall and through the cardboard
// tunnel; a slalom up the west side between giant pencils and blocks; a last sweep onto the straight.

/** The split round the ball: the island's length, the widening before and after it, half the road's and the island's width. */
export const ROOM_SPLIT = { len: 36, fade: 16, half: 10, island: 3.6 } as const;
export const ROOM_BRIDGE = { height: 4.2, length: 30 } as const;

const ROOM: TrackDef = {
  control: [
    // the front straight, heading +x, under the table
    [-34, 24], [0, 24], [40, 24], [74, 24],
    // sweep onto the east side
    [95, 18], [105, 2],
    // the east side: the split round the ball
    [107, -20], [107, -46],
    [104, -74], [100, -100],
    // the banked hairpin round the toy box
    [99, -128], [91, -148], [77, -154], [63, -145], [59, -124],
    // up, and left onto the book bridge, heading -x
    [60, -102], [53, -86], [38, -80], [22, -82],
    // down towards the back wall
    [11, -96], [6, -120], [-2, -142], [-16, -153],
    // the back straight, through the cardboard tunnel
    [-32, -157], [-56, -157],
    // round onto the west side
    [-71, -153], [-79, -137],
    // the slalom up the west side
    [-71, -114], [-79, -94], [-71, -74], [-79, -54],
    // and the last sweep back onto the straight
    [-68, -28], [-64, -6], [-58, 12], [-48, 22],
  ],
  start: { x: -8, z: 24 },
  lay(t) {
    const hairpinEnd = { x: 60, z: -112 }, bridgeAt = { x: 38, z: -80 }, tunnelFrom = { x: -22, z: -156 };
    const split = t.around(t.sOf({ x: 107, z: -33 }), ROOM_SPLIT.len / 2), hairpin = t.between({ x: 100, z: -112 }, hairpinEnd);
    const bridge = t.around(t.sOf(bridgeAt), ROOM_BRIDGE.length / 2), tunnel = t.between(tunnelFrom, { x: -50, z: -157 });
    const up = t.sOf(bridgeAt) + (-ROOM_BRIDGE.length / 2 - 7);
    const rows = (p: TrackPoint, ds = 0): BoxSpot[] => { const s = t.sOf(p); return [...boxRow(t, s + ds), ...boxRow(t, s + (ds + ROW2_M), ROW2)]; };
    return {
      wides: [{ sec: split, len: ROOM_SPLIT.len, fade: ROOM_SPLIT.fade, left: ROOM_SPLIT.half, right: ROOM_SPLIT.half, mid: 0, island: ROOM_SPLIT.island, cut: 0 }],
      rises: [{ sec: bridge, height: ROOM_BRIDGE.height, kind: 'hump' }],
      banks: [bend(t, hairpin, 0.24)],
      roofs: [tunnel],
      pads: [
        pad(t, t.sOf({ x: 40, z: 24 })),                                        // under the table
        pad(t, t.sOf(hairpinEnd) + 10, 2.2), pad(t, t.sOf(hairpinEnd) + 10, -2.2),   // out of the hairpin
        pad(t, up, 1.9), pad(t, up, -1.9),                                      // up the bridge: everybody jumps
        pad(t, t.sOf(tunnelFrom) + -8),                                         // into the tunnel
        pad(t, t.sOf({ x: -64, z: -8 }), -1.8),                                 // out of the slalom
      ],
      boxes: [
        ...rows({ x: 90, z: 20 }, -14),       // before the sweep onto the east side
        ...rows({ x: 60, z: -110 }),          // up from the hairpin
        ...rows({ x: -78, z: -134 }, 8),      // before the slalom
      ],
      ease: { lite: 0, top: 0 },
      places: {
        table: t.between({ x: 18, z: 24 }, { x: 66, z: 24 }), split, hairpin, bridge, tunnel,
        slalom: t.between({ x: -78, z: -124 }, { x: -78, z: -46 }),
      },
    };
  },
};

/** Points along an arc about (cx, cz), from angle a0 to a1 (degrees; 0 is +x, 90 is +z), both ends included. */
function arc(cx: number, cz: number, r: number, a0: number, a1: number, n: number): Array<readonly [number, number]> {
  return Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + r * Math.cos(a), cz + r * Math.sin(a)] as const; });
}
/** A shortcut's shape: how far its lane's outer edge, its island's middle are from the centre line; half the island's width. */
const CUT = { reach: 15.4, mid: 7.8, island: 2.6, fade: 18 } as const;
function shortcut(sec: Section, side: 1 | -1): Wide {
  return { sec, len: sec.to - sec.from, fade: CUT.fade, left: side > 0 ? CUT.reach : 5, right: side < 0 ? CUT.reach : 5, mid: side * CUT.mid, island: CUT.island, cut: side };
}
/** The middle of a shortcut's lane, off the centre line. */
export const CUT_LANE = (CUT.mid + CUT.island + CUT.reach) / 2;

// ---- the garden -------------------------------------------------------------------------------------
// Clockwise, in the morning: a straight along the picnic blanket; a long right-hand bend round the flower
// bed, the shortcut through it under the toppled flowerpot; over the molehill; a wiggle through the tall
// grass; the hairpin at the watering can; the long back straight, through the coiled hose, off the plank's
// ramp, past the sprinkler; down the vegetable patch and home.
const GARDEN: TrackDef = {
  control: [
    [58, 30], [30, 31], [0, 30], [-26, 30],
    ...arc(-46, -6, 36, 90, 270, 6),
    [-24, -43], [-6, -50], [2, -66], [-2, -84], [-16, -94], [-36, -96], [-58, -98],
    [-76, -108], [-82, -126], [-74, -144], [-56, -152],
    [-34, -154], [0, -154], [34, -154], [62, -152],
    [82, -143], [91, -126], [88, -108], [74, -96], [58, -87],
    [50, -72], [56, -56], [74, -48], [92, -38], [101, -20], [98, 2], [84, 20],
  ],
  start: { x: 14, z: 30 },
  lay(t) {
    const c0 = t.sOf({ x: -46, z: 30 }), c1 = t.sOf({ x: -46, z: -42 });
    const cut = { from: c0 + 16, to: c1 - 14 };
    const hose = t.between({ x: -44, z: -153 }, { x: -20, z: -154 }), lip = t.sOf({ x: 16, z: -154 });
    const ramp = { from: lip - 11, to: lip + 2.5 }, hill = t.around(t.sOf({ x: -4, z: -82 }), 13);
    const spray = t.around(t.sOf({ x: 50, z: -153 }), 12), hairpin = t.between({ x: -72, z: -104 }, { x: -70, z: -146 });
    return {
      wides: [shortcut(cut, -1)],
      rises: [{ sec: ramp, height: 2.3, kind: 'ramp' }, { sec: hill, height: 2.4, kind: 'hump' }],
      banks: [bend(t, hairpin, 0.13), bend(t, t.between({ x: 80, z: -145 }, { x: 88, z: -108 }), 0.13)],
      roofs: [hose, { from: (cut.from + cut.to) / 2 - 12, to: (cut.from + cut.to) / 2 + 12 }],
      pads: [
        pad(t, cut.from - 2, -CUT_LANE + 2), pad(t, c1 + 12, 0),
        pad(t, ramp.from - 9, 1.9), pad(t, ramp.from - 9, -1.9),
        pad(t, t.sOf({ x: 56, z: -56 }) + 6, 0), pad(t, t.sOf({ x: 98, z: 2 }), 1.6),
      ],
      boxes: [
        ...boxRows(t, t.sOf({ x: -14, z: 30 })),
        { s: t.wrapS((cut.from + cut.to) / 2 + 20), lateral: -CUT_LANE },
        ...boxRows(t, t.sOf({ x: -30, z: -95 })),
        ...boxRows(t, t.sOf({ x: 66, z: -92 })),
      ],
      ease: { lite: 2.5, top: 1 },
      places: { cut, hose, ramp, hill, spray, hairpin },
    };
  },
};

// ---- the beach --------------------------------------------------------------------------------------
// A horseshoe round a little bay, left-handed on the outside: the start straight between the parasols, off the
// ramp of sand; up the east side over the drawbridge and through the sand castle's gate; a hairpin round
// the lighthouse bucket; then right-handed all along the water, the waves lapping at the road, the shortcut a
// boardwalk out over the wet sand; a hairpin at the far point; and the crabs' slalom home.
const BEACH: TrackDef = {
  control: [
    [-36, 30.5], [-14, 31], [10, 31], [40, 31], [69, 27.6],
    [90, 13], [104, -9], [108, -36], [108, -64],
    [107, -88], ...arc(87, -106, 20, 0, -180, 5),
    [66, -86], [64, -68], [59, -51], [49, -34], [33, -22], [14, -18], [-5, -22], [-21, -34], [-32, -52], [-36, -72], [-37, -92],
    ...arc(-57, -110, 20.5, 0, -180, 5),
    [-82, -92], [-74, -73], [-82, -54], [-74, -34], [-74, -14], [-67, 4], [-54, 20],
  ],
  start: { x: 2, z: 31 },
  lay(t) {
    const a = t.sOf({ x: 49, z: -34 }), b = t.sOf({ x: -21, z: -34 });
    const cut = { from: a - 8, to: b + 8 };
    const lip = t.sOf({ x: 43, z: 31 }), ramp = { from: lip - 11, to: lip + 2.5 };
    const moat = t.around(t.sOf({ x: 108, z: -34 }), 8), gate = t.between({ x: 108, z: -46 }, { x: 108, z: -60 });
    const shore = t.between({ x: 66, z: -84 }, { x: -37, z: -90 }), slalom = t.between({ x: -80, z: -98 }, { x: -74, z: -30 });
    return {
      wides: [shortcut(cut, -1)],
      rises: [{ sec: ramp, height: 2.3, kind: 'ramp' }],
      banks: [bend(t, t.between({ x: 105, z: -114 }, { x: 68, z: -112 }), 0.13), bend(t, t.between({ x: -39, z: -118 }, { x: -75, z: -118 }), 0.13)],
      roofs: [gate],
      pads: [
        pad(t, ramp.from - 9, 1.9), pad(t, ramp.from - 9, -1.9),
        pad(t, moat.from - 12), pad(t, t.sOf({ x: 67, z: -106 }) + 2, 0),
        pad(t, cut.from - 2, -CUT_LANE + 2), pad(t, b + 22, 0),
        pad(t, t.sOf({ x: -67, z: 2 }), -1.6),
      ],
      boxes: [
        ...boxRows(t, t.sOf({ x: 84, z: 18 })),
        { s: t.wrapS((cut.from + cut.to) / 2 + 20), lateral: -CUT_LANE },
        ...boxRows(t, t.sOf({ x: 60, z: -52 }) - 16),
        ...boxRows(t, t.sOf({ x: -78, z: -106 })),
      ],
      ease: { lite: 3.4, top: 1 },
      places: { cut, ramp, moat, gate, shore, slalom },
    };
  },
};

// ---- the blanket fort at night ----------------------------------------------------------------------
// A figure of eight. The bottom straight under the string lights; a left-hand bend round the moon lamp, the
// shortcut through the little tent inside it; under the pillow bridge; the right-hand loop round the music
// box; down the back, off the book ramp; up and over the pillow bridge, crossing the road below; and round
// the torches home.
const NIGHT: TrackDef = {
  control: [
    [-34, 26], [0, 26], [30, 26],
    ...arc(56, -10, 36, 90, -60, 5),
    [52, -52], [28, -62], [4, -72], [-20, -82], [-44, -92],
    [-66, -104], [-76, -122], [-70, -142], [-52, -153],
    [-26, -156], [4, -156], [36, -155],
    [62, -150], [78, -136], [80, -118], [68, -102], [48, -91],
    [26, -80], [4, -69], [-18, -58], [-40, -47],
    [-62, -34], [-76, -16], [-74, 6], [-58, 21],
  ],
  start: { x: -14, z: 26 },
  lay(t) {
    const c0 = t.sOf({ x: 56, z: 26 }), c1 = t.sOf({ x: 74, z: -41 });
    const cut = { from: c0 + 8, to: c1 - 4 };
    const lip = t.sOf({ x: 6, z: -156 }), ramp = { from: lip - 11, to: lip + 2.5 };
    const over = t.sOf({ x: 26, z: -80 }) + 22, bridge = { from: over - 50, to: over + 50 };
    return {
      wides: [shortcut(cut, 1)],
      rises: [{ sec: ramp, height: 2.3, kind: 'ramp' }, { sec: bridge, height: 8.6, kind: 'bridge', fade: 36 }],
      banks: [bend(t, t.between({ x: -70, z: -108 }, { x: -60, z: -150 }), 0.13)],
      roofs: [{ from: (cut.from + cut.to) / 2 - 12, to: (cut.from + cut.to) / 2 + 12 }, t.around(t.sOf({ x: 6, z: -71 }, c1 + 70), 9)],
      pads: [
        pad(t, cut.from - 2, CUT_LANE - 2), pad(t, c1 + 16, 0),
        pad(t, ramp.from - 9, 1.9), pad(t, ramp.from - 9, -1.9),
        pad(t, bridge.from - 8, 0), pad(t, bridge.to + 6, 0),
      ],
      boxes: [
        ...boxRows(t, t.sOf({ x: 16, z: 26 })),
        { s: t.wrapS((cut.from + cut.to) / 2 + 18), lateral: CUT_LANE },
        ...boxRows(t, t.sOf({ x: -34, z: -88 })),
        ...boxRows(t, t.sOf({ x: 50, z: -153 })),
      ],
      ease: { lite: 2.5, top: 1 },
      places: { cut, ramp, bridge, under: t.around(t.sOf({ x: 6, z: -71 }, c1 + 70), 9) },
    };
  },
};

export const TRACKS: Readonly<Record<KartTrackId, TrackDef>> = { room: ROOM, garden: GARDEN, beach: BEACH, night: NIGHT };
