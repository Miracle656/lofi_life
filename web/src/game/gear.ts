/**
 * What a yeti can wear and carry: scarves, jackets and boards.
 *
 * The kinds, prices and levels mirror move/yeti_life/sources/gear.move, which is the source of
 * truth for them. What each thing looks like, and how a board rides, is decided here: none of
 * that touches the game's economy, so the chain does not need to know it.
 */

/** Where a thing goes: round the neck, on the body, or carried as the yeti's board. */
export const NECK = 0;
export const BODY = 1;
export const BOARD = 2;
export type Slot = typeof NECK | typeof BODY | typeof BOARD;

export const SLOT_NAME = ["Scarf", "Jacket", "Board"] as const;

export type GearInfo = {
  /** Its number on chain. 0 is nothing, so the first is 1. */
  kind: number;
  slot: Slot;
  name: string;
  /** In SNOW. */
  cost: number;
  level: number;
  blurb: string;
  /** Its main colour, a second colour for trim or stripes, and a third for small details. */
  tones: [string, string, string];
  /** True for the things that shine with their own light. */
  glows?: boolean;
};

export const GEAR: GearInfo[] = [
  {
    kind: 1,
    slot: NECK,
    name: "Winter Scarf",
    cost: 50,
    level: 1,
    blurb: "Thick red wool with a fringe.",
    tones: ["#e5484d", "#b92f3d", "#fff3e0"],
  },
  {
    kind: 2,
    slot: NECK,
    name: "Striped Scarf",
    cost: 90,
    level: 1,
    blurb: "Blue and white stripes, long enough to trail behind you.",
    tones: ["#4da2ff", "#f4faff", "#2a62d6"],
  },
  {
    kind: 3,
    slot: NECK,
    name: "Aurora Scarf",
    cost: 240,
    level: 3,
    blurb: "Woven from the northern lights. It glows.",
    tones: ["#63e6c4", "#a99bff", "#eafff8"],
    glows: true,
  },
  {
    kind: 4,
    slot: BODY,
    name: "Puffer Jacket",
    cost: 150,
    level: 1,
    blurb: "Orange and well stuffed.",
    tones: ["#ff8a3d", "#d9631c", "#2a3b5c"],
  },
  {
    kind: 5,
    slot: BODY,
    name: "Parka",
    cost: 320,
    level: 2,
    blurb: "Pine green, with a fleece collar.",
    tones: ["#3f9a74", "#2b6f55", "#fff3dc"],
  },
  {
    kind: 6,
    slot: BODY,
    name: "Summit Jacket",
    cost: 700,
    level: 4,
    blurb: "Navy with a gold band. Worn by yetis who have been to the top.",
    tones: ["#2f4fb8", "#1d2f7a", "#ffd166"],
  },
  {
    kind: 7,
    slot: BOARD,
    name: "Pine Board",
    cost: 150,
    level: 1,
    blurb: "A plank of pine. Twice as fast as running.",
    tones: ["#c98a4b", "#8f5a2a", "#f4e3c8"],
  },
  {
    kind: 8,
    slot: BOARD,
    name: "Powder Board",
    cost: 600,
    level: 3,
    blurb: "Waxed and quick, and it turns on a snowflake.",
    tones: ["#4da2ff", "#f4faff", "#12244a"],
  },
  {
    kind: 9,
    slot: BOARD,
    name: "Aurora Board",
    cost: 1600,
    level: 5,
    blurb: "The fastest thing on the mountain. It leaves a trail of light.",
    tones: ["#1d2b4a", "#63e6c4", "#a99bff"],
    glows: true,
  },
];

/** A kind's entry in the catalogue, or null for 0 and for a kind this version does not know. */
export const gearOf = (kind: number): GearInfo | null => GEAR[kind - 1] ?? null;

/** What a yeti has on: a kind for each place, or 0 for nothing there. */
export type Worn = { neck: number; body: number; board: number };
export const NOTHING_ON: Worn = { neck: 0, body: 0, board: 0 };

export const wornIn = (worn: Worn, slot: Slot) => (slot === NECK ? worn.neck : slot === BODY ? worn.body : worn.board);

/**
 * How a board rides, by kind. Speeds are in metres a second: a yeti walks at 3.8 and runs at
 * 7.6. `turn` is how fast it comes round, in radians a second, and `push` how hard it picks
 * up speed.
 */
export type Ride = { top: number; push: number; turn: number; trail: string | null };

const RIDES: Record<number, Ride> = {
  7: { top: 15, push: 8, turn: 2.3, trail: null },
  8: { top: 19, push: 11, turn: 2.9, trail: null },
  9: { top: 24, push: 14, turn: 3.1, trail: "#63e6c4" },
};

/** How the board of a kind rides. A kind that is not a board rides like the plainest one. */
export const rideOf = (kind: number): Ride => RIDES[kind] ?? RIDES[7];
